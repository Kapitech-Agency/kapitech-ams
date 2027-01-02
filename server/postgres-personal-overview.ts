import type {StoredUser} from './db.ts';
import {hasAssignedSales} from './scoped-sales-access.ts';
import {getPostgresPool} from './postgres.ts';
import {accessProfile} from '../src/lib/amsAccessPolicy.ts';
import {listSalesTargets} from './postgres-sales-target-repository.ts';
import {financeReviewLinks,workbookPendingSQL,type ReviewKind} from './postgres-finance-review-center.ts';
import {financeToday} from './finance-minor-units.ts';

type Priority='urgent'|'high'|'medium'|'low';
type Action={id:string;title:string;detail:string;source:string;status:string;priority:Priority;recordedPriority?:Priority;due?:string;link:string};
type Metric={label:string;value:number|string;detail?:string;link:string};
const ranks:Record<Priority,number>={urgent:0,high:1,medium:2,low:3};
// PostgreSQL DATE is a calendar value, not an instant. SQL explicitly returns text so a local midnight cannot shift to the previous UTC day.
const day=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'';
export function overviewPriority(raw:unknown,due?:string,today=financeToday()):Priority{
 const p=String(raw||'').toLowerCase();const base:Priority=p==='critical'||p==='urgent'?'urgent':p==='high'?'high':p==='low'?'low':'medium';
 if(due&&due<=today)return 'urgent';
 const soon=new Date(today+'T00:00:00Z');soon.setUTCDate(soon.getUTCDate()+3);
 if(due&&due<=soon.toISOString().slice(0,10)&&ranks[base]>ranks.high)return 'high';
 return base;
}
export async function personalOverview(user:StoredUser){
 const db=getPostgresPool(),id=user.id,today=financeToday();
 const explicit=accessProfile(user.accessLevel,user.businessRole);
 const role=explicit?String(user.businessRole):'General';
 const actions:Action[]=[],metrics:Metric[]=[],outcomes:Array<{id:string;title:string;detail:string;status:string;link:string}>=[];
 const tasksLink='/admin/tasks?taskscope=my';
 const add=(a:Omit<Action,'priority'>&{priority?:unknown})=>actions.push({...a,priority:overviewPriority(a.priority,a.due,today)});
 let limited=false;
 const query=async(sql:string,args:any[]=[])=>{const r=await db.query(sql,args);return r.rows;};
 const bounded=async(sql:string,args:any[]=[])=>{const rows=await query(sql,args);if(rows.length>100)limited=true;return rows.slice(0,100);};
 if(user.permissions?.canManageKanbanTasks&&role!=='Chief People Officer'){
  const [rows,counts,deferred]=await Promise.all([
   bounded("SELECT t.id,t.title,t.status,t.priority,t.due_date::text AS due_date,p.name AS project_name FROM tasks t LEFT JOIN projects p ON p.id=t.project_id WHERE t.assignee_user_id=$1 AND t.status<>'done' ORDER BY CASE WHEN t.due_date<=((now() AT TIME ZONE 'Asia/Jakarta')::date) THEN 0 ELSE 1 END,CASE lower(t.priority) WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,t.due_date NULLS LAST,t.id LIMIT 101",[id]),
   query("SELECT count(*) FILTER(WHERE status<>'done')::int AS open,count(*) FILTER(WHERE status='done')::int AS completed,count(*) FILTER(WHERE status<>'done' AND due_date<$2::date)::int AS overdue FROM tasks WHERE assignee_user_id=$1",[id,today]),
   bounded("SELECT h.id,h.work_date::text AS work_date,t.title,p.name AS project_name FROM task_time_handoffs h JOIN tasks t ON t.id=h.task_id JOIN projects p ON p.id=h.project_id WHERE h.actor_user_id=$1 AND h.state='deferred' ORDER BY h.work_date LIMIT 101",[id])
  ]);
  rows.forEach(r=>add({id:'task:'+r.id,title:r.title,detail:r.project_name||'Assigned task',source:'Projects',status:r.status,priority:r.priority,recordedPriority:overviewPriority(r.priority,undefined,today),due:day(r.due_date)||undefined,link:tasksLink+'&focusTask='+encodeURIComponent(r.id)}));
  deferred.forEach(r=>add({id:'time:'+r.id,title:'Record time · '+r.title,detail:r.project_name,source:'Time entry',status:'deferred',priority:'high',due:day(r.work_date),link:tasksLink}));
  metrics.push({label:'My open tasks',value:counts[0].open,link:tasksLink},{label:'My overdue tasks',value:counts[0].overdue,link:tasksLink},{label:'My completed tasks',value:counts[0].completed,detail:'Recorded assignments, not a KPI score',link:tasksLink});
 }
 if(hasAssignedSales(user)||role==='Executive Project'||role==='Project Manager'){
  const own=hasAssignedSales(user),salesLink='/admin/sales?view=leads',filters="lower(trim(COALESCE(l.metadata->>'type','')))='inquiry' AND ($2=false OR l.sales_owner_user_id=$1)";
  const [leads,followups,counts,targets]=await Promise.all([
   bounded(`SELECT l.id,l.full_name,l.company,l.status,l.metadata->>'priority' AS priority FROM leads l WHERE ${filters} AND l.status<>'closed' AND (l.status='new' OR l.sales_owner_user_id IS NULL) ORDER BY l.created_at LIMIT 101`,[id,own]),
   bounded(`SELECT f.id,f.scheduled_at,l.full_name,l.company FROM inbox_follow_ups f JOIN leads l ON l.id=f.lead_id WHERE ${filters} AND f.status='scheduled' AND ($2=false OR f.assignee_user_id=$1) ORDER BY f.scheduled_at LIMIT 101`,[id,own]),
   query(`SELECT count(*) FILTER(WHERE l.status<>'closed')::int AS open,count(*) FILTER(WHERE l.sales_owner_user_id IS NULL AND l.status<>'closed')::int AS unassigned FROM leads l WHERE ${filters}`,[id,own]),
   listSalesTargets(today.slice(0,7),own?id:null)
  ]);
  leads.forEach(r=>add({id:'lead:'+r.id,title:(r.status==='new'?'Qualify inquiry · ':'Assign inquiry · ')+r.full_name,detail:r.company||'Business inquiry',source:'Sales and CRM',status:r.status,priority:r.priority,link:salesLink}));
  followups.forEach(r=>add({id:'followup:'+r.id,title:'Follow up · '+r.full_name,detail:r.company||'Business inquiry',source:'Sales and CRM',status:'scheduled',due:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(r.scheduled_at)),link:'/admin/sales?view=follow-ups'}));
  if(own){
   const quotes=await bounded("SELECT q.id,q.title,q.status,q.workflow_history FROM proposals q JOIN leads l ON l.id=q.source_lead_id WHERE q.workflow_created_by=$1 AND l.sales_owner_user_id=$1 AND l.metadata->>'type'='inquiry' AND (q.status IN ('Draft','Approved','Internal Review') OR q.updated_at>=NOW()-INTERVAL '7 days') ORDER BY q.updated_at DESC LIMIT 101",[id]);
   for(const q of quotes){const last=Array.isArray(q.workflow_history)?q.workflow_history.at(-1):null;if(q.status==='Draft')add({id:'quote:'+q.id,title:'Resume quotation · '+q.title,detail:last?.action==='return'?String(last.reference||'Returned for correction'):'Draft quotation',source:'Sales and CRM',status:'draft',priority:last?.action==='return'?'high':'medium',link:'/admin/sales?view=quotations'});else if(q.status==='Approved')add({id:'quote:'+q.id,title:'Record quotation delivery · '+q.title,detail:'Owner approved; record actual customer delivery',source:'Sales and CRM',status:'approved',priority:'high',link:'/admin/sales?view=quotations'});else if(q.status==='Internal Review')add({id:'quote:'+q.id,title:q.title,detail:'Awaiting owner review',source:'Sales and CRM',status:'pending review',priority:'low',link:'/admin/sales?view=quotations'});}
  }
  metrics.push({label:own?'My open inquiries':'Open business inquiries',value:counts[0].open,link:salesLink});
  if(!own)metrics.push({label:'Unassigned inquiries',value:counts[0].unassigned,link:salesLink});
  for(const t of targets.slice(0,12)){metrics.push({label:(own?'':String(t.ownerName)+' · ')+String(t.metric).replaceAll('_',' '),value:(t.currency?t.currency+' ':'')+String(t.actual)+' / '+String(t.target),detail:'Recorded month '+t.month,link:'/admin/sales?view=targets'});}
  if(!targets.length)metrics.push({label:'Sales targets',value:'Not set',detail:'No targets recorded for this period',link:'/admin/sales?view=targets'});
 }
 if(role==='Executive Project'||role==='Project Manager'||role==='CTO'){
  const it=role==='CTO',projectLink='/admin/projects';
  const filter="($1=false OR lower(COALESCE(metadata->>'serviceCategory','')) LIKE '%it%' OR lower(COALESCE(metadata->>'serviceCategory','')) LIKE '%development%')";
  const [rows,counts]=await Promise.all([
   bounded(`SELECT id,name,status,end_date::text AS end_date,metadata->>'health' AS health FROM projects WHERE ${filter} AND status IN ('planning','in_progress','on_hold') AND (status='on_hold' OR end_date<=$2::date+3 OR lower(COALESCE(metadata->>'health','')) IN ('at risk','at_risk','critical','blocked')) ORDER BY end_date NULLS LAST LIMIT 101`,[it,today]),
   query(`SELECT count(*) FILTER(WHERE status='in_progress')::int AS active,count(*) FILTER(WHERE status='on_hold')::int AS held,count(*) FILTER(WHERE status IN ('planning','in_progress') AND end_date<$2::date)::int AS overdue FROM projects WHERE ${filter}`,[it,today])
  ]);
  rows.forEach(r=>add({id:'project:'+r.id,title:'Review project · '+r.name,detail:r.health||'Delivery supervision',source:'Projects',status:r.status,priority:'high',due:day(r.end_date)||undefined,link:projectLink}));
  metrics.push({label:it?'IT projects in progress':'Projects in progress',value:counts[0].active,link:projectLink},{label:'Projects on hold',value:counts[0].held,link:projectLink},{label:'Overdue projects',value:counts[0].overdue,link:projectLink});
  if(role!=='CTO'){const clients=await query("SELECT count(*)::int AS total FROM clients");metrics.push({label:'Client directory',value:clients[0].total,detail:'Recorded company/contact profiles',link:'/admin/clients/all-clients'});}
  if(user.permissions?.canViewFinancials){const balances=await query("SELECT currency,sum(balance_due)::text AS outstanding FROM invoices WHERE status IN ('sent','partially_paid','overdue') AND balance_due>0 GROUP BY currency ORDER BY currency");for(const b of balances)metrics.push({label:'Receivables · '+String(b.currency).trim(),value:String(b.currency).trim()+' '+new Intl.NumberFormat('en-GB',{maximumFractionDigits:2}).format(Number(b.outstanding)),detail:'Recorded outstanding invoices · read only',link:'/admin/finance?tab=accounts-receivable'});if(!balances.length)metrics.push({label:'Outstanding receivables',value:0,detail:'No open issued invoice balances · read only',link:'/admin/finance?tab=accounts-receivable'});}

 }
 if(role==='Chief People Officer'){
  const [directives,counts,people]=await Promise.all([
   bounded("SELECT d.id,p.name AS project_name,d.created_at FROM resource_allocation_directives d JOIN projects p ON p.id=d.project_id WHERE d.assignee_id=$1 AND d.status='pending' ORDER BY d.created_at LIMIT 101",[id]),
   query("SELECT count(*) FILTER(WHERE status='pending')::int AS pending,count(*) FILTER(WHERE status='executed')::int AS completed FROM resource_allocation_directives WHERE assignee_id=$1",[id]),
   query("SELECT count(*)::int AS active FROM users WHERE status='active' AND access_level IN ('Staff','Executive','Admin')")
  ]);
  directives.forEach(r=>add({id:'allocation:'+r.id,title:'Allocate team · '+r.project_name,detail:'Allocation directive from management',source:'Team and Resources',status:'pending',priority:'high',link:'/admin/team?directive='+encodeURIComponent(r.id)}));
  metrics.push({label:'Pending allocations',value:counts[0].pending,link:'/admin/team'},{label:'Executed directives',value:counts[0].completed,link:'/admin/team'},{label:'Active operational accounts',value:people[0].active,link:'/admin/team'});
 }
 if(role==='Head of Finance'&&user.permissions?.canManageInvoices&&user.permissions?.canViewFinancials){
  const [drafts,returns,expenses,workbooks,invoice,content,caseSources]=await Promise.all([
   bounded("SELECT id,kind,updated_at FROM finance_input_drafts WHERE owner_user_id=$1 AND state='draft' ORDER BY updated_at DESC LIMIT 101",[id]),
   bounded("SELECT r.*,CASE WHEN r.source_kind='expense' THEN e.description ELSE COALESCE(w.payload->>'description',w.record_key) END AS title FROM finance_review_returns r LEFT JOIN expenses e ON r.source_kind='expense' AND e.id=r.source_id LEFT JOIN finance_workbook_records w ON r.source_kind=w.record_type AND w.id=r.source_id WHERE r.maker_id=$1 AND ((e.version=r.source_version AND e.archived_at IS NULL) OR (w.version=r.source_version AND w.archived_at IS NULL)) ORDER BY r.returned_at DESC LIMIT 101",[id]),
   bounded("SELECT id,description,status,expense_date FROM expenses WHERE recorded_by_user_id=$1 AND archived_at IS NULL AND status='draft' AND NOT EXISTS(SELECT 1 FROM finance_review_returns r WHERE r.source_kind='expense' AND r.source_id=expenses.id AND r.source_version=expenses.version) ORDER BY created_at LIMIT 101",[id]),
   bounded(`SELECT id,record_type,record_key,status,payload->>'description' AS title FROM finance_workbook_records WHERE (created_by_user_id=$1 OR payload->>'submittedByUserId'=$1) AND archived_at IS NULL AND ${workbookPendingSQL} AND NOT EXISTS(SELECT 1 FROM finance_review_returns r WHERE r.source_kind=finance_workbook_records.record_type AND r.source_id=finance_workbook_records.id AND r.source_version=finance_workbook_records.version) ORDER BY updated_at LIMIT 101`,[id]),
   query("SELECT count(*) FILTER(WHERE status='draft')::int AS draft,count(*) FILTER(WHERE status NOT IN ('draft','cancelled','voided','paid') AND balance_due>0 AND due_date<$1::date)::int AS overdue FROM invoices",[today]),
   bounded("SELECT r.record_id,c.name AS title,r.stage FROM cms_editorial_reviews r JOIN cms_projects c ON c.id=r.record_id WHERE r.kind='project' AND r.author_id=$1 AND r.stage IN ('draft','review','approved') ORDER BY c.name LIMIT 101",[id]),
   bounded("SELECT p.id,p.name FROM projects p WHERE p.status='completed' AND (p.metadata->>'teamLeadUserId'=$1 OR (p.metadata->'teamMemberUserIds') ? $1) AND NOT EXISTS(SELECT 1 FROM case_study_project_sources s WHERE s.project_id=p.id) ORDER BY p.updated_at DESC LIMIT 101",[id])
  ]);
  const draftLink=(kind:string)=>kind==='invoice'?'/admin/finance?tab=revenue':kind==='expense'?financeReviewLinks.expense:financeReviewLinks[kind.replace('workbook:','') as ReviewKind]||'/admin/finance';
  drafts.forEach(r=>add({id:'draft:'+r.id,title:'Resume '+String(r.kind).replace('workbook:','').replaceAll('-',' ')+' draft',detail:'Saved private input',source:'Finance',status:'draft',link:draftLink(r.kind)}));
  returns.forEach(r=>add({id:'returned:'+r.source_kind+':'+r.source_id,title:'Returned · '+(r.title||r.source_kind),detail:r.reason+' · '+(r.source_kind==='expense'?'Void and record a corrected expense.':'Save a corrected record version.'),source:'Finance',status:'returned',priority:'high',link:draftLink(r.source_kind)}));
  expenses.forEach(r=>add({id:'expense:'+r.id,title:r.description,detail:'Awaiting owner review',source:'Finance',status:'pending review',priority:'low',link:financeReviewLinks.expense}));
  workbooks.forEach(r=>add({id:'workbook:'+r.id,title:r.title||r.record_key,detail:'Awaiting owner review',source:'Finance',status:'pending review',priority:'low',link:draftLink(r.record_type)}));
  content.forEach(r=>add({id:'cms:'+r.record_id,title:r.title,detail:r.stage==='draft'?'Complete public content and request review':'Editorial workflow',source:'Website CMS',status:r.stage,link:'/admin/cms/projects'}));
  caseSources.forEach(r=>add({id:'case:'+r.id,title:'Prepare case study · '+r.name,detail:'Completed assigned project, no linked case study yet',source:'Website CMS',status:'not started',link:'/admin/cms/projects'}));
  const [approvedExpenses,approvedBooks,vendorReviews]=await Promise.all([
   query("SELECT id,description,approved_at FROM expenses WHERE recorded_by_user_id=$1 AND approved_at>=NOW()-INTERVAL '7 days' AND archived_at IS NULL ORDER BY approved_at DESC LIMIT 20",[id]),
   query("SELECT id,record_type,record_key,payload,status FROM finance_workbook_records WHERE (created_by_user_id=$1 OR payload->>'submittedByUserId'=$1) AND archived_at IS NULL AND payload->>'approvedByUserId' IS NOT NULL AND updated_at>=NOW()-INTERVAL '7 days' AND status IN ('posted','approved','active','verified','Done') ORDER BY updated_at DESC LIMIT 20",[id]),
   query("SELECT id,status,history FROM vendor_rate_agreements WHERE author_id=$1 AND updated_at>=NOW()-INTERVAL '7 days' ORDER BY updated_at DESC LIMIT 20",[id])
  ]);
  for(const r of approvedExpenses)outcomes.push({id:'approved-expense:'+r.id,title:r.description,detail:'Owner approved expense',status:'approved',link:financeReviewLinks.expense});
  for(const r of approvedBooks)outcomes.push({id:'approved-book:'+r.id,title:r.payload.description||r.record_key,detail:'Owner review recorded',status:r.status,link:draftLink(r.record_type)});
  for(const r of vendorReviews){const last=Array.isArray(r.history)?r.history.at(-1):null;if(r.status==='review')add({id:'vendor-review:'+r.id,title:'Vendor rate agreement',detail:'Awaiting owner review',source:'Vendors',status:'pending review',priority:'low',link:financeReviewLinks['vendor-agreement']});else if(last?.action==='return')add({id:'vendor-return:'+r.id,title:'Returned vendor agreement',detail:String(last.reason||'Correction required'),source:'Vendors',status:'returned',priority:'high',link:financeReviewLinks['vendor-agreement']});else if(r.status==='approved')outcomes.push({id:'vendor-approved:'+r.id,title:'Vendor rate agreement',detail:'Owner approved; signed evidence still required for activation',status:'approved',link:financeReviewLinks['vendor-agreement']});}
  metrics.push({label:'Draft invoices',value:invoice[0].draft,link:'/admin/finance?tab=revenue'},{label:'Overdue open invoices',value:invoice[0].overdue,link:'/admin/finance?tab=accounts-receivable'},{label:'My returned records',value:returns.length,detail:limited?'Loaded records only':'Current returned versions',link:'/admin/finance'});
 }
 actions.sort((a,b)=>ranks[a.priority]-ranks[b.priority]||(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title));
 return {role,asOf:new Date().toISOString(),actions:actions.slice(0,200),metrics,outcomes,limited:limited||actions.length>200};
}
