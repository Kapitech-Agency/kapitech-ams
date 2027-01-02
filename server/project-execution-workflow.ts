import crypto from 'node:crypto';
type Q={query:(sql:string,args?:any[])=>Promise<any>};
const validDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const day=(value:any)=>value instanceof Date?[value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-'):String(value||'').slice(0,10);
export const managedProject=(p:any)=>Boolean(p?.sourceContractId||Number(p?.executionPlanVersion)>0);
export const projectPlanKeys=['teamLead','teamLeadUserId','teamMembers','resourceAllocations','startDate','targetEndDate','milestones'] as const;
export const taskWorkflowManaged=(project:any,task:any)=>managedProject(project)||Number(task?.executionVersion)>0;
export const TASK_PRIORITY_VALUES=['low','medium','high','urgent'] as const;
export const validTaskPriority=(value:string)=>TASK_PRIORITY_VALUES.some(priority=>priority===value);
export const taskStatusNext:Record<string,string[]>={todo:['in_progress'],in_progress:['review','todo'],review:['done','in_progress'],done:[]};
export const taskProgress=(tasks:any[])=>tasks.length?Math.round(tasks.filter(t=>t.status==='done').length*100/tasks.length):0;
export async function resolveActiveIdentity(db:Q,value:unknown){
 const candidate=String(value||'').trim();
 if(!candidate)return null;
 const rows=(await db.query("SELECT id,name,username FROM users WHERE status='active' AND (id=$1 OR lower(trim(name))=lower($1) OR lower(trim(username))=lower($1)) ORDER BY (id=$1) DESC LIMIT 2 FOR SHARE",[candidate])).rows;
 if(!rows.length||(rows.length>1&&rows[0].id!==candidate))throw Error('PROJECT_ACTIVE_MEMBER_REQUIRED');return rows[0];
}
export async function validateProjectPlan(db:Q,project:any,tasks:any[],requireReady:boolean){
 const start=day(project.startDate),end=day(project.targetEndDate);
 if(start&&!validDay(start)||end&&!validDay(end)||start&&end&&end<start)throw Error('PROJECT_DATE_RANGE_INVALID');
 if(requireReady&&(!start||!end||!project.clientId||!String(project.notes||'').trim()))throw Error('PROJECT_PLAN_REQUIRED');
 const owner=await resolveActiveIdentity(db,project.teamLeadUserId||project.teamLead);
 if(requireReady&&!owner)throw Error('PROJECT_OWNER_REQUIRED');
 project.teamLeadUserId=owner?.id||null;project.teamLead=owner?.name||'';
 const members=new Map<string,string>();if(owner)members.set(owner.id,owner.name);
 if(Array.isArray(project.teamMembers))for(const member of project.teamMembers){const user=await resolveActiveIdentity(db,member);if(user)members.set(user.id,user.name);}
 if(project.resourceAllocations!==undefined&&(!Array.isArray(project.resourceAllocations)||project.resourceAllocations.length>500))throw Error('PROJECT_ALLOCATION_INVALID');
 const plans=Array.isArray(project.resourceAllocations)?project.resourceAllocations:[];
 const planned=new Map<string,Array<{start:string;end:string;percent:number}>>();
 for(const a of plans){
  const user=await resolveActiveIdentity(db,a.memberId);const percent=Number(a.allocationPercent);
  if(!user||!validDay(a.startDate)||!validDay(a.endDate)||a.endDate<a.startDate||start&&a.startDate<start||end&&a.endDate>end||!Number.isFinite(percent)||percent<1||percent>100)throw Error('PROJECT_ALLOCATION_INVALID');
  a.memberId=user.id;a.memberName=user.name;a.allocationPercent=percent;members.set(user.id,user.name);
  const rows=planned.get(user.id)||[];rows.push({start:a.startDate,end:a.endDate,percent});planned.set(user.id,rows);
 }
 for(const rows of planned.values())for(const at of rows.map(r=>r.start)){if(rows.filter(r=>r.start<=at&&r.end>=at).reduce((sum,r)=>sum+r.percent,0)>100)throw Error('PROJECT_ALLOCATION_OVER_100');}
 project.teamMemberUserIds=[...members.keys()];project.teamMembers=[...members.values()];
 const milestones=Array.isArray(project.milestones)?project.milestones:[];const ids=new Set<string>();
 for(const m of milestones){
  if(!String(m.id||'').trim()||ids.has(m.id)||!String(m.title||'').trim()||!validDay(m.dueDate)||start&&m.dueDate<start||end&&m.dueDate>end)throw Error('PROJECT_MILESTONE_INVALID');
  ids.add(m.id);
  const assigned=tasks.filter(t=>t.milestoneId===m.id);
  if(m.completed&&(!assigned.length||assigned.some(t=>t.status!=='done')))throw Error('PROJECT_MILESTONE_TASKS_INCOMPLETE');
 }
 if(requireReady&&!milestones.length)throw Error('PROJECT_MILESTONE_REQUIRED');
 for(const t of tasks){
  if(t.milestoneId&&!ids.has(t.milestoneId))throw Error('TASK_MILESTONE_INVALID');
  if(t.dueDate&&(start&&t.dueDate<start||end&&t.dueDate>end))throw Error('TASK_DATE_OUTSIDE_PROJECT');
  if(t.assigneeUserId&&!members.has(t.assigneeUserId))throw Error('TASK_ASSIGNEE_NOT_PROJECT_MEMBER');
 }
}
export function validateTaskGraph(project:any,tasks:any[],next:any,previous?:any){
 const id=String(next.id||''),deps=next.dependencyIds??[];
 if(!Array.isArray(deps)||deps.length>50||deps.some(v=>typeof v!=='string'||!v.trim())||new Set(deps).size!==deps.length||deps.includes(id))throw Error('TASK_DEPENDENCY_INVALID');
 const graph=new Map(tasks.filter(t=>t.id!==id).map(t=>[String(t.id),t]));graph.set(id,next);
 for(const dep of deps)if(!graph.has(dep))throw Error('TASK_DEPENDENCY_PROJECT_MISMATCH');
 const visited=new Set<string>(),visiting=new Set<string>();
 const visit=(key:string)=>{if(visiting.has(key))throw Error('TASK_DEPENDENCY_CYCLE');if(visited.has(key))return;visiting.add(key);const task=graph.get(key);for(const ref of task?.dependencyIds||[]){if(!graph.has(ref))throw Error('TASK_DEPENDENCY_PROJECT_MISMATCH');visit(ref);}visiting.delete(key);visited.add(key);};visit(id);
 if(previous&&previous.status!==next.status&&!(taskStatusNext[previous.status]||[]).includes(next.status))throw Error('TASK_STATUS_TRANSITION_INVALID');
 if(!previous&&next.status!=='todo')throw Error('TASK_CREATION_TODO_REQUIRED');
 if(next.status!=='todo'&&deps.some(dep=>graph.get(dep)?.status!=='done'))throw Error('TASK_DEPENDENCY_NOT_COMPLETE');
 if(project){
  const start=day(project.startDate),end=day(project.targetEndDate);
  if(!validDay(next.dueDate)||start&&next.dueDate<start||end&&next.dueDate>end)throw Error('TASK_DATE_OUTSIDE_PROJECT');
  if(next.milestoneId&&!project.milestones?.some((m:any)=>m.id===next.milestoneId))throw Error('TASK_MILESTONE_INVALID');
  if(next.milestoneId){const m=project.milestones.find((m:any)=>m.id===next.milestoneId);if(next.dueDate>m.dueDate)throw Error('TASK_DATE_AFTER_MILESTONE');}
  const members=new Set([project.teamLeadUserId,...(project.teamMemberUserIds||[]),...(project.resourceAllocations||[]).map((a:any)=>a.memberId)]);
  if(managedProject(project)&&(!next.assigneeUserId||!members.has(next.assigneeUserId)))throw Error('TASK_ASSIGNEE_NOT_PROJECT_MEMBER');
  if(managedProject(project)&&next.status!=='todo'&&!['in_progress','review'].includes(project.status))throw Error('PROJECT_NOT_IN_EXECUTION');
 }
}
export const makeTaskFingerprint=(task:any)=>crypto.createHash('sha256').update(JSON.stringify({projectId:task.projectId,title:task.title,description:task.description||'',assignee:task.assignee,priority:task.priority,status:task.status,dueDate:task.dueDate,estimatedHours:task.estimatedHours,actualHours:task.actualHours,tags:task.tags||[],subtasks:(task.subtasks||[]).map((s:any)=>({title:s.title,completed:Boolean(s.completed)})),dependencyIds:task.dependencyIds||[],milestoneId:task.milestoneId||''})).digest('hex');
export async function refreshProjectTaskProgress(db:Q,projectId:string){
 const row=(await db.query("SELECT status,metadata FROM projects WHERE id=$1 FOR UPDATE",[projectId])).rows[0];if(!row)return;
 if(managedProject(row.metadata)){
  const tasks=(await db.query("SELECT status,metadata FROM tasks WHERE project_id=$1",[projectId])).rows;
  const milestones=(row.metadata.milestones||[]).map((m:any)=>{const related=tasks.filter((t:any)=>t.metadata?.milestoneId===m.id);return {...m,completed:related.length>0&&related.every((t:any)=>t.status==='done')};});
  await db.query("UPDATE projects SET metadata=metadata||$2::jsonb,updated_at=GREATEST(NOW(),updated_at+interval '1 millisecond') WHERE id=$1",[projectId,JSON.stringify({progressPercent:taskProgress(tasks),milestones})]);
 }else await db.query("UPDATE projects SET updated_at=GREATEST(NOW(),updated_at+interval '1 millisecond') WHERE id=$1",[projectId]);
}
