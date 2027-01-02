import React,{useState} from 'react';
import {CalendarDays,FileText,Users,Timer,ShieldCheck,Briefcase,Plus,Download} from 'lucide-react';
import {useLocation} from 'react-router-dom';
import {AdminPageShell,AdminModuleHeader,AdminWorkspaceBreadcrumb,AdminSectionTabs,AdminModuleNotice,AdminMetricStrip,AdminPanel,AdminStatusBadge,AdminDataTableShell} from '../AdminModulePrimitives';
import {AdminFilterToolbar,AdminFilterField} from '../AdminFilterToolbar';
import {DashboardEmptyState} from '../DashboardEmptyState';
import {DashboardControl} from '../DashboardControls';
import {Drawer} from '../../ui/Drawer';
import Button from '../../ui/Button';
import {CustomSelect} from '../../ui/CustomSelect';
import CustomDatePicker from '../../ui/CustomDatePicker';
import {TEAM_PREVIEW_GROUPS,TEAM_PREVIEW_LABELS,teamPreviewUrl,getTeamPreviewWorksheet,type TeamPreviewKey,type TeamPreviewGroup} from '../../../lib/teamPreviewNavigation';
import {canAccessAmsRoute,getAmsRole} from '../../../lib/amsNavigationAccess';
import {getAdminSession} from '../../../lib/adminAuth';
import {PeopleOperationsContent,isConnectedPeopleWorksheet} from './PeopleOperationsContent';
import {TimesheetContent} from './TimesheetContent';
import {CapacityContent} from './CapacityContent';
import {VendorWorkflowContent} from './VendorWorkflowContent';

type Field={label:string;kind?:'text'|'date'|'month'|'number'|'select'|'textarea';options?:string[];full?:boolean;placeholder?:string};
type FormSection={title:string;description:string;fields:Field[]};
type PreviewSpec={
 description:string; metrics:string[]; register:string; columns:string[]; filters:{label:string;options:string[]}[];
 empty:string; detailTitle:string; detailDescription:string; workflow:string[];
 formTitle?:string; form?:FormSection[]; calendar?:boolean; report?:boolean;
};
const field=(label:string,kind:Field['kind']='text',options?:string[],full=false):Field=>({label,kind,options,full});
const select=(label:string,options:string[]=[],full=false)=>field(label,'select',options,full);
const note=(label:string)=>field(label,'textarea',undefined,true);
const section=(title:string,description:string,fields:Field[]):FormSection=>({title,description,fields});
const states=(label='Status',options=['Draft','In progress','Completed'])=>({label,options});
const PREVIEWS:Record<TeamPreviewKey,PreviewSpec>={
 'availability-workload':{
  description:'Review assignments, availability and approved absences.',
  metrics:['Available members','Planned hours','Approved absences','Scheduling conflicts'],
  register:'Availability & workload register',columns:['Team member','Department','Availability','Planned hours','Absence dates','Conflict','Action'],
  filters:[states('Availability',['Available','Unavailable','Partial']),states('Department',[])],
  empty:'Availability and approved leave sources are not connected. The calendar does not establish availability or confirm capacity.',
  detailTitle:'Planning guidance',detailDescription:'Availability remains separate from historical time and the 40-hour reference.',
  workflow:['Confirm recorded availability','Compare saved project allocations','Flag a conflict for explicit review'],calendar:true
 },
 'people-profiles':{
  description:'Manage employment details linked to the Team Directory.',
  metrics:['Employment profiles','Active employment','Upcoming contract expiry','Profiles requiring review'],
  register:'Employment profile register',columns:['Team member','Job title / department','Employment type','Start date','Status','Manager','Action'],
  filters:[states('Employment status',['Active','On leave','Ended']),states('Employment type',['Permanent','Contract','Intern']),states('Department',[])],
  empty:'Employment details are not connected. Existing team member identities will be linked here when the authorized source is available.',
  detailTitle:'Profile ownership',detailDescription:'Team Directory retains identity ownership. Employment details and private documents require authorized access.',
  workflow:['Select existing team member','Record employment details','Link approved supporting documents'],
  formTitle:'Employment profile',form:[section('Team identity','Link an existing member; do not create a second identity.',[select('Team member',[],true),field('Job title'),select('Department'),select('Reporting manager'),field('Employment start','date')]),section('Employment details','Record only approved employment context.',[select('Employment type',['Permanent','Contract','Intern']),select('Employment status',['Active','On leave','Ended']),field('Employment end','date'),field('Secure document reference'),note('Authorized notes')])]
 },
 'employee-onboarding':{
  description:'Coordinate onboarding, documents, access and first assignments.',
  metrics:['Onboarding cases','In progress','Blocked items','Completed checklists'],
  register:'Onboarding cases',columns:['Team member','Start date','Owner','Checklist progress','Due date','Status','Action'],
  filters:[states('Case status',['Draft','In progress','Blocked','Completed']),states('Owner',[])],
  empty:'No onboarding source is connected. Completed or pending checklist items cannot be inferred.',
  detailTitle:'Onboarding checklist design',detailDescription:'Suggested process sections are not saved checklists or confirmed actions.',
  workflow:['Identity and employment documentation','Role, equipment and access requests','Training and initial assignment'],
  formTitle:'Onboarding case',form:[section('Case information','Link the canonical employee and owner.',[select('Team member',[],true),select('Onboarding owner'),field('Start date','date'),field('Target completion','date'),select('Status',['Draft','In progress','Blocked','Completed'])]),section('Checklist context','Define the required onboarding steps after policy is configured.',[note('Required documents and equipment'),note('Training and first assignment')])]
 },
 'employee-offboarding':{
  description:'Manage handovers, asset return and access removal.',
  metrics:['Open offboarding cases','Upcoming last working dates','Handover exceptions','Completed cases'],
  register:'Offboarding cases',columns:['Team member','Last working date','Owner','Handover','Asset return','Status','Action'],
  filters:[states('Case status',['Draft','In progress','Blocked','Completed']),states('Owner',[])],
  empty:'Offboarding records are not connected. Access removal and handover completion cannot be asserted.',
  detailTitle:'Offboarding checklist design',detailDescription:'A UI checklist must never be treated as proof of external access revocation.',
  workflow:['Confirm last working date','Handover projects and equipment','Verify access-removal evidence'],
  formTitle:'Offboarding case',form:[section('Departure context','Record the employee and agreed handover schedule.',[select('Team member',[],true),select('Case owner'),field('Last working date','date'),field('Handover deadline','date'),select('Status',['Draft','In progress','Blocked','Completed'])]),section('Handover and evidence','Document requests and restricted evidence separately.',[note('Project reassignment and knowledge transfer'),note('Asset return and access removal evidence')])]
 },
 'employment-contracts':{
  description:'Track contract dates, status, renewals and restricted documents.',
  metrics:['Active contracts','Expiring contracts','Renewal review','Records requiring evidence'],
  register:'Employment contracts & status',columns:['Team member','Contract type','Start date','End date','Renewal status','Document reference','Action'],
  filters:[states('Contract status',['Draft','Active','Expiring','Ended']),states('Contract type',['Permanent','Fixed-term','Internship'])],
  empty:'Employment contracts are not connected. No expiry or renewal alerts are inferred.',
  detailTitle:'Contract controls',detailDescription:'Employment contracts and compensation remain private. Renewal history is not inferred.',
  workflow:['Link authorized employment profile','Record agreement dates','Review renewal and document evidence'],
  formTitle:'Employment contract',form:[section('Agreement information','Link existing employment identity and agreement metadata.',[select('Team member',[],true),select('Contract type',['Permanent','Fixed-term','Internship']),select('Contract status',['Draft','Active','Expiring','Ended']),field('Start date','date'),field('End date','date')]),section('Review evidence','Use a secure document reference rather than sensitive file contents.',[field('Document reference','text',undefined,true),select('Renewal review',['Not reviewed','Review required','Reviewed']),note('Restricted review notes')])]
 },
 'leave-absence':{
  description:'Review leave requests, absence dates and approval evidence.',
  metrics:['Leave requests','Awaiting review','Approved absences','Leave balances'],
  register:'Leave and absence register',columns:['Team member','Leave type','Start date','End date','Approver','Status','Action'],
  filters:[states('Request status',['Draft','Pending review','Approved','Rejected','Cancelled']),states('Leave type',[])],
  empty:'Leave policy and request data are not connected. Leave balances and availability are unavailable.',
  detailTitle:'Leave workflow design',detailDescription:'Entitlement, overlaps, approver permissions and capacity impact require backend policy.',
  workflow:['Submit request per policy','Review dates and entitlement','Apply authorized approval to availability'],calendar:true,
  formTitle:'Leave request',form:[section('Request information','Select member, leave type and requested dates.',[select('Team member',[],true),select('Leave type'),field('Start date','date'),field('End date','date'),select('Reviewer')]),section('Reason and context','Do not enter confidential medical information in an unconnected preview.',[note('Request notes'),field('Supporting document reference','text',undefined,true)])]
 },
 'training-development':{
  description:'Track learning objectives, attendance and training evidence.',
  metrics:['Scheduled training','In progress','Completed training','Certificates recorded'],
  register:'Training & development register',columns:['Team member','Training / objective','Provider','Dates','Completion','Certificate reference','Action'],
  filters:[states('Training status',['Planned','In progress','Completed','Cancelled']),states('Team member',[])],
  empty:'Training records are not connected. No attendance, completion or individual skill attainment is inferred.',
  detailTitle:'Training evidence',detailDescription:'A learning record documents completion, not automatic proficiency or compensation decisions.',
  workflow:['Define learning objective','Record attendance and completion','Link certificate or evidence'],
  formTitle:'Training record',form:[section('Training information','Record the member and learning objective.',[select('Team member',[],true),field('Training title'),field('Provider'),field('Start date','date'),field('End date','date'),select('Status',['Planned','In progress','Completed','Cancelled'])]),section('Outcome and evidence','Capture relevant skill tags and supporting reference.',[note('Learning objective and outcome'),field('Certificate reference'),field('Skill tags')])]
 },
 'performance-reviews':{
  description:'Manage review periods, goals and authorized feedback.',
  metrics:['Review cycle','Reviews due','Completed reviews','Action plans'],
  register:'Performance review register',columns:['Team member','Review period','Reviewer','Goals','Review status','Action plan','Action'],
  filters:[states('Review status',['Draft','In review','Completed']),states('Reviewer',[])],
  empty:'Performance review records are not connected. No assessment, score or private personnel history is inferred.',
  detailTitle:'Review privacy',detailDescription:'Review feedback must remain role-restricted. No automatic salary or disciplinary determination.',
  workflow:['Confirm period and reviewer','Review agreed goals and criteria','Document action plan and sign-off'],
  formTitle:'Performance review',form:[section('Review context','Identify the authorized employee and review cycle.',[select('Team member',[],true),select('Reviewer'),field('Review period','month'),select('Review status',['Draft','In review','Completed'])]),section('Review content','The final form will require role-filtered secure storage.',[note('Goals and criteria'),note('Authorized feedback'),note('Action plan')])]
 },
 'people-reports':{
  description:'Review authorized employment, contract, leave and training reports.',
  metrics:['Headcount','Contract expiry','Approved absence','Review completion'],
  register:'People operations report',columns:['Report area','Reporting period','Recorded total','Source status','Last updated','Action'],
  filters:[states('Report area',['Employment','Leave','Training','Reviews']),states('Department',[])],
  empty:'People Operations sources are not connected. No totals or historical reports can be calculated.',
  detailTitle:'Report source requirements',detailDescription:'All aggregates must come from canonical role-filtered employment and lifecycle records.',
  workflow:['Verify employment source','Apply authorized reporting scope','Reconcile source completeness before export'],report:true
 },
 'contracts-rates':{
  description:'Review vendor agreements, rates and renewal dates.',
  metrics:['Active agreements','Renewal review','Rates needing confirmation','Expiring agreements'],
  register:'Vendor contracts & rates',columns:['Vendor / freelancer','Agreement','Rate type','Rate / currency','Effective dates','Status','Action'],
  filters:[states('Contract status',['Draft','Active','Pending renewal','Ended']),states('Rate type',['Hourly','Daily','Fixed','Retainer'])],
  empty:'The contract register connection is pending. Vendor records remain in the canonical directory; finance obligations remain in Finance.',
  detailTitle:'Commercial terms',detailDescription:'Rates are agreement metadata, not supplier payments or invoice totals.',
  workflow:['Choose existing provider','Record approved agreement and rate','Review renewal or expiry'],
  formTitle:'Vendor agreement',form:[section('Agreement details','Link the canonical vendor and commercial agreement.',[select('Vendor / freelancer',[],true),field('Agreement title'),select('Engagement status',['Draft','Active','Pending renewal','Ended']),field('Start date','date'),field('End date','date')]),section('Agreed rates','Record a rate only from the signed agreement.',[select('Rate type',['Hourly','Daily','Fixed','Retainer']),field('Agreed rate','number'),select('Currency',['IDR','USD']),field('Agreement document reference'),note('Commercial notes')])]
 },
 'engagement-status':{
  description:'Review provider engagement status and linked delivery.',
  metrics:['Active engagements','Pending review','Upcoming end dates','Closed engagements'],
  register:'Vendor engagement register',columns:['Vendor / freelancer','Linked project','Engagement owner','Start date','End date','Status','Action'],
  filters:[states('Engagement status',['Draft','Active','Pending review','Closed']),states('Project',[])],
  empty:'Provider engagement lifecycle records are not connected. Vendor profile status is not treated as project engagement history.',
  detailTitle:'Engagement ownership',detailDescription:'Project work and provider identity link to existing canonical records; settlement remains Finance-owned.',
  workflow:['Link provider and project','Record engagement terms and owner','Confirm delivery closure and evidence'],
  formTitle:'Vendor engagement',form:[section('Engagement record','Select existing provider and project references.',[select('Vendor / freelancer',[],true),select('Linked project'),select('Engagement owner'),field('Start date','date'),field('End date','date'),select('Engagement status',['Draft','Active','Pending review','Closed'])]),section('Delivery context','Record approved scope and reference.',[note('Engagement scope'),field('Agreement reference','text',undefined,true)])]
 },
 'my-timesheet':{
  description:'Review personal weekly time and prepare for submission.',
  metrics:['Recorded hours','Billable hours','Non-billable hours','Submission status'],
  register:'My weekly timesheet',columns:['Date','Project / task','Activity','Duration','Billing type','Record status','Action'],
  filters:[states('Billing type',['Billable','Non-billable','Unclassified']),states('Project',[])],
  empty:'Personal identity-scoped timesheet data and submission lifecycle are not connected. Canonical Time Logs remain available separately.',
  detailTitle:'Personal timesheet workflow',detailDescription:'A timesheet must use the signed-in person’s authorized entries. No submissions or approvals are simulated.',
  workflow:['Review your recorded entries','Resolve missing duration or classification','Submit for review when policy is connected'],
  formTitle:'Timesheet review',form:[section('Timesheet period','Select a period for the future personal submission workflow.',[field('Period start','date'),field('Period end','date'),note('Submission notes')])]
 },
 'timesheet-control':{
  description:'Review timesheets, exceptions, approvals and period locks.',
  metrics:['Submitted timesheets','Awaiting review','Correction requests','Locked periods'],
  register:'Timesheet control register',columns:['Team member','Reporting period','Recorded hours','Reviewer','Review status','Period lock','Action'],
  filters:[states('Review status',['Submitted','In review','Approved','Returned']),states('Period lock',['Open','Locked'])],
  empty:'Timesheet review and period locks are not connected. No time is approved, locked, or corrected in this preview.',
  detailTitle:'Timesheet approval controls',detailDescription:'Submission, reviewer authorization, correction and locking must be server-enforced.',
  workflow:['Inspect submitted entries','Record reviewer decision and exceptions','Apply verified period lock or return for correction'],
  formTitle:'Timesheet review',form:[section('Review context','Submission identity and authorized reviewer will come from connected records.',[select('Submitted timesheet',[],true),select('Reviewer'),select('Review action',['Request correction','Approve']),note('Review notes')])]
 }
};
const metricIcons=[Users,CalendarDays,FileText,ShieldCheck];
const iconFor=(group:TeamPreviewGroup)=>group==='time'?Timer:group==='vendors'?Briefcase:Users;
const commonTabs={
 team:[{key:'team-directory',label:'Team Directory',to:'/admin/team'},{key:'roles-departments',label:'Roles & Departments',to:'/admin/team?view=roles-departments'},{key:'capacity-allocation',label:'Capacity Allocation',to:'/admin/team?view=capacity-allocation'}],
 vendors:[{key:'directory',label:'Directory',to:'/admin/vendors'},{key:'skills-service-matrix',label:'Skills & Service Matrix',to:'/admin/vendors?view=skill-matrix'}],
 time:[{key:'time-logs',label:'Time Logs',to:'/admin/time-logs?timeView=time-logs'},{key:'billable-time',label:'Billable / Non-billable',to:'/admin/time-logs?timeView=billable-time'},{key:'time-by-project',label:'Time by Project',to:'/admin/time-logs?timeView=time-by-project'}],
 'people-ops':[]
};
const todayMonth=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
const todayDate=()=>{const d=new Date();return todayMonth()+'-'+String(d.getDate()).padStart(2,'0');};
const getWeekDays=(value:string)=>{
 const d=new Date((value||todayDate())+'T00:00:00');
 if(Number.isNaN(d.getTime()))return [];
 d.setDate(d.getDate()-(d.getDay()+6)%7);
 return Array.from({length:7},(_,i)=>{const day=new Date(d);day.setDate(day.getDate()+i);return day;});
};
const CalendarPreview:React.FC<{month:string}> = ({month})=>{
 const dt=new Date(month+'-01T00:00:00');
 const year=Number.isNaN(dt.getTime())?new Date().getFullYear():dt.getFullYear(),m=Number.isNaN(dt.getTime())?new Date().getMonth():dt.getMonth();
 const leading=(new Date(year,m,1).getDay()+6)%7,days=new Date(year,m+1,0).getDate();
 const cells=Array.from({length:Math.ceil((leading+days)/7)*7},(_,i)=>i-leading+1);
 return <AdminPanel className="ams-operational-panel ams-overview-panel" title="Calendar" description={new Intl.DateTimeFormat('en',{month:'long',year:'numeric'}).format(new Date(year,m,1))+' · Preview date layout'} actions={<AdminStatusBadge tone="warning">Source not connected</AdminStatusBadge>} bodyClassName="p-4">
  <div className="ams-team-preview-calendar" aria-label="Calendar design; availability data unavailable">
   {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><div key={day} className="ams-team-preview-calendar-heading">{day}</div>)}
   {cells.map((day,index)=><div className="ams-team-preview-calendar-cell" key={index}>{day>0&&day<=days?<span>{day}</span>:<span aria-hidden="true"> </span>}</div>)}
  </div>
  <p className="mt-3 text-xs text-muted">Blank dates do not mean employees are available. No live availability or leave data is connected.</p>
 </AdminPanel>;
};
const PreviewDrawer:React.FC<{spec:PreviewSpec;onClose:()=>void;open:boolean}>=({spec,onClose,open})=>{
 const [values,setValues]=useState<Record<string,string>>({});
 const update=(name:string,value:string)=>setValues(current=>({...current,[name]:value}));
 const close=()=>{setValues({});onClose();};
 return <Drawer open={open} onClose={close} slug="team-preview-editor" size="2xl" title={spec.formTitle||'Record design'} description="Frontend form preview. Inputs are temporary and cannot be saved." footer={<><Button type="button" variant="secondary" onClick={close}>Close preview</Button><Button type="button" disabled>Save record</Button></>}>
  <form className="ams-billing-editor ams-finance-spend-editor ams-drawer-sections" onSubmit={event=>event.preventDefault()}>
   <AdminModuleNotice tone="info">Design preview only. No data is sent or persisted. Do not enter real personal or confidential information.</AdminModuleNotice>
   {spec.form?.map((part,index)=><section key={part.title} className={'ams-drawer-form-section'+(index?' border-t border-line':'')} data-ams-drawer-layout="sections" aria-label={part.title}>
    <div><h3 className="text-sm font-semibold text-fg">{part.title}</h3><p className="mt-1 text-xs text-muted">{part.description}</p></div>
    <div className="ams-drawer-field-grid">{part.fields.map((f,i)=>{
     const id='preview-'+index+'-'+i,v=values[id]||'';
     return <label key={id} className={'ams-accounting-field text-xs font-medium text-muted'+(f.full?' ams-accounting-field-full':'')}><span>{f.label}</span>
      {f.kind==='select'?<CustomSelect stable withinDrawer aria-label={f.label} className="w-full" triggerClassName="h-10 min-h-10" value={v} onChange={value=>update(id,value)} placeholder={f.options?.length?'Select '+f.label.toLowerCase():'Source not connected'} options={(f.options||[]).map(label=>({value:label,label}))} disabled={!f.options?.length}/>:
       f.kind==='date'||f.kind==='month'?<CustomDatePicker stableDrawer type={f.kind} aria-label={f.label} value={v} onChange={value=>update(id,value)} className="w-full" triggerClassName="h-10 min-h-10"/>:
       f.kind==='textarea'?<textarea aria-label={f.label} value={v} onChange={event=>update(id,event.target.value)} rows={3} placeholder="Optional preview text" className="w-full min-h-[88px] rounded-control border border-line bg-bg p-3 text-sm"/>:
       <input aria-label={f.label} type={f.kind==='number'?'number':'text'} value={v} onChange={event=>update(id,event.target.value)} placeholder={f.placeholder||'Enter '+f.label.toLowerCase()} className="w-full h-10 min-h-10 rounded-control border border-line bg-bg px-3 text-sm"/>}
     </label>;
    })}</div>
   </section>)}
  </form>
 </Drawer>;
};
export function TeamPreviewWorkspace(){
 const location=useLocation();
 const selected=getTeamPreviewWorksheet(location.pathname,location.search);
 const [search,setSearch]=useState('');
 const [filterValues,setFilterValues]=useState<Record<string,string>>({});
 const [month,setMonth]=useState(todayMonth);
 const [weekDate,setWeekDate]=useState(todayDate);
 const [formOpen,setFormOpen]=useState(false);
 React.useEffect(()=>{setSearch('');setFilterValues({});setMonth(todayMonth());setWeekDate(todayDate());setFormOpen(false);},[selected?.key]);
 if(!selected)return null;
 const {key,group}=selected,spec=PREVIEWS[key],definition=TEAM_PREVIEW_GROUPS[group],title=TEAM_PREVIEW_LABELS[key],Icon=iconFor(group);
 const peopleConnected=isConnectedPeopleWorksheet(key);
 const capacityConnected=key==='availability-workload';
 const vendorConnected=key==='contracts-rates'||key==='engagement-status';
 const timesheetConnected=key==='my-timesheet'||key==='timesheet-control';
 const weekly=key==='my-timesheet'||key==='timesheet-control';
 const weekDays=getWeekDays(weekDate);
 const weekRange=weekDays.length?new Intl.DateTimeFormat('en',{day:'numeric',month:'short',year:'numeric'}).format(weekDays[0])+' – '+new Intl.DateTimeFormat('en',{day:'numeric',month:'short',year:'numeric'}).format(weekDays[6]):'Select week';
 const role=getAmsRole(getAdminSession()?.user);
 const person=getAdminSession()?.user;
 const isPeopleMaster=person?.stakeholderType==='Master'||person?.id==='usr_root_admin'||person?.businessRole==='Chief People Officer'&&person?.accessLevel==='Executive';
 const previewTabs=definition.keys.map(key=>({key,label:TEAM_PREVIEW_LABELS[key],to:teamPreviewUrl(key)}));
 const orderedTabs=group==='time'?[commonTabs.time[0],...previewTabs,...commonTabs.time.slice(1)]:[...commonTabs[group],...previewTabs];
 const items=orderedTabs.filter(item=>{const url=new URL(item.to,'https://ams.kapitech.local');return canAccessAmsRoute(role,url.pathname,url.search);});
 return <AdminPageShell featureSlug={'team-preview-'+key} className="ams-v2-team-workspace">
  <AdminModuleHeader className="mb-0" eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Team & Resources',definition.label,title]}/>} title={title} description={spec.description}
   actions={<>{timesheetConnected||capacityConnected||vendorConnected?null:spec.formTitle&&(!peopleConnected||isPeopleMaster)?<DashboardControl variant="primary" icon={<Plus size={14}/>} onClick={()=>setFormOpen(true)}>{peopleConnected?'New record':'Preview form'}</DashboardControl>:!peopleConnected?<DashboardControl variant="action" icon={<Download size={14}/>} disabled>Export</DashboardControl>:null}</>}/>
  <AdminSectionTabs ariaLabel={group==='time'?'Recorded time reports':definition.label+' worksheets'} activeKey={key} items={items} overflow={group==='people-ops'?'scroll':'wrap'} className="ams-operational-tabs w-full"/>
  {vendorConnected?<VendorWorkflowContent key={key} commercial={key==='contracts-rates'}/>:capacityConnected?<CapacityContent canSchedule={isPeopleMaster}/>:timesheetConnected?<TimesheetContent key={key} reviewer={key==='timesheet-control'}/>:peopleConnected?<PeopleOperationsContent key={key} worksheet={key} register={spec.register} formOpen={formOpen} onClose={()=>setFormOpen(false)} onNew={()=>setFormOpen(true)}/>:<div className="ams-team-body">
   <AdminModuleNotice tone="warning"><strong>Frontend design preview.</strong> Data sources and workflow actions are not connected yet. This page does not create or modify records.</AdminModuleNotice>
   <AdminMetricStrip className="gap-4" metrics={spec.metrics.map((label,i)=>{const MetricIcon=metricIcons[i%metricIcons.length];return{id:key+'-metric-'+i,label,value:'—',context:'Source not connected',icon:<MetricIcon size={15}/>};})}/>
   {spec.calendar&&<CalendarPreview month={month}/>}
   <AdminFilterToolbar slug={'team-preview-'+key+'-filters'} searchValue={search} onSearchChange={setSearch} searchLabel={'Search '+title} searchPlaceholder={'Search '+title.toLowerCase()+'…'} activeFilterCount={Object.values(filterValues).filter(v=>v!=='all').length} onReset={()=>{setSearch('');setFilterValues({});setMonth(todayMonth());setWeekDate(todayDate());}} compactFields
    actions={<CustomDatePicker stable matchAnchorWidth type={weekly?"date":"month"} required value={weekly?weekDate:month} onChange={weekly?setWeekDate:setMonth} aria-label={weekly?"Preview reporting week":"Preview reporting month"} className="w-[var(--ams-v2-calendar-width,22rem)] max-w-full" triggerClassName="h-9 min-h-9 ams-stable-period-trigger"/>}>
    {spec.filters.map(f=><AdminFilterField key={f.label} label={f.label}><CustomSelect stable aria-label={f.label} value={filterValues[f.label]||'all'} onChange={value=>setFilterValues(prev=>({...prev,[f.label]:value}))} options={[{value:'all',label:'All '+f.label.toLowerCase()},...f.options.map(label=>({label,value:label}))]} disabled={!f.options.length}/></AdminFilterField>)}
   </AdminFilterToolbar>
   <AdminPanel className="ams-operational-panel ams-overview-panel" title={spec.register} description={weekly?weekRange+' · Register layout preview':'Register layout · schema preview'} actions={<AdminStatusBadge tone="warning">Not connected</AdminStatusBadge>} bodyClassName="p-0">
    <AdminDataTableShell embedded><div className="overflow-x-auto" tabIndex={0} role="region" aria-label={spec.register+' table layout'}>
     <table className="ams-teams-table w-full min-w-[760px]"><thead><tr>{spec.columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead></table>
    </div><DashboardEmptyState inset icon={<Icon size={17}/>} title="Data source not connected" description={spec.empty} action={spec.formTitle?<DashboardControl variant="action" icon={<FileText size={14}/>} onClick={()=>setFormOpen(true)}>Preview form</DashboardControl>:undefined}/></AdminDataTableShell>
   </AdminPanel>
   <AdminPanel className="ams-operational-panel ams-overview-panel" title={spec.detailTitle} description={spec.detailDescription} bodyClassName="p-4">
    <div className="ams-team-preview-steps">{spec.workflow.map((step,i)=><div key={step} className="ams-team-preview-step"><span className="text-xs font-semibold text-muted">{String(i+1).padStart(2,'0')}</span><span className="text-sm font-medium text-fg">{step}</span><AdminStatusBadge tone="neutral">Planned workflow</AdminStatusBadge></div>)}</div>
   </AdminPanel>
  </div>}
  {!peopleConnected&&!timesheetConnected&&!vendorConnected&&spec.formTitle&&<PreviewDrawer key={key} spec={spec} open={formOpen} onClose={()=>setFormOpen(false)}/>}
 </AdminPageShell>;
}
