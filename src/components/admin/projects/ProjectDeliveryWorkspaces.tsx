import {InfoDisclosureSummary} from '../../ui/InfoDisclosureSummary';
import {ProjectDeliveryReview} from './ProjectDeliveryReview';
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, Eye, FolderKanban, Pencil, RefreshCw } from 'lucide-react';
import {getWorkspaceDateOnly} from '../../../lib/projectDeadlineFilters';
import { carryProjectWorkspaceContext } from '../../../lib/projectsWorkspaceNavigation';
import type { AgencyProject, ProjectTask } from '../../../lib/projectStore';
import { deliveryHref, deliveryParams, deliveryWorksheets, hasTaskFlag, projectDeliverySignals, projectScheduleRows, resolveDeliveryProject, resolveDeliveryWorksheet, taskDeliveryState, validDeliveryDate, projectServiceGuidance, type DeliveryRow, type DeliveryWorkspace } from '../../../lib/projectDeliveryPresentation';
import { AdminDataTableShell, AdminPanel, AdminSectionTabs, AdminStatusBadge, AdminTablePagination } from '../AdminModulePrimitives';
import { AdminFilterField, AdminFilterToolbar } from '../AdminFilterToolbar';
import { DashboardControl } from '../DashboardControls';
import { DashboardEmptyState } from '../DashboardEmptyState';
import { CustomSelect } from '../../ui/CustomSelect';
import { Drawer } from '../../ui/Drawer';
import { ProfileIdentity } from '../ProfileIdentity';
import {resolveAssignedProjectTeam} from './ProjectRegistryRecords';
import type {AssignedIdentity} from '../AvatarGroup';
import './ProjectDeliveryWorkspaces.css';

type Props = {
  workspace: DeliveryWorkspace;
  projects: AgencyProject[];
  directory?: AssignedIdentity[];
  loading: boolean;
  available: boolean;
  onRefresh: () => void;
  onOpen: (project: AgencyProject) => void;
  onEdit?: (project: AgencyProject) => void;
  canAccess: (href: string) => boolean;
  recordedCost: (id: string) => number | null;
  formatMoney: (value: number) => string;
  formatDate: (value: string) => string;
};
const panelClass = 'ams-operational-panel ams-overview-panel ams-delivery-panel';
const projectState = (project:AgencyProject) => ({planning:'Planning',in_progress:'In progress',review:'Review',completed:'Completed',on_hold:'On hold'})[project.status];
const taskState = taskDeliveryState;
const dateLabel = (date:string,format:(date:string)=>string) => !date ? 'Not set' : validDeliveryDate(date) ? format(date) : 'Review date: '+date;
// Keep raw references for filter identity; show names only from the authorized directory.
export const deliveryAssigneeLabel = (task:Pick<ProjectTask,'assigneeUserId'|'assignedTo'>,directory:AssignedIdentity[]=[]) => {
  const explicit=task.assigneeUserId?.trim();
  if(explicit) return directory.find(person=>person.id===explicit)?.name||'Assignee identity unavailable';
  const reference=task.assignedTo?.trim();
  return reference?directory.find(person=>person.id===reference)?.name||reference:'Unassigned';
};


export const DeliveryRegister: React.FC<{rows:DeliveryRow[];formatDate:(value:string)=>string;onInspect:(row:DeliveryRow)=>void;caption:string;ownerLabel?:(row:DeliveryRow)=>string}> = ({rows,formatDate,onInspect,caption,ownerLabel=row=>row.owner||'Unassigned'}) => <AdminDataTableShell embedded>
  <div className="ams-delivery-table-scroll custom-scrollbar" role="region" aria-label={caption} tabIndex={0}>
    <table className="ams-data-table"><caption className="sr-only">{caption}</caption><thead><tr><th scope="col">Record & context</th><th scope="col">Owner / assignee</th><th scope="col">Recorded date</th><th scope="col" className="ams-delivery-state-cell">State</th><th scope="col" className="ams-delivery-action-cell">Action</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.title}</strong><span>{row.kind}</span>{row.detail && <small>{row.detail}</small>}</td><td>{ownerLabel(row)}</td><td>{dateLabel(row.date,formatDate)}</td><td className="ams-delivery-state-cell"><AdminStatusBadge className="ams-delivery-state-badge" tone={/overdue|blocked|hold|review/i.test(row.kind+' '+row.state)?'warning':/done|completed/i.test(row.state)?'success':'neutral'}>{row.state}</AdminStatusBadge></td><td className="ams-delivery-action-cell"><DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<Eye size={14}/>} onClick={()=>onInspect(row)} ariaLabel={'Inspect '+row.kind+': '+row.title}>Inspect</DashboardControl></td></tr>)}</tbody>
    </table>
  </div>
  <div className="ams-delivery-register-cards" role="list" aria-label={caption}>{rows.map(row=><article key={row.id} role="listitem" className="ams-delivery-record ams-overview-panel"><strong>{row.title}</strong><span>{row.kind}</span>{row.detail && <p>{row.detail}</p>}<dl><div><dt>Owner / assignee</dt><dd>{ownerLabel(row)}</dd></div><div><dt>Recorded date</dt><dd>{dateLabel(row.date,formatDate)}</dd></div><div><dt>State</dt><dd>{row.state}</dd></div></dl><DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<Eye size={14}/>} onClick={()=>onInspect(row)} ariaLabel={'Inspect '+row.kind+': '+row.title}>Inspect</DashboardControl></article>)}</div>
</AdminDataTableShell>;

const References:React.FC<{project:AgencyProject}> = ({project}) => {
  const items=[['Design reference',project.figmaUrl],['Repository',project.repositoryUrl],['Live / staging',project.liveStagingUrl]].filter(([,url])=>Boolean(url));
  return items.length ? <div className="ams-delivery-references">{items.map(([label,url])=>{
    let safe=false;try{safe=['http:','https:'].includes(new URL(url!).protocol);}catch{}
    return <div key={label}><strong>{label}</strong>{safe ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" to={url!}>Open reference</DashboardControl>:<span>Reference URL needs review</span>}</div>;
  })}</div> : <DashboardEmptyState eyebrow="Project references" title="No reference links recorded" description="Design, repository and live/staging references appear here when recorded in the project."/>;
};

export const ProjectDeliveryWorkspaces:React.FC<Props> = p => {
  const [params,setParams]=useSearchParams();
  const keys=deliveryParams[p.workspace];
  const requested=params.get(keys.view);
  const worksheet=resolveDeliveryWorksheet(p.workspace,requested);
  const worksheetLabel=deliveryWorksheets[p.workspace].find(item=>item.key===worksheet)?.label||'Project delivery';
  const nextStep: Record<string,string> = {
    brief:'record the client brief, scope and delivery expectations',
    milestones:'track delivery milestones and their due dates',
    timeline:'review recorded milestones and task deadlines',
    production:'coordinate creative and development production tasks',
    assets:'organize project reference links and assets',
    publishing:'review delivery schedules and publication source availability',
    performance:'review campaign reporting source availability',
    allocations:'review project team assignments and allocations',
    ownership:'coordinate task ownership and delivery accountability',
    capacity:'review available allocation and capacity information',
    delivery:'inspect delivery signals and flagged work',
    changes:'review project changes and risk source availability',
    budget:'inspect recorded project costs and budget context',
    handover:'review deliverables and closure context',
  };
  const requestedProject=params.get(keys.project)||params.get('projectContext')||'';
  const project=resolveDeliveryProject(p.projects,requestedProject);
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState('all');
  const [owner,setOwner]=useState('all');
  const [recordState,setRecordState]=useState('all');
  const [sort,setSort]=useState('date');
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(10);
  const [task,setTask]=useState<ProjectTask|null>(null);
  const [record,setRecord]=useState<DeliveryRow|null>(null);
  useEffect(()=>{setQuery('');setKind('all');setOwner('all');setRecordState('all');setPage(1);setTask(null);setRecord(null);},[project?.id,p.workspace,worksheet]);
  useEffect(()=>{setPage(1);},[query,kind,owner,recordState,sort,pageSize]);
  useEffect(()=>{setTask(current=>current?project?.tasks.find(item=>item.id===current.id)||null:null);setRecord(null);},[project]);
  useEffect(()=>{
    if(requested && requested!==worksheet){const next=new URLSearchParams(params);next.set(keys.view,worksheet);setParams(next,{replace:true});}
  },[requested,worksheet,keys.view,params,setParams]);
  useEffect(()=>{
    if(!p.available||p.loading||!project||params.get('projectContext')===project.id && params.get(keys.project)===project.id)return;
    const next=new URLSearchParams(params); next.set(keys.project,project.id); next.set('projectContext',project.id); setParams(next,{replace:true});
  },[p.available,p.loading,project?.id,keys.project,params,setParams]);
  const reset=()=>{setQuery('');setKind('all');setOwner('all');setRecordState('all');setSort('date');setPage(1);};
  const action=(label:string,href:string)=>p.canAccess(href)?<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" to={carryProjectWorkspaceContext('/admin/projects',params.toString(),href)}>{label}</DashboardControl>:null;
  const today=getWorkspaceDateOnly();
  const tasks=project?.tasks||[];
  const assigned=project?resolveAssignedProjectTeam(project,p.directory):{people:[],ids:[],unresolved:0};
  const ownerName=project?(p.directory?.find(person=>person.id===project.teamLeadUserId)?.name||project.teamLead||(project.teamLeadUserId?"Owner identity unavailable":"Unassigned")):"Unassigned";
  const clientName=project?(project.clientCompany||project.clientName||(project.clientId?"Linked client · name unavailable":"Not linked")):"No project selected";
  const rows:DeliveryRow[] = !project ? [] : p.workspace==='planning-delivery' && worksheet==='milestones'
    ? project.milestones.map(item=>({id:item.id,title:item.title,kind:'Milestone',owner:'Not recorded per milestone',date:item.dueDate,state:item.completed?'Completed':validDeliveryDate(item.dueDate)&&item.dueDate<today?'Overdue':'Open'}))
    : p.workspace==='planning-delivery' && worksheet==='timeline' ? projectScheduleRows(project)
    : p.workspace==='controls' && worksheet==='delivery' ? projectDeliverySignals(project,today)
    : tasks.map(task=>({id:task.id,title:task.title,kind:hasTaskFlag(task)?'Blocked / waiting':'Task',owner:task.assignedTo,date:task.dueDate,state:taskState(task),task}));
  const rowOwnerLabel=(row:DeliveryRow)=>row.task?deliveryAssigneeLabel(row.task,p.directory):row.id.startsWith('project-')?ownerName:row.owner||'Unassigned';
  const ownerLabels=new Map(rows.filter(row=>row.owner).map(row=>[row.owner,rowOwnerLabel(row)]));
  const filtered=rows.filter(row=>(kind==='all'||row.kind===kind)&&(recordState==='all'||row.state===recordState)&&(owner==='all'||(owner==='__unassigned__'?!row.owner.trim():'owner:'+row.owner===owner))&&[row.title,rowOwnerLabel(row),row.kind,row.state,row.task?.description].join(' ').toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):(validDeliveryDate(a.date)?a.date:'9999-99-99').localeCompare(validDeliveryDate(b.date)?b.date:'9999-99-99')||a.title.localeCompare(b.title));
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const safePage=Math.min(page,pageCount);
  const inspect=(row:DeliveryRow)=>row.task?setTask(row.task):setRecord(row);
  const register=(title:string,description:string,emptyTitle:string)=> <AdminPanel className={panelClass} title={title} description={description} headerDivider={false} bodyClassName="p-0">
    <AdminFilterToolbar slug="project-delivery-filters" compactFields searchValue={query} onSearchChange={setQuery} searchLabel={'Search '+title.toLowerCase()} searchPlaceholder="Search title, owner or state..." activeFilterCount={[kind,owner,recordState].filter(value=>value!=='all').length} onReset={reset} resetDisabled={!query&&kind==='all'&&owner==='all'&&recordState==='all'&&sort==='date'}>
      <AdminFilterField label="Record type"><CustomSelect stable fitMenuWidth aria-label="Filter delivery records by type" value={kind} onChange={setKind} options={[{value:'all',label:'All record types'},...[...new Set(rows.map(row=>row.kind))].map(value=>({value,label:value}))]}/></AdminFilterField>
      <AdminFilterField label="Owner / assignee"><CustomSelect stable fitMenuWidth aria-label="Filter delivery records by owner" value={owner} onChange={setOwner} options={[{value:'all',label:'All owners / assignees'},{value:'__unassigned__',label:'Unassigned'},...[...ownerLabels].map(([value,label])=>({value:'owner:'+value,label}))]}/></AdminFilterField>
      <AdminFilterField label="Recorded state"><CustomSelect stable fitMenuWidth aria-label="Filter delivery records by state" value={recordState} onChange={setRecordState} options={[{value:'all',label:'All states'},...[...new Set(rows.map(row=>row.state))].map(value=>({value,label:value}))]}/></AdminFilterField>
      <AdminFilterField label="Sort order"><CustomSelect stable fitMenuWidth aria-label="Sort delivery records" value={sort} onChange={setSort} options={[{value:'date',label:'Recorded date · earliest first'},{value:'title',label:'Title · A–Z'}]}/></AdminFilterField>
    </AdminFilterToolbar>
    <p className="ams-delivery-result" role="status">{filtered.length} of {rows.length} records in this project</p>
    {filtered.length ? <DeliveryRegister rows={filtered.slice((safePage-1)*pageSize,safePage*pageSize)} formatDate={p.formatDate} onInspect={inspect} caption={title} ownerLabel={rowOwnerLabel}/> : <div className="ams-delivery-pad"><DashboardEmptyState eyebrow={title} title={query||[kind,owner,recordState].some(value=>value!=='all')?'No records match these filters':emptyTitle} description={query||[kind,owner,recordState].some(value=>value!=='all')?'Adjust the search or clear filters to inspect the recorded work.':'Records will appear here when available in this project.'} action={query||[kind,owner,recordState].some(value=>value!=='all')?<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={reset}>Reset filters</DashboardControl>:undefined}/></div>}
    {rows.length>0 && <AdminTablePagination total={filtered.length} page={safePage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="records" stablePageSizeMenu fitPageSizeMenuWidth/>}
  </AdminPanel>;
  const boundary=(eyebrow:string,title:string,description:string,children?:React.ReactNode,status='Source not connected')=> <AdminPanel className={panelClass} title={eyebrow} headerDivider={false}><div className="ams-delivery-pad"><DashboardEmptyState eyebrow={status} title={title} description={description} icon={status==='Project records loaded'?<FolderKanban size={17}/>:<CalendarDays size={17}/>} action={children?<div className="ams-delivery-actions">{children}</div>:undefined}/></div></AdminPanel>;
  const projectLink=(workspace:DeliveryWorkspace,view:string)=>project?deliveryHref(params,workspace,view,project.id):'';
  const executionHref=project?carryProjectWorkspaceContext('/admin/projects',params.toString(),'/admin/projects?projects=sprint&project='+encodeURIComponent(project.id)+'&projectContext='+encodeURIComponent(project.id)):'';
  const costs=project?p.recordedCost(project.id):null;
  const guidance=project?projectServiceGuidance(project.serviceCategory):null;

  return <div className="ams-delivery-workspace" data-ams-feature-slug={'projects-'+p.workspace+'-workspace'}>
    {(p.projects.length>0) && <section className="ams-delivery-scope ams-v2-delivery-context" aria-label="Project context">
      <div><span className="ams-delivery-eyebrow">Project context</span><strong>{project?.name || (!p.available ? p.loading ? 'Loading project records…' : 'Project source unavailable' : requestedProject?'Selected project unavailable':p.projects.length?'Choose a project':'No project records')}</strong><span>{project ? clientName : (p.available ? 'No client context selected' : p.loading ? 'Retrieving project context from AMS' : 'Project source unavailable')}</span></div>
      <div className="ams-delivery-project-picker"><label>Project</label><CustomSelect stable aria-label="Select project for delivery workspace" value={project?.id||''} disabled={p.loading||!p.available||!p.projects.length} onChange={value=>{const next=new URLSearchParams(params);if(value){next.set(keys.project,value);next.set('projectContext',value);}else{next.delete(keys.project);next.delete('projectContext');}setParams(next);}} options={[...(!project?[{value:'',label:'Choose a project...'}]:[]),...p.projects.map(item=>({value:item.id,label:item.name}))]}/></div>
      {project && p.available && <div className="ams-delivery-actions ams-overview-panel">{project.clientId && action('Open linked client','/admin/clients/all-clients?client='+encodeURIComponent(project.clientId))}{validDeliveryDate(project.startDate)&&validDeliveryDate(project.targetEndDate)&&project.targetEndDate<project.startDate&&<AdminStatusBadge tone="warning">Review schedule dates</AdminStatusBadge>}<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<Eye size={14}/>} disabled={p.loading} onClick={()=>p.onOpen(project)}>Project details</DashboardControl>{p.onEdit && !(Boolean(project.executionPlanVersion||project.sourceContractId)&&['review','completed'].includes(project.status)) && <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<Pencil size={14}/>} disabled={p.loading} onClick={()=>p.onEdit?.(project)}>Edit project</DashboardControl>}</div>}
    </section>}
    <AdminSectionTabs ariaLabel="Project workspace worksheets" className="ams-operational-tabs" activeKey={worksheet} items={deliveryWorksheets[p.workspace].map(item=>({key:item.key,label:item.label,to:deliveryHref(params,p.workspace,item.key)}))}/>
    {p.loading&&!p.available ? <AdminPanel className={panelClass} title={worksheetLabel} headerDivider={false}><div className="ams-delivery-pad" aria-busy="true" aria-label="Loading delivery records"><DashboardEmptyState eyebrow="Project source" title="Loading project records" description="Checking the project records available to you." icon={<FolderKanban size={17} aria-hidden="true"/>}/></div></AdminPanel>
    : !p.available ? boundary('Project source','Project records unavailable','The project source did not respond. Retry before inspecting delivery work.',<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<RefreshCw size={14}/>} onClick={p.onRefresh}>Retry projects</DashboardControl>,'Project source unavailable')
    : !project ? boundary(worksheetLabel,requestedProject?'Selected project unavailable':'No project records yet',requestedProject?'This project was not returned by the current accessible source. Choose an available project.':'Open Project Registry to create or access a project, then '+nextStep[worksheet]+'.',<>{requestedProject&&<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={()=>{const next=new URLSearchParams(params);next.delete(keys.project);next.delete('projectContext');setParams(next);}}>Use default project</DashboardControl>}{action('Open Project Registry','/admin/projects?projects=all')}</>,requestedProject?'Selection unavailable':'Project records loaded')
    : <>
      {guidance && ((p.workspace==='planning-delivery' && worksheet==='brief') || (p.workspace==='content-campaigns' && worksheet==='production')) && <details className="ams-v2-delivery-guidance"><InfoDisclosureSummary>Workflow guidance — {guidance.label}</InfoDisclosureSummary><AdminPanel className={panelClass} title={guidance.label} description={'Recorded service: '+(project.serviceCategory || 'Not recorded')+' · Workflow guidance, not completion status'} headerDivider={false}>
        <div className="ams-delivery-pad">
          <ol className="ams-delivery-guidance" aria-label="Recommended delivery sequence">{guidance.flow.map((step,index)=><li key={step}><span>{String(index+1).padStart(2,'0')}</span><strong>{step}</strong></li>)}</ol>
          <p className="ams-delivery-note">{guidance.note}</p>
          <div className="ams-delivery-actions">{action('Open project tasks',executionHref)}{action('Review milestones',projectLink('planning-delivery','milestones'))}{guidance.kind==='it' && action('Technical references',projectLink('content-campaigns','assets'))}</div>
        </div>
      </AdminPanel></details>}
      {p.workspace==='planning-delivery' && worksheet==='brief' && <div className="ams-delivery-grid ams-delivery-grid--brief">
        <AdminPanel className={panelClass} title="Project brief" description="Recorded context for creative production and technology delivery." headerDivider={false} actions={<div className="ams-delivery-actions">{action('Open project tasks',executionHref)}{action('Review milestones',projectLink('planning-delivery','milestones'))}</div>}><div className="ams-delivery-pad"><div className="ams-delivery-brief">{project.notes?.trim() ? <p>{project.notes}</p> : <DashboardEmptyState eyebrow="Project brief" title="Brief notes are not recorded" description="Use the existing project editor to record the delivery brief and project context."/>}</div></div></AdminPanel>
        <AdminPanel className={panelClass} title="Delivery context" description="Service scope and recorded references; approval, release and version records require their own sources." headerDivider={false}><div className="ams-delivery-pad"><dl className="ams-delivery-facts">{[['Client',clientName],['Project owner',ownerName],['Service',project.serviceCategory||'Not specified'],['Lifecycle',projectState(project)],['Start',dateLabel(project.startDate,p.formatDate)],['Target deadline',dateLabel(project.targetEndDate,p.formatDate)],['Technology / tools',project.techStack.join(', ')||'Not recorded']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div></AdminPanel>
      </div>}
      {p.workspace==='planning-delivery' && worksheet==='milestones' && register('Milestones','Recorded dates and completion; owners and prerequisite relationships are not stored per milestone.','No milestones recorded')}
      {p.workspace==='planning-delivery' && worksheet==='timeline' && register('Project timeline','Chronological recorded dates, followed by missing or invalid dates for review. No delivery ranges are invented.','No schedule records')}
      {p.workspace==='planning-delivery' && worksheet==='brief' && <details className="ams-delivery-capability ams-info-disclosure-card"><InfoDisclosureSummary compact>Scope, deliverables and review records</InfoDisclosureSummary><p>Versioned QA, revision history and customer acceptance are recorded in Controls → Delivery review; individual task stages do not create acceptance. Creative asset versions, IT backlog/testing/release sign-off and separate scope baselines also require their own evidence. Recorded task Review is a task stage, not client acceptance.</p></details>}

      {p.workspace==='content-campaigns' && worksheet==='production' && <><div className="ams-delivery-note">This register uses the selected project's canonical tasks. Channel, campaign identity and publication state are not recorded on these tasks.</div>{register('Project production tasks','Inspect creative or technology production work, its assignee, due date and task stage.','No production tasks recorded')}</>}
      {p.workspace==='content-campaigns' && worksheet==='assets' && <AdminPanel className={panelClass} title={guidance?.kind==='it'?'Technical & design references':'Assets & references'} description="Existing project links; these are not a versioned asset library." headerDivider={false}><div className="ams-delivery-pad"><References project={project}/><div className="ams-delivery-actions">{action('Open Documents','/admin/documents')}{action('Review project brief',projectLink('planning-delivery','brief'))}</div></div></AdminPanel>}
      {p.workspace==='content-campaigns' && worksheet==='publishing' && boundary('Calendar & publishing','Publication records are not connected','Campaign channels, planned publish dates, approvals and confirmed publication links require their own source. Task deadlines remain available in the delivery timeline.',action('Open delivery timeline',projectLink('planning-delivery','timeline')))}
      {p.workspace==='content-campaigns' && worksheet==='performance' && boundary('Campaign performance','Campaign results are not connected','No source currently records campaign identity, KPI definitions, reporting period or verified results. This view does not fabricate reach, conversion or return on spend.',action('Open production work',projectLink('content-campaigns','production')))}

      {p.workspace==='resources' && worksheet==='allocations' && <div className={'ams-delivery-grid'+(!project.resourceAllocations?.length?' ams-delivery-grid--sparse':'')}>
        <AdminPanel className={panelClass} title="Recorded resource allocation" description="Percentages describe individual project allocation entries, not global availability." headerDivider={false}><div className="ams-delivery-pad">{project.resourceAllocations?.length ? <div className="ams-delivery-allocation-list">{project.resourceAllocations.map((item,index)=><article key={item.memberId+'-'+index} className="ams-delivery-record"><strong>{item.memberName||item.memberId||'Member reference missing'}</strong><dl className="ams-delivery-facts"><div><dt>Recorded allocation</dt><dd>{Number.isFinite(item.allocationPercent)?item.allocationPercent+'%':'Not recorded'}</dd></div><div><dt>Starts</dt><dd>{dateLabel(item.startDate,p.formatDate)}</dd></div><div><dt>Ends</dt><dd>{dateLabel(item.endDate,p.formatDate)}</dd></div></dl>{validDeliveryDate(item.startDate)&&validDeliveryDate(item.endDate)&&item.endDate<item.startDate&&<AdminStatusBadge tone="warning">Review allocation dates</AdminStatusBadge>}</article>)}</div>:<DashboardEmptyState eyebrow="Allocations" title="No allocation entries recorded" description="Inspect the project team and task ownership before coordinating assignment changes."/>}</div></AdminPanel>
        <AdminPanel className={panelClass} title="Assigned project team" description="Project owner, members and allocation references from the current project record." headerDivider={false}><div className="ams-delivery-pad ams-delivery-team">{assigned.people.map(person=><div key={person.id||person.name}><ProfileIdentity profile={{name:person.name,avatarUrl:person.imageUrl,contextLabel:"Project team"}} showRole={false}/><span>{(project.teamLeadUserId&&person.id===project.teamLeadUserId)||person.name===project.teamLead?"Project owner":"Project team / allocation"}</span></div>)}{assigned.unresolved>0&&<p className="text-xs text-muted">{assigned.unresolved} assigned {assigned.unresolved===1?"identity":"identities"} unavailable from the authorized directory.</p>}{!assigned.people.length&&!assigned.ids.length&&<DashboardEmptyState eyebrow="Team" title="No project team recorded" description="Record the project owner and team through the existing project editor."/>}<div className="ams-delivery-actions">{action("Review task ownership",projectLink("resources","ownership"))}{action("Open Team & Resources","/admin/team")}</div></div></AdminPanel>
      </div>}
      {p.workspace==='resources' && worksheet==='ownership' && register('Task ownership','Recorded assignee references and task states. Unassigned work stays visible; task counts do not represent capacity.','No tasks recorded for this team')}
      {p.workspace==='resources' && worksheet==='capacity' && boundary('Capacity & conflicts','Cross-project capacity is not connected','Allocation entries do not provide a complete availability denominator, approved time off or cross-project conflict record. Inspect the existing Team and recorded time sources.',<>{action('Open Team & Resources','/admin/team')}{action('View recorded time','/admin/time-logs')}</>)}

      {p.workspace==='controls' && ['delivery','handover'].includes(worksheet) && <ProjectDeliveryReview project={project} onRefresh={p.onRefresh}/>}
      {p.workspace==='controls' && worksheet==='delivery' && register('Delivery signals','Source-backed schedule, task review, ownership and blocked/waiting flags. These are operational signals, not a persisted risk register.','No delivery signals in these records')}
      {p.workspace==='controls' && worksheet==='changes' && boundary('Changes & risks','Change and risk registers are not connected','Change requests, impact decisions, risk owners, mitigations and decision history require canonical records. Existing delivery signals and project notes remain inspectable.',<>{action('Inspect delivery signals',projectLink('controls','delivery'))}{action('Review project brief',projectLink('planning-delivery','brief'))}</>)}
      {p.workspace==='controls' && worksheet==='budget' && <AdminPanel className={panelClass} title="Budget & actuals" description="Project budget and the existing Finance-linked expense projection, using its current currency and inclusion rules." headerDivider={false}><div className="ams-delivery-pad"><dl className="ams-delivery-facts"><div><dt>Recorded project budget</dt><dd>{p.formatMoney(project.budget)}</dd></div><div><dt>Recorded expenses</dt><dd>{costs===null?'—':p.formatMoney(costs)}</dd></div><div><dt>Expense source</dt><dd>{costs===null?'Unavailable / not authorized':'Existing Finance expense records'}</dd></div></dl><p className="ams-delivery-note">Recorded expenses are not a forecast, revenue or profit. No new variance or profitability formula is calculated in this workspace.</p><div className="ams-delivery-actions">{action('Open Project Finance','/admin/finance?tab=project-finance')}</div></div></AdminPanel>}
      {p.workspace==='controls' && worksheet==='handover' && <div className="ams-delivery-grid"><AdminPanel className={panelClass} title="Handover & closure evidence" headerDivider={false}><div className="ams-delivery-pad"><dl className="ams-delivery-facts"><div><dt>Recorded lifecycle</dt><dd>{projectState(project)}</dd></div><div><dt>Open tasks</dt><dd>{tasks.filter(item=>item.status!=='done').length}</dd></div><div><dt>Open milestones</dt><dd>{project.milestones.filter(item=>!item.completed).length}</dd></div><div><dt>Recorded project progress</dt><dd>{project.progressPercent}%</dd></div></dl><p className="ams-delivery-note">Completed status and checklist totals do not prove signed acceptance, handover approval or formal closure.</p><div className="ams-delivery-actions">{action('Review task records',executionHref)}{action('Review milestones',projectLink('planning-delivery','milestones'))}</div></div></AdminPanel><AdminPanel className={panelClass} title="Related project references" headerDivider={false}><div className="ams-delivery-pad"><References project={project}/><div className="ams-delivery-actions">{action('Open Documents','/admin/documents')}</div></div></AdminPanel></div>}
    </>}
    <Drawer open={Boolean(task||record)} onClose={()=>{setTask(null);setRecord(null);}} title={task?.title||record?.title||'Delivery record'} description={project?.name} size="xl" footer={<><DashboardControl variant="action" onClick={()=>{setTask(null);setRecord(null);}}>Close</DashboardControl>{project&&p.canAccess(executionHref)&&<DashboardControl variant="action" to={executionHref}>Open project tasks</DashboardControl>}</>}>
      {task ? <div className="ams-delivery-detail"><h3>Task brief</h3><p>{task.description||'No task brief recorded.'}</p><dl className="ams-delivery-facts"><div><dt>Stage</dt><dd>{taskState(task)}</dd></div><div><dt>Assignee reference</dt><dd>{deliveryAssigneeLabel(task,p.directory)}</dd></div><div><dt>Due date</dt><dd>{dateLabel(task.dueDate,p.formatDate)}</dd></div><div><dt>Priority</dt><dd>{task.priority}</dd></div><div><dt>Tags</dt><dd>{task.tags?.join(', ')||'No tags'}</dd></div></dl><h3>Recorded checklist</h3>{task.subtasks?.length?<ul>{task.subtasks.map(item=><li key={item.id}>{item.completed?'Completed':'Open'} · {item.title}</li>)}</ul>:<p>No checklist recorded.</p>}</div>
      : record && <div className="ams-delivery-detail"><dl className="ams-delivery-facts"><div><dt>Record type</dt><dd>{record.kind}</dd></div><div><dt>Owner</dt><dd>{rowOwnerLabel(record)}</dd></div><div><dt>Recorded date</dt><dd>{dateLabel(record.date,p.formatDate)}</dd></div><div><dt>State</dt><dd>{record.state}</dd></div></dl><p>{record.detail||'Inspect the underlying project before changing delivery records.'}</p>{project&&<DashboardControl variant="action" icon={<FolderKanban size={14}/>} onClick={()=>{setRecord(null);p.onOpen(project);}}>Open project details</DashboardControl>}</div>}
    </Drawer>
  </div>;
};
