import {canRemoveProjectTask} from '../../lib/projectAuthority';
import {recordedProjectHealth,hasRecordedProjectRisk,projectHealthLabel} from '../../lib/projectHealth';
import {InfoDisclosureSummary} from '../../components/ui/InfoDisclosureSummary';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import {InlineTaskTime,needsInlineTaskTime,type InlineTaskPrompt} from '../../components/admin/tasks/InlineTaskTime';
import {GuidedProjectCreation} from '../../components/admin/projects/GuidedProjectCreation';
import {taskStageAllowed} from '../../components/admin/tasks/TaskExecutionViews';
import {TaskDependencyFields} from '../../components/admin/tasks/TaskDependencyFields';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import React, { useMemo, useState } from 'react';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Download,
  ArrowUpRight,
  ChevronDown,
  BarChart3,
  Briefcase,
  FolderKanban,
  Clock,
  CheckCircle2,
  CircleDollarSign,
  CalendarDays,
  Code2,
  ExternalLink,
  Filter,
  GripVertical,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AgencyProject,
  ProjectTask,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
} from '../../lib/projectStore';
import { useLanguage } from '../../lib/LanguageContext';
import {recentKpiSeries} from '../../lib/kpiComparison';
import {buildProjectTimelineScale} from '../../lib/projectTimelineScale';
import { matchesProjectDeadlineFilter, calendarDaysUntil, type ProjectDeadlineFilter } from '../../lib/projectDeadlineFilters';
import { AgencyClient } from '../../lib/clientStore';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { CustomCombobox } from '../../components/ui/CustomCombobox';
import { CustomDatePicker } from '../../components/ui/CustomDatePicker';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { AdminMetricStrip, AdminModuleHeader, AdminPageShell, AdminPanel, AdminSectionTabs, AdminStatusBadge, AdminTablePagination, AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';
import { ProjectDeliveryWorkspaces } from '../../components/admin/projects/ProjectDeliveryWorkspaces';
import { ProjectStartWorkspace } from '../../components/admin/projects/ProjectStartWorkspace';
import { deliveryParams, deliveryWorksheets, resolveDeliveryWorksheet, validDeliveryDate, type DeliveryWorkspace } from '../../lib/projectDeliveryPresentation';
import { getProjectsDefaultView, getProjectRegistryLayout, readProjectRegistryPreferences, writeProjectRegistryPreferences } from '../../lib/projectsWorkspaceNavigation';
import { ProjectRegistryRecords, ProjectRegistryCard } from '../../components/admin/projects/ProjectRegistryRecords';
import '../../components/admin/projects/ProjectRegistry.css';
import { DashboardControl, DashboardFilterGroup } from '../../components/admin/DashboardControls';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import '../../components/admin/ProjectsOverview.css';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import { api } from '../../lib/apiClient';
import { formatNativeAmount, type CurrencyCode } from '../../lib/currency';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';
import { useDragToScroll } from '../../lib/useDragToScroll';

type ProjectHealth = 'Good' | 'At Risk' | 'Delayed' | 'Blocked';
type ProjectRecord = AgencyProject & {
  health?: ProjectHealth;
  slug: string;
};

type ProjectsView = 'overview' | 'all' | 'sprint' | 'budget' | 'archived' | 'planning-delivery' | 'resources' | 'content-campaigns' | 'controls';
type PlanningWorkspaceView = 'brief' | 'milestones' | 'timeline';
type ProjectLayout = 'board' | 'table' | 'timeline' | 'grid';

const PROJECT_STATUSES: Array<{ value: ProjectStatus; label: string }> = [
  { value: 'planning', label: 'Planning' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'review', label: 'Review' },
  { value: 'completed', label: 'Completed' },
  { value: 'on_hold', label: 'On Hold' },
];

const TASK_COLUMNS: Array<{ id: TaskStatus; label: string; tone: string }> = [
  { id: 'todo', label: 'To Do', tone: 'bg-info' },
  { id: 'in_progress', label: 'In Progress', tone: 'bg-accent' },
  { id: 'review', label: 'Review', tone: 'bg-warning' },
  { id: 'done', label: 'Done', tone: 'bg-success' },
];

const TASK_PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const slugify = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project';

const todayIso = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toFiniteNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const formatDate = (value: string) => {
  if (!value) return 'Not set';
  const parsed = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
};

const daysUntil = (value: string) => calendarDaysUntil(value);

const isOverdue = (value: string) => {
  const days = daysUntil(value);
  return days !== null && days < 0;
};

// Health is entered by authorized management; overdue dates are separate factual signals.

const isUnknownMutationOutcome = (response: { success: boolean; status?: number }) =>
  !response.success && (response.status === undefined || response.status >= 500);

const normalizeTask = (task: any): ProjectTask => ({
  id: String(task?.id || ''),
  title: String(task?.title || 'Untitled task'),
  description: task?.description ? String(task.description) : undefined,
  status: (['todo', 'in_progress', 'review', 'done'].includes(String(task?.status)) ? task.status : 'todo') as TaskStatus,
  priority: (['low', 'medium', 'high', 'urgent'].includes(String(task?.priority)) ? task.priority : 'medium') as TaskPriority,
  assignedTo: String(task?.assignedTo ?? task?.assignee ?? ''),
  dueDate: String(task?.dueDate || ''),
  updatedAt:String(task?.updatedAt||''),assigneeUserId:task?.assigneeUserId||null,dependencyIds:Array.isArray(task?.dependencyIds)?task.dependencyIds:[],milestoneId:String(task?.milestoneId||''),executionVersion:Number(task?.executionVersion||0),dependencyBlocked:Boolean(task?.dependencyBlocked),
  createdAt: String(task?.createdAt || new Date().toISOString()),
  subtasks: Array.isArray(task?.subtasks) ? task.subtasks : undefined,
  tags: Array.isArray(task?.tags) ? task.tags.map(String) : undefined,
});

const normalizeProject = (project: any): ProjectRecord => {
  const name = String(project?.name || project?.title || 'Untitled project');
  const status = (PROJECT_STATUSES.some(item => item.value === project?.status) ? project.status : 'planning') as ProjectStatus;
  const normalized: ProjectRecord = {
    ...project,
    id: String(project?.id || ''),
    name,
    clientName: String(project?.clientName || ''),
    clientCompany: String(project?.clientCompany || project?.client || ''),
    clientEmail: String(project?.clientEmail || ''),
    serviceCategory: String(project?.serviceCategory || ''),
    status,
    budget: Math.max(0, toFiniteNumber(project?.budget)),
    progressPercent: Math.min(100, Math.max(0, toFiniteNumber(project?.progressPercent))),
    startDate: String(project?.startDate || ''),
    targetEndDate: String(project?.targetEndDate || ''),
    teamLead: String(project?.teamLead || ''),
    teamMembers: Array.isArray(project?.teamMembers) ? project.teamMembers.map(String) : [],
    techStack: Array.isArray(project?.techStack) ? project.techStack.map(String) : [],
    milestones: Array.isArray(project?.milestones) ? project.milestones : [],
    tasks: Array.isArray(project?.tasks) ? project.tasks.map(normalizeTask) : [],
    createdAt: String(project?.createdAt || ''),
    updatedAt: String(project?.updatedAt || ''),
    health: recordedProjectHealth(project?.health),
    slug: String(project?.slug || slugify(name)),
  };
  return normalized;
};


const PROJECT_TIMELINE_TONES: Record<ProjectStatus, { bar: string; dot: string }> = {
  planning: { bar: 'border-info/35 bg-info/15 text-info', dot: 'bg-info' },
  in_progress: { bar: 'border-accent/40 bg-accent/15 text-accent-text', dot: 'bg-accent' },
  review: { bar: 'border-warning/35 bg-warning/15 text-warning', dot: 'bg-warning' },
  completed: { bar: 'border-success/35 bg-success/15 text-success', dot: 'bg-success' },
  on_hold: { bar: 'border-danger/35 bg-danger/15 text-danger', dot: 'bg-danger' },
};

const parseTimelineDate = (value?: string | null): number | null => {
  if (!value || !validDeliveryDate(String(value).slice(0,10))) return null;
  const parsed = Date.parse(String(value).slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(parsed) ? parsed : null;
};

interface ProjectTimelineProps {
  projects: ProjectRecord[];
  activeFilterCount: number;
  onClearFilters: () => void;
  onOpenProject: (project: ProjectRecord) => void;
}

const ProjectTimeline: React.FC<ProjectTimelineProps> = ({
  projects,
  activeFilterCount,
  onClearFilters,
  onOpenProject,
}) => {
  const dayMs = 24 * 60 * 60 * 1000;
  const todayMs = parseTimelineDate(todayIso()) ?? Date.now();
  const rows = projects.map((project) => {
    const parsedStart = parseTimelineDate(project.startDate);
    const startMs = parsedStart ?? 0;
    const parsedEnd = parseTimelineDate(project.targetEndDate);
    const endMs = parsedEnd ?? 0;
    return {
      project,
      startMs,
      endMs,
      datesNeedReview: parsedStart === null || parsedEnd === null || parsedEnd < startMs,
    };
  });

  if (!rows.length) {
    return (
      <div role="status" className="m-3 flex flex-col items-start gap-3 rounded-control border border-line bg-bg p-5 sm:m-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-fg">No projects to place on the timeline</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            {activeFilterCount > 0
              ? 'Adjust the project filters or reset them to see the full portfolio.'
              : 'Create a project with start and target dates to plan its delivery.'}
          </p>
        </div>
        {activeFilterCount > 0 && (
          <Button type="button" variant="secondary" onClick={onClearFilters}>Reset filters</Button>
        )}
      </div>
    );
  }

  const scheduledRows = rows.filter(row => !row.datesNeedReview);
  if (!scheduledRows.length) return (
    <section data-ams-feature-slug="projects-gantt-timeline" aria-label="Project Gantt timeline" className="p-4 space-y-3">
      <DashboardEmptyState eyebrow="Recorded schedule" title="Project dates need review" description="A timeline requires a recorded start date and a target deadline on or after it. Open a project to review its schedule." icon={<CalendarDays size={17} />} />
      <div className="grid gap-2">{rows.map(row => <DashboardControl key={row.project.id} variant="action" size="standard" onClick={() => onOpenProject(row.project)}>{row.project.name}: {formatDate(row.project.startDate)} to {formatDate(row.project.targetEndDate)}</DashboardControl>)}</div>
    </section>
  );

  const scale=buildProjectTimelineScale(scheduledRows)!;
  const todayPosition=scale.position(todayMs);
  const todayInRange=todayPosition>=0&&todayPosition<100;
  const gridLines=()=>scale.ticks.filter(tick=>tick.left>0).map(tick=><span key={tick.key} className="ams-project-timeline-gridline" style={{left:tick.left+'%'}} aria-hidden="true"/>);
  return (
    <section className="ams-project-timeline" aria-label="Project Gantt timeline" data-ams-feature-slug="projects-gantt-timeline" data-ams-slug="projects-gantt-timeline">
      <div className="ams-project-timeline-toolbar">
        <div className="ams-project-timeline-range"><CalendarDays size={16} aria-hidden="true"/><div><strong>{scale.rangeLabel}</strong><span>{scale.unit} scale · {scheduledRows.length} scheduled {scheduledRows.length===1?'project':'projects'}</span></div></div>
        <div className="ams-project-timeline-legend">
          {PROJECT_STATUSES.map(status=><span key={status.value}><i className={PROJECT_TIMELINE_TONES[status.value].dot} aria-hidden="true"/>{status.label}</span>)}
        </div>
      </div>
      <div className="ams-project-timeline-scroll custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable project schedule">
        <div className="ams-project-timeline-grid" style={{'--ams-timeline-track-min':scale.minTrack+'px'} as React.CSSProperties}>
          <div className="ams-project-timeline-row ams-project-timeline-header">
            <div className="ams-project-timeline-sticky ams-project-timeline-heading">Project &amp; schedule</div>
            <div className="ams-project-timeline-axis">
              {scale.ticks.map(tick=><div key={tick.key} className="ams-project-timeline-tick" style={{left:tick.left+'%'}}><span>{tick.label}</span></div>)}
              {todayInRange&&<div className="ams-project-timeline-today ams-project-timeline-today-axis" style={{left:todayPosition+'%'}}><span>Today</span></div>}
            </div>
          </div>
          {rows.map(row=>{
            const tone=PROJECT_TIMELINE_TONES[row.project.status];
            const statusLabel=PROJECT_STATUSES.find(item=>item.value===row.project.status)?.label||row.project.status;
            const overdue=!row.datesNeedReview&&row.project.status!=='completed'&&row.endMs<todayMs;
            const title=row.project.name+': '+formatDate(row.project.startDate||'')+' to '+formatDate(row.project.targetEndDate||'');
            const bar=row.datesNeedReview?null:scale.bar(row.startMs,row.endMs);
            const dayCount=bar?Math.round((row.endMs-row.startMs)/dayMs)+1:0;
            const showBarLabel=!!bar&&scale.minTrack*bar.width/100>46;
            const progress=Number.isFinite(row.project.progressPercent)?row.project.progressPercent+'%':'Not recorded';
            return <div key={row.project.id} className="ams-project-timeline-row">
              <button type="button" onClick={()=>onOpenProject(row.project)} className="ams-project-timeline-sticky ams-project-timeline-project" aria-label={'Open project '+row.project.name} title={row.project.name}>
                <span className={'ams-project-timeline-status '+tone.dot} aria-hidden="true"/>
                <span className="ams-project-timeline-project-copy">
                  <strong>{row.project.name}</strong>
                  <span className="ams-project-timeline-meta">{row.project.teamLead||'Owner unassigned'} · {statusLabel} · {progress}</span>
                  <span className={'ams-project-timeline-dates '+(overdue?'text-danger':'')}>{row.project.startDate?formatDate(row.project.startDate):'Start date not set'} → {row.project.targetEndDate?formatDate(row.project.targetEndDate):'Deadline not set'}</span>
                </span>
                <ArrowUpRight size={14} className="ams-project-timeline-open" aria-hidden="true"/>
              </button>
              <div className="ams-project-timeline-track">
                {gridLines()}
                {todayInRange&&<span className="ams-project-timeline-today" style={{left:todayPosition+'%'}} aria-hidden="true"/>}
                {bar?<button type="button" onClick={()=>onOpenProject(row.project)} title={title+' · '+dayCount+' '+(dayCount===1?'day':'days')+' · '+progress} aria-label={'Open '+title+' · '+dayCount+' '+(dayCount===1?'day':'days')+' · '+progress} className={'ams-project-timeline-bar '+tone.bar+(showBarLabel?'':' ams-project-timeline-bar--narrow')} style={{left:bar.left+'%',width:bar.width+'%'}}>{showBarLabel&&<span>{progress}</span>}</button>:<button type="button" className="ams-project-timeline-missing" onClick={()=>onOpenProject(row.project)} aria-label={'Review dates for '+row.project.name}>Date range needs review <ArrowUpRight size={12} aria-hidden="true"/></button>}
              </div>
            </div>;
          })}
        </div>
      </div>
      <p className="ams-project-timeline-footer">Select a project row or timeline bar to open its existing detail view. Drag-and-drop status changes remain available in Kanban.</p>
    </section>
  );
};

const projectStatusClass = (status: ProjectStatus) => {
  if (status === 'completed') return 'border-success/30 bg-success/10 text-success';
  if (status === 'on_hold') return 'border-warning/30 bg-warning/10 text-warning';
  if (status === 'review') return 'border-warning/30 bg-warning/10 text-warning';
  if (status === 'in_progress') return 'border-accent/30 bg-accent/10 text-accent';
  return 'border-info/30 bg-info/10 text-info';
};

const healthClass = (health?: ProjectHealth) => {
  if (health === 'Good') return 'border-success/30 bg-success/10 text-success';
  if (health === 'At Risk') return 'border-warning/30 bg-warning/10 text-warning';
  if (health === 'Delayed' || health === 'Blocked') return 'border-danger/30 bg-danger/10 text-danger';
  return 'border-line bg-bg text-muted';
};

const priorityClass = (priority: TaskPriority) => {
  if (priority === 'urgent') return 'border-danger/30 bg-danger/10 text-danger';
  if (priority === 'high') return 'border-warning/30 bg-warning/10 text-warning';
  if (priority === 'medium') return 'border-info/30 bg-info/10 text-info';
  return 'border-line bg-bg text-muted';
};

const statusLabel = (status: ProjectStatus) =>
  PROJECT_STATUSES.find(item => item.value === status)?.label || status;

const priorityLabel = (priority: TaskPriority) =>
  TASK_PRIORITIES.find(item => item.value === priority)?.label || priority;

const taskStatusLabel = (status: TaskStatus) =>
  TASK_COLUMNS.find(item => item.id === status)?.label || status;

const initials = (value: string) =>
  value
    .split(/\s+/)
    .filter(Boolean)
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '—';

const PROJECT_KANBAN_COLUMNS: Array<{
  id: ProjectStatus;
  label: string;
  dot: string;
  description: string;
}> = [
  { id: 'planning', label: 'Planning', dot: 'bg-info', description: 'Discovery, scope, and setup' },
  { id: 'in_progress', label: 'In Progress', dot: 'bg-accent', description: 'Active delivery work' },
  { id: 'review', label: 'Review', dot: 'bg-warning', description: 'QA, feedback, and approval' },
  { id: 'completed', label: 'Completed', dot: 'bg-success', description: 'Delivered and handed over' },
  { id: 'on_hold', label: 'On Hold', dot: 'bg-warning', description: 'Paused pending a decision' },
];

const fieldClass =
  'mt-1 h-9 min-h-9 w-full rounded-control border border-line bg-bg px-3 text-xs text-fg outline-none transition-colors placeholder:text-muted focus:border-accent';

export const AdminProjects: React.FC = () => {
  const { matchesDate, matchesInterval, value: reportPeriodValue, enabled: reportPeriodEnabled, clearFilter: clearProjectPeriod } = useReportingPeriod();
  const { language } = useLanguage();
  const canManageProjects = hasAdminPermission('canManageProjects');
  const canDeleteSprintTask=canRemoveProjectTask(getAdminSession()?.user);
  const canReadClients = hasAdminPermission('canManageClients') || hasAdminPermission('canManageCrm');
  const currentAmsRole = getAmsRole(getAdminSession()?.user);
  const canCreatePortfolioProject=canManageProjects&&['Admin','OperationsAdmin','PM'].includes(currentAmsRole);
  const canAccessDocuments = canAccessAmsRoute(currentAmsRole, '/admin/documents');
  const canManageKanbanTasks = hasAdminPermission('canManageKanbanTasks');
  const canManageTasks = canManageKanbanTasks;
  const [searchParams, setSearchParams] = useSearchParams();
  const currency: CurrencyCode = 'IDR'; // ProjectStore budgets and payment triggers are native IDR.
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectExpenses, setProjectExpenses] = useState<any[] | null>(null);
  const [expenseLoading, setExpenseLoading] = useState(true);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverMode, setServerMode] = useState(false);
  const serverModeRef = React.useRef(false);
  const setServerConnected = (connected: boolean) => {
    serverModeRef.current = connected;
    setServerMode(connected);
  };
  const [saving, setSaving] = useState(false);
  const [clientOptions, setClientOptions] = useState<AgencyClient[]>([]);
  const [clientOptionsLoading, setClientOptionsLoading] = useState(false);
  const [clientOptionsError, setClientOptionsError] = useState<string | null>(null);
  const [clientOptionsLoaded, setClientOptionsLoaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimeoutRef = React.useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const registryAccountId = String(getAdminSession()?.user?.id || '');
  const [registryPrefs] = useState(() => readProjectRegistryPreferences(registryAccountId));
  const [projectSearch, setProjectSearch] = useState(registryPrefs.search);
  const [projectStatusFilter, setProjectStatusFilter] = useState(registryPrefs.status);
  const [projectHealthFilter, setProjectHealthFilter] = useState(registryPrefs.health);
  const [projectClientFilter, setProjectClientFilter] = useState(registryPrefs.client);
  const [projectOwnerFilter, setProjectOwnerFilter] = useState(registryPrefs.owner);
  const [projectServiceFilter, setProjectServiceFilter] = useState(registryPrefs.service);
  const [projectDeadlineFilter, setProjectDeadlineFilter] = useState<ProjectDeadlineFilter>(['all','overdue','next-7-days','days-8-30','no-deadline'].includes(registryPrefs.deadline) ? registryPrefs.deadline as ProjectDeadlineFilter : 'all');
  const [projectSort, setProjectSort] = useState(['updated','name','deadline','health','progress','budget'].includes(registryPrefs.sort) ? registryPrefs.sort : 'updated');
  const [projectTablePage, setProjectTablePage] = useState(1);
  const [projectTablePageSize, setProjectTablePageSize] = useState(10);
  const [budgetTablePage, setBudgetTablePage] = useState(1);
  const [budgetTablePageSize, setBudgetTablePageSize] = useState(10);
  const [archiveTablePage, setArchiveTablePage] = useState(1);
  const [archiveTablePageSize, setArchiveTablePageSize] = useState(10);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveHealthFilter, setArchiveHealthFilter] = useState('');
  const [projectLayout, setProjectLayout] = useState<ProjectLayout>(
    getProjectRegistryLayout(searchParams.get('layout'))
  );
  const projectKanbanScrollRef = useDragToScroll<HTMLDivElement>();
  const taskKanbanScrollRef = useDragToScroll<HTMLDivElement>();

  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(null);
  const [dragOverProjectStatus, setDragOverProjectStatus] = useState<ProjectStatus | null>(null);
  const [movingProjectId, setMovingProjectId] = useState<string | null>(null);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  const [updatingSubtaskId, setUpdatingSubtaskId] = useState<string | null>(null);
  const [taskSearch, setTaskSearch] = useState('');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState('');
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState('');
  const [taskSort, setTaskSort] = useState('priority');
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverTaskStatus, setDragOverTaskStatus] = useState<TaskStatus | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<ProjectRecord | null>(null);
  const [selectedTask, setSelectedTask] = useState<ProjectTask | null>(null);
  const [pendingReviewTask, setPendingReviewTask] = useState<{ projectId: string; taskId: string } | null>(null);
  const [projectDrawerOpen, setProjectDrawerOpen] = useState(false);
  const [guidedProjectOpen,setGuidedProjectOpen]=useState(false);
  const [inlineTimePrompt,setInlineTimePrompt]=useState<InlineTaskPrompt|null>(null);
  const [inlineTimeRevision,setInlineTimeRevision]=useState(0);
  const createProjectRequestHandled = React.useRef(false);
  const [requestedCreateClientId,setRequestedCreateClientId]=useState('');
  const [taskDrawerOpen, setTaskDrawerOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(null);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [deleteProject, setDeleteProject] = useState<ProjectRecord | null>(null);
  const [deleteTask, setDeleteTask] = useState<ProjectTask | null>(null);
  const [deletingProjectRecord, setDeletingProjectRecord] = useState(false);
  const [deletingTaskRecord, setDeletingTaskRecord] = useState(false);
  const projectReadSequence = React.useRef(0);
  const projectReadsInFlight = React.useRef(0);
  const projectLastReadAt = React.useRef(0);
  const projectMounted = React.useRef(false);
  const projectBusy = React.useRef(false);
  projectBusy.current = saving || Boolean(movingProjectId || movingTaskId || updatingSubtaskId || draggingProjectId || draggingTaskId || deletingProjectRecord || deletingTaskRecord || projectDrawerOpen || guidedProjectOpen || inlineTimePrompt || taskDrawerOpen || deleteProject || deleteTask || selectedProject || selectedTask);


  const requestedView = searchParams.get('projects');
  const view: ProjectsView = requestedView === 'overview' || (!requestedView && getProjectsDefaultView(searchParams) === 'overview')
    ? 'overview'
    : requestedView === 'planning-delivery'
      ? 'planning-delivery'
      : requestedView === 'resources' || requestedView === 'content-campaigns' || requestedView === 'controls'
        ? requestedView
        : requestedView === 'sprint' || requestedView === 'budget' || requestedView === 'archived'
          ? requestedView
          : 'all';
  const registryStatusView = requestedView && ['planning', 'active', 'on-hold', 'completed'].includes(requestedView)
    ? requestedView
    : null;
  React.useEffect(() => {
    if (registryStatusView) setProjectStatusFilter('');
    setProjectTablePage(1);
  }, [registryStatusView]);
  React.useEffect(() => { if(view==='all') writeProjectRegistryPreferences(registryAccountId,{search:projectSearch,status:projectStatusFilter,health:projectHealthFilter,client:projectClientFilter,owner:projectOwnerFilter,service:projectServiceFilter,deadline:projectDeadlineFilter,sort:projectSort}); },[view,registryAccountId,projectSearch,projectStatusFilter,projectHealthFilter,projectClientFilter,projectOwnerFilter,projectServiceFilter,projectDeadlineFilter,projectSort]);

  const projectBreadcrumb = (() => {
    const base = ['Kapitech Agency', 'Projects'];
    if (view === 'overview') return [...base, 'Overview'];
    if (view === 'all' || view === 'archived') {
      const lifecycleLabels: Record<string, string> = { all:'All Projects', planning:'Planning', active:'Active Projects', 'on-hold':'On Hold', completed:'Completed', archived:'Archived' };
      return [...base,'Project Registry',lifecycleLabels[view === 'archived' ? 'archived' : registryStatusView || 'all']];
    }
    if (view === 'sprint') return [...base,'Tasks & Execution','Sprint & Delivery'];
    if (view === 'budget') return [...base,'Project Controls','Budget & Actuals'];
    const workspace = view as DeliveryWorkspace;
    const labels: Record<DeliveryWorkspace,string> = {'planning-delivery':'Planning & Delivery', 'content-campaigns':'Content & Campaigns', resources:'Project Resources', controls:'Project Controls'};
    const worksheet = resolveDeliveryWorksheet(workspace, searchParams.get(deliveryParams[workspace].view));
    return [...base, labels[workspace], deliveryWorksheets[workspace].find(item => item.key === worksheet)?.label || 'Overview'];
  })();
  const selectedProjectSlug = searchParams.get('project') || '';
  const planningWorksheetHref = (worksheet: PlanningWorkspaceView) => {
    const next = new URLSearchParams(searchParams);
    next.set('projects', 'planning-delivery');
    next.set('planningView', worksheet);
    return '/admin/projects?' + next.toString();
  };

  React.useEffect(() => {
    if (requestedView && !['overview', 'all', 'sprint', 'budget', 'archived', 'planning-delivery', 'resources', 'content-campaigns', 'controls', 'planning', 'active', 'on-hold', 'completed'].includes(requestedView)) {
      const next = new URLSearchParams(searchParams);
      next.delete('projects');
      setSearchParams(next, { replace: true });
    }
  }, [requestedView, searchParams, setSearchParams]);

  React.useEffect(() => {
    const requestedLayout = searchParams.get('layout');
    setProjectLayout(getProjectRegistryLayout(requestedLayout));
  }, [searchParams]);

  React.useEffect(() => {
    const currentPlanningView = searchParams.get('planningView');
    const supportedPlanningViews: readonly string[] = ['brief', 'milestones', 'timeline'];

    if (view === 'planning-delivery') {
      if (currentPlanningView && !supportedPlanningViews.includes(currentPlanningView)) {
        const next = new URLSearchParams(searchParams);
        next.set('planningView', 'brief');
        setSearchParams(next, { replace: true });
      }
      return;
    }

    if (currentPlanningView) {
      const next = new URLSearchParams(searchParams);
      next.delete('planningView');
      setSearchParams(next, { replace: true });
    }
  }, [view, searchParams, setSearchParams]);

  const [projectForm, setProjectForm] = useState({
    name: '',
    clientId: '',
    clientName: '',
    clientCompany: '',
    clientEmail: '',
    serviceCategory: '',
    budget: '',
    progressPercent: '0',
    startDate: todayIso(),
    targetEndDate: todayIso(),
    teamLead: '',
    teamMembers: '',
    techStack: '',
    repositoryUrl: '',
    figmaUrl: '',
    liveStagingUrl: '',
    notes: '',
    status: 'planning' as ProjectStatus,
    health: '' as ProjectHealth|'',
  });

  const [planMilestones,setPlanMilestones]=useState<AgencyProject['milestones']>([]);
  const taskRequestId=React.useRef('');
  const [taskAssignees, setTaskAssignees] = useState<Array<{ id: string; name: string; username: string; role: string; division: string; imageUrl?:string }>>([]);

  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    projectId: '',
    assignee: '',
    priority: 'medium' as TaskPriority,
    status: 'todo' as TaskStatus,
    dueDate: todayIso(),
    tags: '',
    subtasks: '', dependencyIds:[] as string[],milestoneId:'',
  });

  const loadProjectClients = React.useCallback(async () => {
    if (!canReadClients) return;
    setClientOptionsLoading(true);
    setClientOptionsError(null);
    try {
      const response = await api.clients.getAll();
      if (!response.success || !Array.isArray(response.data?.clients)) {
        setClientOptionsError(response.error || 'Client records could not be loaded.');
        return;
      }
      setClientOptions(response.data.clients as AgencyClient[]);
    } catch (error) {
      setClientOptionsError(error instanceof Error ? error.message : 'Client records could not be loaded.');
    } finally {
      setClientOptionsLoaded(true);
      setClientOptionsLoading(false);
    }
  }, [canReadClients]);

  const showToast = (message: string) => {
    if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current);
    setToast(message);
    toastTimeoutRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimeoutRef.current = null;
    }, 3200);
  };

  const syncProjects = async (showLoading = true, background = false) => {
    if (background && (projectBusy.current || projectReadsInFlight.current > 0 || document.querySelector('[role="dialog"][aria-modal="true"]'))) return false;
    const sequence = ++projectReadSequence.current;
    projectReadsInFlight.current += 1;
    projectLastReadAt.current = Date.now();
    if (showLoading) setLoading(true);
    try {
      const response = await api.projects.getAll();
      if (!projectMounted.current || sequence !== projectReadSequence.current || (background && (projectBusy.current || document.querySelector('[role="dialog"][aria-modal="true"]')))) return false;
      // An empty array is a valid server response. Never replace it with demo records.
      if (response.success && Array.isArray(response.data?.projects)) {
        const serverProjects = response.data.projects.map(normalizeProject);
        setProjects(serverProjects);
        setServerConnected(true);
        setError(null);
        return true;
      }

      setError(response.error || 'Project service is unavailable. Retry after the connection is restored.');
      if (!serverModeRef.current) {
        setServerConnected(false);
        setProjects([]);
      }
      return false;
    } catch (requestError) {
      if (!projectMounted.current || sequence !== projectReadSequence.current || (background && (projectBusy.current || document.querySelector('[role="dialog"][aria-modal="true"]')))) return false;
      setError(requestError instanceof Error
        ? requestError.message
        : 'Project service is unavailable. Retry after the connection is restored.');
      if (!serverModeRef.current) {
        setServerConnected(false);
        setProjects([]);
      }
      return false;
    } finally {
      projectReadsInFlight.current -= 1;
      if (showLoading && projectMounted.current) setLoading(false);
    }
  };

  useLiveRefresh(['projects','tasks','people'],()=>syncProjects(false,true),{defer:()=>projectBusy.current||projectReadsInFlight.current>0});
  React.useEffect(() => {
    projectMounted.current = true;
    void syncProjects();
    return () => {
      projectMounted.current = false;
      if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  React.useEffect(() => {
    let mounted = true;
    api.finance.getExpenses()
      .then((response) => {
        if (!mounted) return;
        if (response.success && Array.isArray(response.data?.expenses)) {
          setProjectExpenses(response.data.expenses);
          setExpenseError(null);
        } else {
          setProjectExpenses(null);
          setExpenseError(response.error || 'Finance expense records are unavailable for this role.');
        }
      })
      .catch((requestError) => {
        if (!mounted) return;
        setProjectExpenses(null);
        setExpenseError(requestError instanceof Error ? requestError.message : 'Finance expense records are unavailable.');
      })
      .finally(() => { if (mounted) setExpenseLoading(false); });
    return () => { mounted = false; };
  }, []);

  React.useEffect(() => {
    if (!canManageKanbanTasks) return;
    let mounted = true;
    void api.auth.getTaskAssignees().then(response => {
      if (!mounted) return;
      if (response.success && Array.isArray(response.data?.assignees)) {
        setTaskAssignees(response.data.assignees);
      }
    }).catch(() => {
      if (mounted) setTaskAssignees([]);
    });
    return () => {
      mounted = false;
    };
  }, [canManageKanbanTasks]);

  useLiveRefresh(['profile'],async()=>{if(!canManageKanbanTasks)return;const response=await api.auth.getTaskAssignees();if(!projectMounted.current)return;if(response.success&&Array.isArray(response.data?.assignees))setTaskAssignees(response.data.assignees);else setTaskAssignees(rows=>rows.map(({imageUrl,...rest})=>rest));},{defer:()=>projectBusy.current||projectReadsInFlight.current>0});

  const activeProjects = useMemo(
    () => projects.filter(project => project.status !== 'completed' && matchesInterval(project.startDate, project.targetEndDate, project.createdAt)),
    [projects, matchesInterval]
  );

  const archivedProjects = useMemo(
    () => projects.filter(project => project.status === 'completed' && matchesInterval(project.startDate, project.targetEndDate, project.createdAt)),
    [projects, matchesInterval]
  );

  const filteredArchivedProjects = useMemo(() => {
    const query = archiveSearch.trim().toLowerCase();
    return archivedProjects.filter(project => {
      const matchesQuery =
        !query ||
        [project.name, project.clientCompany, project.teamLead, project.slug]
          .join(' ')
          .toLowerCase()
          .includes(query);
      const matchesHealth = !archiveHealthFilter || project.health === archiveHealthFilter || (archiveHealthFilter==='unassessed'&&!project.health);
      return matchesQuery && matchesHealth;
    });
  }, [archivedProjects, archiveSearch, archiveHealthFilter]);

  const archiveStats = useMemo(() => {
    const totalValue = archivedProjects.reduce((sum, project) => sum + project.budget, 0);
    const averageProgress = archivedProjects.length
      ? Math.round(archivedProjects.reduce((sum, project) => sum + project.progressPercent, 0) / archivedProjects.length)
      : 0;
    const clients = new Set(archivedProjects.map(project => project.clientCompany).filter(Boolean)).size;
    return { totalValue, averageProgress, clients };
  }, [archivedProjects]);

  const projectFilterOptions = useMemo(() => {
    const clients = Array.from(new Set<string>(projects.map(project => project.clientCompany).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b));
    const owners = Array.from(new Set<string>(projects.map(project => project.teamLead).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b));
    const services = Array.from(new Set<string>(projects.map(project => String(project.serviceCategory || '').trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b));
    return { clients, owners, services };
  }, [projects]);

  const activeProjectFilters = [
    projectSearch,
    projectStatusFilter,
    projectHealthFilter,
    projectClientFilter,
    projectOwnerFilter,
    projectServiceFilter,
    projectDeadlineFilter === 'all' ? '' : projectDeadlineFilter,
  ].filter(Boolean).length + Number(reportPeriodEnabled);

  const projectFilterToday = todayIso();
  const filteredProjects = useMemo(() => {
    const query = projectSearch.trim().toLowerCase();
    const result = projects.filter(project => {
      const matchesQuery =
        !query ||
        [
          project.name,
          project.clientCompany,
          project.clientName,
          project.teamLead,
          project.serviceCategory,
          project.slug,
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      const matchesStatus = !projectStatusFilter || project.status === projectStatusFilter;
      const matchesRegistryStatus = !registryStatusView || (
        registryStatusView === 'planning' ? project.status === 'planning'
          : registryStatusView === 'active' ? project.status === 'in_progress' || project.status === 'review'
            : registryStatusView === 'on-hold' ? project.status === 'on_hold'
              : project.status === 'completed'
      );
      const matchesHealth = !projectHealthFilter || project.health === projectHealthFilter || (projectHealthFilter==='unassessed'&&!project.health);
      const matchesClient = !projectClientFilter || project.clientCompany === projectClientFilter;
      const matchesOwner = !projectOwnerFilter || project.teamLead === projectOwnerFilter;
      const matchesService = !projectServiceFilter || String(project.serviceCategory || '').trim() === projectServiceFilter;
      const matchesDeadline = view !== 'all' || matchesProjectDeadlineFilter(project, projectDeadlineFilter, projectFilterToday);
      const matchesPeriod = matchesInterval(project.startDate, project.targetEndDate, project.createdAt);
      return matchesQuery && matchesStatus && matchesRegistryStatus && matchesHealth && matchesClient && matchesOwner && matchesService && matchesDeadline && matchesPeriod;
    });

    return [...result].sort((a, b) => {
      if (projectSort === 'name') return a.name.localeCompare(b.name);
      if (projectSort === 'progress') return b.progressPercent - a.progressPercent;
      if (projectSort === 'budget') return b.budget - a.budget;
      if (projectSort === 'deadline') return (validDeliveryDate(a.targetEndDate) ? a.targetEndDate : '9999-12-31').localeCompare(validDeliveryDate(b.targetEndDate) ? b.targetEndDate : '9999-12-31');
      if (projectSort === 'health') { const rank = (health?: ProjectHealth) => health === 'Blocked' ? 0 : health === 'Delayed' ? 1 : health === 'At Risk' ? 2 : health === 'Good' ? 4 : 3; return rank(a.health) - rank(b.health) || a.name.localeCompare(b.name); }
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });
  }, [
    projects,
    projectSearch,
    projectStatusFilter,
    registryStatusView,
    projectHealthFilter,
    projectClientFilter,
    projectOwnerFilter,
    projectServiceFilter,
    projectDeadlineFilter,
    projectFilterToday,
    view,
    projectSort,
    matchesInterval,
  ]);

  const projectTablePageCount = Math.max(1, Math.ceil(filteredProjects.length / projectTablePageSize));
  const pagedProjectTableRows = filteredProjects.slice((projectTablePage - 1) * projectTablePageSize, projectTablePage * projectTablePageSize);
  React.useEffect(() => { setProjectTablePage((page) => Math.min(page, projectTablePageCount)); }, [projectTablePageCount]);
  React.useEffect(() => { setProjectTablePage(1); }, [projectSearch, projectStatusFilter, registryStatusView, projectHealthFilter, projectClientFilter, projectOwnerFilter, projectServiceFilter, projectDeadlineFilter, projectSort, reportPeriodValue, reportPeriodEnabled]);


  const clearProjectFilters = () => {
    clearProjectPeriod();
    setProjectSearch('');
    setProjectStatusFilter('');
    setProjectHealthFilter('');
    setProjectClientFilter('');
    setProjectOwnerFilter('');
    setProjectServiceFilter('');
    setProjectDeadlineFilter('all');
    setProjectSort('updated');
  };

  const selectedSprintProject = useMemo(() => {
    if (selectedProjectSlug) return projects.find(project => project.slug === selectedProjectSlug || project.id === selectedProjectSlug) || null;
    return (
      activeProjects[0] ||
      projects[0] ||
      null
    );
  }, [activeProjects, projects, selectedProjectSlug]);

  React.useEffect(() => {
    if (!selectedTask) return;
    const latestTask = selectedSprintProject?.tasks.find(task => task.id === selectedTask.id);
    if (!latestTask) {
      setSelectedTask(null);
      return;
    }
    setSelectedTask(current => current && current.id === latestTask.id && current !== latestTask ? latestTask : current);
  }, [selectedSprintProject, selectedTask?.id]);

  React.useEffect(() => {
    if (view !== 'sprint') setSelectedTask(null);
  }, [view]);

  // Wait for the routed project context before opening its existing task drawer.
  React.useEffect(() => {
    if (view !== 'sprint' || !pendingReviewTask || selectedSprintProject?.id !== pendingReviewTask.projectId) return;
    const task = selectedSprintProject.tasks.find(item => item.id === pendingReviewTask.taskId);
    if (task) setSelectedTask(task);
    setPendingReviewTask(null);
  }, [view, selectedSprintProject, pendingReviewTask]);

  const taskAssigneeOptions = useMemo(() => {
    if (!selectedSprintProject) return [];
    return Array.from(
      new Set<string>(
        selectedSprintProject.tasks
          .map(task => task.assignedTo)
          .filter((value): value is string => Boolean(value))
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [selectedSprintProject]);

  const visibleTasks = useMemo(() => {
    if (!selectedSprintProject) return [];
    const query = taskSearch.trim().toLowerCase();
    return selectedSprintProject.tasks
      .filter(task => {
        const matchesQuery =
          !query ||
          [task.title, task.description || '', task.assignedTo, ...(task.tags || [])]
            .join(' ')
            .toLowerCase()
            .includes(query);
        const matchesPriority = !taskPriorityFilter || task.priority === taskPriorityFilter;
        const matchesAssignee = !taskAssigneeFilter || task.assignedTo === taskAssigneeFilter;
        return matchesQuery && matchesPriority && matchesAssignee && matchesDate(task.dueDate || task.createdAt);
      })
      .sort((a, b) => {
        if (taskSort === 'due') {
          return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')
            || a.title.localeCompare(b.title);
        }
        if (taskSort === 'title') return a.title.localeCompare(b.title);
        if (taskSort === 'created') {
          return (b.createdAt || '').localeCompare(a.createdAt || '')
            || a.title.localeCompare(b.title);
        }

        // The board renders one lane per status. Keep the comparator transitive,
        // then sort each lane by priority and due date.
        const statusOrder = TASK_COLUMNS.findIndex(column => column.id === a.status)
          - TASK_COLUMNS.findIndex(column => column.id === b.status);
        if (statusOrder !== 0) return statusOrder;

        return PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]
          || (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')
          || a.title.localeCompare(b.title);
      });
  }, [selectedSprintProject, taskSearch, taskPriorityFilter, taskAssigneeFilter, taskSort, matchesDate]);

  const activeTaskFilters = [taskSearch, taskPriorityFilter, taskAssigneeFilter].filter(Boolean).length;

  const sprintStats = useMemo(() => {
    const tasks = selectedSprintProject?.tasks || [];
    const done = tasks.filter(task => task.status === 'done').length;
    const open = tasks.length - done;
    const overdue = tasks.filter(task => task.status !== 'done' && isOverdue(task.dueDate)).length;
    const review = tasks.filter(task => task.status === 'review').length;
    return {
      total: tasks.length,
      done,
      open,
      overdue,
      review,
      completion: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
    };
  }, [selectedSprintProject]);

  const metrics = useMemo(() => {
    const value = activeProjects.reduce((sum, project) => sum + project.budget, 0);
    const totalProgress = activeProjects.reduce((sum, project) => sum + project.progressPercent, 0);
    const averageProgress = activeProjects.length ? Math.round(totalProgress / activeProjects.length) : 0;
    const risks = activeProjects.filter(project => hasRecordedProjectRisk(project.health)).length;
    const unassessed = activeProjects.filter(project => !recordedProjectHealth(project.health)).length;
    const openTasks = activeProjects.reduce(
      (sum, project) => sum + project.tasks.filter(task => task.status !== 'done').length,
      0
    );
    const assignedPeople = new Set(
      activeProjects.flatMap(project => [project.teamLead, ...project.teamMembers]).filter(Boolean)
    );
    const milestonesAtRisk = activeProjects.reduce(
      (sum, project) =>
        sum +
        project.milestones.filter(
          milestone =>
            !milestone.completed &&
            isOverdue(milestone.dueDate)
        ).length,
      0
    );
    return {
      value,
      averageProgress,
      risks,
      unassessed,
      openTasks,
      assignedPeople: assignedPeople.size,
      milestonesAtRisk,
    };
  }, [activeProjects]);

  const overviewAttentionProjects = useMemo(() => activeProjects
    .map((project) => {
      const issues: string[] = [];
      if (hasRecordedProjectRisk(project.health)) issues.push(projectHealthLabel(project.health)+' (recorded)');
      if (!recordedProjectHealth(project.health)) issues.push('Health not assessed');
      if (isOverdue(project.targetEndDate || '')) issues.push('Past target date');
      if (project.tasks.some(task=>task.status!=='done'&&task.dependencyBlocked)) issues.push('Blocked task');
      if (project.tasks.some((task) => task.status !== 'done' && isOverdue(task.dueDate))) issues.push('Overdue task');
      if (project.milestones.some((milestone) => !milestone.completed && isOverdue(milestone.dueDate))) issues.push('Overdue milestone');
      return { project, issues };
    })
    .filter((item) => item.issues.length > 0)
    .sort((left, right) =>
      (left.project.targetEndDate || '9999-12-31').localeCompare(right.project.targetEndDate || '9999-12-31')
    ),
  [activeProjects]);

  const overviewMilestoneQueue = useMemo(() => activeProjects.flatMap(project => project.milestones
    .filter(milestone => !milestone.completed && validDeliveryDate(milestone.dueDate))
    .map(milestone => ({ project, milestone }))).sort((a,b)=>a.milestone.dueDate.localeCompare(b.milestone.dueDate)), [activeProjects]);

  const overviewReviewTasks = useMemo(() => activeProjects.flatMap(project =>
    project.tasks.filter(task => task.status === 'review').map(task => ({ project, task }))
  ).sort((left, right) => (left.task.dueDate || '9999-12-31').localeCompare(right.task.dueDate || '9999-12-31')), [activeProjects]);

  const projectOverviewStatuses = useMemo(() => [
    { key: 'planning', label: 'Planning', count: projects.filter((project) => project.status === 'planning').length },
    { key: 'active', label: 'Active', count: projects.filter((project) => project.status === 'in_progress' || project.status === 'review').length },
    { key: 'on-hold', label: 'On hold', count: projects.filter((project) => project.status === 'on_hold').length },
    { key: 'completed', label: 'Completed', count: projects.filter((project) => project.status === 'completed').length },
  ], [projects]);

  const recordedExpenseTotals = useMemo(() => {
    if (projectExpenses === null) return null;
    const totals = new Map<string, { amount: number; count: number }>();
    projectExpenses.forEach((expense) => {
      const projectId = String(expense.projectId || '').trim();
      const status = String(expense.status || '').toLowerCase();
      const expenseCurrency = String(expense.currency || 'IDR').toUpperCase();
      if (!projectId || ['voided', 'cancelled', 'canceled', 'deleted'].includes(status) || expenseCurrency !== currency.toUpperCase()) return;
      const current = totals.get(projectId) || { amount: 0, count: 0 };
      current.amount += Math.max(0, toFiniteNumber(expense.amount));
      current.count += 1;
      totals.set(projectId, current);
    });
    return totals;
  }, [projectExpenses, currency]);

  const getRecordedExpense = (projectId: string) => {
    if (recordedExpenseTotals === null) return null;
    return recordedExpenseTotals.get(projectId)?.amount || 0;
  };

  const budgetRows = useMemo(
    () => filteredProjects.map((project) => {
      const actual = getRecordedExpense(project.id);
      return {
        project,
        actual,
        remaining: actual === null ? null : project.budget - actual,
        variance: actual === null ? null : project.budget - actual,
        expenseCount: recordedExpenseTotals?.get(project.id)?.count || 0,
      };
    }),
    [filteredProjects, recordedExpenseTotals]
  );

  const budgetTablePageCount = Math.max(1, Math.ceil(budgetRows.length / budgetTablePageSize));
  const pagedBudgetRows = budgetRows.slice((budgetTablePage - 1) * budgetTablePageSize, budgetTablePage * budgetTablePageSize);
  const archiveTablePageCount = Math.max(1, Math.ceil(filteredArchivedProjects.length / archiveTablePageSize));
  const pagedArchiveTableRows = filteredArchivedProjects.slice((archiveTablePage - 1) * archiveTablePageSize, archiveTablePage * archiveTablePageSize);
  React.useEffect(() => { setBudgetTablePage((page) => Math.min(page, budgetTablePageCount)); }, [budgetTablePageCount]);
  React.useEffect(() => { setBudgetTablePage(1); }, [currency, projectSearch, projectStatusFilter, projectHealthFilter, projectClientFilter, projectOwnerFilter, projectSort]);
  React.useEffect(() => { setArchiveTablePage((page) => Math.min(page, archiveTablePageCount)); }, [archiveTablePageCount]);
  React.useEffect(() => { setArchiveTablePage(1); }, [archiveSearch, archiveHealthFilter]);

  const openProjectDetail = (project: ProjectRecord) => {
    setSelectedProject(project);
    const next = new URLSearchParams(searchParams);
    next.set('project', project.slug);
    if (!next.get('projects')) next.set('projects', view);
    setSearchParams(next, { replace: true });
  };

  const clearProjectSelection = () => {
    setSelectedProject(null);
    const next = new URLSearchParams(searchParams);
    next.delete('project');
    if (view === 'all' && !next.get('projects')) next.set('projects', 'all');
    setSearchParams(next, { replace: true });
  };

  const openNewProject = (_status: ProjectStatus = 'planning') => {
    if(!canCreatePortfolioProject||saving)return;
    setRequestedCreateClientId('');setGuidedProjectOpen(true);void loadProjectClients();
  };

  React.useEffect(() => {
    const requestedCreate = searchParams.get('create') === '1';
    if (!requestedCreate) {
      createProjectRequestHandled.current = false;
      return;
    }
    if (createProjectRequestHandled.current) return;

    createProjectRequestHandled.current = true;
    const next = new URLSearchParams(searchParams);
    const clientId = searchParams.get('clientId') || '';
    next.delete('create');
    next.delete('clientId');
    setSearchParams(next, { replace: true });

    if (canCreatePortfolioProject) { openNewProject(); if(canReadClients && clientId) setRequestedCreateClientId(clientId); }
  }, [searchParams, setSearchParams, canCreatePortfolioProject]);

  // Prefill only a canonical client returned from the existing authorized source.
  // A URL never creates a client, changes a record or overrides manual edits.
  React.useEffect(()=>{
    if (!requestedCreateClientId || !projectDrawerOpen || editingProject) return;
    if (clientOptionsLoading || !clientOptionsLoaded) return;
    const selected = !clientOptionsError ? clientOptions.find(client=>client.id===requestedCreateClientId) : undefined;
    if(selected) setProjectForm(current=>current.clientId || current.clientCompany || current.clientName || current.clientEmail ? current : {...current,clientId:selected.id,clientName:selected.name,clientCompany:selected.company,clientEmail:selected.email});
    else showToast('Linked client could not be verified. Choose an available account or enter contact details manually.');
    setRequestedCreateClientId('');
  },[requestedCreateClientId,projectDrawerOpen,editingProject,clientOptionsLoading,clientOptionsLoaded,clientOptionsError,clientOptions]);

  const openEditProject = (project: ProjectRecord) => {
    if (!canManageProjects || saving) return;
    if((project.executionPlanVersion||project.sourceContractId)&&['review','completed'].includes(project.status)){showToast('This project is locked for delivery review or closure. Open Project Controls to continue.');return;}
    setEditingProject(project);setPlanMilestones(project.milestones.map(m=>({...m})));
    setProjectForm({
      name: project.name,
      clientId: project.clientId || '',
      clientName: project.clientName,
      clientCompany: project.clientCompany,
      clientEmail: project.clientEmail,
      serviceCategory: project.serviceCategory,
      budget: String(project.budget || ''),
      progressPercent: String(project.progressPercent),
      startDate: project.startDate || todayIso(),
      targetEndDate: project.targetEndDate || todayIso(),
      teamLead: project.teamLead,
      teamMembers: project.teamMembers.join(', '),
      techStack: project.techStack.join(', '),
      repositoryUrl: project.repositoryUrl || '',
      figmaUrl: project.figmaUrl || '',
      liveStagingUrl: project.liveStagingUrl || '',
      notes: project.notes || '',
      status: project.status,
      health: project.health || '',
    });
    setProjectDrawerOpen(true);
    void loadProjectClients();
  };

  const saveProject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageProjects || saving) return;
    if (!projectForm.name.trim() || !projectForm.clientCompany.trim()) {
      showToast('Project name and client company are required.');
      return;
    }

    const budget = Number(projectForm.budget || 0);
    const progress = Number(projectForm.progressPercent || 0);
    if (!Number.isFinite(budget) || budget < 0 || budget > 100_000_000_000 || !Number.isFinite(progress) || progress < 0 || progress > 100) {
      showToast('Enter a valid budget and progress between 0 and 100%.');
      return;
    }
    if (projectForm.startDate && projectForm.targetEndDate && projectForm.targetEndDate < projectForm.startDate) {
      showToast('Project deadline must be on or after the start date.');
      return;
    }

    const now = new Date().toISOString();
    const slug = slugify(projectForm.name);
    const projectDraft: ProjectRecord = normalizeProject({
      ...(editingProject || {}),
      id: editingProject?.id || '',
      name: projectForm.name.trim(),
      clientId: projectForm.clientId || undefined,
      clientName: projectForm.clientName.trim(),
      clientCompany: projectForm.clientCompany.trim(),
      clientEmail: projectForm.clientEmail.trim(),
      serviceCategory: projectForm.serviceCategory.trim(),
      budget,
      progressPercent: progress,
      startDate: projectForm.startDate,
      targetEndDate: projectForm.targetEndDate,
      teamLead: projectForm.teamLead.trim(),
      teamLeadUserId:taskAssignees.filter(u=>u.name===projectForm.teamLead.trim()).length===1?taskAssignees.find(u=>u.name===projectForm.teamLead.trim())!.id:editingProject?.teamLead===projectForm.teamLead?editingProject?.teamLeadUserId:undefined,
      teamMembers: projectForm.teamMembers.split(',').map(item => item.trim()).filter(Boolean),
      techStack: projectForm.techStack.split(',').map(item => item.trim()).filter(Boolean),
      repositoryUrl: projectForm.repositoryUrl.trim() || undefined,
      figmaUrl: projectForm.figmaUrl.trim() || undefined,
      liveStagingUrl: projectForm.liveStagingUrl.trim() || undefined,
      notes: projectForm.notes.trim() || undefined,
      status: projectForm.status,
      health: projectForm.health || undefined,
      createdAt: editingProject?.createdAt || now,
      // Preserve the server timestamp as the optimistic-concurrency token on edits.
      // The server will issue the new updatedAt value after a successful write.
      updatedAt: editingProject?.updatedAt || now,
      milestones:planMilestones,
      tasks: editingProject?.tasks || [],
      slug,
    });

    setSaving(true);
    let savedToData = false;
    try {
      const {tasks:existingTasks,...payload}=projectDraft;
      const response = editingProject
        ? await api.projects.update(editingProject.id, payload)
        : await api.projects.create(payload);

      if (response.success) {
        const persistedProject = response.data?.project ? normalizeProject(response.data.project) : null;
        if (!persistedProject) {
          await syncProjects(false);
          showToast(language === 'id'
            ? 'Server tidak mengembalikan data proyek yang tersimpan. Periksa daftar proyek sebelum mencoba lagi.'
            : 'The server did not return the saved project record. Review the refreshed project list before retrying.');
          return;
        }
        setServerConnected(true);
        setProjects(current => editingProject
          ? current.map(item => item.id === editingProject.id ? persistedProject : item)
          : [persistedProject, ...current.filter(item => item.id !== persistedProject.id)]);
        await syncProjects(false);
        showToast(language === 'id' ? 'Proyek berhasil disimpan.' : 'Project saved.');
        savedToData = true;
      } else {
        if (isUnknownMutationOutcome(response)) {
          await syncProjects(false);
          setProjectDrawerOpen(false);
        }
        showToast(response.error || (language === 'id' ? 'Proyek gagal disimpan.' : 'Project could not be saved.'));
        return;
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : (language === 'id' ? 'Proyek gagal disimpan.' : 'Project could not be saved.'));
      return;
    } finally {
      setSaving(false);
      if (savedToData) setProjectDrawerOpen(false);
    }
  };

  // Task creation entry point
  const handleAddTask = (status: TaskStatus = 'todo') => {
    if (!canManageKanbanTasks || saving || movingTaskId || updatingSubtaskId) return;
    if (!selectedSprintProject) {
      showToast('Select a project first.');
      return;
    }
    if (selectedSprintProject.status === 'completed') {
      showToast('Completed projects cannot receive new tasks.');
      return;
    }
    setEditingTask(null);taskRequestId.current=crypto.randomUUID();
    setTaskForm({
      title: '',
      description: '',
      projectId: selectedSprintProject.id,
      assignee: selectedSprintProject.teamLead || '',
      priority: 'medium',
      status:'todo',
      dueDate: selectedSprintProject.startDate>todayIso()?selectedSprintProject.startDate:todayIso(),
      tags: '',
      subtasks: '',dependencyIds:[],milestoneId:'',
    });
    setTaskDrawerOpen(true);
  };

  const openEditTask = (task: ProjectTask) => {
    if (!canManageKanbanTasks || saving || movingTaskId || updatingSubtaskId) return;
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      description: task.description || '',
      projectId: selectedSprintProject?.id || '',
      assignee: task.assignedTo,
      priority: task.priority,
      status: task.status,
      dueDate: task.dueDate,
      tags: (task.tags || []).join(', '),
      subtasks: (task.subtasks || []).map(item => item.title).join('\n'),dependencyIds:task.dependencyIds||[],milestoneId:task.milestoneId||'',
    });
    setTaskDrawerOpen(true);
  };

  const saveTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageKanbanTasks || saving || movingTaskId || updatingSubtaskId) return;
    const project = projects.find(item => item.id === taskForm.projectId);
    if (!project || !taskForm.title.trim() || !taskForm.dueDate) {
      showToast('Task title, project and due date are required.');
      return;
    }

    const subtasks = taskForm.subtasks
      .split('\n')
      .map(item => item.trim())
      .filter(Boolean)
      .map((title, index) => ({
        id: editingTask?.subtasks?.[index]?.id || 'sub_' + Date.now() + '_' + index,
        title,
        completed: editingTask?.subtasks?.[index]?.completed || false,
      }));

    const taskDraft: ProjectTask = {
      id: editingTask?.id || '',
      title: taskForm.title.trim(),
      description: taskForm.description.trim() || undefined,
      status: taskForm.status,
      priority: taskForm.priority,
      assignedTo: taskForm.assignee.trim(),
      dueDate: taskForm.dueDate,
      createdAt: editingTask?.createdAt || new Date().toISOString(),
      subtasks,
      tags: taskForm.tags.split(',').map(item => item.trim()).filter(Boolean),
    };

    const timeHandoffStatus=editingTask&&needsInlineTaskTime({...editingTask,projectId:taskForm.projectId},taskForm.status,getAdminSession()?.user)?taskForm.status:null;
    if(timeHandoffStatus&&editingTask&&!taskStageAllowed(editingTask,timeHandoffStatus)){showToast('Complete prerequisites and move through the task stages in order.');return;}
    setSaving(true);
    let savedToData = false;
    try {
      const payload = {
        title: taskDraft.title,
        description: taskDraft.description || '',
        projectId: project.id,
        projectName: project.name,
        assignee: taskDraft.assignedTo,
        priority: taskDraft.priority,
        status: timeHandoffStatus&&editingTask?editingTask.status:taskDraft.status,
        dueDate: taskDraft.dueDate,
        tags: taskDraft.tags || [],
        subtasks: taskDraft.subtasks || [],dependencyIds:taskForm.dependencyIds,milestoneId:taskForm.milestoneId,updatedAt:editingTask?.updatedAt,requestId:editingTask?undefined:taskRequestId.current,
      };
      const response = editingTask
        ? await api.tasks.update(editingTask.id, payload)
        : await api.tasks.create(payload);

      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          await syncProjects(false);
          setTaskDrawerOpen(false);
        }
        showToast(response.error || (language === 'id' ? 'Tugas gagal disimpan.' : 'Task could not be saved.'));
        return;
      }
      const persistedTask = response.data?.task ? normalizeTask(response.data.task) : null;
      if (!persistedTask) {
        await syncProjects(false);
        showToast(language === 'id'
          ? 'Server tidak mengembalikan data tugas yang tersimpan. Periksa daftar tugas sebelum mencoba lagi.'
          : 'The server did not return the saved task record. Review the refreshed task list before retrying.');
        return;
      }

      setServerConnected(true);
      setProjects(current => current.map(item => {
        if (item.id !== project.id) return item;
        const tasks = editingTask
          ? item.tasks.map(task => task.id === editingTask.id ? persistedTask : task)
          : [persistedTask, ...item.tasks.filter(task => task.id !== persistedTask.id)];
        return { ...item, tasks, updatedAt: new Date().toISOString() };
      }));
      await syncProjects(false);
      if(timeHandoffStatus&&needsInlineTaskTime({...persistedTask,projectId:project.id},timeHandoffStatus,getAdminSession()?.user)){
        setTaskDrawerOpen(false);
        setInlineTimePrompt({id:persistedTask.id,title:persistedTask.title,projectName:project.name,updatedAt:persistedTask.updatedAt,nextStatus:timeHandoffStatus});
        showToast('Task details saved. Record or defer actual time to finish the requested stage change.');
      }else if(timeHandoffStatus){showToast('Task details saved. Assignment changed; the assigned employee must record actual time before the stage transition.');}
      else showToast(language === 'id' ? 'Tugas berhasil disimpan.' : 'Task saved.');
      savedToData = true;
    } catch (error) {
      showToast(error instanceof Error
        ? error.message
        : (language === 'id' ? 'Tugas gagal disimpan. Periksa koneksi lalu coba lagi.' : 'Task could not be saved. Check your connection and try again.'));
    } finally {
      setSaving(false);
      if (savedToData) setTaskDrawerOpen(false);
    }
  };

  // Drag & Drop Handlers
  const updateTaskStatus = async (task: ProjectTask, status: TaskStatus) => {
    if (!canManageKanbanTasks || movingTaskId || updatingSubtaskId) {
      setDraggingTaskId(null);
      setDragOverTaskStatus(null);
      setDragOverTaskId(null);
      return;
    }
    if (!serverModeRef.current) {
      setDraggingTaskId(null);
      setDragOverTaskStatus(null);
      setDragOverTaskId(null);
      showToast('Project service is unavailable. Refresh before changing task status.');
      return;
    }
    if (!selectedSprintProject || task.status === status) {
      setDraggingTaskId(null);
      setDragOverTaskStatus(null);
      setDragOverTaskId(null);
      return;
    }

    if(!taskStageAllowed(task,status)){setDraggingTaskId(null);setDragOverTaskStatus(null);setDragOverTaskId(null);showToast('Complete prerequisites and move through the task stages in order.');return;}
    const projectId = selectedSprintProject.id;
    if(needsInlineTaskTime({...task,projectId},status,getAdminSession()?.user)){setDraggingTaskId(null);setDragOverTaskStatus(null);setDragOverTaskId(null);setSelectedTask(null);setInlineTimePrompt({id:task.id,title:task.title,projectName:selectedSprintProject.name,updatedAt:task.updatedAt,nextStatus:status});return;}
    setDraggingTaskId(null);
    setDragOverTaskStatus(null);
    setDragOverTaskId(null);
    setMovingTaskId(task.id);
    setProjects(current => current.map(project => project.id === projectId
      ? { ...project, tasks: project.tasks.map(item => item.id === task.id ? { ...item, status } : item), updatedAt: new Date().toISOString() }
      : project));
    setSelectedTask(current => current?.id === task.id ? { ...current, status } : current);

    const rollback = () => {
      setProjects(current => current.map(project => project.id === projectId
        ? { ...project, tasks: project.tasks.map(item => item.id === task.id ? { ...item, status: task.status } : item) }
        : project));
      setSelectedTask(current => current?.id === task.id ? { ...current, status: task.status } : current);
    };
    try {
      const response = await api.tasks.update(task.id, { status,updatedAt:task.updatedAt });
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await syncProjects(false);
          if (!refreshed) rollback();
          showToast(response.error || (language === 'id' ? 'Hasil perubahan status tugas belum dapat dipastikan. Data telah dimuat ulang.' : 'Task status outcome is unknown. Canonical records were refreshed.'));
          return;
        }
        rollback();
        showToast(response.error || (language === 'id' ? 'Status tugas gagal diperbarui. Perubahan dikembalikan.' : 'Task status could not be saved. Changes were reverted.'));
        return;
      }
      setServerConnected(true);
      await syncProjects(false);
      showToast(language === 'id' ? 'Status tugas diperbarui.' : 'Task status updated.');
    } catch (error) {
      rollback();
      showToast(error instanceof Error ? error.message : (language === 'id' ? 'Status tugas gagal diperbarui. Perubahan dikembalikan.' : 'Task status could not be saved. Changes were reverted.'));
    } finally {
      setMovingTaskId(null);
    }
  };

  const beginProjectDrag = (event: React.DragEvent<HTMLElement>, project: ProjectRecord) => {
    if (!canManageProjects || movingProjectId) {
      event.preventDefault();
      return;
    }

    const target = event.target as HTMLElement | null;
    if (!target?.closest('[data-drag-handle="true"]') && target?.closest('button,a,input,textarea,select,[data-no-drag="true"]')) {
      event.preventDefault();
      return;
    }

    setDraggingProjectId(project.id);
    setDragOverProjectStatus(project.status);

    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/project-id', project.id);
    event.dataTransfer.setData('text/plain', project.id);

    try {
      event.dataTransfer.setDragImage(event.currentTarget, 36, 36);
    } catch {
      // Browser may reject custom drag previews.
    }
  };

  const beginTaskDrag = (event: React.DragEvent<HTMLElement>, task: ProjectTask) => {
    if (!canManageKanbanTasks || movingTaskId || updatingSubtaskId) {
      event.preventDefault();
      return;
    }

    const target = event.target as HTMLElement | null;
    if (!target?.closest('[data-drag-handle="true"]') && target?.closest('button,a,input,textarea,select,[data-no-drag="true"]')) {
      event.preventDefault();
      return;
    }

    setDraggingTaskId(task.id);
    setDragOverTaskStatus(task.status);
    setDragOverTaskId(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/project-task-id', task.id);
    event.dataTransfer.setData('text/plain', task.id);

    try {
      event.dataTransfer.setDragImage(event.currentTarget, 32, 32);
    } catch {
      // Browser may reject custom drag previews.
    }
  };

  const updateProjectStatus = async (project: ProjectRecord, status: ProjectStatus) => {
    if (!canManageProjects || project.status === status || movingProjectId) {
      setDraggingProjectId(null);
      setDragOverProjectStatus(null);

      return;
    }
    if((project.executionPlanVersion||project.sourceContractId)&&(project.status==='review'||project.status==='completed'||status==='completed')){
      setDraggingProjectId(null);setDragOverProjectStatus(null);showToast('Use Project Controls → Handover to record review, revisions and formal closure.');return;
    }
    if (!serverModeRef.current) {
      setDraggingProjectId(null);
      setDragOverProjectStatus(null);

      showToast('Project service is unavailable. Refresh before changing project status.');
      return;
    }
    const previousProject = project;
    const updatedProject = normalizeProject({ ...project, status, updatedAt: new Date().toISOString() });
    setMovingProjectId(project.id);
    setProjects(current => current.map(item => item.id === project.id ? updatedProject : item));
    setSelectedProject(current => current?.id === project.id ? updatedProject : current);
    setDraggingProjectId(null);
    setDragOverProjectStatus(null);


    const rollback = () => {
      setProjects(current => current.map(item => item.id === project.id ? previousProject : item));
      setSelectedProject(current => current?.id === project.id ? previousProject : current);
    };
    try {
      const response = await api.projects.update(project.id, { status,updatedAt:project.updatedAt });
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await syncProjects(false);
          if (!refreshed) rollback();
          showToast(response.error || (language === 'id' ? 'Hasil perubahan status proyek belum dapat dipastikan. Data telah dimuat ulang.' : 'Project status outcome is unknown. Canonical records were refreshed.'));
          return;
        }
        rollback();
        showToast(response.error==='PROJECT_PLAN_REQUIRED' ? (language==='id'?'Lengkapi rencana proyek: klien, tanggal mulai dan selesai, serta catatan scope sebelum mengubah status.':'Complete the project plan: client, start and end dates, and scope notes before changing status.') : response.error || (language === 'id' ? 'Status proyek gagal diperbarui dan dikembalikan.' : 'Project status could not be saved and was reverted.'));
        return;
      }
      setServerConnected(true);
      await syncProjects(false);
      showToast(language === 'id' ? 'Status proyek diperbarui.' : 'Project status updated.');
    } catch (error) {
      rollback();
      showToast(error instanceof Error ? error.message : (language === 'id' ? 'Status proyek gagal diperbarui dan dikembalikan.' : 'Project status could not be saved and was reverted.'));
    } finally {
      setMovingProjectId(null);
    }
  };

  const toggleSubtask = async (task: ProjectTask, subtaskId: string) => {
    if (!canManageKanbanTasks || updatingSubtaskId || movingTaskId || !selectedSprintProject) return;
    if (!serverModeRef.current) {
      showToast('Project service is unavailable. Refresh before changing subtasks.');
      return;
    }

    const projectId = selectedSprintProject.id;
    const currentProject = projects.find(project => project.id === projectId);
    const currentTask = currentProject?.tasks.find(item => item.id === task.id) || task;
    const previousSubtasks = currentTask.subtasks || [];
    if (!previousSubtasks.some(item => item.id === subtaskId)) return;

    const nextSubtasks = previousSubtasks.map(item =>
      item.id === subtaskId ? { ...item, completed: !item.completed } : item
    );
    const applySubtasks = (subtasks: ProjectTask['subtasks']) => {
      setProjects(current => current.map(project => project.id === projectId
        ? { ...project, tasks: project.tasks.map(item => item.id === task.id ? { ...item, subtasks } : item) }
        : project));
      setSelectedTask(current => current?.id === task.id ? { ...current, subtasks } : current);
    };

    setUpdatingSubtaskId(subtaskId);
    applySubtasks(nextSubtasks);
    try {
      const response = await api.tasks.update(task.id, { subtasks: nextSubtasks,updatedAt:task.updatedAt });
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await syncProjects(false);
          if (!refreshed) applySubtasks(previousSubtasks);
          showToast(response.error || (language === 'id' ? 'Hasil pembaruan checklist belum dapat dipastikan. Data telah dimuat ulang.' : 'Checklist update outcome is unknown. Canonical records were refreshed.'));
          return;
        }
        applySubtasks(previousSubtasks);
        showToast(response.error || (language === 'id' ? 'Checklist gagal diperbarui. Perubahan dikembalikan.' : 'Checklist could not be updated. Changes were reverted.'));
        return;
      }
      setServerConnected(true);
      const savedSubtasks = Array.isArray(response.data?.task?.subtasks) ? response.data.task.subtasks : nextSubtasks;
      applySubtasks(savedSubtasks);
      await syncProjects(false);
      showToast(language === 'id' ? 'Checklist diperbarui.' : 'Checklist updated.');
    } catch (error) {
      applySubtasks(previousSubtasks);
      showToast(error instanceof Error ? error.message : (language === 'id' ? 'Checklist gagal diperbarui. Perubahan dikembalikan.' : 'Checklist could not be updated. Changes were reverted.'));
    } finally {
      setUpdatingSubtaskId(null);
    }
  };

  const confirmDeleteProject = async () => {
    if (!canManageProjects || !deleteProject || deletingProjectRecord) return;
    if (!serverModeRef.current) {
      showToast('Project service is unavailable. Refresh before deleting projects.');
      return;
    }
    const target = deleteProject;
    setDeletingProjectRecord(true);
    try {
      const response = await api.projects.delete(target.id);
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          await syncProjects(false);
          setDeleteProject(null);
          showToast(response.error || 'Project deletion outcome is unknown. The project list was refreshed; inspect it before retrying.');
          return;
        }
        showToast(response.error || 'Project could not be deleted.');
        return;
      }
      setProjects(current => current.filter(project => project.id !== target.id));
      setServerConnected(true);
      await syncProjects(false);
      showToast('Project deleted.');
      setDeleteProject(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Project could not be deleted.');
    } finally {
      setDeletingProjectRecord(false);
    }
  };

  const confirmDeleteTask = async () => {
    if (!canDeleteSprintTask || !deleteTask || !selectedSprintProject || deletingTaskRecord) return;
    if (!serverModeRef.current) {
      showToast('Project service is unavailable. Refresh before deleting tasks.');
      return;
    }
    const target = deleteTask;
    const projectId = selectedSprintProject.id;
    setDeletingTaskRecord(true);
    try {
      const response = await api.tasks.delete(target.id);
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          await syncProjects(false);
          setDeleteTask(null);
          showToast(response.error || 'Task deletion outcome is unknown. The project list was refreshed; inspect it before retrying.');
          return;
        }
        showToast(response.error || 'Task could not be deleted.');
        return;
      }
      setProjects(current => current.map(project => project.id === projectId
        ? { ...project, tasks: project.tasks.filter(task => task.id !== target.id) }
        : project));
      setServerConnected(true);
      await syncProjects(false);
      showToast('Task deleted.');
      setDeleteTask(null);
      setSelectedTask(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Task could not be deleted.');
    } finally {
      setDeletingTaskRecord(false);
    }
  };

  const exportProjects = () => {
    const rows = (view === 'archived' ? filteredArchivedProjects : filteredProjects).map(project => [
      project.slug,
      project.name,
      project.clientCompany,
      statusLabel(project.status),
      String(project.progressPercent),
      String(project.budget),
      getRecordedExpense(project.id) === null ? '' : String(getRecordedExpense(project.id)),
      project.teamLead,
      project.targetEndDate,
    ]);
    const csv = [
      ['slug', 'project', 'client', 'status', 'progress_percent', 'budget', 'recorded_finance_cost', 'owner', 'deadline'],
      ...rows,
    ]
      .map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = view === 'archived' ? 'kapitech-project-history.csv' : 'kapitech-project-registry.csv';
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('Projects exported.');
  };

  const openView = (nextView: ProjectsView) => {
    const next = new URLSearchParams(searchParams);
    next.set('projects', nextView);
    setSearchParams(next);
  };

  const openLayout = (layout: ProjectLayout) => {
    setProjectLayout(layout);
    const next = new URLSearchParams(searchParams);
    if (view === 'all' && !next.get('projects')) next.set('projects', 'all');
    if (layout === 'grid') next.delete('layout');
    else next.set('layout', layout);
    setSearchParams(next, { replace: true });
  };

  // Lifecycle links keep the selected display. Archive retains its existing
  // history semantics and offers Grid/Table, not editable Board/Timeline.
  const registryLifecycleHref = (status: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('projects', status);
    next.delete('project');
    next.delete('create');
    if (projectLayout !== 'grid') next.set('layout', projectLayout);
    else next.delete('layout');
    return '/admin/projects?' + next.toString();
  };

  const goToSprint = (project?: ProjectRecord) => {
    const next = new URLSearchParams(searchParams);
    next.set('projects', 'sprint');
    next.delete('planningView');
    if (project) {next.set('project', project.slug);next.set('projectContext',project.id);}
    setSearchParams(next);
    setSelectedProject(null);
  };

  const selectedProjectDetail = view === 'sprint'
    ? null
    : (
      (selectedProject?.id ? projects.find(project => project.id === selectedProject.id) : null) ||
      (selectedProjectSlug ? projects.find(project => project.id === selectedProjectSlug || project.slug === selectedProjectSlug) || null : null)
    );
  const selectedProjectClientRecord = canReadClients && selectedProjectDetail?.clientId
    ? clientOptions.find((client) => String(client.id) === String(selectedProjectDetail.clientId)) || null
    : null;

  React.useEffect(() => {
    if (!canReadClients || !selectedProjectDetail?.clientId || clientOptionsLoaded) return;
    void loadProjectClients();
  }, [canReadClients, selectedProjectDetail?.clientId, clientOptionsLoaded, loadProjectClients]);

  return (
    <AdminPageShell featureSlug="projects-module" className={"projects-module ams-projects-workspace" + (view === 'overview' ? ' ams-projects-overview ams-operational-workspace' : view === 'all' || view === 'archived' ? ' ams-projects-registry ams-operational-workspace' : '')}>
      <Modal
        open={Boolean(deleteProject)}
        onClose={() => { if (!deletingProjectRecord) setDeleteProject(null); }}
        busy={deletingProjectRecord}
        size="sm"
        title="Delete project?"
        description={deleteProject ? 'Project "' + deleteProject.name + '" will be removed.' : undefined}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setDeleteProject(null)} disabled={deletingProjectRecord}>Cancel</Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDeleteProject()} loading={deletingProjectRecord}>Delete</Button>
          </>
        )}
      >
        <div className="text-xs text-muted">AMS applies project deletion only after the server confirms the operation.</div>
      </Modal>

      <Modal
        open={Boolean(deleteTask)}
        onClose={() => { if (!deletingTaskRecord) setDeleteTask(null); }}
        busy={deletingTaskRecord}
        size="sm"
        title="Delete task?"
        description={deleteTask ? 'Task "' + deleteTask.title + '" will be removed.' : undefined}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setDeleteTask(null)} disabled={deletingTaskRecord}>Cancel</Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDeleteTask()} loading={deletingTaskRecord}>Delete</Button>
          </>
        )}
      >
        <div className="text-xs text-muted">AMS applies task deletion only after the server confirms the operation.</div>
      </Modal>

      <Drawer
        open={Boolean(selectedProjectDetail)}
        onClose={clearProjectSelection}
        size="2xl"
        title={selectedProjectDetail?.name || 'Project details'}
        description={selectedProjectDetail ? selectedProjectDetail.clientCompany : undefined}
        footer={(
          <>
            <Button variant="secondary" onClick={clearProjectSelection}>Close</Button>
            {selectedProjectDetail && (
              <Button icon={<ArrowUpRight size={14} />} onClick={() => goToSprint(selectedProjectDetail)}>
                Open delivery
              </Button>
            )}
          </>
        )}
      >
        {selectedProjectDetail && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + projectStatusClass(selectedProjectDetail.status)}>
                {statusLabel(selectedProjectDetail.status)}
              </span>
              <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + healthClass(selectedProjectDetail.health)}>
                {projectHealthLabel(selectedProjectDetail.health)}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['Progress', selectedProjectDetail.progressPercent + '%'],
                ['Budget', formatNativeAmount(selectedProjectDetail.budget, currency)],
                ['Start date', formatDate(selectedProjectDetail.startDate)],
                ['Deadline', formatDate(selectedProjectDetail.targetEndDate)],
                ['Client contact', selectedProjectDetail.clientName || 'Not provided'],
                ['Client email', selectedProjectDetail.clientEmail || 'Not provided'],
                ['Tasks', selectedProjectDetail.tasks.filter(task => task.status === 'done').length + '/' + selectedProjectDetail.tasks.length + ' done'],
                ['Service', selectedProjectDetail.serviceCategory || 'Delivery'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-control border border-line bg-bg p-3">
                  <div className="text-xs font-medium text-muted">{label}</div>
                  <div className="mt-1.5 break-words text-xs font-semibold text-fg">{value}</div>
                </div>
              ))}
              <div className="rounded-control border border-line bg-bg p-3">
                <div className="text-xs font-medium text-muted">Owner</div>
                <div className="mt-1.5">
                  {selectedProjectDetail.teamLead ? (
                    <ProfileIdentity profile={{ name: selectedProjectDetail.teamLead, contextLabel: 'Project owner' }} showRole={false} />
                  ) : (
                    <span className="text-xs font-semibold text-muted">Unassigned</span>
                  )}
                </div>
              </div>
            </div>

            {canAccessDocuments && selectedProjectDetail.id && (
              <section
                className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-bg px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                aria-label="Project documents"
                data-ams-slug="projects-linked-documents-context"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-fg">Project documents</div>
                  <p className="mt-1 text-[10px] leading-4 text-muted">Briefs, assets and delivery files linked to this project.</p>
                </div>
                <Link
                  to={'/admin/documents?documents=project-client&relatedEntity=Project&relatedId=' + encodeURIComponent(selectedProjectDetail.id)}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 self-start rounded-control border border-line bg-panel px-3 text-xs font-medium text-accent-text hover:bg-panel-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:self-auto"
                  data-ams-slug="projects-open-linked-documents"
                >
                  Open project documents
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              </section>
            )}
            {canReadClients && selectedProjectDetail.clientId && (
              <section
                className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-bg px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                aria-label="Linked client record"
                data-ams-slug="projects-linked-client-context"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-fg">Linked client record</div>
                  <p className="mt-1 text-[10px] leading-4 text-muted">View the linked client account and its recorded commitments.</p>
                </div>
                {selectedProjectClientRecord ? (
                  <Link
                    to={'/admin/clients/all-clients?client=' + encodeURIComponent(selectedProjectClientRecord.id)}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1.5 self-start rounded-control border border-line bg-panel px-3 text-xs font-medium text-accent-text hover:bg-panel-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:self-auto"
                    data-ams-slug="projects-open-linked-client"
                  >
                    {selectedProjectClientRecord.company || selectedProjectClientRecord.name || 'Open client record'}
                    <ExternalLink size={12} aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="text-[11px] text-muted" role="status">
                    {clientOptionsLoading
                      ? 'Checking client record…'
                      : clientOptionsError
                        ? 'Client record could not be verified.'
                        : clientOptionsLoaded
                          ? 'No matching client record was found.'
                          : 'Client record is not verified yet.'}
                  </span>
                )}
              </section>
            )}
            <details className="rounded-control border border-line p-3"><InfoDisclosureSummary compact>Record details</InfoDisclosureSummary><div className="mt-2 break-all font-mono text-xs text-muted">{selectedProjectDetail.id}</div></details>

            {canManageProjects && (
              <div className="rounded-card border border-line bg-bg p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-fg">Move project</div>
                    <p className="mt-1 text-[10px] leading-4 text-muted">Choose the next project stage.</p>
                  </div>
                  {movingProjectId === selectedProjectDetail.id && (
                    <span className="rounded-badge border border-accent/20 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent-text">Updating…</span>
                  )}
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {PROJECT_KANBAN_COLUMNS.map(column => (
                    <button
                      key={column.id}
                      type="button"
                      disabled={movingProjectId === selectedProjectDetail.id}
                      onClick={() => { void updateProjectStatus(selectedProjectDetail, column.id); }}
                      className={[
                        'min-h-10 rounded-control border px-2.5 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                        selectedProjectDetail.status === column.id
                          ? 'border-accent/30 bg-accent/10 text-accent'
                          : 'border-line bg-panel text-muted hover:border-accent/30 hover:bg-panel-hover hover:text-fg',
                        movingProjectId === selectedProjectDetail.id ? 'cursor-wait opacity-60' : '',
                      ].join(' ')}
                    >
                      {column.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-card border border-line bg-bg p-4">
              <div className="flex items-center justify-between gap-3 text-[11px] text-muted">
                <span>Delivery progress</span>
                <span className="font-semibold tabular-nums text-fg">{selectedProjectDetail.progressPercent}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-accent" style={{ width: selectedProjectDetail.progressPercent + '%' }} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-card border border-line bg-bg p-4">
                <div className="text-[11px] font-semibold text-fg">Team members</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {selectedProjectDetail.teamMembers.length > 0
                    ? selectedProjectDetail.teamMembers.map(member => (
                      <span key={member} className="rounded-chip border border-line bg-panel px-2.5 py-1.5 text-[11px] text-muted">{member}</span>
                    ))
                    : <span className="text-xs text-muted">No team members assigned.</span>}
                </div>
              </div>
              <div className="rounded-card border border-line bg-bg p-4">
                <div className="text-[11px] font-semibold text-fg">Technology stack</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {selectedProjectDetail.techStack.length > 0
                    ? selectedProjectDetail.techStack.map(technology => (
                      <span key={technology} className="rounded-chip border border-line bg-panel px-2.5 py-1.5 text-[11px] text-muted">{technology}</span>
                    ))
                    : <span className="text-xs text-muted">No technologies specified.</span>}
                </div>
              </div>
            </div>

            <section aria-label="Project milestones" className="rounded-card border border-line bg-bg p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-[11px] font-semibold text-fg">Milestones</div>
                <span className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] font-medium tabular-nums text-muted">
                  {selectedProjectDetail.milestones.filter(milestone => milestone.completed).length}/{selectedProjectDetail.milestones.length} completed
                </span>
              </div>
              {selectedProjectDetail.milestones.length === 0 ? (
                <p className="mt-3 text-xs text-muted">No milestones have been defined for this project.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {selectedProjectDetail.milestones.map(milestone => {
                    const overdueMilestone = !milestone.completed && isOverdue(milestone.dueDate);
                    return (
                      <div key={milestone.id} className="flex flex-wrap items-start justify-between gap-3 rounded-control border border-line bg-panel p-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-fg">{milestone.title}</div>
                          <div className="mt-1 text-[10px] text-muted">
                            Due {formatDate(milestone.dueDate)}
                            {typeof milestone.paymentTrigger === 'number' && milestone.paymentTrigger > 0
                              ? ' · Payment trigger ' + formatNativeAmount(milestone.paymentTrigger, currency)
                              : ''}
                          </div>
                        </div>
                        <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + (
                          milestone.completed
                            ? 'border-success/25 bg-success/10 text-success'
                            : overdueMilestone
                              ? 'border-danger/25 bg-danger/10 text-danger'
                              : 'border-line bg-bg text-muted'
                        )}>
                          {milestone.completed ? 'Completed' : overdueMilestone ? 'Overdue' : 'Upcoming'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {selectedProjectDetail.notes && (
              <div>
                <div className="text-[11px] font-semibold text-muted">Notes</div>
                <p className="mt-2 rounded-card border border-line bg-bg p-4 text-xs leading-5 text-fg">{selectedProjectDetail.notes}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {selectedProjectDetail.repositoryUrl && (
                <a href={selectedProjectDetail.repositoryUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs text-fg hover:bg-panel-hover">
                  <Code2 size={13} /> Repository
                </a>
              )}
              {selectedProjectDetail.figmaUrl && (
                <a href={selectedProjectDetail.figmaUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs text-fg hover:bg-panel-hover">
                  <ExternalLink size={13} /> Figma
                </a>
              )}
              {selectedProjectDetail.liveStagingUrl && (
                <a href={selectedProjectDetail.liveStagingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs text-fg hover:bg-panel-hover">
                  <ExternalLink size={13} /> Staging
                </a>
              )}
              {canManageProjects && (
                <Button variant="secondary" onClick={() => { clearProjectSelection(); openEditProject(selectedProjectDetail); }}>
                  Edit project
                </Button>
              )}
              {canManageProjects && (
                <Button variant="destructive" icon={<Trash2 size={13} />} onClick={() => { clearProjectSelection(); setDeleteProject(selectedProjectDetail); }}>
                  Delete
                </Button>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        size="xl"
        title={selectedTask?.title || 'Task details'}
        description={selectedTask ? selectedSprintProject?.name : undefined}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setSelectedTask(null)}>Close</Button>
            {canManageKanbanTasks && <Button onClick={() => { setSelectedTask(null); openEditTask(selectedTask); }}>Edit task</Button>}
          </>
        )}
      >
        {selectedTask && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + priorityClass(selectedTask.priority)}>{priorityLabel(selectedTask.priority)}</span>
              <span className="rounded-badge border border-line bg-bg px-2 py-1 text-[10px] text-muted">{formatDate(selectedTask.dueDate)}</span>
              {isOverdue(selectedTask.dueDate) && selectedTask.status !== 'done' && <span className="rounded-badge border border-danger/30 bg-danger/10 px-2 py-1 text-[10px] font-semibold text-danger">Overdue</span>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-control border border-line bg-bg p-3"><div className="text-[10px] text-muted">Status</div><div className="mt-1.5 text-xs font-semibold text-fg">{taskStatusLabel(selectedTask.status)}</div></div>
              <div className="rounded-control border border-line bg-bg p-3"><div className="text-[10px] text-muted">Assignee</div><div className="mt-1.5">{selectedTask.assignedTo ? <ProfileIdentity profile={{ name: selectedTask.assignedTo, role: taskAssignees.find(assignee => assignee.name === selectedTask.assignedTo)?.role, division: taskAssignees.find(assignee => assignee.name === selectedTask.assignedTo)?.division, username: taskAssignees.find(assignee => assignee.name === selectedTask.assignedTo)?.username }} showRole={false} /> : <span className="text-xs font-semibold text-muted">Unassigned</span>}</div></div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-muted">Move to</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {TASK_COLUMNS.map(column => (
                  <button
                    key={column.id}
                    type="button"
                    onClick={() => void updateTaskStatus(selectedTask, column.id)}
                    disabled={!canManageKanbanTasks || Boolean(movingTaskId) || updatingSubtaskId !== null || selectedTask.status === column.id||!taskStageAllowed(selectedTask,column.id)}
                    className={'min-h-10 rounded-control border px-3 text-xs font-medium transition-colors ' + (selectedTask.status === column.id ? 'border-accent/30 bg-accent/10 text-accent' : 'border-line bg-bg text-muted hover:text-fg') + ((!canManageKanbanTasks || movingTaskId || selectedTask.status === column.id) ? ' cursor-not-allowed opacity-50' : '')}
                  >
                    {column.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-muted">Description</div>
              <p className="mt-2 rounded-card border border-line bg-bg p-4 text-xs leading-5 text-fg">{selectedTask.description || 'No description provided.'}</p>
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted">
                <span>Checklist</span>
                <span className="font-normal">{(selectedTask.subtasks || []).filter(item => item.completed).length}/{(selectedTask.subtasks || []).length}</span>
              </div>
              {!canManageKanbanTasks && <p className="mt-1 text-[11px] text-muted">Checklist is read-only for your current role.</p>}
              <div className="mt-2 space-y-2">
                {(selectedTask.subtasks || []).length === 0 ? (
                  <div className="rounded-control border border-dashed border-line p-3 text-xs text-muted">No checklist items.</div>
                ) : (
                  (selectedTask.subtasks || []).map(item => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!canManageKanbanTasks || updatingSubtaskId !== null || Boolean(movingTaskId)}
                      aria-label={(item.completed ? 'Reopen checklist item ' : 'Complete checklist item ') + item.title}
                      aria-busy={updatingSubtaskId === item.id}
                      onClick={() => { void toggleSubtask(selectedTask, item.id); }}
                      className={'flex w-full items-center gap-2.5 rounded-control border border-line bg-bg p-3 text-left transition-colors ' + ((!canManageKanbanTasks || updatingSubtaskId !== null || movingTaskId) ? 'cursor-not-allowed opacity-60' : 'hover:bg-panel-hover')}
                    >
                      {item.completed ? <CheckCircle2 size={15} className="shrink-0 text-success" /> : <span className="h-4 w-4 shrink-0 rounded border border-muted" />}
                      <span className={'text-xs ' + (item.completed ? 'text-muted line-through' : 'text-fg')}>{item.title}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
            {canDeleteSprintTask&&<details className="rounded-control border border-line p-2"><summary className="cursor-pointer text-xs text-muted">Administrative actions</summary><Button variant="destructive" icon={<Trash2 size={13} />} onClick={() => { setDeleteTask(selectedTask); setSelectedTask(null); }}>Delete task</Button></details>}
          </div>
        )}
      </Drawer>

      <AdminModuleHeader
        variant="workspace"
        className="mb-0"
        eyebrow={<AdminWorkspaceBreadcrumb items={projectBreadcrumb} />}
        title={view === 'overview' ? 'Project Overview' : view === 'planning-delivery' ? 'Planning & Delivery' : view === 'resources' ? 'Project Resources' : view === 'all'
          ? 'Project Registry'
          : view === 'content-campaigns' ? 'Content & Campaigns' : view === 'controls' ? 'Project Controls' : view === 'sprint' ? 'Sprint & Delivery' : view === 'budget' ? 'Budget vs Actual' : 'Project Registry'}
        description={
          view === 'overview'
            ? 'Review delivery exceptions, overdue milestones and project status across the portfolio.'
            : view === 'planning-delivery'
              ? 'Review the selected project brief, planned dates, recorded milestones, and delivery schedule.'
              : view === 'resources'
                ? 'Review team allocations, task ownership, and project resources.'
                : view === 'content-campaigns' ? 'Coordinate production work, project references and publication-source readiness.'
                : view === 'controls' ? 'Inspect delivery exceptions, Finance-linked costs and recorded handover evidence.'
                : view === 'all'
                ? registryStatusView
                  ? registryStatusView === 'planning' ? 'Confirm the client, scope, ownership and milestone dates before production or development.'
                    : registryStatusView === 'active' ? 'Coordinate projects in progress and Review across creative and technology delivery.'
                      : registryStatusView === 'on-hold' ? 'Inspect paused commitments, responsible leads, deadlines and unfinished work.'
                        : 'Review completed records, delivery evidence and remaining handover work.'
                  : 'Plan, coordinate and review creative production and technology delivery in one register.'
                : view === 'sprint'
                  ? 'Move work through execution stages and keep delivery ownership visible.'
                  : view === 'budget'
                    ? 'Compare each project budget with recorded Finance expenses linked to that project. Delivery progress is never used as a cost estimate.'
                    : 'Completed projects kept visible for reference, handover history, and future reuse.'
        }
        actions={(
          <>
            {(['planning-delivery','resources','content-campaigns','controls'].includes(view)) && (
              <DashboardControl variant="action" icon={<Briefcase size={14}/>} onClick={() => openView('all')}>Project Registry</DashboardControl>
            )}
            {view !== 'overview' && view !== 'all' && view !== 'archived' && view !== 'planning-delivery' && view !== 'resources' && view !== 'content-campaigns' && view !== 'controls' && <Button variant="secondary" icon={<Download size={14} />} onClick={exportProjects}>Export</Button>}
            {view === 'overview' || view === 'all' || view === 'archived' ? <>
              {canCreatePortfolioProject && view !== 'archived' && <DashboardControl variant="primary" icon={<Plus size={14} />} onClick={() => openNewProject()}>New project</DashboardControl>}
              {view === 'overview' ? <DashboardControl variant="action" icon={<Briefcase size={14} />} onClick={() => openView('all')}>Project Registry</DashboardControl> : <DashboardControl variant="action" icon={<Download size={14} />} onClick={exportProjects} disabled={!serverMode || (view === 'archived' ? filteredArchivedProjects.length === 0 : filteredProjects.length === 0)}>Export projects</DashboardControl>}
            </> : ['planning-delivery','resources','content-campaigns','controls'].includes(view) ? null : canCreatePortfolioProject && <Button icon={<Plus size={14} />} onClick={openNewProject}>New Project</Button>}
          </>
        )}
      />

      <InlineTaskTime prompt={inlineTimePrompt} onClose={()=>setInlineTimePrompt(null)} onSaved={()=>{setInlineTimeRevision(n=>n+1);void syncProjects(false);showToast('Task time and status saved.');}} revision={inlineTimeRevision} showPending={view==='sprint'}/>
      {(view === 'all' || view === 'archived') && (
        <AdminSectionTabs
          ariaLabel="Project Registry views"
          activeKey={view === 'archived' ? 'archived' : registryStatusView || 'all'}
          className="ams-registry-lifecycle-tabs ams-projects-module-tabs w-full"
          items={[
            { key: 'all', label: 'All Projects', to: registryLifecycleHref('all') },
            { key: 'planning', label: 'Planning', to: registryLifecycleHref('planning') },
            { key: 'active', label: 'Active Projects', to: registryLifecycleHref('active') },
            { key: 'on-hold', label: 'On Hold', to: registryLifecycleHref('on-hold') },
            { key: 'completed', label: 'Completed', to: registryLifecycleHref('completed') },
            { key: 'archived', label: 'Archived', to: registryLifecycleHref('archived') },
          ]}
        />
      )}

      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 z-[80] -translate-x-1/2 rounded-control border border-line bg-panel px-4 py-3 text-xs text-fg">
          {toast}
        </div>
      )}

      {error && (
        <div className="rounded-card border border-warning/25 bg-warning/5 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-fg">Project service status</p>
              <p className="mt-1 text-[11px] leading-5 text-muted">{error}</p>
            </div>
            <DashboardControl variant="action" icon={<RefreshCw size={14}/>} disabled={loading} onClick={() => void syncProjects()}>Retry projects</DashboardControl>
          </div>
        </div>
      )}

      {(view === 'sprint' || view === 'budget') && <div className="ams-local-period-row" data-ams-slug="project-view-period"><AdminComponentPeriodControl scopeLabel="Delivery dates" matchDesktopWidth /></div>}

      {view === 'overview' && (
        <div className="ams-projects-overview-content" data-ams-feature-slug="projects-overview-workspace" data-ams-slug="projects-overview-workspace">
          <section data-ams-feature-slug="projects-overview-supporting-metrics" aria-label="Project delivery summary">
            {((serverMode && projects.length > 0) || reportPeriodEnabled) && <div className="ams-projects-portfolio-scope"><div><h2>Delivery summary</h2><p>Open projects within the selected portfolio dates.</p></div><AdminComponentPeriodControl scopeLabel="Portfolio dates" matchDesktopWidth /></div>}
            <AdminMetricStrip metrics={[
              { id:'open-projects', slug:'projects-overview-metric-open-projects', label:'Open projects', sparkline:recentKpiSeries<ProjectRecord>(serverMode?activeProjects:null,p=>p.createdAt),sparklineLabel:'30d · open project creation', value:serverMode ? String(activeProjects.length) : '—', context:serverMode?'Not completed · reporting scope':loading?'Loading records':'Project data unavailable', icon:<FolderKanban size={16}/>, toneClassName:'text-info', href:canAccessAmsRoute(currentAmsRole,'/admin/projects','?projects=all')?'/admin/projects?projects=all':undefined },
              { id:'open-tasks', slug:'projects-overview-metric-open-tasks', label:'Open tasks', sparkline:recentKpiSeries<ProjectTask>(serverMode?activeProjects.flatMap(p=>p.tasks.filter(t=>t.status!=='done')):null,t=>t.dueDate),sparklineLabel:'30d · open task due dates', value:serverMode ? String(metrics.openTasks) : '—', context:serverMode?'Not marked Done · open projects':loading?'Loading records':'Project data unavailable', icon:<CheckCircle2 size={16}/>, toneClassName:'text-success', href:canAccessAmsRoute(currentAmsRole,'/admin/tasks','')?'/admin/tasks':undefined },
              { id:'review-tasks', slug:'projects-overview-metric-review-tasks', label:'Tasks in review', sparkline:recentKpiSeries<{project:ProjectRecord;task:ProjectTask}>(serverMode?overviewReviewTasks:null,t=>t.task.dueDate),sparklineLabel:'30d · review task due dates', value:serverMode ? String(overviewReviewTasks.length) : '—', context:serverMode?'Review stage · not client approval':loading?'Loading records':'Project data unavailable', icon:<Clock size={16}/>, toneClassName:'text-warning', href:canAccessAmsRoute(currentAmsRole,'/admin/tasks','?taskscope=review')?'/admin/tasks?taskscope=review':undefined },
              { id:'overdue-milestones', slug:'projects-overview-metric-overdue-milestones', label:'Overdue milestones', sparkline:recentKpiSeries<ProjectRecord['milestones'][number]>(serverMode?activeProjects.flatMap(p=>p.milestones.filter(m=>!m.completed&&isOverdue(m.dueDate))):null,m=>m.dueDate),sparklineLabel:'30d · overdue milestone dates', value:serverMode ? String(metrics.milestonesAtRisk) : '—', context:serverMode?'Uncompleted · past due':loading?'Loading records':'Project data unavailable', icon:<CalendarDays size={16}/>, toneClassName:serverMode&&metrics.milestonesAtRisk>0?'text-danger':'text-muted', href:canAccessAmsRoute(currentAmsRole,'/admin/projects','?projects=planning-delivery&planningView=milestones')?planningWorksheetHref('milestones'):undefined },
            ]} />
          </section>
          {serverMode && !loading && projects.length === 0 ? <ProjectStartWorkspace canCreate={canCreatePortfolioProject} onCreate={openNewProject}
            canAccess={href=>{const target=new URL(href,'https://ams.kapitech.local');return canAccessAmsRoute(currentAmsRole,target.pathname,target.search);}}/> : <>
          <section className="ams-projects-overview-grid" data-ams-feature-slug="projects-overview-primary" aria-label="Project delivery and attention">
            <div className="ams-projects-overview-lane" aria-label="Delivery work">
            <AdminPanel headerDivider={false} className="ams-projects-overview-panel ams-operational-panel ams-overview-panel" title={serverMode && overviewAttentionProjects.length === 0 ? "Open delivery" : "Delivery exceptions"} bodyClassName="ams-projects-overview-body"
              actions={serverMode && overviewAttentionProjects.length === 0 ? <DashboardControl variant="icon" icon={<ArrowUpRight size={14}/>} ariaLabel="Open Project Registry" title="Open Project Registry" onClick={()=>openView('all')} /> : <span className="ams-projects-overview-count">{serverMode ? overviewAttentionProjects.length : '—'} to review</span>}>
              {loading && !serverMode ? (
                <div className="ams-projects-overview-state" role="status" aria-label="Loading project exceptions">
                  {[1, 2, 3].map(item => <div key={item} className="h-16 animate-pulse rounded-control bg-bg" />)}
                </div>
              ) : !serverMode ? (
                <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Project delivery" title="Project records unavailable" description="Retry the project source to load delivery exceptions." icon={<Briefcase size={17} />} /></div>
              ) : overviewAttentionProjects.length === 0 ? (
                activeProjects.length ? <div className="ams-v2-open-delivery" aria-label="Open delivery projects">
                  {activeProjects.slice().sort((left,right)=>(left.targetEndDate || '9999-12-31').localeCompare(right.targetEndDate || '9999-12-31')).slice(0,4).map(project=><button type="button" key={project.id} onClick={()=>openProjectDetail(project)} className="ams-v2-delivery-row">
                    <span><strong>{project.name}</strong><small>{project.clientCompany || project.clientName || (project.clientId?'Linked client · name unavailable':'Client not linked')} · {project.serviceCategory || 'Service not specified'}</small></span>
                    <span className="ams-v2-delivery-progress"><span>{Number.isFinite(project.progressPercent) ? project.progressPercent+'%' : 'Not recorded'}</span>{Number.isFinite(project.progressPercent) && <span className="ams-v2-delivery-progress-track"><i style={{width:Math.max(0,Math.min(100,project.progressPercent))+'%'}}/></span>}</span>
                    <span className="ams-v2-delivery-due">{project.targetEndDate ? formatDate(project.targetEndDate) : 'No deadline'}<ArrowUpRight size={14}/></span>
                  </button>)}
                  <p className="ams-projects-overview-footnote">No delivery exceptions detected. Showing the next open projects by recorded deadline.</p>
                </div> : <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Project delivery" title="No active projects yet" description="Creative and technology delivery will appear here when projects are added." icon={<Briefcase size={17} />} /></div>
              ) : (
                <>
                  <div className="ams-projects-overview-list" role="region" aria-label="Projects requiring attention" tabIndex={0}>
                    {overviewAttentionProjects.map(({ project, issues }) => (
                      <button key={project.id} type="button" onClick={() => openProjectDetail(project)} className="ams-projects-overview-record" data-ams-slug={'projects-overview-exception-' + project.slug}>
                        <span className="ams-projects-overview-record-main">
                          <span className="ams-projects-overview-record-title">{project.name}</span>
                          <span className="ams-projects-overview-record-meta">{project.clientCompany || project.clientName || (project.clientId?'Linked client · name unavailable':'Client not linked')} &middot; {taskAssignees.find(person=>person.id===project.teamLeadUserId)?.name || project.teamLead || (project.teamLeadUserId?'Owner identity unavailable':'Owner not assigned')}</span>
                          <span className="ams-projects-overview-record-meta">{project.serviceCategory || 'Service not specified'} &middot; {PROJECT_STATUSES.find(status => status.value === project.status)?.label || project.status}</span>
                          <span className="ams-projects-overview-signals">{issues.map(issue => <span key={issue} data-tone={issue==='Health not assessed'?'info':/overdue|blocked|delayed|past target/i.test(issue)?'danger':'warning'}>{issue}</span>)}</span>
                        </span>
                        <span className="ams-projects-overview-record-end"><span>{project.targetEndDate ? formatDate(project.targetEndDate) : 'No deadline'}</span><ArrowUpRight size={13} aria-hidden="true" /></span>
                      </button>
                    ))}
                  </div>
                  <p className="ams-projects-overview-footnote">Open a project to inspect its health, task dates and milestone details.</p>
                </>
              )}
            </AdminPanel>

            <AdminPanel headerDivider={false} className="ams-projects-overview-panel ams-operational-panel ams-overview-panel" title="Next milestones" bodyClassName="ams-projects-overview-body"
              actions={<DashboardControl variant="icon" icon={<ArrowUpRight size={14}/>} ariaLabel="Open milestones" title="Open milestones" to={planningWorksheetHref('milestones')} />}>
              {loading && !serverMode ? (
                <div className="ams-projects-overview-state" role="status" aria-label="Loading milestones">{[1, 2, 3].map(item => <div key={item} className="h-14 animate-pulse rounded-control bg-bg" />)}</div>
              ) : !serverMode ? (
                <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Delivery milestones" title="Milestones unavailable" description="Retry the project source to load milestone dates." icon={<CalendarDays size={17} />} /></div>
              ) : overviewMilestoneQueue.length === 0 ? (
                <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Delivery milestones" title="No dated open milestones" description="No uncompleted milestones with valid dates are recorded in the current portfolio." icon={<CalendarDays size={17} />} /></div>
              ) : (
                <>
                  <div className="ams-projects-overview-list" role="region" aria-label="Next and overdue project milestones" tabIndex={0}>
                    {overviewMilestoneQueue.slice(0,5).map(({ project, milestone }) => (
                      <button type="button" key={project.id + ':' + milestone.id} onClick={() => openProjectDetail(project)} className="ams-projects-overview-record">
                        <span className="ams-projects-overview-record-main"><span className="ams-projects-overview-record-title">{milestone.title}</span><span className="ams-projects-overview-record-meta">{project.name} &middot; {project.clientCompany || project.clientName || (project.clientId?'Linked client · name unavailable':'Client not linked')}</span><span className="ams-projects-overview-record-meta">Project lead: {project.teamLead || 'Not assigned'}</span></span>
                        <span className="ams-projects-overview-record-end"><span className={isOverdue(milestone.dueDate) ? 'text-danger' : 'text-fg'}>{formatDate(milestone.dueDate)}</span><span className="ams-projects-overview-tag">{isOverdue(milestone.dueDate) ? 'Overdue' : 'Upcoming'}</span><ArrowUpRight size={13} aria-hidden="true" /></span>
                      </button>
                    ))}
                  </div>
                  <p className="ams-projects-overview-footnote">{metrics.milestonesAtRisk} overdue · showing {Math.min(5,overviewMilestoneQueue.length)} of {overviewMilestoneQueue.length} dated open milestones.</p>
                </>
              )}
            </AdminPanel>

            </div>
            <aside className="ams-projects-overview-lane" aria-label="Portfolio and review context">
            <AdminPanel headerDivider={false} className="ams-projects-overview-panel ams-operational-panel ams-overview-panel" title="Project status distribution" description="Current portfolio, independent of selected dates." bodyClassName="ams-projects-overview-body"
              actions={<DashboardControl variant="icon" icon={<ArrowUpRight size={14}/>} onClick={() => openView('all')} ariaLabel="View all project records" title="View all project records" />}>
              {loading && !serverMode ? (
                <div className="ams-projects-overview-state" role="status" aria-label="Loading project statuses">{[1, 2, 3, 4].map(item => <div key={item} className="h-10 animate-pulse rounded-control bg-bg" />)}</div>
              ) : !serverMode ? (
                <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Portfolio status" title="Status counts unavailable" description="Retry the project source to load current status." icon={<BarChart3 size={17} />} /></div>
              ) : (
                <>
                  <div className="ams-projects-overview-status-summary"><span><strong>{projects.length}</strong> {projects.length===1?"project":"projects"} across the portfolio</span>
                    {projects.length > 0 && <span className="ams-projects-overview-status-bar" aria-hidden="true">{projectOverviewStatuses.filter(status => status.count > 0).map(status => <span key={status.key} className={'ams-project-status-fill--' + status.key} style={{width: (status.count / projects.length * 100) + '%'}} />)}</span>}
                  </div>
                  <div className="ams-projects-overview-status-list">
                    {projectOverviewStatuses.map(status => (
                      <button key={status.key} type="button" onClick={() => { const next = new URLSearchParams(searchParams); next.set('projects', status.key); setSearchParams(next); }} className="ams-projects-overview-status-row">
                        <span><span className={'ams-project-status-dot ams-project-status-fill--' + status.key} aria-hidden="true" />{status.label}</span>
                        <span><strong>{status.count}</strong><ArrowUpRight size={12} aria-hidden="true" /></span>
                      </button>
                    ))}
                  </div>
                  <p className="ams-projects-overview-footnote">Select a status to open its filtered Project Registry.</p>
                </>
              )}
            </AdminPanel>

            <AdminPanel headerDivider={false} className="ams-projects-overview-panel ams-operational-panel ams-overview-panel" title="Tasks in review" bodyClassName="ams-projects-overview-body"
              actions={<span className="ams-projects-overview-count">{serverMode ? overviewReviewTasks.length : '—'} tasks</span>}>
              {loading && !serverMode ? (
                <div className="ams-projects-overview-state" role="status" aria-label="Loading review tasks">{[1, 2, 3].map(item => <div key={item} className="h-14 animate-pulse rounded-control bg-bg" />)}</div>
              ) : !serverMode ? (
                <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Task review" title="Review tasks unavailable" description="Retry the project source to load tasks in Review." icon={<CheckCircle2 size={17} />} /></div>
              ) : overviewReviewTasks.length === 0 ? (
                <div className="ams-projects-overview-state"><DashboardEmptyState eyebrow="Task review" title="No tasks awaiting review" description="Tasks moved to the Review stage will appear here with their assignee and due date." icon={<CheckCircle2 size={17} />} /></div>
              ) : (
                <div className="ams-projects-overview-list" role="region" aria-label="Tasks awaiting review" tabIndex={0}>
                  {overviewReviewTasks.map(({ project, task }) => (
                    <button type="button" key={project.id + ':' + task.id} onClick={() => { setPendingReviewTask({ projectId: project.id, taskId: task.id }); goToSprint(project); }} className="ams-projects-overview-record">
                      <span className="ams-projects-overview-record-main"><span className="ams-projects-overview-record-title">{task.title}</span><span className="ams-projects-overview-record-meta">{project.name} &middot; {project.clientCompany || project.clientName || (project.clientId?'Linked client · name unavailable':'Client not linked')}</span><span className="ams-projects-overview-record-meta">Assignee: {task.assignedTo || 'Not assigned'}</span></span>
                      <span className="ams-projects-overview-record-end"><span>{task.dueDate ? formatDate(task.dueDate) : 'No due date'}</span><span className="ams-projects-overview-tag">Review</span><ArrowUpRight size={13} aria-hidden="true" /></span>
                    </button>
                  ))}
                </div>
              )}
              <p className="ams-projects-overview-footnote">Task stage only. Client approval and a designated reviewer are not recorded here.</p>
            </AdminPanel>
            </aside>
          </section>
          <details className="ams-projects-overview-help ams-info-disclosure-card"><InfoDisclosureSummary compact>About delivery signals</InfoDisclosureSummary><p>Health flags use project status, progress and dates. Milestones are overdue only when uncompleted and past due. Separate blocker reasons, client approval history and verified capacity conflicts are not available in this overview.</p></details>
          </>}
        </div>
      )}

      {(['planning-delivery','content-campaigns','resources','controls'] as string[]).includes(view) && (
        <ProjectDeliveryWorkspaces workspace={view as DeliveryWorkspace} projects={projects} directory={taskAssignees} loading={loading} available={serverMode}
          onRefresh={() => void syncProjects()} onOpen={project => openProjectDetail(project as ProjectRecord)}
          onEdit={canManageProjects ? project => openEditProject(project as ProjectRecord) : undefined}
          canAccess={href => { const target = new URL(href, 'https://ams.kapitech.local'); return canAccessAmsRoute(currentAmsRole, target.pathname, target.search); }} recordedCost={getRecordedExpense}
          formatMoney={value => formatNativeAmount(value,currency)} formatDate={formatDate} />
      )}

      {view === 'all' && (
        <>
          <AdminPanel
            className={"ams-registry-panel ams-projects-register-desktop ams-operational-panel ams-overview-panel" + (projectLayout === 'grid' ? ' ams-registry-grid-panel' : '')}
            headerDivider={projectLayout !== 'grid'}
            title="Project portfolio"
            actions={<DashboardFilterGroup ariaLabel="Project Registry display" value={projectLayout} onChange={value => openLayout(value as ProjectLayout)} density="comfortable" options={[{value:'grid',label:'Grid Cards'},{value:'table',label:'Table'},{value:'board',label:'Kanban'},{value:'timeline',label:'Timeline'}]} />}
            description={serverMode
              ? 'Keep the client, project owner, schedule and next delivery checkpoint visible in every view.'
              : loading
                ? 'Loading the current project portfolio from AMS.'
                : 'Project records are unavailable. Retry after the project service is restored.'}
          >
            <AdminFilterToolbar slug="projects-directory-filters" ariaLabel="Project controls" compactFields
              searchValue={projectSearch} onSearchChange={setProjectSearch} searchLabel="Search projects" searchPlaceholder="Search projects, clients, owners..."
              activeFilterCount={activeProjectFilters - Number(Boolean(projectSearch))} onReset={clearProjectFilters} resetDisabled={!activeProjectFilters && projectSort === 'updated'} actions={<AdminComponentPeriodControl scopeLabel="Project dates" matchDesktopWidth />}>
                {!registryStatusView && <AdminFilterField label="Lifecycle status"><CustomSelect stable fitMenuWidth value={projectStatusFilter} onChange={setProjectStatusFilter} options={[{value:'',label:'All statuses'}, ...PROJECT_STATUSES]} aria-label="Filter projects by status" /></AdminFilterField>}
                <AdminFilterField label="Deadline"><CustomSelect stable fitMenuWidth
                  value={projectDeadlineFilter}
                  onChange={(value) => setProjectDeadlineFilter(value as ProjectDeadlineFilter)}
                  options={[
                    { value: 'all', label: 'All deadlines' },
                    { value: 'overdue', label: 'Overdue' },
                    { value: 'next-7-days', label: 'Due in next 7 days' },
                    { value: 'days-8-30', label: 'Due in 8–30 days' },
                    { value: 'no-deadline', label: 'No / invalid deadline' },
                  ]}
                  className="w-full min-w-0"
                  aria-label="Filter projects by deadline"
                  data-ams-slug="projects-filter-deadline"
                /></AdminFilterField>
                <AdminFilterField label="Health"><CustomSelect stable fitMenuWidth
                  value={projectHealthFilter}
                  onChange={setProjectHealthFilter}
                  options={[{ value: '', label: 'All health' }, {value:'unassessed',label:'Not assessed'}, ...(['Good', 'At Risk', 'Delayed', 'Blocked'] as ProjectHealth[]).map(value => ({ value, label: value }))]}
                  className="w-full min-w-0"
                  aria-label="Filter projects by health"
                /></AdminFilterField>
                <AdminFilterField label="Client"><CustomSelect stable fitMenuWidth
                  value={projectClientFilter}
                  onChange={setProjectClientFilter}
                  options={[{ value: '', label: 'All clients' }, ...projectFilterOptions.clients.map(value => ({ value, label: value }))]}
                  className="w-full min-w-0"
                  aria-label="Filter projects by client"
                /></AdminFilterField>
                <AdminFilterField label="Project owner"><CustomSelect stable fitMenuWidth
                  value={projectOwnerFilter}
                  onChange={setProjectOwnerFilter}
                  options={[{ value: '', label: 'All owners' }, ...projectFilterOptions.owners.map(value => ({ value, label: value }))]}
                  className="w-full min-w-0"
                  aria-label="Filter projects by owner"
                /></AdminFilterField>
                <AdminFilterField label="Service category"><CustomSelect stable fitMenuWidth value={projectServiceFilter} onChange={setProjectServiceFilter} options={[{value:'',label:'All service categories'},...projectFilterOptions.services.map(value=>({value,label:value}))]} aria-label="Filter projects by service category" /></AdminFilterField>
                <AdminFilterField label="Sort order"><CustomSelect stable fitMenuWidth
                  value={projectSort}
                  onChange={setProjectSort}
                  options={[
                    { value: 'updated', label: 'Recently updated' },
                    { value: 'deadline', label: 'Nearest deadline' },
                    { value: 'health', label: 'Health / risk priority' },
                    { value: 'progress', label: 'Highest progress' },
                    { value: 'budget', label: 'Highest budget' },
                    { value: 'name', label: 'Name A–Z' },
                  ]}
                  className="w-full min-w-0"
                  aria-label="Sort projects"
                /></AdminFilterField>
            </AdminFilterToolbar>
            <div className="ams-registry-result-context" role="status"><span>{serverMode ? filteredProjects.length + ' of ' + projects.length + ' projects' : loading ? 'Loading project records' : 'Project records unavailable'}</span><span>{registryStatusView === 'planning' ? 'Prepare ownership, scope and milestone dates before delivery.' : registryStatusView === 'active' ? 'In progress and Review project stages.' : registryStatusView === 'on-hold' ? 'Paused delivery. Inspect the project before resuming work.' : registryStatusView === 'completed' ? 'Completed status does not confirm client acceptance or full task completion.' : 'Creative and technology delivery in one canonical register.'}</span></div>
            {loading || !serverMode || filteredProjects.length === 0 ? (
              <ProjectRegistryRecords directory={taskAssignees} layout={projectLayout === 'grid' ? 'grid' : 'table'} showCreateTile={!registryStatusView && !activeProjectFilters} onCreate={canCreatePortfolioProject ? openNewProject : undefined} rows={pagedProjectTableRows} available={serverMode} loading={loading} hasRecords={projects.length > 0}
                hasFilters={activeProjectFilters > 0} onReset={clearProjectFilters} onRetry={()=>void syncProjects()} getRecordedCost={getRecordedExpense}
                formatDate={formatDate} formatMoney={value => formatNativeAmount(value, currency)} isOverdue={isOverdue}
                onOpen={openProjectDetail} onDelivery={goToSprint} onEdit={canManageProjects ? openEditProject : undefined} />
            ) : projectLayout === 'board' ? (
              <div ref={projectKanbanScrollRef} className="ams-project-kanban-board overflow-x-auto overflow-y-visible cursor-grab" tabIndex={0} role="region" aria-label="Scrollable project board" data-ams-slug="projects-board-scroll">
                <div className="flex min-w-max items-start gap-3 px-3 pb-5 pt-3 sm:gap-3.5 sm:px-4 sm:pb-6 sm:pt-4">
                  {PROJECT_KANBAN_COLUMNS.map(column => {
                    const items = filteredProjects.filter(project => project.status === column.id);
                    const isDropTarget = dragOverProjectStatus === column.id;

                    return (
                      <section
                        key={column.id}
                        aria-label={column.label + ' project column'}
                        className={[
                          'ams-project-kanban-lane flex w-[314px] shrink-0 self-start flex-col overflow-visible rounded-card border transition-[border-color,background-color] duration-150 sm:w-[326px] lg:w-[334px]',
                          isDropTarget
                            ? 'border-line bg-panel-hover'
                            : 'border-line/80',
                        ].join(' ')}
                          onDragEnter={event => {
                            if (!canManageProjects || (!draggingProjectId && !event.dataTransfer.types.includes('text/project-id'))) return;
                            event.preventDefault();
                            setDragOverProjectStatus(column.id);

                          }}
                          onDragOver={event => {
                            if (!canManageProjects || (!draggingProjectId && !event.dataTransfer.types.includes('text/project-id'))) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                            setDragOverProjectStatus(column.id);

                          }}
                          onDragLeave={event => {
                            const nextTarget = event.relatedTarget as Node | null;
                            if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
                              setDragOverProjectStatus(current => current === column.id ? null : current);

                            }
                          }}
                          onDrop={event => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (!canManageProjects || (!draggingProjectId && !event.dataTransfer.types.includes('text/project-id'))) {
                              setDraggingProjectId(null);
                              setDragOverProjectStatus(null);

                              return;
                            }
                            const projectId =
                              event.dataTransfer.getData('text/project-id') ||
                              draggingProjectId;
                            const project = projects.find(item => item.id === projectId);
                            if (project && project.status !== column.id) {
                              void updateProjectStatus(project, column.id);
                            } else {
                              setDraggingProjectId(null);
                              setDragOverProjectStatus(null);

                            }
                          }}
                        data-drop-target={isDropTarget ? 'true' : 'false'}
                      >
                        <div className="shrink-0 border-b border-line bg-panel px-3.5 py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className={'h-2 w-2 shrink-0 rounded-full ' + column.dot} />
                                <span className="text-xs font-semibold text-fg">{column.label}</span>
                                <span className="rounded-badge border border-line bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-muted">{items.length}</span>
                              </div>
                              <p className="mt-1 hidden text-[10px] leading-4 text-muted sm:block">{column.description}</p>
                            </div>
                            {canCreatePortfolioProject && (
                              <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<Plus size={12} />} onClick={() => openNewProject(column.id)} ariaLabel={'Add project to ' + column.label}>Add</DashboardControl>
                            )}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10px] text-muted">
                            <span>{items.reduce((sum, project) => sum + project.tasks.filter(task => task.status !== 'done').length, 0)} open tasks</span>
                            <span className="tabular-nums">{items.length} projects</span>
                          </div>
                        </div>

                        <div
                          className={'ams-project-kanban-stack flex flex-col gap-2 overflow-visible p-2.5 transition-colors ' + (isDropTarget ? 'bg-panel-hover' : '')}>
                          {items.length === 0 ? (
                            <DashboardEmptyState eyebrow={column.label} title={canManageProjects && isDropTarget ? 'Drop project here' : 'No projects in this stage'} description={canManageProjects ? 'Move a project here using its drag handle, or add a project to this stage.' : 'Projects at this delivery stage will appear here.'} icon={<FolderKanban size={17} />} />
                          ) : (
                            items.map(project => {
                              const isDragging = draggingProjectId === project.id;

                              return (
                                <React.Fragment key={project.id}>
                                <article
                                  key={project.id}
                                  aria-grabbed={isDragging}
                                  className={'ams-project-kanban-card group cursor-default select-none rounded-card border border-line p-3.5 transition-[transform,opacity,border-color,background-color] duration-150 ' + (
                                    isDragging ? 'border-muted opacity-70' : movingProjectId === project.id ? 'border-muted opacity-80' : ''
                                  )}
                                >
                                  <ProjectRegistryCard directory={taskAssignees} project={project} recordedCost={getRecordedExpense(project.id)}
                                    formatDate={formatDate} formatMoney={value => formatNativeAmount(value, currency)} isOverdue={isOverdue}
                onOpen={openProjectDetail} onDelivery={goToSprint} onEdit={canManageProjects ? openEditProject : undefined}
                                    dragHandle={(
                                      <button type="button"
                                        data-drag-handle="true"
                                        draggable={canManageProjects && !movingProjectId}
                                        onDragStart={event => beginProjectDrag(event, project)}
                                        onDragEnd={() => {
                                          setDraggingProjectId(null);
                                          setDragOverProjectStatus(null);

                                        }}
                                        onClick={() => openProjectDetail(project)}
                                        onKeyDown={event => {
                                          if (event.key === 'Enter' || event.key === ' ') {
                                            event.preventDefault();
                                            openProjectDetail(project);
                                            return;
                                          }
                                          if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || movingProjectId) return;
                                          const currentIndex = PROJECT_KANBAN_COLUMNS.findIndex(item => item.id === project.status);
                                          const nextIndex = currentIndex + (event.key === 'ArrowLeft' ? -1 : 1);
                                          const nextColumn = PROJECT_KANBAN_COLUMNS[nextIndex];
                                          if (!nextColumn) return;
                                          event.preventDefault();
                                          void updateProjectStatus(project, nextColumn.id);
                                        }}
                                        tabIndex={canManageProjects && !movingProjectId ? 0 : -1}
                                        aria-label={canManageProjects ? 'Move ' + project.name + ' between stages. Use left and right arrow keys.' : 'Open details for ' + project.name}
                                  aria-keyshortcuts="ArrowLeft ArrowRight Enter Space"
                                        className={[
                                          'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-muted transition-[background-color,border-color,color] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                                          canManageProjects && !movingProjectId
                                            ? 'cursor-grab hover:border-muted hover:bg-panel-hover hover:text-fg active:cursor-grabbing'
                                            : 'cursor-default opacity-70',
                                        ].join(' ')}
                                        title={canManageProjects ? 'Drag to move; use left/right arrows or press Enter for details' : 'Open project details'}
                                      >
                                        <GripVertical size={16} strokeWidth={2.2} />
                                      </button>
                                    )} />
                                </article>
                                </React.Fragment>
                              );
                            })
                          )}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </div>
            ) : projectLayout === 'timeline' ? (
              <ProjectTimeline
                projects={filteredProjects}
                activeFilterCount={activeProjectFilters}
                onClearFilters={clearProjectFilters}
                onOpenProject={openProjectDetail}
              />
            ) : (
              <ProjectRegistryRecords directory={taskAssignees} layout={projectLayout === 'grid' ? 'grid' : 'table'} showCreateTile={!registryStatusView && !activeProjectFilters} onCreate={canCreatePortfolioProject ? openNewProject : undefined} rows={pagedProjectTableRows} available={serverMode} loading={loading} hasRecords={projects.length > 0}
                hasFilters={activeProjectFilters > 0} onReset={clearProjectFilters} onRetry={()=>void syncProjects()} getRecordedCost={getRecordedExpense}
                formatDate={formatDate} formatMoney={value => formatNativeAmount(value, currency)} isOverdue={isOverdue}
                onOpen={openProjectDetail} onDelivery={goToSprint} onEdit={canManageProjects ? openEditProject : undefined} />
            )}
            {(projectLayout === 'table' || projectLayout === 'grid') && (
              <AdminTablePagination total={filteredProjects.length} page={projectTablePage} pageSize={projectTablePageSize} onPageChange={setProjectTablePage} onPageSizeChange={setProjectTablePageSize} itemLabel="projects" slug="projects-directory-pagination" stablePageSizeMenu fitPageSizeMenuWidth />
            )}
          </AdminPanel>

          {serverMode && projects.length > 0 ? (
          <details className="ams-v2-project-portfolio-context" data-ams-feature-slug="projects-kpis" data-ams-slug="projects-kpis" aria-label="Projects key performance indicators">
            <InfoDisclosureSummary>Portfolio context</InfoDisclosureSummary><p className="ams-v2-context-note">All open projects in the reporting period. Lifecycle and search filters do not change these totals.</p>
            <AdminMetricStrip
              className="sm:grid-cols-2 lg:grid-cols-4"
              metrics={[
                {
                  id: 'active-value',
                  label: 'Open project budgets',
                  value: serverMode && activeProjects.length ? formatNativeAmount(metrics.value, currency) : '—',
                  change: serverMode ? activeProjects.length + ' open' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: serverMode ? 'text-success' : 'text-muted',
                  context: serverMode ? activeProjects.length ? 'Recorded budgets on open projects' : 'No open project baseline' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <CircleDollarSign size={15} />,
                  toneClassName: 'text-success',
                },
                {
                  id: 'velocity',
                  label: 'Average project progress',
                  value: serverMode && activeProjects.length ? metrics.averageProgress + '%' : '—',
                  change: serverMode ? metrics.openTasks + ' open tasks' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: serverMode ? 'text-info' : 'text-muted',
                  context: serverMode ? activeProjects.length ? 'Based on active project progress' : 'No open project baseline' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <BarChart3 size={15} />,
                  toneClassName: 'text-info',
                },
                {
                  id: 'risk',
                  label: 'Overdue milestones',
                  value: serverMode ? String(metrics.milestonesAtRisk) : '—',
                  change: serverMode ? !activeProjects.length ? 'No open projects' : metrics.risks ? 'Review health' : 'No recorded risk flags' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: serverMode && metrics.risks ? 'text-danger' : 'text-muted',
                  context: serverMode ? metrics.risks + ' recorded risk flags · ' + metrics.unassessed + ' not assessed' : loading ? 'Loading live project records' : 'Live project data unavailable',
                  icon: <ShieldAlert size={15} />,
                  toneClassName: serverMode && metrics.milestonesAtRisk ? 'text-danger' : 'text-muted',
                },
                {
                  id: 'allocation',
                  label: 'Assigned people',
                  value: serverMode ? metrics.assignedPeople + ' assigned' : '—',
                  change: serverMode ? activeProjects.length + ' open projects' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: 'text-muted',
                  context: serverMode ? 'Unique owners & contributors' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <Users size={15} />,
                  toneClassName: 'text-fg',
                },
              ]}
            />
          </details> ) : null}



        </>
      )}

      {/* Task Execution Board */}
      {view === 'sprint' && (
        <div className="space-y-4">
          <AdminPanel
            title="Sprint & Delivery"
            description="Run one project from a single delivery board. Filter the workload, move tasks between stages, and open task detail without leaving the sprint."
            actions={(
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                <CustomSelect stable
                  value={selectedSprintProject?.id || ''}
                  onChange={value => {
                    const project = projects.find(item => item.id === value);
                    if (!project || project.id === selectedSprintProject?.id) return;
                    setSelectedTask(null);
                    setTaskSearch('');
                    setTaskPriorityFilter('');
                    setTaskAssigneeFilter('');
                    setTaskSort('priority');
                    setDraggingTaskId(null);
                    setDragOverTaskStatus(null);
                    setDragOverTaskId(null);
                    const next = new URLSearchParams(searchParams);
                    next.set('project', project.slug);
                    setSearchParams(next, { replace: true });
                  }}
                  options={projects.map(project => ({ value: project.id, label: project.name + (project.status === 'completed' ? ' (Completed)' : '') }))}
                  className="w-full sm:w-64"
                  aria-label="Select sprint project"
                />
                {canManageKanbanTasks && selectedSprintProject && selectedSprintProject.status !== 'completed' && (
                  <Button icon={<Plus size={14} />} onClick={() => handleAddTask('todo')}>New task</Button>
                )}
              </div>
            )}
          >
            {loading && !selectedSprintProject ? (
              <div role="status" aria-label="Loading project delivery" className="grid min-h-[360px] gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map(item => <div key={item} className="h-64 animate-pulse rounded-card border border-line bg-bg" />)}
              </div>
            ) : selectedSprintProject ? (
              <>
                <div className="grid gap-3 border-b border-line bg-bg/35 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(100px,0.5fr))]">
                  <div className="min-w-0 rounded-card border border-line bg-panel p-4">
                    <div className="flex min-w-0 items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-badge border border-accent/20 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent-text">{selectedSprintProject.status === 'completed' ? 'Completed project' : 'Active delivery'}</span>
                          <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + healthClass(selectedSprintProject.health)}>
                            {projectHealthLabel(selectedSprintProject.health)}
                          </span>
                        </div>
                        <h2 className="mt-2 truncate text-sm font-semibold text-fg">{selectedSprintProject.name}</h2>
                        <p className="mt-1 truncate text-[11px] text-muted">{selectedSprintProject.clientCompany} · {selectedSprintProject.serviceCategory || 'Delivery work'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openProjectDetail(selectedSprintProject)}
                        className="shrink-0 rounded-control border border-line bg-bg px-2.5 py-1.5 text-[10px] font-medium text-muted transition-colors hover:bg-panel-hover hover:text-fg"
                      >
                        Project detail
                      </button>
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-3 text-[10px]">
                      <div className="flex min-w-0 items-center gap-2 text-muted">
                        <span className="shrink-0">Project progress</span>
                        <span className="font-semibold tabular-nums text-fg">{selectedSprintProject.progressPercent}%</span>
                      </div>
                      <span className="shrink-0 text-muted">Deadline {formatDate(selectedSprintProject.targetEndDate)}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg">
                      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: selectedSprintProject.progressPercent + '%' }} />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3 text-[10px]">
                      <span className="text-muted">Sprint completion</span>
                      <span className="font-semibold tabular-nums text-fg">{sprintStats.completion}%</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg">
                      <div className="h-full rounded-full bg-success transition-[width]" style={{ width: sprintStats.completion + '%' }} />
                    </div>
                  </div>

                  {[
                    ['Tasks', sprintStats.total, 'Current workload'],
                    ['Open', sprintStats.open, 'Needs movement'],
                    ['Review', sprintStats.review, 'Awaiting review'],
                    ['Overdue', sprintStats.overdue, 'Past due'],
                  ].map(([label, value, context]) => (
                    <div key={String(label)} className="rounded-card border border-line bg-panel p-4">
                      <div className="text-xs font-medium text-muted">{label}</div>
                      <div className="mt-2 text-xl font-semibold tabular-nums text-fg">{value}</div>
                      <div className="mt-1 text-[10px] text-muted">{context}</div>
                    </div>
                  ))}
                </div>

                <div className="border-b border-line bg-bg/25 p-4 sm:p-5">
                  <div className="grid items-center gap-2.5 lg:grid-cols-[minmax(250px,1fr)_150px_180px_165px_auto]">
                    <div className="relative min-w-0">
                      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                      <input
                        value={taskSearch}
                        onChange={event => setTaskSearch(event.target.value)}
                        placeholder="Search title, owner, tags..."
                        className={fieldClass + ' mt-0 pl-9'}
                        aria-label="Search sprint tasks"
                      />
                    </div>
                    <CustomSelect stable
                      value={taskPriorityFilter}
                      onChange={setTaskPriorityFilter}
                      options={[{ value: '', label: 'All priorities' }, ...TASK_PRIORITIES]}
                      className="w-full"
                      aria-label="Filter tasks by priority"
                    />
                    <CustomSelect stable
                      value={taskAssigneeFilter}
                      onChange={setTaskAssigneeFilter}
                      options={[{ value: '', label: 'All assignees' }, ...taskAssigneeOptions.map(value => ({ value, label: value }))]}
                      className="w-full"
                      aria-label="Filter tasks by assignee"
                    />
                    <CustomSelect stable
                      value={taskSort}
                      onChange={setTaskSort}
                      options={[
                        { value: 'priority', label: 'Priority first' },
                        { value: 'due', label: 'Nearest due date' },
                        { value: 'created', label: 'Recently created' },
                        { value: 'title', label: 'Title A–Z' },
                      ]}
                      className="w-full"
                      aria-label="Sort sprint tasks"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setTaskSearch('');
                        setTaskPriorityFilter('');
                        setTaskAssigneeFilter('');
                        setTaskSort('priority');
                      }}
                      disabled={!activeTaskFilters && taskSort === 'priority'}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-line bg-panel px-3 text-xs font-medium text-muted transition-colors hover:bg-panel-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <X size={13} /> Reset
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <div className="flex flex-wrap items-center gap-2 text-muted">
                      <span><strong className="font-semibold text-fg">{visibleTasks.length}</strong> visible of {sprintStats.total} tasks</span>
                      {activeTaskFilters > 0 && (
                        <span className="rounded-badge border border-accent/20 bg-accent/10 px-2 py-1 font-medium text-accent-text">{activeTaskFilters} filter{activeTaskFilters === 1 ? '' : 's'} active</span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <SlidersHorizontal size={12} />
                      {canManageKanbanTasks ? 'Drag the handle or use left/right arrow keys to change stage' : 'Task movement is read-only'}
                    </span>
                  </div>
                </div>

                <div ref={taskKanbanScrollRef} className="ams-project-kanban-task-board overflow-x-auto bg-bg p-5 sm:p-6 cursor-grab" tabIndex={0} role="region" aria-label="Scrollable project task board" data-ams-slug="project-task-board-scroll">
                  <div className="flex min-w-max items-start gap-3 pb-8 sm:pb-10">
                    {TASK_COLUMNS.map(column => {
                      const tasks = visibleTasks.filter(task => task.status === column.id);
                      const isDropTarget = dragOverTaskStatus === column.id;
                      return (
                        <section
                          key={column.id}
                          aria-label={column.label + ' task column'}
                          onDragOver={event => {
                            if (!canManageKanbanTasks || movingTaskId || updatingSubtaskId) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                            setDragOverTaskStatus(column.id);
                            setDragOverTaskId(null);
                          }}
                          onDragEnter={event => {
                            if (!canManageKanbanTasks || movingTaskId || updatingSubtaskId) return;
                            event.preventDefault();
                            setDragOverTaskStatus(column.id);
                            setDragOverTaskId(null);
                          }}
                          onDragLeave={event => {
                            const nextTarget = event.relatedTarget as Node | null;
                            if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
                              setDragOverTaskStatus(current => current === column.id ? null : current);
                              setDragOverTaskId(null);
                            }
                          }}
                          onDrop={event => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (!canManageKanbanTasks || movingTaskId || updatingSubtaskId) {
                              setDraggingTaskId(null);
                              setDragOverTaskStatus(null);
                              setDragOverTaskId(null);
                              return;
                            }
                            const id =
                              event.dataTransfer.getData('text/project-task-id') ||
                              event.dataTransfer.getData('text/plain') ||
                              draggingTaskId;
                            const task = selectedSprintProject.tasks.find(item => item.id === id);
                            if (task) {
                              void updateTaskStatus(task, column.id);
                            } else {
                              setDraggingTaskId(null);
                              setDragOverTaskStatus(null);
                              setDragOverTaskId(null);
                            }
                          }}
                          className={[
                            'flex w-[320px] shrink-0 self-start flex-col rounded-card border bg-panel/35 transition-[border-color,background-color] duration-150 sm:w-[340px]',
                            isDropTarget ? 'border-accent/45 bg-accent/5' : 'border-line/80',
                          ].join(' ')}
                        >
                          <div className="shrink-0 border-b border-line/80 bg-panel/80 px-4 py-4 backdrop-blur-sm">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className={'h-2 w-2 shrink-0 rounded-full ' + column.tone} />
                                  <span className="text-xs font-semibold text-fg">{column.label}</span>
                                  <span className="text-[10px] text-muted">{tasks.length}</span>
                                </div>
                                <p className="mt-1 text-[10px] leading-4 text-muted">
                                  {column.id === 'todo' ? 'Ready to pick up' : column.id === 'in_progress' ? 'Actively being worked' : column.id === 'review' ? 'Waiting for review' : 'Completed delivery'}
                                </p>
                              </div>
                              {canManageKanbanTasks && selectedSprintProject.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => handleAddTask(column.id)}
                                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-control border border-line bg-bg px-2 text-[10px] font-medium text-muted transition-colors hover:border-accent/30 hover:bg-panel-hover hover:text-fg"
                                  aria-label={'Add task to ' + column.label}
                                >
                                  <Plus size={12} /> Add
                                </button>
                              )}
                            </div>
                          </div>

                          <div className={[
                            'flex flex-col gap-2.5 bg-bg/30 p-3 pb-3 transition-colors duration-150',
                            isDropTarget ? 'bg-accent/5' : '',
                          ].join(' ')}>
                            {tasks.length === 0 ? (
                              <div className={[
                                'flex min-h-[104px] items-center justify-center rounded-card border border-dashed p-4 text-center transition-colors',
                                isDropTarget ? 'border-accent/40 bg-accent/5' : 'border-line/80 bg-bg/35',
                              ].join(' ')}>
                                <div className="max-w-[180px]">
                                  <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted">
                                    <Plus size={14} />
                                  </span>
                                  <span className="mt-2 block text-[11px] font-medium text-fg">{isDropTarget ? 'Drop task here' : 'No tasks here'}</span>
                                  <span className="mt-1 block text-[10px] leading-4 text-muted">
                                    {isDropTarget ? 'Release to move this task into the stage.' : canManageKanbanTasks ? 'Add a task or drag one here.' : 'No tasks currently in this stage.'}
                                  </span>
                                  {canManageKanbanTasks && selectedSprintProject.status !== 'completed' && !isDropTarget && (
                                    <button type="button" onClick={() => handleAddTask(column.id)} className="mt-3 text-[10px] font-medium text-accent-text hover:text-accent">
                                      Add task
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              tasks.map(task => {
                                const doneSubtasks = (task.subtasks || []).filter(item => item.completed).length;
                                const checklistTotal = (task.subtasks || []).length;
                                const overdue = task.status !== 'done' && isOverdue(task.dueDate);
                                const dueDays = daysUntil(task.dueDate);
                                const isDragging = draggingTaskId === task.id;
                                return (
                                  <React.Fragment key={task.id}>
                                    {dragOverTaskStatus === column.id && dragOverTaskId === task.id && draggingTaskId !== task.id && (
                                      <div className="h-2 rounded-badge border border-dashed border-accent/50 bg-accent/10" aria-hidden="true" />
                                    )}
                                  <article
                                    key={task.id}
                                    aria-grabbed={isDragging}
                                    aria-busy={movingTaskId === task.id}
                                    onDragOver={canManageKanbanTasks ? (event => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      event.dataTransfer.dropEffect = 'move';
                                      setDragOverTaskStatus(column.id);
                                      setDragOverTaskId(task.id);
                                    }) : undefined}
                                    className={[
                                      'group rounded-card border bg-panel p-3.5 transition-[transform,opacity,border-color,background-color,box-shadow] duration-150',
                                      canManageKanbanTasks ? '' : 'cursor-default',
                                      'border-line hover:border-accent/30 hover:bg-panel-hover',
                                      isDragging ? 'rotate-[0.6deg] scale-[0.98] opacity-50' : movingTaskId === task.id ? 'border-accent/35 opacity-80' : '',
                                    ].join(' ')}
                                  >
                                    {movingTaskId === task.id && (
                                      <div role="status" className="mb-2 text-[10px] font-medium text-accent-text">Saving status…</div>
                                    )}
                                    <div className="flex items-start gap-2.5">
                                      <button type="button"
                                        tabIndex={canManageKanbanTasks && !movingTaskId && updatingSubtaskId === null ? 0 : -1}
                                        aria-label={canManageKanbanTasks ? 'Move ' + task.title + ' between stages. Use left and right arrow keys.' : 'Open details for ' + task.title}
                                  aria-keyshortcuts="ArrowLeft ArrowRight Enter Space"
                                        draggable={canManageKanbanTasks && !movingTaskId && updatingSubtaskId === null}
                                        onDragStart={canManageKanbanTasks ? event => beginTaskDrag(event, task) : undefined}
                                        onDragEnd={() => {
                                          setDraggingTaskId(null);
                                          setDragOverTaskStatus(null);
                                          setDragOverTaskId(null);
                                        }}
                                        onClick={() => setSelectedTask(task)}
                                        onKeyDown={event => {
                                          if (event.key === 'Enter' || event.key === ' ') {
                                            event.preventDefault();
                                            setSelectedTask(task);
                                            return;
                                          }
                                          if (!canManageKanbanTasks || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || movingTaskId || updatingSubtaskId) return;
                                          const currentIndex = TASK_COLUMNS.findIndex(item => item.id === task.status);
                                          const nextIndex = currentIndex + (event.key === 'ArrowLeft' ? -1 : 1);
                                          const nextColumn = TASK_COLUMNS[nextIndex];
                                          if (!nextColumn) return;
                                          event.preventDefault();
                                          void updateTaskStatus(task, nextColumn.id);
                                        }}
                                        data-drag-handle="true"
                                        className={[
                                          'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-muted transition-[background-color,border-color,color,transform] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                                          canManageKanbanTasks && !movingTaskId
                                            ? 'cursor-grab hover:border-accent/35 hover:bg-panel-hover hover:text-fg active:cursor-grabbing'
                                            : 'cursor-default opacity-70',
                                        ].join(' ')}
                                        title={canManageKanbanTasks ? 'Drag to move; use left/right arrows or press Enter for details' : 'Open task details'}
                                      >
                                        <GripVertical size={16} strokeWidth={2} />
                                      </button>
                                      <button type="button" onClick={() => setSelectedTask(task)} className="min-w-0 flex-1 text-left">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + priorityClass(task.priority)}>{priorityLabel(task.priority)}</span>
                                          {overdue && (
                                            <span className="inline-flex items-center gap-1 rounded-badge border border-danger/20 bg-danger/5 px-2 py-1 text-[10px] font-semibold text-danger">
                                              <Clock size={10} /> Overdue
                                            </span>
                                          )}
                                        </div>
                                        <h3 className="mt-2 text-xs font-semibold leading-5 text-fg">{task.title}</h3>
                                        {task.description && <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-muted">{task.description}</p>}
                                      </button>
                                      <button type="button" onClick={() => setSelectedTask(task)} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-bg hover:text-fg" aria-label={'Open ' + task.title}>
                                        <MoreHorizontal size={14} />
                                      </button>
                                    </div>

                                    {(task.tags || []).length > 0 && (
                                      <div className="mt-3 flex flex-wrap gap-1">
                                        {(task.tags || []).slice(0, 3).map(tag => (
                                          <span key={tag} className="rounded-badge border border-line bg-bg px-1.5 py-1 text-[10px] text-muted">{tag}</span>
                                        ))}
                                        {(task.tags || []).length > 3 && <span className="rounded-badge border border-line bg-bg px-1.5 py-1 text-[10px] text-muted">+{task.tags.length - 3}</span>}
                                      </div>
                                    )}

                                    {checklistTotal > 0 && (
                                      <div className="mt-3">
                                        <div className="flex items-center justify-between text-[10px] text-muted">
                                          <span>Checklist</span>
                                          <span className="tabular-nums text-fg">{doneSubtasks}/{checklistTotal}</span>
                                        </div>
                                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg">
                                          <div className="h-full rounded-full bg-success transition-[width]" style={{ width: ((doneSubtasks / checklistTotal) * 100) + '%' }} />
                                        </div>
                                      </div>
                                    )}

                                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5">
                                      <div className="flex min-w-0 items-center gap-2">
                                        {task.assignedTo ? (
                                          <ProfileIdentity
                                            profile={{
                                              id: taskAssignees.find(assignee => assignee.name === task.assignedTo)?.id,
                                              name: task.assignedTo,
                                              role: taskAssignees.find(assignee => assignee.name === task.assignedTo)?.role,
                                              division: taskAssignees.find(assignee => assignee.name === task.assignedTo)?.division,
                                              username: taskAssignees.find(assignee => assignee.name === task.assignedTo)?.username
                                            }}
                                            size="sm"
                                            showRole={false}
                                          />
                                        ) : (
                                          <span className="text-[10px] font-medium text-muted">Unassigned</span>
                                        )}
                                        <div className="min-w-0">
                                          <div className="text-[10px] text-muted">{dueDays === null ? 'No due date' : overdue ? 'Past due' : dueDays === 0 ? 'Due today' : dueDays === 1 ? 'Due tomorrow' : 'Due ' + formatDate(task.dueDate)}</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedTask(task)}
                                        className="shrink-0 text-[10px] font-medium text-muted transition-colors hover:text-fg"
                                      >
                                        Details
                                      </button>
                                    </div>
                                  </article>
                                  </React.Fragment>
                                );
                              })
                            )}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex min-h-[360px] items-center justify-center p-8 text-center">
                <div>
                  <div className="text-sm font-semibold text-fg">No active project available</div>
                  <div className="mt-1 text-xs text-muted">Create or activate a project to start a sprint.</div>
                </div>
              </div>
            )}
          </AdminPanel>
        </div>
      )}

      {/* CONTEXTUAL TASK DETAIL DRAWER */}
      {loading && view === 'budget' && (
        <AdminPanel title="Loading projects" description="Loading project records from the shared workspace.">
          <div role="status" aria-label="Loading project records" className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map(item => <div key={item} className="h-24 animate-pulse rounded-card border border-line bg-bg" />)}
          </div>
        </AdminPanel>
      )}

      {view === 'budget' && !loading && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Committed', formatNativeAmount(activeProjects.reduce((sum, project) => sum + project.budget, 0), currency), 'Active portfolio'],
              ['Recorded cost', budgetRows.some(row => row.actual === null) ? '—' : formatNativeAmount(budgetRows.filter(row => row.project.status !== 'completed').reduce((sum, row) => sum + (row.actual || 0), 0), currency), expenseLoading ? 'Loading Finance records' : projectExpenses === null ? (expenseError || 'Finance source unavailable') : 'Linked project expenses'],
              ['Remaining', budgetRows.some(row => row.remaining === null) ? '—' : formatNativeAmount(budgetRows.filter(row => row.project.status !== 'completed').reduce((sum, row) => sum + (row.remaining || 0), 0), currency), 'Budget less recorded cost'],
              ['Recorded risk', String(budgetRows.filter(row => hasRecordedProjectRisk(row.project.health)).length), 'Explicit project health flags'],
            ].map(([label, value, context]) => (
              <article key={label} className="rounded-card border border-line bg-panel p-4">
                <div className="text-xs font-medium text-muted">{label}</div>
                <div className="mt-3 text-2xl font-semibold tabular-nums text-fg">{value}</div>
                <div className="mt-1 text-[11px] text-muted">{context}</div>
              </article>
            ))}
          </section>

          <AdminPanel title="Budget vs actual" description="Actuals use Finance expense entries linked by project ID. Delivery progress is not used as a cost estimate.">
            <div className="grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="projects-budget-cards" role="list" aria-label="Budget comparison cards">
              {pagedBudgetRows.length === 0 ? (
                <div className="rounded-control border border-line bg-bg p-6 text-center text-xs text-muted" role="status">No projects match the current portfolio filters.</div>
              ) : pagedBudgetRows.map(row => {
                const burnPercent = row.project.budget > 0 && row.actual !== null
                  ? Math.round((row.actual / row.project.budget) * 100)
                  : null;
                return (
                  <article key={row.project.id} role="listitem" data-ams-slug={'projects-budget-card-' + row.project.id} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <button type="button" onClick={() => openProjectDetail(row.project)} className="min-w-0 flex-1 text-left">
                        <h3 className="break-words text-sm font-semibold text-fg">{row.project.name}</h3>
                        <p className="mt-1 break-words text-[11px] text-muted">{row.project.clientCompany || '—'}</p>
                      </button>
                      <span className={'inline-flex shrink-0 rounded-badge border px-2 py-1 text-[10px] font-semibold ' + healthClass(row.project.health)}>{projectHealthLabel(row.project.health)}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-3">
                      <div className="min-w-0"><p className="text-[10px] text-muted">Budget</p><p className="mt-1 break-words text-xs font-medium tabular-nums text-fg">{formatNativeAmount(row.project.budget, currency)}</p></div>
                      <div className="min-w-0"><p className="text-[10px] text-muted">Actual to date</p><p className="mt-1 break-words text-xs tabular-nums text-fg">{row.actual === null ? '—' : formatNativeAmount(row.actual, currency)}</p>{row.actual !== null && <p className="mt-1 text-[10px] text-muted">{row.expenseCount} records</p>}</div>
                      <div className="min-w-0"><p className="text-[10px] text-muted">Remaining</p><p className={'mt-1 break-words text-xs tabular-nums ' + (row.remaining !== null && row.remaining < 0 ? 'font-semibold text-danger' : 'text-fg')}>{row.remaining === null ? '—' : formatNativeAmount(row.remaining, currency)}</p></div>
                      <div className="min-w-0"><p className="text-[10px] text-muted">Variance</p><p className={'mt-1 break-words text-xs font-semibold tabular-nums ' + (row.variance !== null && row.variance < 0 ? 'text-danger' : row.variance === null ? 'text-muted' : 'text-success')}>{row.variance === null ? '—' : formatNativeAmount(row.variance, currency)}</p></div>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-muted"><span>Delivery progress</span><span className="tabular-nums text-fg">{row.project.progressPercent}%</span></div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel"><div className="h-full rounded-full bg-accent" style={{ width: row.project.progressPercent + '%' }} /></div>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-muted"><span>Cost / budget</span><span className="tabular-nums text-fg">{burnPercent === null ? '—' : burnPercent + '%'}</span></div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel"><div className={'h-full rounded-full ' + (burnPercent !== null && burnPercent > 100 ? 'bg-danger' : burnPercent !== null && burnPercent > 85 ? 'bg-warning' : 'bg-success')} style={{ width: Math.min(100, Math.max(0, burnPercent || 0)) + '%' }} /></div>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end border-t border-line pt-3">
                      <button type="button" onClick={() => openProjectDetail(row.project)} className="inline-flex min-h-9 items-center rounded-control border border-line bg-panel px-3 text-[11px] font-medium text-fg hover:bg-panel-hover">Project details</button>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="hidden min-[1280px]:block overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable project budget comparison table">
              <table className="ams-data-table min-w-[900px] text-left">
                <thead>
                  <tr><th>Project</th><th>Health</th><th>Budget</th><th>Actual to date</th><th>Remaining</th><th>Delivery</th><th>Budget burn</th><th>Variance</th></tr>
                </thead>
                <tbody>
                  {pagedBudgetRows.map(row => {
                    const burnPercent = row.project.budget > 0 && row.actual !== null
                      ? Math.round((row.actual / row.project.budget) * 100)
                      : null;
                    return (
                      <tr key={row.project.id}>
                        <td>
                          <button type="button" onClick={() => openProjectDetail(row.project)} className="min-w-0 text-left">
                            <div className="max-w-[240px] truncate text-xs font-semibold text-fg">{row.project.name}</div>
                            <div className="mt-0.5 max-w-[240px] truncate text-[11px] text-muted">{row.project.clientCompany || '—'}</div>
                          </button>
                        </td>
                        <td>
                          <span className={'inline-flex rounded-badge border px-2 py-1 text-[10px] font-semibold ' + healthClass(row.project.health)}>
                            {projectHealthLabel(row.project.health)}
                          </span>
                        </td>
                        <td className="text-xs tabular-nums font-medium text-fg">{formatNativeAmount(row.project.budget, currency)}</td>
                        <td className="text-xs tabular-nums text-fg">{row.actual === null ? '—' : formatNativeAmount(row.actual, currency)}{row.actual !== null && <span className="ml-1 text-[10px] text-muted">{row.expenseCount} records</span>}</td>
                        <td className={'text-xs tabular-nums ' + (row.remaining !== null && row.remaining < 0 ? 'font-semibold text-danger' : 'text-fg')}>{row.remaining === null ? '—' : formatNativeAmount(row.remaining, currency)}</td>
                        <td>
                          <div className="min-w-[145px]">
                            <div className="flex items-center justify-between text-[10px] text-muted">
                              <span>Delivery</span>
                              <span className="tabular-nums text-fg">{row.project.progressPercent}%</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg">
                              <div className="h-full rounded-full bg-accent" style={{ width: row.project.progressPercent + '%' }} />
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="min-w-[145px]">
                            <div className="flex items-center justify-between text-[10px] text-muted">
                              <span>Cost / budget</span>
                              <span className="tabular-nums text-fg">{burnPercent === null ? '—' : burnPercent + '%'}</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg">
                              <div
                                className={'h-full rounded-full ' + (burnPercent !== null && burnPercent > 100 ? 'bg-danger' : burnPercent !== null && burnPercent > 85 ? 'bg-warning' : 'bg-success')}
                                style={{ width: Math.min(100, Math.max(0, burnPercent || 0)) + '%' }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className={'text-xs tabular-nums font-semibold ' + (row.variance !== null && row.variance < 0 ? 'text-danger' : row.variance === null ? 'text-muted' : 'text-success')}>
                          {row.variance === null ? '—' : formatNativeAmount(row.variance, currency)}
                        </td>
                      </tr>
                    );
                  })}
                  {budgetRows.length === 0 && (
                    <tr><td colSpan={8} className="py-12 text-center text-xs text-muted">No projects match the current portfolio filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <AdminTablePagination total={budgetRows.length} page={budgetTablePage} pageSize={budgetTablePageSize} onPageChange={setBudgetTablePage} onPageSizeChange={setBudgetTablePageSize} itemLabel="projects" slug="budget-vs-actual-pagination" />
          </AdminPanel>
        </>
      )}

      {view === 'archived' && (
        <div className="space-y-4">
          <AdminPanel
            className={"ams-registry-panel ams-projects-register-desktop ams-operational-panel ams-overview-panel" + (projectLayout !== 'table' ? ' ams-registry-grid-panel' : '')}
            headerDivider={projectLayout === 'table'}
            title="Archived projects"
            actions={<DashboardFilterGroup ariaLabel="Archived project display" value={projectLayout === 'table' ? 'table' : 'grid'} onChange={value => openLayout(value as ProjectLayout)} density="comfortable" options={[{value:'grid',label:'Grid Cards'},{value:'table',label:'Table'}]} />}
            description="Completed delivery records remain queryable for reference, handover history, and future reuse."
          >
            <AdminFilterToolbar slug="projects-archive-filters" ariaLabel="Archived project controls" compactFields searchValue={archiveSearch} onSearchChange={setArchiveSearch} searchLabel="Search archived projects" searchPlaceholder="Search completed projects, clients, owners..."
              activeFilterCount={Number(Boolean(archiveHealthFilter)) + Number(reportPeriodEnabled)} onReset={() => { clearProjectPeriod(); setArchiveSearch(''); setArchiveHealthFilter(''); }} actions={<AdminComponentPeriodControl scopeLabel="Project dates" matchDesktopWidth />}>
              <AdminFilterField label="Health"><CustomSelect stable fitMenuWidth value={archiveHealthFilter} onChange={setArchiveHealthFilter} options={[{ value: '', label: 'All health' }, {value:'unassessed',label:'Not assessed'}, ...(['Good', 'At Risk', 'Delayed', 'Blocked'] as ProjectHealth[]).map(value => ({ value, label: value }))]} aria-label="Filter archived projects by health" /></AdminFilterField>
            </AdminFilterToolbar>
            <div className="ams-registry-result-context" role="status"><span>{serverMode ? filteredArchivedProjects.length + ' of ' + archivedProjects.length + ' completed records' : loading ? 'Loading project history' : 'Project history unavailable'}</span><span>Target deadlines are planned dates, not completion timestamps.</span></div>
            <ProjectRegistryRecords directory={taskAssignees} archived rows={pagedArchiveTableRows} layout={projectLayout === 'table' ? 'table' : 'grid'} available={serverMode} loading={loading} hasRecords={projects.some(project => project.status === 'completed')}
                onRetry={()=>void syncProjects()} hasFilters={Boolean(archiveSearch || archiveHealthFilter || reportPeriodEnabled)} onReset={() => { clearProjectPeriod(); setArchiveSearch(''); setArchiveHealthFilter(''); }} getRecordedCost={getRecordedExpense}
                formatDate={formatDate} formatMoney={value => formatNativeAmount(value, currency)} isOverdue={isOverdue}
                onOpen={openProjectDetail} onDelivery={goToSprint} onEdit={canManageProjects ? openEditProject : undefined} />
          <AdminTablePagination total={filteredArchivedProjects.length} page={archiveTablePage} pageSize={archiveTablePageSize} onPageChange={setArchiveTablePage} onPageSizeChange={setArchiveTablePageSize} itemLabel="completed projects" slug="projects-archived-pagination" stablePageSizeMenu fitPageSizeMenuWidth />
          </AdminPanel>

          {serverMode && archivedProjects.length > 0 && <section data-ams-feature-slug="projects-archived-kpis" data-ams-slug="projects-archived-kpis" aria-label="Archived project summary">
            <AdminMetricStrip
              className="sm:grid-cols-2 lg:grid-cols-4"
              metrics={[
                {
                  id: 'archived-count',
                  label: 'Completed projects',
                  value: serverMode ? String(archivedProjects.length) : '—',
                  change: serverMode ? 'Historical delivery' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: serverMode ? 'text-success' : 'text-muted',
                  context: serverMode ? 'Projects marked Completed' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <CheckCircle2 size={15} />,
                  toneClassName: 'text-success',
                },
                {
                  id: 'archived-value',
                  label: 'Completed project budgets',
                  value: serverMode && archivedProjects.length ? formatNativeAmount(archiveStats.totalValue, currency) : '—',
                  change: serverMode ? archiveStats.clients + ' clients' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: serverMode ? 'text-info' : 'text-muted',
                  context: serverMode ? 'Historical portfolio value' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <CircleDollarSign size={15} />,
                  toneClassName: 'text-info',
                },
                {
                  id: 'archived-progress',
                  label: 'Average recorded progress',
                  value: serverMode && archivedProjects.length ? archiveStats.averageProgress + '%' : '—',
                  change: serverMode ? 'Delivery completion' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: serverMode ? 'text-success' : 'text-muted',
                  context: serverMode ? 'Across archived projects' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <BarChart3 size={15} />,
                  toneClassName: 'text-fg',
                },
                {
                  id: 'archived-clients',
                  label: 'Historical clients',
                  value: serverMode ? String(archiveStats.clients) : '—',
                  change: serverMode ? filteredArchivedProjects.length + ' visible' : loading ? 'Loading records' : 'Unavailable',
                  changeToneClassName: 'text-muted',
                  context: serverMode ? 'Distinct client companies' : loading ? 'Loading live project records' : 'Live project data unavailable',

                  icon: <Users size={15} />,
                  toneClassName: 'text-fg',
                },
              ]}
            />
          </section>}


          
        </div>
      )}

      <GuidedProjectCreation open={guidedProjectOpen} initialClientId={requestedCreateClientId} clients={clientOptions} members={taskAssignees} canDirect={['CEO','Executive Project'].includes(String(getAdminSession()?.user.businessRole||''))} onClose={()=>setGuidedProjectOpen(false)} onCreated={(project,directiveId)=>{setProjects(old=>[normalizeProject(project),...old.filter(x=>x.id!==project.id)]);void syncProjects(false);showToast(directiveId?'Planning project created; People Officer directive issued.':'Planning project created.');}}/>
      <Drawer
        open={projectDrawerOpen}
        onClose={() => !saving && setProjectDrawerOpen(false)}
        size="xl"
        title={editingProject ? 'Edit project' : 'New project'}
        description="Maintain one canonical project record for client, delivery, budget, and ownership."
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setProjectDrawerOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" form="projects-form" loading={saving} disabled={!canManageProjects}>{editingProject ? 'Save changes' : 'Create project'}</Button>
          </>
        )}
      >
        <form id="projects-form" data-ams-feature-slug="projects-editor-form" data-ams-slug="projects-editor-form" onSubmit={saveProject} className="ams-project-editor">
          <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
            <div><h3>Project identity</h3><p className="mt-1 text-muted">Name the project and identify its delivery service. Fields marked * are required.</p></div>
            <div className="ams-drawer-field-grid">
            <label className="ams-project-form-field"><span>Project name <span aria-hidden="true" className="text-fg">*</span></span><input required value={projectForm.name} onChange={event => setProjectForm({ ...projectForm, name: event.target.value })} className={fieldClass} /></label>
            <div className="ams-project-form-field"><label htmlFor="project-service-category">Service category</label><CustomCombobox id="project-service-category" label="Service category" value={projectForm.serviceCategory} onChange={value=>setProjectForm(current=>({...current,serviceCategory:value}))} options={Array.from(new Set(['Creative','IT Development',...projectFilterOptions.services])).map(service=>({value:service,label:service}))} placeholder="Creative / IT Development"/></div>
            </div>
          </section>
          <section className="ams-drawer-form-section border-t border-line pt-5" data-ams-drawer-layout="sections">
            <div><h3>Client context</h3><p className="mt-1 text-muted">Select a saved client, or leave it unlinked and fill in the company and contact fields manually.</p></div>
            <div className="ams-drawer-field-grid">
            {canReadClients && (
              <div className="ams-project-form-field">
                <label htmlFor="projects-client-link-control">{language === 'id' ? 'Klien terdaftar' : 'Link existing client'}</label>
                <CustomSelect stable id="projects-client-link-control"
                  value={projectForm.clientId}
                  onChange={(clientId) => {
                    const client = clientOptions.find((item) => item.id === clientId);
                    setProjectForm((current) => client
                      ? { ...current, clientId: client.id, clientName: client.name, clientCompany: client.company, clientEmail: client.email }
                      : { ...current, clientId: '', clientName: current.clientId ? '' : current.clientName, clientCompany: current.clientId ? '' : current.clientCompany, clientEmail: current.clientId ? '' : current.clientEmail });
                  }}
                  options={[
                    { value: '', label: language === 'id' ? 'Tidak ada klien tertaut' : 'No client linked' },
                    ...clientOptions.map((client) => ({
                      value: client.id,
                      label: client.company ? client.company + ' · ' + client.name : client.name
                    }))
                  ]}
                  placeholder={clientOptionsLoading ? (language === 'id' ? 'Memuat klien...' : 'Loading clients...') : (language === 'id' ? 'Pilih klien' : 'Select a client')}
                  disabled={clientOptionsLoading || Boolean(clientOptionsError)}
                  className="w-full"
                  triggerClassName="w-full"
                  slug="projects-client-link"
                  aria-label={language === 'id' ? 'Tautkan klien ke proyek' : 'Link client to project'}
                />
                {clientOptionsError && <p className="mt-1 text-[11px] text-danger" role="status">{clientOptionsError} {language === 'id' ? 'Data kontak tetap bisa diisi manual; tautan klien tidak diubah.' : 'Contact details can still be entered manually; the client link is not changed.'}</p>}
              </div>
            )}
            <label className="ams-project-form-field"><span>Client company <span aria-hidden="true" className="text-fg">*</span></span><input required value={projectForm.clientCompany} onChange={event => setProjectForm({ ...projectForm, clientId: projectForm.clientId && event.target.value !== (clientOptions.find((client) => client.id === projectForm.clientId)?.company || '') ? '' : projectForm.clientId, clientCompany: event.target.value })} className={fieldClass} /></label>
            <label className="ams-project-form-field"><span>Client contact</span><input value={projectForm.clientName} onChange={event => setProjectForm({ ...projectForm, clientId: projectForm.clientId && event.target.value !== (clientOptions.find((client) => client.id === projectForm.clientId)?.name || '') ? '' : projectForm.clientId, clientName: event.target.value })} className={fieldClass} /></label>
            <label className="ams-project-form-field"><span>Client email</span><input type="email" value={projectForm.clientEmail} onChange={event => setProjectForm({ ...projectForm, clientId: projectForm.clientId && event.target.value !== (clientOptions.find((client) => client.id === projectForm.clientId)?.email || '') ? '' : projectForm.clientId, clientEmail: event.target.value })} className={fieldClass} /></label>
            </div>
          </section>
          <section className="ams-drawer-form-section border-t border-line pt-5" data-ams-drawer-layout="sections">
            <div><h3>Delivery brief</h3><p className="mt-1 text-muted">Record scope, expected outcomes, creative or technical constraints and delivery notes.</p></div>
            <div className="grid min-w-0 gap-3">
            <label className="ams-project-form-field"><span>Notes</span><textarea value={projectForm.notes} onChange={event => setProjectForm({ ...projectForm, notes: event.target.value })} className={fieldClass + ' min-h-24 py-2'} /></label>
            </div>
          </section>
          <section className="ams-drawer-form-section border-t border-line pt-5" data-ams-drawer-layout="sections">
            <div><h3>Ownership and schedule</h3><p className="mt-1 text-muted">Record project owner, contributors and known delivery dates.</p></div>
            <div className="ams-drawer-field-grid">
            <div className="ams-project-form-field"><label htmlFor="project-owner">Owner</label><CustomCombobox id="project-owner" label="Owner" value={projectForm.teamLead} onChange={value=>setProjectForm(current=>({...current,teamLead:value}))} options={Array.from(new Set([...projectFilterOptions.owners,...taskAssignees.map(item=>item.name)])).map(owner=>({value:owner,label:owner}))} placeholder="Select or enter owner"/></div>
            <div className="ams-project-form-field"><label htmlFor="project-team-members">Team members</label><input id="project-team-members" aria-describedby="project-team-hint" value={projectForm.teamMembers} onChange={event => setProjectForm({ ...projectForm, teamMembers: event.target.value })} className={fieldClass} /><small id="project-team-hint" className="ams-project-field-hint">Separate names with commas.</small></div>
            <div className="ams-project-form-field"><label htmlFor="project-start-date">Start date</label><CustomDatePicker stableDrawer id="project-start-date" aria-label="Start date" value={projectForm.startDate} onChange={value=>setProjectForm(current=>({...current,startDate:value}))} locale={language==='id'?'id-ID':'en-GB'} className="w-full" triggerClassName="h-10 min-h-10"/></div>
            <div className="ams-project-form-field"><label htmlFor="project-deadline">Deadline</label><CustomDatePicker stableDrawer id="project-deadline" aria-label="Deadline" value={projectForm.targetEndDate} onChange={value=>setProjectForm(current=>({...current,targetEndDate:value}))} locale={language==='id'?'id-ID':'en-GB'} className="w-full" triggerClassName="h-10 min-h-10"/></div>
            </div>
          </section>
          <section className="ams-drawer-form-section border-t border-line pt-5" data-ams-drawer-layout="sections">
            <div><h3>Delivery milestones</h3><p className="mt-1 text-muted">Milestones establish dated checkpoints. Completion follows linked tasks.</p></div>
            <div className="space-y-3">{planMilestones.map((m,index)=><div key={m.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-end"><label className="ams-project-form-field"><span>Milestone {index+1}</span><input required value={m.title} onChange={event=>setPlanMilestones(prev=>prev.map(item=>item.id===m.id?{...item,title:event.target.value}:item))} className={fieldClass}/></label><label className="ams-project-form-field"><span>Due date</span><CustomDatePicker stableDrawer aria-label={'Milestone '+(index+1)+' due date'} value={m.dueDate} min={projectForm.startDate} max={projectForm.targetEndDate} onChange={value=>setPlanMilestones(prev=>prev.map(item=>item.id===m.id?{...item,dueDate:value}:item))}/></label><DashboardControl variant="quiet" onClick={()=>setPlanMilestones(prev=>prev.filter(item=>item.id!==m.id))} disabled={m.completed||Boolean(editingProject?.tasks.some(t=>t.milestoneId===m.id))}>Remove</DashboardControl></div>)}
            <DashboardControl variant="action" onClick={()=>setPlanMilestones(prev=>[...prev,{id:'milestone_'+crypto.randomUUID(),title:'',dueDate:projectForm.targetEndDate,completed:false}])}>Add milestone</DashboardControl></div>
          </section>
          <section className="ams-drawer-form-section border-t border-line pt-5" data-ams-drawer-layout="sections">
            <div><h3>Operational baseline</h3><p className="mt-1 text-muted">Existing project status, health, budget and progress values.</p></div>
            <div className="ams-drawer-field-grid">
            <div className="ams-project-form-field"><label htmlFor="project-status-control">Status</label><CustomSelect stable id="project-status-control" value={projectForm.status} onChange={value => setProjectForm({ ...projectForm, status: value as ProjectStatus })} options={PROJECT_STATUSES.map(option=>({...option,disabled:!editingProject&&option.value!=='planning'||Boolean(editingProject&&(editingProject.sourceContractId||editingProject.executionPlanVersion)&&option.value==='completed'&&editingProject.status!=='completed')}))} className="w-full" /></div>
            <div className="ams-project-form-field"><label htmlFor="project-health-control">Health</label><CustomSelect stable id="project-health-control" value={projectForm.health} onChange={value => setProjectForm({ ...projectForm, health: value as ProjectHealth|'' })} options={[...(!editingProject?.health?[{value:'',label:'Not assessed'}]:[]),...['Good', 'At Risk', 'Delayed', 'Blocked'].map(value => ({ value, label: value }))]} className="w-full" /></div>
            <label className="ams-project-form-field"><span>Budget</span><input type="number" min="0" value={projectForm.budget} onChange={event => setProjectForm({ ...projectForm, budget: event.target.value })} className={fieldClass} /></label>
            <label className="ams-project-form-field"><span>Progress %</span><input disabled={!editingProject||Boolean(editingProject.sourceContractId||editingProject.executionPlanVersion)} type="number" min="0" max="100" value={projectForm.progressPercent} onChange={event => setProjectForm({ ...projectForm, progressPercent: event.target.value })} className={fieldClass} /></label>
            </div>
          </section>
          <section className="ams-drawer-form-section border-t border-line pt-5" data-ams-drawer-layout="sections">
            <div><h3>Design & technical references</h3><p className="mt-1 text-muted">Optional recorded Figma, repository, technology and staging links. Store references, not credentials.</p></div>
            <div className="ams-drawer-field-grid">
            <div className="ams-project-form-field"><label htmlFor="project-tech-stack">Technology stack</label><input id="project-tech-stack" aria-describedby="project-stack-hint" value={projectForm.techStack} onChange={event => setProjectForm({ ...projectForm, techStack: event.target.value })} className={fieldClass} /><small id="project-stack-hint" className="ams-project-field-hint">Separate technologies with commas.</small></div>
            <label className="ams-project-form-field"><span>Repository URL</span><input type="url" value={projectForm.repositoryUrl} onChange={event => setProjectForm({ ...projectForm, repositoryUrl: event.target.value })} className={fieldClass} /></label>
            <label className="ams-project-form-field"><span>Figma URL</span><input type="url" value={projectForm.figmaUrl} onChange={event => setProjectForm({ ...projectForm, figmaUrl: event.target.value })} className={fieldClass} /></label>
            <label className="ams-project-form-field"><span>Staging URL</span><input type="url" value={projectForm.liveStagingUrl} onChange={event => setProjectForm({ ...projectForm, liveStagingUrl: event.target.value })} className={fieldClass} /></label>
            </div>
          </section>
        </form>
      </Drawer>

      <Drawer
        open={taskDrawerOpen}
        onClose={() => !saving && setTaskDrawerOpen(false)}
        size="lg"
        title={editingTask ? 'Edit task' : 'New task'}
        description="Keep task ownership, priority, timing, and checklist detail aligned to the delivery board."
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setTaskDrawerOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" form="projects-task-form" loading={saving} disabled={!canManageKanbanTasks}>{editingTask ? 'Save changes' : 'Create task'}</Button>
          </>
        )}
      >
        <form id="projects-task-form" data-ams-feature-slug="projects-task-form" data-ams-slug="projects-task-form" onSubmit={saveTask} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs text-muted sm:col-span-2">Task title<input required value={taskForm.title} onChange={event => setTaskForm({ ...taskForm, title: event.target.value })} className={fieldClass} /></label>
            <div><label className="text-xs text-muted">Project</label><CustomSelect stable value={taskForm.projectId} disabled={Boolean(editingTask)} onChange={value => setTaskForm({ ...taskForm, projectId: value, dependencyIds:[],milestoneId:'' })} options={projects.filter(project => project.status !== 'completed' || project.id === taskForm.projectId).map(project => ({ value: project.id, label: project.name + (project.status === 'completed' ? ' (Completed)' : '') }))} className="mt-1 w-full" /></div>
            <div><label htmlFor="project-task-assignee">Assignee</label>
              <CustomCombobox id="project-task-assignee" label="Assignee" describedBy="project-task-assignee-hint" value={taskForm.assignee}
                onChange={value=>setTaskForm(current=>({...current,assignee:value}))}
                options={taskAssignees.map(assignee=>({value:assignee.name,label:assignee.name,description:assignee.username}))}
                className="mt-1" placeholder="Select or enter an active user"/>
              <span id="project-task-assignee-hint" className="mt-1 block text-[10px] leading-4 text-muted">
                Active AMS users are loaded from the server directory.
              </span>
            </div>
            <div><label className="text-xs text-muted">Status</label><CustomSelect stable value={taskForm.status} onChange={value => setTaskForm({ ...taskForm, status: value as TaskStatus })} options={TASK_COLUMNS.map(item => ({ value: item.id, label: item.label,disabled:!editingTask?item.id!=='todo':item.id!==editingTask.status&&!({todo:['in_progress'],in_progress:['todo','review'],review:['in_progress','done'],done:[]} as Record<string,string[]>)[editingTask.status]?.includes(item.id) }))} className="mt-1 w-full" /></div>
            <div><label className="text-xs text-muted">Priority</label><CustomSelect stable value={taskForm.priority} onChange={value => setTaskForm({ ...taskForm, priority: value as TaskPriority })} options={TASK_PRIORITIES} className="mt-1 w-full" /></div>
            <label className="text-xs text-muted">Due date<CustomDatePicker stableDrawer required aria-label="Due date" value={taskForm.dueDate} onChange={value => setTaskForm({ ...taskForm, dueDate: value })} className="w-full" triggerClassName="h-10 min-h-10" /></label>
            <div className="sm:col-span-2"><TaskDependencyFields tasks={projects.find(p=>p.id===taskForm.projectId)?.tasks||[]} milestones={projects.find(p=>p.id===taskForm.projectId)?.milestones||[]} taskId={editingTask?.id} dependencyIds={taskForm.dependencyIds} milestoneId={taskForm.milestoneId} onDependencies={dependencyIds=>setTaskForm(current=>({...current,dependencyIds}))} onMilestone={milestoneId=>setTaskForm(current=>({...current,milestoneId}))}/></div>
            <label className="text-xs text-muted sm:col-span-2">Tags, comma separated<input value={taskForm.tags} onChange={event => setTaskForm({ ...taskForm, tags: event.target.value })} className={fieldClass} /></label>
            <label className="text-xs text-muted sm:col-span-2">Description<textarea value={taskForm.description} onChange={event => setTaskForm({ ...taskForm, description: event.target.value })} className={fieldClass + ' min-h-24 py-2'} /></label>
            <label className="text-xs text-muted sm:col-span-2">Checklist, one item per line<textarea value={taskForm.subtasks} onChange={event => setTaskForm({ ...taskForm, subtasks: event.target.value })} className={fieldClass + ' min-h-24 py-2'} /></label>
          </div>
        </form>
      </Drawer>
    </AdminPageShell>
  );
};

export default AdminProjects;
