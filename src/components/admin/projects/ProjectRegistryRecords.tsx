import React from 'react';
import { Eye, FolderKanban, Pencil, Plus, RefreshCw } from 'lucide-react';
import type { AgencyProject } from '../../../lib/projectStore';
import { AdminDataTableShell, AdminStatusBadge } from '../AdminModulePrimitives';
import { DashboardControl } from '../DashboardControls';
import { DashboardEmptyState } from '../DashboardEmptyState';
import { ProfileIdentity } from '../ProfileIdentity';
import {AvatarGroup,type AssignedIdentity} from '../AvatarGroup';

type RegistryProject = AgencyProject & { slug: string; health?: 'Good' | 'At Risk' | 'Delayed' | 'Blocked' };
type RecordProps = {
  project: RegistryProject;
  archived?: boolean;
  formatDate: (value: string) => string;
  formatMoney: (value: number) => string;
  isOverdue: (value: string) => boolean;
  recordedCost: number | null;
  directory?:AssignedIdentity[];
  onOpen: (project: RegistryProject) => void;
  onDelivery: (project: RegistryProject) => void;
  onEdit?: (project: RegistryProject) => void;
};

const statusLabels = { planning: 'Planning', in_progress: 'In progress', review: 'Review', on_hold: 'On hold', completed: 'Completed' };
const statusTones = { planning: 'info', in_progress: 'info', review: 'warning', on_hold: 'warning', completed: 'success' } as const;

const Identity = ({ project, onOpen, archived }: Pick<RecordProps, 'project' | 'onOpen' | 'archived'>) => (
  <div className="ams-registry-identity">
    <button type="button" onClick={() => onOpen(project)} aria-label={'Open project ' + project.name}>{project.name}</button>
    <span>{project.clientCompany || project.clientName || (project.clientId?'Linked client · name unavailable':'Client not linked')}</span>
    <small>{project.serviceCategory || 'Service not specified'} <span aria-hidden="true">&middot;</span> {project.slug}</small>
    {archived && <small>Saved references: {[project.figmaUrl && 'Design', project.repositoryUrl && 'Repository', project.liveStagingUrl && 'Staging'].filter(Boolean).join(' / ') || 'None recorded'}</small>}
  </div>
);

const State = ({ project }: Pick<RecordProps, 'project'>) => (
  <div className="ams-registry-state">
    <AdminStatusBadge tone={statusTones[project.status]}>{statusLabels[project.status]}</AdminStatusBadge>
    {project.health ? <AdminStatusBadge tone={project.health === 'Good' ? 'success' : project.health === 'Blocked' || project.health === 'Delayed' ? 'danger' : 'warning'}><span className="sr-only">Health: </span>{project.health}</AdminStatusBadge> : <span className="ams-registry-health">Health unavailable</span>}
  </div>
);

const Schedule = ({ project, formatDate, isOverdue }: Pick<RecordProps, 'project' | 'formatDate' | 'isOverdue'>) => {
  const milestone = [...project.milestones].filter(item => !item.completed)
    .sort((left, right) => (left.dueDate || '9999-12-31').localeCompare(right.dueDate || '9999-12-31'))[0];
  return <div className="ams-registry-schedule">
    <span className={project.status !== 'completed' && isOverdue(project.targetEndDate) ? 'text-danger' : 'text-fg'}>{project.targetEndDate ? formatDate(project.targetEndDate) : 'No target deadline'}</span>
    <small>Start: {project.startDate ? formatDate(project.startDate) : 'Not set'}</small>
    <small>{milestone ? 'Next: ' + milestone.title : project.milestones.length ? 'All milestones completed' : 'No milestone recorded'}</small>
    {milestone && <small className={isOverdue(milestone.dueDate) ? 'text-danger' : ''}>{milestone.dueDate ? formatDate(milestone.dueDate) : 'Milestone date not set'}</small>}
  </div>;
};

const Delivery = ({ project, recordedCost, formatMoney }: Pick<RecordProps, 'project' | 'recordedCost' | 'formatMoney'>) => (
  <div className="ams-registry-delivery">
    <div><span>Delivery progress</span><strong>{project.progressPercent}%</strong></div>
    <div className="ams-registry-progress" role="progressbar" aria-label={'Recorded progress for ' + project.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={project.progressPercent}><span style={{ width: project.progressPercent + '%' }} /></div>
    <small>{project.tasks.filter(task => task.status === 'done').length}/{project.tasks.length} tasks done</small>
    <div className="ams-registry-cost-summary"><small>Recorded cost / budget</small><strong>{recordedCost === null ? '\u2014' : formatMoney(recordedCost)} / {formatMoney(project.budget)}</strong>{recordedCost === null && <small>Finance data unavailable</small>}</div>
  </div>
);

const Owner = ({project,directory=[]}:Pick<RecordProps,'project'|'directory'>) => {
 const owner=project.teamLeadUserId?directory.find(person=>person.id===project.teamLeadUserId):undefined;
 const name=owner?.name||project.teamLead;
 return name?<ProfileIdentity profile={{name,avatarUrl:owner?.imageUrl,contextLabel:'Project owner'}} compact size="sm" showRole={false}/>:<span className="ams-registry-owner-missing">{project.teamLeadUserId?'Owner identity unavailable':'Owner not assigned'}</span>;
};

export const resolveAssignedProjectTeam=(project:AgencyProject,directory:AssignedIdentity[]=[],includeOwner=true)=>{
 const ids=[...new Set([...(includeOwner?[project.teamLeadUserId]:[]),...(project.teamMemberUserIds||[]),...(project.resourceAllocations||[]).map(p=>p.memberId)].filter(Boolean))];
 const byId=ids.flatMap(id=>{const match=directory.find(person=>person.id===id);return match?[match]:[];});
 const unresolved=ids.length-byId.length;
 const legacy=[...new Set([...(includeOwner?[project.teamLead]:[]),...(project.teamMembers||[]),...(project.resourceAllocations||[]).map(p=>p.memberName)].filter(Boolean))].map(name=>{
  const matches=directory.filter(p=>p.name===name);
  return matches.length===1?matches[0]:{name};
 });
 const people=[...new Map([...byId,...legacy].map(person=>[person.id||person.name.toLowerCase(),person])).values()];
 return {people,ids,unresolved};
};
const AssignedTeam=({project,directory=[]}:Pick<RecordProps,'project'|'directory'>)=>{
 const {people,ids,unresolved}=resolveAssignedProjectTeam(project,directory,false);
 return <div className="ams-registry-assigned-team">{people.length?<AvatarGroup people={people} label="Assigned team"/>:!ids.length?<span className="text-xs text-muted">Unassigned</span>:null}{unresolved>0&&<span className="text-[10px] text-muted" title="Assigned identity unavailable from authorized directory">{unresolved} unavailable</span>}</div>;
};
const Actions = ({ project, onOpen, onEdit, onDelivery,compact=false }: Pick<RecordProps, 'project' | 'onOpen' | 'onEdit' | 'onDelivery'>&{compact?:boolean}) => (
  <div className={"ams-registry-actions"+(compact?" is-compact":"")}>
    <DashboardControl variant={compact?"icon":"action"} size="compact" className="ams-dashboard-card-action" icon={<Eye size={14} />} onClick={() => onOpen(project)} ariaLabel={'View project ' + project.name} title="View project">{compact?null:"View"}</DashboardControl>
    <DashboardControl variant={compact?"icon":"action"} size="compact" className="ams-dashboard-card-action" icon={<FolderKanban size={14} />} onClick={() => onDelivery(project)} ariaLabel={'Open delivery for ' + project.name} title="Open delivery">{compact?null:"Delivery"}</DashboardControl>
    {onEdit && <DashboardControl variant={compact?"icon":"action"} size="compact" className="ams-dashboard-card-action" icon={<Pencil size={14} />} onClick={() => onEdit(project)} ariaLabel={'Edit project ' + project.name} title="Edit project">{compact?null:"Edit"}</DashboardControl>}
  </div>
);

/** Compact register cells carry only the operational scan fields. A full
 * record remains accessible via the existing View project action. */
const CompactIdentity = ({project,onOpen}:RecordProps) => <div className="ams-registry-compact-identity"><button type="button" onClick={()=>onOpen(project)} aria-label={'Open project '+project.name}>{project.name}</button><span>{project.clientCompany||project.clientName||(project.clientId?'Linked client · name unavailable':'Client not linked')}</span></div>;
const CompactSchedule = ({project,formatDate,isOverdue}:RecordProps) => <span className={project.status!=='completed'&&isOverdue(project.targetEndDate)?'text-danger':'text-fg'}>{project.targetEndDate?formatDate(project.targetEndDate):'No deadline'}</span>;
const CompactProgress = ({project}:Pick<RecordProps,'project'>) => <div className="ams-registry-compact-progress"><strong>{Number.isFinite(project.progressPercent)?project.progressPercent+'%':'—'}</strong>{Number.isFinite(project.progressPercent)&&<div className="ams-registry-progress" role="progressbar" aria-label={'Recorded progress for '+project.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={project.progressPercent}><span style={{width:project.progressPercent+'%'}}/></div>}</div>;
const BoardCard = (props:RecordProps & {dragHandle?:React.ReactNode}) => {
  const openTasks=props.project.tasks.filter(task=>task.status!=='done');
  const urgent=openTasks.filter(task=>task.priority==='urgent').length;
  const high=openTasks.filter(task=>task.priority==='high').length;
  return <div className="ams-registry-board-card">
    <div className="ams-registry-board-heading">{props.dragHandle}<CompactIdentity {...props}/></div>
    <State project={props.project}/>
    <div className="ams-registry-board-deadline"><span>Target deadline</span><CompactSchedule {...props}/></div>
    <div className="ams-registry-board-progress"><span>Delivery progress</span><CompactProgress project={props.project}/></div>
    <div className="ams-registry-board-signals"><span>{openTasks.length} open tasks</span>{urgent>0&&<AdminStatusBadge tone="danger">{urgent} urgent</AdminStatusBadge>}{high>0&&<AdminStatusBadge tone="warning">{high} high</AdminStatusBadge>}</div>
    <div className="ams-registry-board-footer"><dl className="ams-registry-board-ownership"><div><dt>Owner</dt><dd><Owner project={props.project} directory={props.directory}/></dd></div><div><dt>Assigned team</dt><dd><AssignedTeam project={props.project} directory={props.directory}/></dd></div></dl><Actions {...props} compact/></div>
  </div>;
};

/** One record presentation for Registry cards, compact tables and completed history. */
export const ProjectRegistryCard: React.FC<RecordProps & { dragHandle?: React.ReactNode; variant?: 'grid' }> = props => props.dragHandle ? <BoardCard {...props}/> : (
  <div className={'ams-registry-card-content' + (props.variant === 'grid' ? ' ams-registry-card-content--grid' : '')}>
    <div className="ams-registry-card-heading">{props.dragHandle}{props.variant === 'grid' && <span className="ams-registry-card-icon" aria-hidden="true"><FolderKanban size={17} /></span>}<Identity {...props} /><State project={props.project} /></div>
    {props.variant === 'grid' && <Delivery {...props} />}
    <dl className="ams-registry-card-context">
      <div><dt>Owner</dt><dd><Owner project={props.project} directory={props.directory}/></dd></div>
      <div><dt>Assigned team</dt><dd><AssignedTeam project={props.project} directory={props.directory}/></dd></div>
      <div><dt>Target deadline & milestone</dt><dd><Schedule {...props} /></dd></div>
    </dl>
    {props.variant !== 'grid' && <Delivery {...props} />}
    <Actions {...props} />
  </div>
);

const ProjectRegistryCreateTile: React.FC<{ empty?: boolean; onCreate: () => void }> = ({ empty = false, onCreate }) => {
  const descriptionId = React.useId();
  return <div className="ams-registry-create-wrap" role="listitem">
    <button type="button" className="ams-registry-create-tile" onClick={onCreate} aria-label="New project" aria-describedby={descriptionId}>
      <span className="ams-registry-create-icon" aria-hidden="true"><Plus size={21} /></span>
      <strong>New project</strong>
      <span id={descriptionId} className="ams-registry-create-description">
        {empty ? <><span>No projects have been created yet.</span><small>Start by recording the client, scope and delivery owner.</small></> : <small>Record the next creative or IT delivery.</small>}
      </span>
    </button>
  </div>;
};

export const ProjectRegistryRecords: React.FC<{
  rows: RegistryProject[];
  archived?: boolean;
  layout?: 'grid' | 'table';
  showCreateTile?: boolean;
  available: boolean;
  loading: boolean;
  hasRecords: boolean;
  hasFilters: boolean;
  onReset: () => void;
  onRetry?: () => void;
  onCreate?: () => void;
  getRecordedCost: (id: string) => number | null;
} & Omit<RecordProps, 'project' | 'recordedCost'>> = props => {
  const { rows, archived, loading, available, hasRecords, hasFilters, onReset, layout = 'table', showCreateTile = false } = props;
  const isGrid = layout === 'grid';
  const createTileAction = isGrid && available && !archived && !hasFilters && showCreateTile ? props.onCreate : undefined;
  if (isGrid && loading) return <div className="ams-registry-grid ams-registry-grid--loading" role="status" aria-label="Loading project registry" aria-busy="true">{[1, 2, 3].map(item => <div key={item} className="ams-registry-grid-skeleton" aria-hidden="true"><span /><span /><span /></div>)}</div>;
  if (loading) return <div className="ams-registry-loading" role="status" aria-label="Loading project registry">{[1, 2, 3, 4].map(item => <div key={item} className="h-20 animate-pulse rounded-control bg-bg" />)}</div>;
  if (createTileAction && !hasRecords && !rows.length) return <div className="ams-registry-grid" data-ams-feature-slug="projects-grid-cards" role="list" aria-label="Project portfolio cards"><ProjectRegistryCreateTile empty onCreate={createTileAction} /></div>;
  if (!available || !rows.length) return <div className="ams-registry-empty"><DashboardEmptyState
    eyebrow={archived ? 'Completed project history' : 'Project Registry'}
    icon={<FolderKanban size={17} />}
    title={!available ? 'Project records unavailable' : hasRecords ? hasFilters ? 'No projects match this view' : 'No projects in this delivery stage' : archived ? 'No completed projects yet' : 'No projects have been created yet.'}
    description={!available ? 'Use Refresh to try loading project records again.' : hasRecords ? 'Review the selected lifecycle and filters to find the project you need.' : archived ? 'Completed projects remain available here for handover and reference.' : 'Project records will appear here with their client, service, owner and delivery schedule.'}
    action={!available && props.onRetry ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<RefreshCw size={14}/>} onClick={props.onRetry}>Retry projects</DashboardControl> : available && hasRecords && hasFilters ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={onReset}>Reset filters</DashboardControl> : available && !archived && !hasRecords && props.onCreate ? <DashboardControl variant="action" size="standard" onClick={props.onCreate}>New project</DashboardControl> : undefined}
  /></div>;
  if (isGrid) return <section className="ams-registry-grid" data-ams-feature-slug={archived ? 'projects-archived-cards' : 'projects-grid-cards'} role="list" aria-label={archived ? 'Archived project cards' : 'Project portfolio cards'}>
    {rows.map(project => <article key={project.id} role="listitem" className="ams-registry-grid-card" data-ams-slug={(archived ? 'archived-project-card-' : 'project-portfolio-card-') + project.id}>
      <ProjectRegistryCard {...props} variant="grid" project={project} recordedCost={props.getRecordedCost(project.id)} />
    </article>)}
    {createTileAction && <ProjectRegistryCreateTile onCreate={createTileAction} />}
  </section>;
  return <AdminDataTableShell embedded className="ams-registry-records" slug={archived ? 'projects-archived-records' : 'projects-registry-records'}>
    <div className="ams-registry-compact-records" data-ams-feature-slug={archived ? 'projects-archived-cards' : 'projects-table-cards'} role="list" aria-label={archived ? 'Archived project cards' : 'Project portfolio cards'}>
      {rows.map(project => <article key={project.id} role="listitem" className="ams-registry-compact-record ams-overview-panel" data-ams-slug={(archived ? 'archived-project-card-' : 'project-portfolio-card-') + project.id}>
        <ProjectRegistryCard {...props} project={project} recordedCost={props.getRecordedCost(project.id)} />
      </article>)}
    </div>
    <div className="ams-registry-table-scroll custom-scrollbar" role="region" tabIndex={0} aria-label={archived ? 'Scrollable archived project register' : 'Scrollable project register table'}>
      <table className="ams-data-table ams-projects-table">
        <caption className="sr-only">{archived ? 'Completed project history. Target deadlines are not completion timestamps.' : 'Project delivery register: identity, status, ownership, schedule, progress and actions.'}</caption>
        <thead><tr><th scope="col">Project & client</th><th scope="col">Status & health</th><th scope="col" className="ams-registry-owner-cell">Owner</th><th scope="col" className="ams-registry-team-cell">Assigned team</th><th scope="col">Target deadline</th><th scope="col">Delivery &amp; budget</th><th scope="col" className="ams-register-actions-cell">Actions</th></tr></thead>
        <tbody>{rows.map(project => {
          const record = { ...props, project, recordedCost: props.getRecordedCost(project.id) };
          return <tr key={project.id}><td><CompactIdentity {...record}/></td><td><State project={project}/></td><td className="ams-registry-owner-cell"><Owner project={project} directory={props.directory}/></td><td className="ams-registry-team-cell"><AssignedTeam project={project} directory={props.directory}/></td><td><CompactSchedule {...record}/></td><td><div className="ams-registry-compact-budget"><CompactProgress project={project}/><small title={record.recordedCost===null?'Finance data unavailable; budget is not actual cost':'Recorded cost / budget'}>{record.recordedCost===null?'—':record.formatMoney(record.recordedCost)} / {record.formatMoney(project.budget)}</small></div></td><td className="ams-register-actions-cell"><Actions {...record} compact/></td></tr>;
        })}</tbody>
      </table>
    </div>
  </AdminDataTableShell>;
};
