import {canRemoveProjectTask} from '../../lib/projectAuthority';
import {InfoDisclosureSummary} from '../ui/InfoDisclosureSummary';
import {calendarDaysUntil} from '../../lib/projectDeadlineFilters';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import {recentKpiSeries} from '../../lib/kpiComparison';
import {InlineTaskTime,needsInlineTaskTime,type InlineTaskPrompt} from './tasks/InlineTaskTime';
import {TaskDependencyFields} from './tasks/TaskDependencyFields';
import { AdminComponentPeriodControl } from './AdminReportingPeriodBar';
import React, { useEffect, useMemo, useState } from 'react';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  GripVertical,
  Clock3,
  Eye,
  FolderKanban,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { DashboardControl } from './DashboardControls';
import { DashboardEmptyState } from './DashboardEmptyState';
import { taskStageAllowed,TaskExecutionCard, TaskExecutionList, TaskProjectQueues, TaskBlockedWork, type TaskExecutionRecord } from './tasks/TaskExecutionViews';
import { resolveTaskExecutionLayout, buildTaskExecutionLayoutHref, type TaskExecutionLayout } from '../../lib/taskExecutionNavigation';
import { carryProjectWorkspaceContext } from '../../lib/projectsWorkspaceNavigation';
import { getAmsWorkspaceNavigationModule } from '../../lib/amsModuleSubnavigation';
import './tasks/TaskExecution.css';
import { AdminFilterToolbar, AdminFilterField } from './AdminFilterToolbar';
import { AdminStatusBadge, AdminMetricStrip, AdminModuleHeader, AdminPageShell, AdminPanel, AdminSectionTabs, AdminTablePagination, AdminWorkspaceBreadcrumb } from './AdminModulePrimitives';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { Modal } from '../ui/Modal';
import { Drawer } from '../ui/Drawer';
import { ProfileIdentity } from './ProfileIdentity';
import Button from '../ui/Button';
import { api } from '../../lib/apiClient';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';

type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';
type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
type TaskSortKey = 'title' | 'projectName' | 'assignee' | 'priority' | 'status' | 'dueDate' | 'createdAt';

type TaskProject = { id: string; slug?: string; name: string; clientName: string;milestones?:Array<{id:string;title:string;dueDate:string}>;startDate?:string;targetEndDate?:string;teamMemberUserIds?:string[];teamLeadUserId?:string };

type TaskRecord = TaskExecutionRecord;

const isUnknownMutationOutcome = (response: { success: boolean; status?: number }) =>
  !response.success && (response.status === undefined || response.status >= 500);

const TASK_TABS = [
  { key: 'all', label: 'All Tasks' },
  { key: 'my', label: 'My Tasks' },
  { key: 'due', label: 'Due & Overdue' },
  { key: 'review', label: 'Review Queue' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'completed', label: 'Completed' },
] as const;

const TASK_WORKSPACE_VIEWS = [
  { key: 'list', label: 'List' },
  { key: 'board', label: 'Board / Kanban' },
  { key: 'projects', label: 'Project Queues' },
  { key: 'blockers', label: 'Blocked Work' },
] as const;

const DEFAULT_PAGE_SIZE = 10;

const formatLocalDateInputValue = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
};

const taskStatusLabel: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
};

const taskPriorityLabel: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

const taskPriorityClass: Record<TaskPriority, string> = {
  low: 'border-line bg-bg text-muted',
  medium: 'border-info/25 bg-info/10 text-info',
  high: 'border-warning/25 bg-warning/10 text-warning',
  urgent: 'border-danger/25 bg-danger/10 text-danger',
};

const taskStatusClass: Record<TaskStatus, string> = {
  todo: 'border-info/25 bg-info/10 text-info',
  in_progress: 'border-accent/25 bg-accent/10 text-accent-text',
  review: 'border-warning/25 bg-warning/10 text-warning',
  done: 'border-success/25 bg-success/10 text-success',
};

const taskPriorityWeight: Record<TaskPriority, number> = { urgent: 4, high: 3, medium: 2, low: 1 };
const taskStatusWeight: Record<TaskStatus, number> = { todo: 1, in_progress: 2, review: 3, done: 4 };

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

function formatTaskDue(value: string) {
  if (!value) return 'No due date';
  const parsed = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

function taskDueState(task: TaskRecord) {
  if (task.status === 'done') return 'completed';
  if (!task.dueDate) return 'none';
  const days = calendarDaysUntil(task.dueDate);
  if (days === null) return 'invalid';
  if (days < 0) return 'overdue';
  if (days === 0) return 'due-today';
  if (days <= 2) return 'due-soon';
  if (days <= 7) return 'this-week';
  return 'scheduled';
}

function taskDueLabel(task: TaskRecord) {
  const state = taskDueState(task);
  if (state === 'overdue') return 'Overdue';
  if (state === 'due-today') return 'Due today';
  if (state === 'invalid') return 'Date needs review';
  if (state === 'due-soon') return 'Due soon';
  if (state === 'this-week') return 'This week';
  if (state === 'completed') return 'Completed';
  return 'Scheduled';
}

function isTaskBlocked(task: any) {
  return Boolean(task?.blocked||task?.dependencyBlocked) ||
    (Array.isArray(task?.tags) && task.tags.some((tag: unknown) =>
      ['blocked', 'blocker', 'blocked-by', 'waiting'].includes(String(tag).trim().toLowerCase())
    ));
}

const scopeLabels: Record<string, string> = {
  all: 'All Tasks',
  my: 'My Tasks',
  due: 'Due & Overdue',
  review: 'Review Queue',
  blocked: 'Blocked',
  completed: 'Completed',
};

export const TasksWorkspace: React.FC = () => {
  const { matchesDate, value: reportPeriodValue, enabled: reportPeriodEnabled, clearFilter: clearTaskPeriod } = useReportingPeriod();
  const [searchParams, setSearchParams] = useSearchParams();
  const taskScope = scopeLabels[searchParams.get('taskscope') || 'all'] ? (searchParams.get('taskscope') || 'all') : 'all';
  const requestedLayout = searchParams.get('layout');
  const supportedTaskLayouts: readonly string[] = ['board', 'list', 'projects', 'blockers'];
  const hasLayoutParameter = searchParams.has('layout');
  const isSupportedTaskLayout = requestedLayout === null || supportedTaskLayouts.includes(requestedLayout);
  const layout = resolveTaskExecutionLayout(requestedLayout);
  const currentUser = getAdminSession()?.user;
  const [inlineTimePrompt,setInlineTimePrompt]=useState<InlineTaskPrompt|null>(null);
  const [inlineTimeRevision,setInlineTimeRevision]=useState(0);
  const currentRole = getAmsRole(currentUser);
  const projectsTaskWorkspace = getAmsWorkspaceNavigationModule('/admin/tasks', searchParams.toString(), currentRole) === 'projects';
  const canManageTasks = hasAdminPermission('canManageKanbanTasks');
  const canDeleteTask = canRemoveProjectTask(currentUser);

  useEffect(() => {
    if (!hasLayoutParameter || isSupportedTaskLayout) return;
    const canonicalParams = new URLSearchParams(searchParams);
    canonicalParams.set('layout', layout);
    setSearchParams(canonicalParams, { replace: true });
  }, [hasLayoutParameter, isSupportedTaskLayout, layout, searchParams, setSearchParams]);

  const getTaskLayoutHref = (nextLayout: TaskExecutionLayout) => buildTaskExecutionLayoutHref(searchParams, nextLayout);

  const getProjectDeliveryHref = (task: TaskRecord) => {
    if (!task.projectId) return undefined;
    const target = '/admin/projects?projects=sprint&project=' + encodeURIComponent(task.projectId);
    const url = new URL(target, 'https://ams.kapitech.local');
    return canAccessAmsRoute(currentRole, url.pathname, url.search) ? carryProjectWorkspaceContext('/admin/tasks',searchParams.toString(),target) : undefined;
  };

  const getTaskScopeHref = (nextScope: string) => {
    const params = new URLSearchParams(searchParams);
    if (nextScope === 'all') params.delete('taskscope');
    else params.set('taskscope', nextScope);

    if (nextScope === 'my') {
      if (currentRole === 'PM') params.delete('workspace');
      else params.set('workspace', 'project');
    }

    const query = params.toString();
    return '/admin/tasks' + (query ? '?' + query : '');
  };

  const visibleTaskTabs = TASK_TABS.filter((tab) => {
    const target = new URL(getTaskScopeHref(tab.key), 'https://ams.kapitech.local');
    return canAccessAmsRoute(currentRole, target.pathname, target.search);
  });

  const [records, setRecords] = useState<TaskRecord[]>([]);
  const [projects, setProjects] = useState<TaskProject[]>([]);
  const [projectSourceAvailable, setProjectSourceAvailable] = useState(false);
  const [assignees, setAssignees] = useState<Array<{ id: string; name: string; username: string; imageUrl?:string }>>([]);
  const [loading, setLoading] = useState(true);
  const [taskSourceEverLoaded, setTaskSourceEverLoaded] = useState(false);
  const [taskReadFailed, setTaskReadFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState(searchParams.get('projectContext') || 'all');
  useEffect(() => {setProjectFilter(searchParams.get('projectContext') || 'all');},[searchParams.get('projectContext')]);
  const chooseTaskProject = (value:string) => { setProjectFilter(value); const next=new URLSearchParams(searchParams); if(value==='all')next.delete('projectContext');else next.set('projectContext',value);setSearchParams(next,{replace:true}); };
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [sortKey, setSortKey] = useState<TaskSortKey>('priority');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedTask, setSelectedTask] = useState<TaskRecord | null>(null);
  const [focusInspector,setFocusInspector]=useState(false);
  // A docked inspector is a presentation of the same canonical selection.
  // Keep a single detail body; narrow screens and non-List views retain the existing Drawer.
  const [wideTaskList, setWideTaskList] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1120px)').matches);
  const taskInspectorTitleRef = React.useRef<HTMLHeadingElement>(null);
  const taskInspectorRef = React.useRef<HTMLElement>(null);
  const taskFiltersRef = React.useRef<HTMLDivElement>(null);
  const taskListRef = React.useRef<HTMLDivElement>(null);
  const lastInlineTaskId = React.useRef<string | null>(null);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1120px)');
    const update = () => setWideTaskList(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<TaskRecord | null>(null);
  const [deleteTaskError, setDeleteTaskError] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [updatingSubtaskId, setUpdatingSubtaskId] = useState<string | null>(null);
  const [draggingBoardTaskId, setDraggingBoardTaskId] = useState<string | null>(null);
  const [dragOverBoardStatus, setDragOverBoardStatus] = useState<TaskStatus | null>(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const createTaskRequestHandled = React.useRef(false);
  const taskRequestId=React.useRef('');
  const [savingTask, setSavingTask] = useState(false);
  const [savingEditTask, setSavingEditTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    projectId: '',
    assignee: '',
    priority: 'medium' as TaskPriority,
    dueDate: formatLocalDateInputValue(),
    tags: '',
    subtasks: '',dependencyIds:[] as string[],milestoneId:'',
  });
  const [taskEditForm, setTaskEditForm] = useState({
    title: '',
    description: '',
    assignee: '',
    priority: 'medium' as TaskPriority,
    dueDate: '',
    tags: '',
    subtasks: '',dependencyIds:[] as string[],milestoneId:'',
  });

  const currentUserNames = useMemo(() => new Set(
    [currentUser?.profileDisplayName, currentUser?.name, currentUser?.username]
      .filter(Boolean)
      .map(value => String(value).trim().toLowerCase())
  ), [currentUser]);

  const taskMounted = React.useRef(false);
  const taskReadSequence = React.useRef(0);
  const taskReadsInFlight = React.useRef(0);
  const taskLastReadAt = React.useRef(0);
  const taskBusy = React.useRef(false);
  taskBusy.current = Boolean(selectedTask || selectedIds.length || editingTask || deleteTaskTarget || deletingTaskId || updatingTaskId || updatingSubtaskId || draggingBoardTaskId || bulkUpdating || taskFormOpen || savingTask || savingEditTask);
  const loadTasks = async (showLoading = true, isActive: () => boolean = () => true, background = false): Promise<boolean> => {
    if (background && (taskBusy.current || taskReadsInFlight.current > 0 || document.querySelector('[role="dialog"][aria-modal="true"]'))) return false;
    const sequence = ++taskReadSequence.current;
    const canCommit = () => taskMounted.current && isActive() && sequence === taskReadSequence.current && (!background || (!taskBusy.current && !document.querySelector('[role="dialog"][aria-modal="true"]')));
    taskReadsInFlight.current += 1;
    taskLastReadAt.current = Date.now();
    if (showLoading) setLoading(true);
    try {
      const [projectRes, taskRes, assigneeRes] = await Promise.all([
        api.projects.getAll(),
        api.tasks.getAll(),
        api.auth.getTaskAssignees(),
      ]);
      if (!canCommit()) return false;

      let normalizedProjects = projects;
      if (projectRes.success && Array.isArray(projectRes.data?.projects)) {
        normalizedProjects = projectRes.data.projects.map((project: any) => ({
          id: String(project?.id || ''),
          slug: String(project?.slug || ''),
          name: String(project?.name || project?.title || 'Untitled project'),
          clientName: String(project?.clientCompany || project?.clientName || (project?.clientId?'Linked client · name unavailable':'')),milestones:Array.isArray(project?.milestones)?project.milestones:[],startDate:project?.startDate,targetEndDate:project?.targetEndDate,teamMemberUserIds:project?.teamMemberUserIds,teamLeadUserId:project?.teamLeadUserId,
        })).filter((project: TaskProject) => project.id);
        setProjects(normalizedProjects);
        setProjectSourceAvailable(true);
      } else setProjectSourceAvailable(false);

      const projectById = new Map<string, TaskProject>(
        normalizedProjects.map((project): [string, TaskProject] => [project.id, project])
      );
      let assigneeMap = new Map<string, { id: string; name: string; username: string; imageUrl?:string }>();
      assignees.forEach((item) => {
        assigneeMap.set(item.id, item);
        if (item.username) assigneeMap.set(item.username, item);
        if (item.name) assigneeMap.set(item.name, item);
      });
      if (assigneeRes.success && Array.isArray(assigneeRes.data?.assignees)) {
        const normalizedAssignees = assigneeRes.data.assignees.map((item: any) => ({
          id: String(item?.id || ''),
          name: String(item?.name || item?.username || ''),
          username: String(item?.username || ''),
          imageUrl:typeof item?.imageUrl==='string'?item.imageUrl:undefined,
        })).filter((item: { id: string; name: string; username: string; imageUrl?:string }) => item.id);
        assigneeMap = new Map<string, { id: string; name: string; username: string; imageUrl?:string }>();
        normalizedAssignees.forEach((item: { id: string; name: string; username: string; imageUrl?:string }) => {
          assigneeMap.set(item.id, item);
          if (item.username) assigneeMap.set(item.username, item);
          if (item.name) assigneeMap.set(item.name, item);
        });
        setAssignees(normalizedAssignees);
      }else{setAssignees(previous=>previous.map(({imageUrl,...safe})=>safe));assigneeMap=new Map([...assigneeMap.entries()].map(([key,{imageUrl,...safe}])=>[key,safe]));}

      if (taskRes.success && Array.isArray(taskRes.data?.tasks)) {
        const normalized: TaskRecord[] = taskRes.data.tasks.map((task: any): TaskRecord => {
          const id = String(task?.id || '');
          const projectId = String(task?.projectId || task?.project_id || '');
          const project = projectById.get(projectId);
          const projectName = String(task?.projectName || task?.project_name || project?.name || 'Unassigned project');
          const clientName = String(task?.clientName || task?.clientCompany || project?.clientName || '');
          const assignedTo = String(task?.assigneeUserId || task?.assignee || task?.assignedTo || '');
          const resolved = assigneeMap.get(assignedTo);
          const title = String(task?.title || 'Untitled task');
          return {
            id,
            title,
            description: String(task?.description || ''),
            projectId,
            projectName,
            projectSlug: slugify(projectName),
            clientName,
            assigneeId: resolved?.id || assignedTo,
            assignee: resolved?.name || String(task?.assignee || task?.assignedTo || assignedTo || 'Unassigned'),
            assignedMembers:task?.assigneeUserId&&resolved?.id===task.assigneeUserId?[{id:resolved.id,name:resolved.name,imageUrl:resolved.imageUrl}]:undefined,
            priority: ['low', 'medium', 'high', 'urgent'].includes(String(task?.priority)) ? task.priority : 'medium',
            status: ['todo', 'in_progress', 'review', 'done'].includes(String(task?.status)) ? task.status : 'todo',
            dueDate: String(task?.dueDate || task?.due_date || ''),
            tags: Array.isArray(task?.tags) ? task.tags.map(String) : [],
            blocked: isTaskBlocked(task),
            slug: String(task?.slug || 'task-' + slugify(title) + '-' + slugify(id)),
            createdAt: String(task?.createdAt || task?.created_at || ''),
            updatedAt: String(task?.updatedAt || task?.updated_at || ''),dependencyIds:Array.isArray(task?.dependencyIds)?task.dependencyIds:[],milestoneId:String(task?.milestoneId||''),executionVersion:Number(task?.executionVersion||0),dependencyBlocked:Boolean(task?.dependencyBlocked),
            subtasks: Array.isArray(task?.subtasks)
              ? task.subtasks.map((item: any, index: number) => ({
                  id: String(item?.id || id + '-subtask-' + index),
                  title: String(item?.title || ''),
                  completed: Boolean(item?.completed),
                })).filter((item: { title: string }) => item.title)
              : [],
          };
        }).filter((task: TaskRecord) => task.id);

        setTaskSourceEverLoaded(true);
        setTaskReadFailed(false);
        setRecords(normalized);
        setSelectedTask(current => current ? normalized.find(task => task.id === current.id) || null : null);
        setSelectedIds(current => current.filter(id => normalized.some(task => task.id === id)));
        setNotice(projectRes.success
          ? null
          : projectRes.error || 'Project directory could not be refreshed. Task records were refreshed.');
        return true;
      }

      setTaskReadFailed(true);
      setNotice([
        taskRes.error || 'Task service is unavailable. Live task data could not be loaded.',
        !projectRes.success ? (projectRes.error || 'Project directory could not be loaded.') : '',
      ].filter(Boolean).join(' '));
      return false;
    } catch (error) {
      if (canCommit()) {
        setTaskReadFailed(true);
        setProjectSourceAvailable(false);
        setNotice(error instanceof Error ? error.message : 'Task service is unavailable. Live task data could not be loaded.');
      }
      return false;
    } finally {
      taskReadsInFlight.current -= 1;
      if (taskMounted.current && isActive() && showLoading) setLoading(false);
    }
  };

  const latestTaskLoad = React.useRef(loadTasks);
  latestTaskLoad.current = loadTasks;
  useEffect(() => {
    taskMounted.current = true;
    let mounted = true;
    void latestTaskLoad.current(true, () => mounted);
    return () => { mounted = false; taskMounted.current = false; };
  }, []);
  useLiveRefresh(['tasks','projects','people','profile'],()=>latestTaskLoad.current(false,()=>taskMounted.current,true),{defer:()=>taskBusy.current||taskReadsInFlight.current>0});



  const resolvedProjectFilter = projects.find(project => project.id === projectFilter || project.slug === projectFilter)?.id || projectFilter;
  const projectContextAvailable = projectFilter === 'all' || projects.some(project => project.id === resolvedProjectFilter);
  const projectOptions = useMemo(() => {
    const options = new Map<string, string>(projects.map((project) => [project.id, project.name]));
    return Array.from(options.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [projects]);

  const updateTaskStatus = async (task: TaskRecord, nextStatus: TaskStatus) => {
    if (!canManageTasks || task.status === nextStatus || updatingTaskId !== null || updatingSubtaskId !== null || bulkUpdating) return;
    if(!taskStageAllowed(task,nextStatus)){setNotice('Complete prerequisites and move through the task stages in order.');return;}
    if(needsInlineTaskTime(task,nextStatus,currentUser)){setSelectedTask(null);setInlineTimePrompt({id:task.id,title:task.title,projectName:task.projectName,updatedAt:task.updatedAt,nextStatus});return;}
    const previousTask = records.find(item => item.id === task.id) || task;
    setUpdatingTaskId(task.id);
    setRecords(current => current.map(item => item.id === task.id ? {
      ...item,
      status: nextStatus,
      blocked: nextStatus === 'done' ? false : item.blocked,
    } : item));

    const rollback = () => {
      setRecords(current => current.map(item => item.id === previousTask.id ? previousTask : item));
      setSelectedTask(current => current?.id === previousTask.id ? previousTask : current);
    };

    try {
      const response = await api.tasks.update(task.id, { status: nextStatus,updatedAt:task.updatedAt });
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await loadTasks(false);
          if (!refreshed) rollback();
          setNotice((response.error || 'Task status could not be confirmed.') + ' The canonical task list was refreshed; inspect the status before retrying.');
          return;
        }
        rollback();
        setNotice(response.error || 'Task status could not be saved. The previous server state has been restored.');
        return;
      }

      const savedTask = response.data?.task;
      if (!savedTask) {
        const refreshed = await loadTasks(false);
        if (!refreshed) rollback();
        setNotice('Task status response did not include the saved record. The canonical task list was refreshed; inspect the status before retrying.');
        return;
      }
      const savedStatus = savedTask.status;
      const committedStatus: TaskStatus = ['todo', 'in_progress', 'review', 'done'].includes(String(savedStatus))
        ? savedStatus as TaskStatus
        : nextStatus;
      const committedTask: TaskRecord = {
        ...previousTask,
        status: committedStatus,
        blocked: committedStatus === 'done' ? false : previousTask.blocked,
        updatedAt: String(savedTask.updatedAt || previousTask.updatedAt),
      };
      setRecords(current => current.map(item => item.id === committedTask.id ? committedTask : item));
      setSelectedTask(current => current?.id === committedTask.id ? committedTask : current);
      setNotice('Task status saved to the server.');
    } catch (error) {
      const refreshed = await loadTasks(false);
      if (!refreshed) rollback();
      setNotice((error instanceof Error ? error.message : 'Task status result could not be confirmed.') + ' The canonical task list was checked before retrying.');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const saveNewTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageTasks) return;
    if (!taskForm.title.trim() || !taskForm.projectId || !taskForm.dueDate) {
      setNotice('Task title, project and due date are required.');
      return;
    }

    const project = projectOptions.find(([id]) => id === taskForm.projectId);
    if (!project) {
      setNotice('Selected project is not available.');
      return;
    }

    setSavingTask(true);
    const id = 'task-' + slugify(taskForm.title) + '-' + Date.now();
    const tags = taskForm.tags
      .split(',')
      .map(value => value.trim())
      .filter(Boolean)
      .slice(0, 6);
    const localTask: TaskRecord = {
      id,
      title: taskForm.title.trim(),
      description: taskForm.description.trim(),
      projectId: project[0],
      projectName: project[1],
      projectSlug: slugify(project[1]),
      clientName: projects.find(item => item.id === project[0])?.clientName || '',
      assigneeId: taskForm.assignee,
      assignedMembers:assignees.filter(item=>item.id===taskForm.assignee).map(item=>({id:item.id,name:item.name,imageUrl:item.imageUrl})),
      assignee: assignees.find(item => item.id === taskForm.assignee)?.name || taskForm.assignee || 'Unassigned',
      priority: taskForm.priority,
      status: 'todo',
      dueDate: taskForm.dueDate,
      tags,
      blocked: false,
      slug: 'task-' + slugify(taskForm.title) + '-' + slugify(id),
      createdAt: new Date().toISOString(),
      subtasks: taskForm.subtasks
        .split('\n')
        .map(value => value.trim())
        .filter(Boolean)
        .map((title, index) => ({ id: id + '-subtask-' + index, title, completed: false })),
    };

    try {
      const response = await api.tasks.create({
        title: localTask.title,
        description: localTask.description,
        projectId: localTask.projectId,
        projectName: localTask.projectName,
        assignee: localTask.assigneeId,
        priority: localTask.priority,
        status: localTask.status,
        dueDate: localTask.dueDate,
        tags,
        subtasks: localTask.subtasks,requestId:taskRequestId.current,dependencyIds:taskForm.dependencyIds,milestoneId:taskForm.milestoneId,
      });

      const persistedTask = response.data?.task;
      if (!response.success || !persistedTask || !String(persistedTask.id || '').trim()) {
        const createOutcomeUnknown = isUnknownMutationOutcome(response)
          || (response.success && (!persistedTask || !String(persistedTask.id || '').trim()));
        if (createOutcomeUnknown) {
          const refreshed = await loadTasks(false);
          setTaskFormOpen(false);
          setSelectedIds([]);
          setNotice((response.error || 'Task creation result could not be confirmed.') + (refreshed
            ? ' The canonical task list was refreshed. Inspect it before trying again.'
            : ' The task list could not be confirmed. Do not retry until the server state has been checked.'));
          return;
        }
        setNotice(response.error || 'Task could not be saved. No local task was added.');
        return;
      }

      const persistedId = String(persistedTask.id);
      const persistedAssigneeId = String(persistedTask.assigneeUserId || taskForm.assignee || '');
      const persistedAssignee = assignees.find(item =>
        item.id === persistedAssigneeId || item.username === String(persistedTask.assignee || '')
      );
      const savedTask: TaskRecord = {
        ...localTask,
        id: persistedId,
        title: String(persistedTask.title || localTask.title),
        description: String(persistedTask.description || ''),
        projectId: String(persistedTask.projectId || localTask.projectId),
        projectName: String(persistedTask.projectName || localTask.projectName),
        projectSlug: slugify(String(persistedTask.projectName || localTask.projectName)),
        assigneeId: persistedAssigneeId,
        assignedMembers:persistedAssignee?[{id:persistedAssignee.id,name:persistedAssignee.name,imageUrl:persistedAssignee.imageUrl}]:undefined,
        assignee: persistedAssignee?.name || String(persistedTask.assignee || localTask.assignee),
        priority: ['low', 'medium', 'high', 'urgent'].includes(String(persistedTask.priority))
          ? persistedTask.priority as TaskPriority
          : localTask.priority,
        status: ['todo', 'in_progress', 'review', 'done'].includes(String(persistedTask.status))
          ? persistedTask.status as TaskStatus
          : localTask.status,
        dueDate: String(persistedTask.dueDate || localTask.dueDate),
        tags: Array.isArray(persistedTask.tags) ? persistedTask.tags.map(String) : tags,
        blocked: isTaskBlocked(persistedTask),
        slug: 'task-' + slugify(String(persistedTask.title || localTask.title)) + '-' + slugify(persistedId),
        createdAt: String(persistedTask.createdAt || localTask.createdAt),updatedAt:String(persistedTask.updatedAt||''),dependencyIds:Array.isArray(persistedTask.dependencyIds)?persistedTask.dependencyIds:[],milestoneId:String(persistedTask.milestoneId||''),executionVersion:Number(persistedTask.executionVersion||0),
        subtasks: Array.isArray(persistedTask.subtasks)
          ? persistedTask.subtasks.map((item: any, index: number) => ({
              id: String(item?.id || persistedId + '-subtask-' + index),
              title: String(item?.title || ''),
              completed: Boolean(item?.completed),
            })).filter((item: { title: string }) => item.title)
          : localTask.subtasks.map((item, index) => ({
              ...item,
              id: persistedId + '-subtask-' + index,
            })),
      };

      setRecords(current => [savedTask, ...current.filter(item => item.id !== persistedId)]);
      setNotice('Task created and saved to the server.');
      setTaskFormOpen(false);
      setPage(1);
    } catch (error) {
      const refreshed = await loadTasks(false);
      setTaskFormOpen(false);
      setSelectedIds([]);
      setNotice((error instanceof Error ? error.message : 'Task creation result could not be confirmed.') + (refreshed
        ? ' The canonical task list was refreshed. Inspect it before trying again.'
        : ' The task list could not be confirmed. Do not retry until the server state has been checked.'));
    } finally {
      setSavingTask(false);
    }
  };

  const scopedRecords = useMemo(() => records.filter(task => {
    if (!matchesDate(task.dueDate || task.createdAt)) return false;
    if (taskScope === 'my') {
      return currentUserNames.has(task.assignee.trim().toLowerCase()) ||
        currentUserNames.has(task.assigneeId.trim().toLowerCase());
    }
    if (taskScope === 'due') return ['overdue', 'due-today', 'due-soon', 'this-week'].includes(taskDueState(task));
    if (taskScope === 'review') return task.status === 'review';
    if (taskScope === 'blocked') return task.blocked;
    if (taskScope === 'completed') return task.status === 'done';
    return true;
  }), [records, taskScope, currentUserNames, matchesDate]);

  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const filtered = scopedRecords.filter(task => {
      const searchable = [
        task.title,
        task.description,
        task.projectName,
        task.clientName,
        task.assignee,
        task.id,
        task.slug,
        ...task.tags,
      ].join(' ').toLowerCase();

      return (!normalizedQuery || searchable.includes(normalizedQuery)) &&
        (resolvedProjectFilter === 'all' || task.projectId === resolvedProjectFilter) &&
        (priorityFilter === 'all' || task.priority === priorityFilter) &&
        (statusFilter === 'all' || task.status === statusFilter) &&
        (assigneeFilter === 'all' ||
          (assigneeFilter === '__unassigned__'
            ? (!task.assigneeId.trim() || task.assignee.trim().toLowerCase() === 'unassigned')
            : task.assigneeId === assigneeFilter || task.assignee === assigneeFilter));
    });

    return filtered.sort((a, b) => {
      let comparison = 0;
      if (sortKey === 'title') comparison = a.title.localeCompare(b.title);
      if (sortKey === 'projectName') comparison = a.projectName.localeCompare(b.projectName);
      if (sortKey === 'assignee') comparison = a.assignee.localeCompare(b.assignee);
      if (sortKey === 'priority') comparison = taskPriorityWeight[a.priority] - taskPriorityWeight[b.priority];
      if (sortKey === 'status') comparison = taskStatusWeight[a.status] - taskStatusWeight[b.status];
      if (sortKey === 'dueDate') comparison = (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      if (sortKey === 'createdAt') comparison = (a.createdAt || '').localeCompare(b.createdAt || '');
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [scopedRecords, query, resolvedProjectFilter, priorityFilter, statusFilter, assigneeFilter, sortKey, sortDirection]);

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [taskScope, query, projectFilter, priorityFilter, statusFilter, assigneeFilter, sortKey, sortDirection, reportPeriodValue, reportPeriodEnabled]);

  const viewRecords = useMemo(() => layout === 'blockers' ? filteredRecords.filter(task => task.blocked) : filteredRecords, [filteredRecords, layout]);
  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [layout]);
  useEffect(() => { setStatusFilter('all'); }, [taskScope]);

  const totalPages = Math.max(1, Math.ceil(viewRecords.length / pageSize));
  const pagedRecords = viewRecords.slice((page - 1) * pageSize, page * pageSize);
  const allVisibleSelected = pagedRecords.length > 0 && pagedRecords.every(task => selectedIds.includes(task.id));

  const inlineTaskList = wideTaskList && layout === 'list';
  const inlineTaskInspector = inlineTaskList && !focusInspector && !loading && taskSourceEverLoaded && Boolean(selectedTask && pagedRecords.some(task => task.id === selectedTask.id));
  const inlineTaskId = inlineTaskInspector ? selectedTask?.id : undefined;
  useEffect(() => {
    if (inlineTaskId) {
      lastInlineTaskId.current = inlineTaskId;
      taskInspectorTitleRef.current?.focus();
      taskInspectorTitleRef.current?.scrollIntoView({ block: 'nearest' });
    } else if (!selectedTask && lastInlineTaskId.current) {
      const id = lastInlineTaskId.current;
      lastInlineTaskId.current = null;
      const buttons: HTMLButtonElement[] = taskListRef.current ? Array.from(taskListRef.current.querySelectorAll('[data-task-open-id]')) as HTMLButtonElement[] : [];
      const target = buttons.find(button => button.dataset.taskOpenId === id && button.getClientRects().length > 0);
      (target || taskListRef.current || taskFiltersRef.current)?.focus({ preventScroll: true });
    }
  }, [inlineTaskId, selectedTask?.id]);

  useEffect(() => {
    const inspector = taskInspectorRef.current;
    if (!inspector || !inlineTaskId) return;
    const scrollOwner = inspector.closest('main');
    let frame = 0;
    const update = () => {
      frame = 0;
      const available = Math.max(360, Math.floor(window.innerHeight - Math.max(16, inspector.getBoundingClientRect().top) - 16));
      inspector.style.setProperty('--ams-task-inspector-height', available + 'px');
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    scrollOwner?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    if (scrollOwner) observer?.observe(scrollOwner);
    if (inspector.parentElement) observer?.observe(inspector.parentElement);
    return () => {
      scrollOwner?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      inspector.style.removeProperty('--ams-task-inspector-height');
    };
  }, [inlineTaskId]);

  // Scope changes and pagination navigate to a different register context.
  // A desktop inspector must not hold a task from the previous visible list.
  useEffect(() => {
    setSelectedTask(null);
  }, [layout, taskScope, query, projectFilter, priorityFilter, statusFilter, assigneeFilter, sortKey, sortDirection, page, pageSize, reportPeriodValue, reportPeriodEnabled]);

  useEffect(() => {
    if (!inlineTaskList || focusInspector || loading || !selectedTask || updatingTaskId !== null || updatingSubtaskId !== null || bulkUpdating) return;
    if (!pagedRecords.some(task => task.id === selectedTask.id)) setSelectedTask(null);
  }, [inlineTaskList, focusInspector, loading, selectedTask?.id, pagedRecords, updatingTaskId, updatingSubtaskId, bulkUpdating]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const focusTaskId=searchParams.get('focusTask');
  useEffect(()=>{if(!focusTaskId||loading||!taskSourceEverLoaded)return;const found=scopedRecords.find(t=>t.id===focusTaskId);if(found){setFocusInspector(true);setSelectedTask(found);}setSearchParams(current=>{const next=new URLSearchParams(current);next.delete('focusTask');return next;},{replace:true});},[focusTaskId,loading,taskSourceEverLoaded,scopedRecords,setSearchParams]);
  useEffect(()=>{if(!selectedTask)setFocusInspector(false);},[selectedTask]);
  const metrics = useMemo(() => ({
    total: scopedRecords.length,
    open: scopedRecords.filter(task => task.status !== 'done').length,
    dueSoon: scopedRecords.filter(task => ['overdue', 'due-today', 'due-soon'].includes(taskDueState(task))).length,
    review: scopedRecords.filter(task => task.status === 'review').length,
    blocked: scopedRecords.filter(task => task.blocked).length,
    highPriority: scopedRecords.filter(task => ['high', 'urgent'].includes(task.priority)).length,
  }), [scopedRecords]);

  type WorkloadItem = {
    key: string;
    filterValue: string;
    name: string;
    open: number;
    highPriority: number;
    overdue: number;
    blocked: number;
  };

  const workloadByAssignee = useMemo<WorkloadItem[]>(() => {
    const buckets = new Map<string, WorkloadItem>();
    records.forEach(task => {
      if (!matchesDate(task.dueDate || task.createdAt) || task.status === 'done') return;

      const isUnassigned = !task.assigneeId.trim() || task.assignee.trim().toLowerCase() === 'unassigned';
      const filterValue = isUnassigned ? '__unassigned__' : task.assigneeId || task.assignee;
      const key = isUnassigned ? '__unassigned__' : filterValue.trim().toLowerCase();
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          filterValue,
          name: isUnassigned ? 'Unassigned' : task.assignee || 'Assigned user',
          open: 0,
          highPriority: 0,
          overdue: 0,
          blocked: 0,
        };
        buckets.set(key, bucket);
      }

      bucket.open += 1;
      if (task.priority === 'high' || task.priority === 'urgent') bucket.highPriority += 1;
      if (taskDueState(task) === 'overdue') bucket.overdue += 1;
      if (task.blocked) bucket.blocked += 1;
    });

    return Array.from(buckets.values())
      .sort((a, b) => b.overdue - a.overdue || b.blocked - a.blocked || b.open - a.open || a.name.localeCompare(b.name))
      .slice(0, 6);
  }, [records, matchesDate]);

  const workloadMaxOpen = Math.max(1, ...workloadByAssignee.map(item => item.open));

  const selectWorkloadOwner = (owner: WorkloadItem) => {
    setQuery('');
    setProjectFilter('all');
    setPriorityFilter('all');
    setStatusFilter('all');
    setAssigneeFilter(owner.filterValue);
    setSortKey('priority');
    setSortDirection('desc');
    setSelectedIds([]);
    setPage(1);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('projectContext');
    if (searchParams.has('taskscope')) {
      const candidate = new URLSearchParams(nextParams);
      candidate.delete('taskscope');
      if (canAccessAmsRoute(currentRole, '/admin/tasks', candidate.toString())) nextParams.delete('taskscope');
    }
    nextParams.set('layout', 'list');
    setSearchParams(nextParams);
  };

  const clearFilters = () => {
    clearTaskPeriod();
    setQuery('');
    chooseTaskProject('all');
    setPriorityFilter('all');
    setStatusFilter('all');
    setAssigneeFilter('all');
    setPage(1);
  };

  const setSort = (key: TaskSortKey) => {
    if (sortKey === key) {
      setSortDirection(current => current === 'asc' ? 'desc' : 'asc');
      return;
    }
    setSortKey(key);
    setSortDirection(key === 'dueDate' ? 'asc' : 'desc');
  };

  const toggleSelection = (id: string) => {
    setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  };

  const toggleVisibleSelection = () => {
    if (allVisibleSelected) {
      setSelectedIds(current => current.filter(id => !pagedRecords.some(task => task.id === id)));
      return;
    }
    setSelectedIds(current => Array.from(new Set([...current, ...pagedRecords.map(task => task.id)])));
  };

  const bulkUpdateStatus = async (nextStatus: TaskStatus) => {
    if (!canManageTasks || !selectedIds.length || bulkUpdating || updatingTaskId !== null || updatingSubtaskId !== null) return;
    const selectedTasks = records.filter(task => selectedIds.includes(task.id));
    if(selectedTasks.some(task=>needsInlineTaskTime(task,nextStatus,currentUser))){setNotice('Move each assigned task individually to review so actual time can be recorded or deferred.');return;}
    setBulkUpdating(true);
    const previousRecords = records;
    setRecords(current => current.map(task => selectedIds.includes(task.id)
      ? { ...task, status: nextStatus, blocked: nextStatus === 'done' ? false : task.blocked }
      : task));

    const failedIds: string[] = [];
    let succeeded = 0;
    let hasUnknownOutcome = false;
    for (const task of selectedTasks) {
      try {
        const response = await api.tasks.update(task.id, { status: nextStatus,updatedAt:task.updatedAt });
        const confirmedTask = response.data?.task;
        if (response.success && confirmedTask && String(confirmedTask.id || '') === task.id) succeeded += 1;
        else {
          failedIds.push(task.id);
          if (isUnknownMutationOutcome(response) || response.success) hasUnknownOutcome = true;
        }
      } catch {
        failedIds.push(task.id);
        hasUnknownOutcome = true;
      }
    }

    if (hasUnknownOutcome) {
      const refreshed = await loadTasks(false);
      if (!refreshed) setRecords(previousRecords);
      setSelectedIds([]);
      setBulkUpdating(false);
      setNotice(refreshed
        ? 'Some task update results were unknown. The canonical task list was refreshed; inspect each selected task before retrying.'
        : 'Some task update results were unknown and the task list could not be refreshed. Do not retry until the server state is checked.');
      return;
    }

    if (failedIds.length) {
      setRecords(current => current.map(task => {
        if (!failedIds.includes(task.id)) return task;
        return previousRecords.find(previous => previous.id === task.id) || task;
      }));
    }

    setSelectedIds([]);
    setBulkUpdating(false);
    setNotice(
      failedIds.length === 0
        ? selectedTasks.length + ' tasks moved to ' + taskStatusLabel[nextStatus] + '.'
        : succeeded + ' tasks moved to ' + taskStatusLabel[nextStatus] + '; ' + failedIds.length + ' were reverted because the server rejected the update.'
    );
  };

  const openNewTask = () => {
    if (!canManageTasks || !projectSourceAvailable || !projectContextAvailable || !projects.length) return;
    taskRequestId.current=crypto.randomUUID();
    setTaskForm({
      title: '',
      description: '',
      projectId: projectOptions.some(([id])=>id===resolvedProjectFilter) ? resolvedProjectFilter : projectOptions[0]?.[0] || '',
      assignee: '',
      priority: 'medium',
      dueDate: formatLocalDateInputValue(),
      tags: '',
      subtasks: '',dependencyIds:[],milestoneId:'',
    });
    setTaskFormOpen(true);
  };

  useEffect(() => {
    const requestedCreate = searchParams.get('create') === '1';
    if (!requestedCreate) {
      createTaskRequestHandled.current = false;
      return;
    }
    if (createTaskRequestHandled.current || loading) return;

    createTaskRequestHandled.current = true;
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
    if (canManageTasks && projectSourceAvailable && projectContextAvailable && projects.length) openNewTask();
  }, [searchParams, setSearchParams, canManageTasks, loading, projectOptions, projectSourceAvailable, projectContextAvailable, projects.length]);

  const openEditTask = (task: TaskRecord) => {
    if (!canManageTasks) return;
    setSelectedTask(null);
    setEditingTask(task);
    setTaskEditForm({
      title: task.title,
      description: task.description,
      assignee: task.assigneeId,
      priority: task.priority,
      dueDate: task.dueDate,
      tags: task.tags.join(', '),
      subtasks: task.subtasks.map(item => item.title).join('\n'),dependencyIds:task.dependencyIds||[],milestoneId:task.milestoneId||'',
    });
  };

  const saveTaskEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageTasks || !editingTask || !taskEditForm.title.trim() || !taskEditForm.dueDate) {
      setNotice('Task title and due date are required.');
      return;
    }

    setSavingEditTask(true);
    const tags = taskEditForm.tags
      .split(',')
      .map(value => value.trim())
      .filter(Boolean)
      .slice(0, 6);
    const subtasks = taskEditForm.subtasks
      .split('\n')
      .map(value => value.trim())
      .filter(Boolean)
      .map((title, index) => ({
        id: editingTask.subtasks[index]?.id || editingTask.id + '-subtask-' + index,
        title,
        completed: editingTask.subtasks[index]?.completed || false,
      }));

    const nextTask: TaskRecord = {
      ...editingTask,
      title: taskEditForm.title.trim(),
      description: taskEditForm.description.trim(),
      assigneeId: taskEditForm.assignee,
      assignedMembers:assignees.filter(item=>item.id===taskEditForm.assignee).map(item=>({id:item.id,name:item.name,imageUrl:item.imageUrl})),
      assignee: assignees.find(item => item.id === taskEditForm.assignee)?.name || taskEditForm.assignee || 'Unassigned',
      priority: taskEditForm.priority,
      dueDate: taskEditForm.dueDate,
      tags,
      subtasks,dependencyIds:taskEditForm.dependencyIds,milestoneId:taskEditForm.milestoneId,
      slug: 'task-' + slugify(taskEditForm.title) + '-' + slugify(editingTask.id),
    };

    const previousTask = editingTask;
    let saved = false;
    setRecords(current => current.map(item => item.id === editingTask.id ? nextTask : item));
    setSelectedTask(current => current?.id === editingTask.id ? nextTask : current);

    const rollback = () => {
      setRecords(current => current.map(item => item.id === previousTask.id ? previousTask : item));
      setSelectedTask(current => current?.id === previousTask.id ? previousTask : current);
    };

    try {
      const response = await api.tasks.update(editingTask.id, {
        title: nextTask.title,
        description: nextTask.description,
        projectId: nextTask.projectId,
        projectName: nextTask.projectName,
        assignee: nextTask.assigneeId,
        priority: nextTask.priority,
        status: nextTask.status,
        dueDate: nextTask.dueDate,
        tags: nextTask.tags,
        subtasks: nextTask.subtasks,updatedAt:previousTask.updatedAt,dependencyIds:taskEditForm.dependencyIds,milestoneId:taskEditForm.milestoneId,
      });
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await loadTasks(false);
          setEditingTask(null);
          if (!refreshed) rollback();
          setNotice((response.error || 'Task edit result could not be confirmed.') + (refreshed
            ? ' The canonical task list was refreshed; inspect the task before retrying.'
            : ' The task list could not be refreshed. Do not retry until the server state is checked.'));
          return;
        }
        rollback();
        setNotice(response.error || 'Task could not be saved. The previous server state has been restored.');
        return;
      }

      const savedTask = response.data?.task;
      if (!savedTask) {
        const refreshed = await loadTasks(false);
        setEditingTask(null);
        if (!refreshed) rollback();
        setNotice('Task update response did not include the saved record. The canonical task list was refreshed; inspect the task before retrying.');
        return;
      }
      const committedTask: TaskRecord = {
        ...nextTask,
        id: previousTask.id,
        updatedAt: String(savedTask?.updatedAt || nextTask.updatedAt),
      };
      setRecords(current => current.map(item => item.id === committedTask.id ? committedTask : item));
      setSelectedTask(current => current?.id === committedTask.id ? committedTask : current);
      setNotice('Task updated and saved to the server.');
      saved = true;
    } catch (error) {
      const refreshed = await loadTasks(false);
      setEditingTask(null);
      if (!refreshed) rollback();
      setNotice((error instanceof Error ? error.message : 'Task edit result could not be confirmed.') + (refreshed
        ? ' The canonical task list was refreshed; inspect the task before retrying.'
        : ' The task list could not be refreshed. Do not retry until the server state is checked.'));
    } finally {
      setSavingEditTask(false);
      if (saved) setEditingTask(null);
    }
  };

  const toggleTaskSubtask = async (task: TaskRecord, subtaskId: string) => {
    if (!canManageTasks || updatingSubtaskId !== null || updatingTaskId !== null || bulkUpdating) return;
    const previousTask = records.find((item) => item.id === task.id) || task;
    const target = previousTask.subtasks.find((item) => item.id === subtaskId);
    if (!target) return;
    const mutationKey = task.id + ':' + subtaskId;
    const nextSubtasks = previousTask.subtasks.map((item) =>
      item.id === subtaskId ? { ...item, completed: !item.completed } : item
    );
    const optimisticTask = { ...previousTask, subtasks: nextSubtasks };
    setUpdatingSubtaskId(mutationKey);
    setRecords((current) => current.map((item) => item.id === task.id ? optimisticTask : item));
    setSelectedTask((current) => current?.id === task.id ? optimisticTask : current);

    const rollback = () => {
      setRecords((current) => current.map((item) => item.id === previousTask.id ? previousTask : item));
      setSelectedTask((current) => current?.id === previousTask.id ? previousTask : current);
    };
    try {
      const response = await api.tasks.update(task.id, { subtasks: nextSubtasks, updatedAt: previousTask.updatedAt });
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await loadTasks(false);
          if (!refreshed) rollback();
          setNotice((response.error || 'Checklist result could not be confirmed.') + ' Inspect the canonical task before retrying.');
          return;
        }
        throw new Error(response.error || 'Checklist progress could not be saved.');
      }
      const savedTask = response.data?.task;
      if (!savedTask) {
        const refreshed = await loadTasks(false);
        if (!refreshed) rollback();
        setNotice('Checklist response did not include the saved task record. The canonical task list was refreshed; inspect it before retrying.');
        return;
      }
      const committedTask: TaskRecord = {
        ...optimisticTask,
        updatedAt: String(savedTask?.updatedAt || optimisticTask.updatedAt || ''),
        subtasks: Array.isArray(savedTask?.subtasks)
          ? savedTask.subtasks.map((item: any, index: number) => ({
              id: String(item?.id || task.id + '-subtask-' + index),
              title: String(item?.title || ''),
              completed: Boolean(item?.completed),
            })).filter((item: { title: string }) => item.title)
          : nextSubtasks,
      };
      setRecords((current) => current.map((item) => item.id === task.id ? committedTask : item));
      setSelectedTask((current) => current?.id === task.id ? committedTask : current);
      setNotice('Checklist progress saved to the server.');
    } catch (error) {
      const refreshed = await loadTasks(false);
      if (!refreshed) rollback();
      setNotice((error instanceof Error ? error.message : 'Checklist result could not be confirmed.') + ' The canonical task list was checked before retrying.');
    } finally {
      setUpdatingSubtaskId(null);
    }
  };

  const deleteTask = async () => {
    if (!canDeleteTask || !deleteTaskTarget || deletingTaskId !== null) return;
    const target = deleteTaskTarget;
    setDeletingTaskId(target.id);
    setDeleteTaskError(null);
    try {
      const response = await api.tasks.delete(target.id);
      if (!response.success) {
        if (isUnknownMutationOutcome(response)) {
          const refreshed = await loadTasks(false);
          setDeleteTaskTarget(null);
          setSelectedIds(current => current.filter(id => id !== target.id));
          setDeleteTaskError(null);
          setNotice((response.error || 'Task deletion result could not be confirmed.') + (refreshed
            ? ' The canonical task list was refreshed. Inspect it before attempting deletion again.'
            : ' The task list could not be confirmed. Do not retry until the server state is checked.'));
          return;
        }
        setDeleteTaskError(response.error || 'Task could not be deleted.');
        return;
      }
      setRecords((current) => current.filter((item) => item.id !== target.id));
      setSelectedIds((current) => current.filter((id) => id !== target.id));
      setDeleteTaskTarget(null);
      setNotice('Task deleted.');
    } catch (error) {
      const refreshed = await loadTasks(false);
      setDeleteTaskTarget(null);
      setSelectedIds(current => current.filter(id => id !== target.id));
      setDeleteTaskError(null);
      setNotice((error instanceof Error ? error.message : 'Task deletion result could not be confirmed.') + (refreshed
        ? ' The canonical task list was refreshed. Inspect it before attempting deletion again.'
        : ' The task list could not be confirmed. Do not retry until the server state is checked.'));
    } finally {
      setDeletingTaskId(null);
    }
  };

  const activeFilterCount = [query, projectFilter, priorityFilter, statusFilter, assigneeFilter]
    .filter(value => value && value !== 'all').length + Number(reportPeriodEnabled);

  const boardColumns: Array<{ status: TaskStatus; label: string }> = [
    { status: 'todo', label: 'To Do' },
    { status: 'in_progress', label: 'In Progress' },
    { status: 'review', label: 'Review' },
    { status: 'done', label: 'Done' },
  ];

  const clearBoardTaskDrag = () => {
    setDraggingBoardTaskId(null);
    setDragOverBoardStatus(null);
  };

  const beginBoardTaskDrag = (event: React.DragEvent<HTMLElement>, task: TaskRecord) => {
    if (!canManageTasks || updatingTaskId !== null || bulkUpdating) {
      event.preventDefault();
      return;
    }

    setDraggingBoardTaskId(task.id);
    setDragOverBoardStatus(task.status);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/ams-task-id', task.id);
    event.dataTransfer.setData('text/plain', task.id);
    try {
      event.dataTransfer.setDragImage(event.currentTarget, 18, 18);
    } catch {
      // Native drag previews are not available in every browser.
    }
  };

  const handleBoardTaskDrop = (event: React.DragEvent<HTMLElement>, nextStatus: TaskStatus) => {
    event.preventDefault();
    event.stopPropagation();
    if (!canManageTasks || updatingTaskId !== null || bulkUpdating) {
      clearBoardTaskDrag();
      return;
    }

    const taskId =
      event.dataTransfer.getData('text/ams-task-id') ||
      event.dataTransfer.getData('text/plain') ||
      draggingBoardTaskId;
    const task = records.find(item => item.id === taskId);
    clearBoardTaskDrag();
    if (task && task.status !== nextStatus) void updateTaskStatus(task, nextStatus);
  };

  const handleBoardTaskKeyDown = (event: React.KeyboardEvent<HTMLElement>, task: TaskRecord) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSelectedTask(task);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (updatingTaskId !== null || bulkUpdating) return;

    const currentIndex = boardColumns.findIndex(column => column.status === task.status);
    const targetIndex = currentIndex + (event.key === 'ArrowLeft' ? -1 : 1);
    const targetColumn = boardColumns[targetIndex];
    if (!targetColumn) return;

    event.preventDefault();
    void updateTaskStatus(task, targetColumn.status);
  };

  const scopeLabel = scopeLabels[taskScope] || 'All Tasks';
  const taskWorkspaceLabel = TASK_WORKSPACE_VIEWS.find(view=>view.key===layout)?.label || 'List';
  const displayedQueueLabel = layout === 'blockers' ? (taskScope === 'all' ? 'Blocked work' : 'Blocked work · '+scopeLabel) : scopeLabel;
  const showFilteredBoard = layout === 'board' && filteredRecords.length === 0 && scopedRecords.length > 0 && projectContextAvailable;
  const taskDetailFooter = (<>
            {!inlineTaskInspector && <Button type="button" variant="secondary" onClick={() => setSelectedTask(null)} data-ams-slug="task-detail-close">Close</Button>}
            {selectedTask && canManageTasks && (
              <Button type="button" variant="secondary" icon={<Pencil size={14} />} onClick={() => openEditTask(selectedTask)} data-ams-slug="task-detail-edit">
                Edit
              </Button>
            )}
            {selectedTask && canManageTasks && selectedTask.status !== 'done' && taskStageAllowed(selectedTask,'done') && (
              <Button type="button" variant="primary" icon={<CheckCircle2 size={14} />} onClick={() => void updateTaskStatus(selectedTask, 'done')} data-ams-slug="task-detail-done">
                Mark done
              </Button>
            )}
          </>);
  const taskDetailBody = selectedTask && (
          <div className="space-y-4 ams-task-detail-content" data-ams-feature-slug={selectedTask.slug + '-detail'}>
            {notice && <p role="status" className="rounded-control border border-line bg-bg p-3 text-xs text-muted">{notice}</p>}
            {selectedTask.description && (
              <div className="rounded-card border border-line bg-bg p-4" data-ams-slug={selectedTask.slug + '-description'}>
                <div className="text-[11px] font-semibold text-fg">Description</div>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-muted">{selectedTask.description}</p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 ams-task-detail-properties">
              <div className="rounded-control border border-line bg-bg p-3" data-ams-slug={selectedTask.slug + '-status-detail'}>
                <div className="text-[10px] font-medium text-muted">Status</div>
                <span className={'mt-1 inline-flex rounded-badge border px-2 py-1 text-[10px] font-semibold ' + taskStatusClass[selectedTask.status]}>{taskStatusLabel[selectedTask.status]}</span>
              </div>
              <div className="rounded-control border border-line bg-bg p-3" data-ams-slug={selectedTask.slug + '-priority-detail'}>
                <div className="text-[10px] font-medium text-muted">Priority</div>
                <span className={'mt-1 inline-flex rounded-badge border px-2 py-1 text-[10px] font-semibold ' + taskPriorityClass[selectedTask.priority]}>{taskPriorityLabel[selectedTask.priority]}</span>
              </div>
              <div className="rounded-control border border-line bg-bg p-3" data-ams-slug={selectedTask.slug + '-due-detail'}>
                <div className="text-[10px] font-medium text-muted">Due date</div>
                <div className="mt-1 text-xs font-semibold tabular-nums text-fg">{formatTaskDue(selectedTask.dueDate)}</div>
                <div className="mt-1 text-[10px] text-muted">{selectedTask.dueDate ? taskDueLabel(selectedTask) : 'No date recorded'}</div>
              </div>
              <div className="rounded-control border border-line bg-bg p-3" data-ams-slug={selectedTask.slug + '-assignee-detail'}>
                <div className="text-[10px] font-medium text-muted">Assignee</div>
                <div className="mt-1">{selectedTask.assignee && selectedTask.assignee !== 'Unassigned' ? <ProfileIdentity profile={{ name: selectedTask.assignee, contextLabel: 'Assignee' }} showRole={false} /> : <span className="text-xs text-muted">Unassigned</span>}</div>
              </div>
              <div className="rounded-control border border-line bg-bg p-3" data-ams-slug={selectedTask.slug + '-client-detail'}>
                <div className="text-[10px] font-medium text-muted">Client</div>
                <div className="mt-1 text-xs font-semibold text-fg">{selectedTask.clientName || 'Client not linked'}</div>
              </div>
            </div>


            <div className="rounded-card border border-line bg-bg p-4" data-ams-slug={selectedTask.slug + '-flow'}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] font-semibold text-fg">Task flow</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 ams-task-detail-flow">
                {(['todo', 'in_progress', 'review', 'done'] as TaskStatus[]).map(status => (
                  <button
                    key={status}
                    type="button"
                    disabled={!canManageTasks || updatingTaskId !== null || updatingSubtaskId !== null || bulkUpdating||!taskStageAllowed(selectedTask,status)}
                    onClick={() => void updateTaskStatus(selectedTask, status)}
                    data-ams-slug={selectedTask.slug + '-flow-' + status}
                    className={'min-h-9 rounded-control border px-2 text-[10px] font-semibold transition-colors ' + (selectedTask.status === status ? taskStatusClass[status] : 'border-line bg-panel text-muted hover:text-fg') + ((!canManageTasks || updatingTaskId === selectedTask.id) ? ' opacity-50' : '')}
                  >
                    {taskStatusLabel[status]}
                  </button>
                ))}
              </div>
            </div>

            {selectedTask.subtasks.length > 0 && (
              <div className="rounded-card border border-line bg-bg p-4" data-ams-slug={selectedTask.slug + '-subtasks'}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-fg"><CheckCircle2 size={13} /> Subtasks</div>
                  <span className="text-[10px] tabular-nums text-muted">
                    {selectedTask.subtasks.filter(item => item.completed).length}/{selectedTask.subtasks.length} done
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {selectedTask.subtasks.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      role="checkbox"
                      aria-checked={item.completed}
                      aria-label={(item.completed ? 'Mark incomplete: ' : 'Mark complete: ') + item.title}
                      disabled={!canManageTasks || updatingSubtaskId !== null || updatingTaskId === selectedTask.id || bulkUpdating}
                      onClick={() => void toggleTaskSubtask(selectedTask, item.id)}
                      data-ams-slug={selectedTask.slug + '-subtask-' + slugify(item.id)}
                      className="flex w-full min-h-9 items-start gap-2 rounded-control border border-line bg-panel px-3 py-2 text-left transition-colors hover:bg-bg disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className={'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ' + (item.completed ? 'border-success bg-success/10 text-success' : 'border-line text-muted')}>
                        {item.completed ? <CheckCircle2 size={12} /> : null}
                      </span>
                      <span className={'text-xs leading-5 ' + (item.completed ? 'text-muted line-through' : 'text-fg')}>{item.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedTask.tags.length > 0 && (
              <div className="rounded-card border border-line bg-bg p-4" data-ams-slug={selectedTask.slug + '-tags'}>
                <div className="flex items-center gap-2 text-[11px] font-semibold text-fg"><Tag size={13} /> Tags</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedTask.tags.map(tag => <span key={tag} data-ams-slug={selectedTask.slug + '-tag-' + slugify(tag)} className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-muted">{tag}</span>)}
                </div>
              </div>
            )}

            {getProjectDeliveryHref(selectedTask) && <DashboardControl variant="action" size="standard" icon={<FolderKanban size={14} />} to={getProjectDeliveryHref(selectedTask)!} onClick={() => setSelectedTask(null)}>Open project delivery</DashboardControl>}

            <details className="rounded-control border border-line px-3 py-2">
              <summary className="cursor-pointer min-h-8 flex items-center text-xs font-medium text-muted">Record details &amp; administrative actions</summary>
              <div data-ams-slug={selectedTask.slug + '-id'} className="py-2">
                <div className="text-xs font-medium text-muted">Task ID</div>
                <div className="break-all font-mono text-xs text-fg">{selectedTask.id}</div>
              </div>
              {canDeleteTask&&<div className="border-t border-line pt-3"><Button type="button" variant="destructive" data-ams-slug="task-detail-delete" onClick={()=>{setDeleteTaskError(null);setDeleteTaskTarget(selectedTask);setSelectedTask(null);}}>Delete task</Button><p className="mt-1 text-xs text-muted">Removal is restricted to project management and requires confirmation.</p></div>}
            </details>
            {selectedTask.blocked && (
              <div className="rounded-card border border-danger/20 bg-danger/5 p-3 text-xs text-danger" data-ams-slug={selectedTask.slug + '-blocked-warning'}>
                This task is blocked or waiting. Review its dependencies and resolve the blocker before changing stage.
              </div>
            )}
          </div>
        );


  return (
    <AdminPageShell featureSlug="tasks-module" className={'tasks-module ams-tasks-workspace ams-operational-workspace'+(projectsTaskWorkspace?' ams-projects-task-desktop':'')}>
      <div data-ams-slug="tasks-header">
        <AdminModuleHeader
          variant="workspace"
          className="mb-0"
          title={getAmsWorkspaceNavigationModule('/admin/tasks', searchParams.toString(), currentRole) === 'projects' ? 'Tasks & Execution' : 'My Tasks'}
          eyebrow={projectsTaskWorkspace ? <AdminWorkspaceBreadcrumb items={['Kapitech Agency','Projects','Tasks & Execution',taskWorkspaceLabel,...(taskScope!=='all'?[scopeLabel]:[])]}/> : <><span>My Work / Tasks</span><AdminStatusBadge tone={loading ? 'info' : taskSourceEverLoaded ? 'success' : 'warning'}>{loading ? 'Loading task records' : taskSourceEverLoaded ? 'Task records loaded' : 'Task data unavailable'}</AdminStatusBadge></>}
          description={projectsTaskWorkspace ? "Coordinate creative and development delivery, from brief to completion." : "Manage daily delivery work, due tasks, reviews, blockers, and completed work from one task workspace."}
          actions={<>{canManageTasks && <DashboardControl variant="primary" size="standard" icon={<Plus size={14} />} onClick={openNewTask} disabled={loading || !taskSourceEverLoaded || !projectSourceAvailable || !projectContextAvailable || projects.length === 0 || bulkUpdating || updatingTaskId !== null} title={!projectSourceAvailable ? 'Project records are unavailable' : !projectContextAvailable ? 'Select an accessible project first' : projects.length ? 'Create a task in an existing project' : 'Create or receive access to a project before creating a task'}>New task</DashboardControl>}</>}
        />
      </div>

      <InlineTaskTime prompt={inlineTimePrompt} onClose={()=>setInlineTimePrompt(null)} onSaved={()=>{setInlineTimeRevision(n=>n+1);void loadTasks(false);setNotice('Task time and status saved.');}} revision={inlineTimeRevision}/>
      <div className="min-w-0" data-ams-slug="tasks-workspace-tabs">
        <AdminSectionTabs
          ariaLabel="Task execution worksheets"
          className="ams-operational-tabs"
          activeKey={layout}
          items={TASK_WORKSPACE_VIEWS.map((view) => ({
            key: view.key,
            label: view.label,
            to: getTaskLayoutHref(view.key)
          }))}
        />
      </div>

      <AdminPanel className="ams-task-panel ams-operational-panel ams-overview-panel"
        title={layout === 'projects' ? 'Project queues' : layout === 'blockers' ? 'Blocked work' : scopeLabel}
        description={layout === 'projects' ? 'Coordinate creative production and development tasks by client project.' : layout === 'blockers' ? 'Review flagged work and coordinate the next action with its assignee.' : 'Keep the brief, project, assignee, due date and next action visible.'}
        slug={'tasks-' + taskScope} bodyClassName="p-0">
        <div className="ams-v2-task-queue-nav" data-ams-slug="tasks-queue-tabs">
          <span>{layout==='blockers'?'Blocked queue':'Queue'}</span>
          <AdminSectionTabs ariaLabel="Task queue" activeKey={taskScope} variant="secondary" items={visibleTaskTabs.map(tab=>({key:tab.key,label:layout==='blockers'&&tab.key==='all'?'All blocked tasks':tab.label,to:getTaskScopeHref(tab.key)}))}/>
        </div>
        <div ref={taskFiltersRef} tabIndex={-1} data-ams-feature-slug="tasks-filters"><AdminFilterToolbar slug="tasks-filter-toolbar" ariaLabel="Task controls" compactFields={projectsTaskWorkspace}
          searchValue={query} onSearchChange={setQuery} searchLabel="Search tasks, projects, clients, assignees" searchPlaceholder="Search tasks, projects, clients, assignees..."
          activeFilterCount={[projectFilter, priorityFilter, statusFilter, assigneeFilter].filter(value => value !== 'all').length + Number(reportPeriodEnabled)} onReset={clearFilters} resetDisabled={!activeFilterCount} actions={<AdminComponentPeriodControl scopeLabel="Task dates" matchDesktopWidth={projectsTaskWorkspace} />}>

            <AdminFilterField label="Project"><CustomSelect stable={projectsTaskWorkspace} fitMenuWidth={projectsTaskWorkspace} value={resolvedProjectFilter} onChange={chooseTaskProject} options={[{ value:'all',label:'All projects' }, ...projectOptions.map(([value,label]) => ({value,label}))]} aria-label="Filter tasks by project" /></AdminFilterField>
            <AdminFilterField label="Priority"><CustomSelect stable={projectsTaskWorkspace} fitMenuWidth={projectsTaskWorkspace} value={priorityFilter} onChange={setPriorityFilter} options={[{value:'all',label:'All priorities'}, ...Object.entries(taskPriorityLabel).map(([value,label]) => ({value,label}))]} aria-label="Filter tasks by priority" /></AdminFilterField>
            <AdminFilterField label="Stage"><CustomSelect stable={projectsTaskWorkspace} fitMenuWidth={projectsTaskWorkspace} value={statusFilter} onChange={setStatusFilter} options={[{value:'all',label:'All stages'}, ...Object.entries(taskStatusLabel).map(([value,label]) => ({value,label}))]} aria-label="Filter tasks by stage" /></AdminFilterField>
            <AdminFilterField label="Assignee"><CustomSelect stable={projectsTaskWorkspace} fitMenuWidth={projectsTaskWorkspace} value={assigneeFilter} onChange={setAssigneeFilter} options={[{value:'all',label:'All assignees'},{value: '__unassigned__',label:'Unassigned'}, ...assignees.map(item=>({value:item.id,label:item.name}))]} aria-label="Filter tasks by assignee" /></AdminFilterField>
            <AdminFilterField label="Sort order"><CustomSelect stable={projectsTaskWorkspace} fitMenuWidth={projectsTaskWorkspace} value={sortKey + ':' + sortDirection} onChange={value => {const [key,direction]=value.split(':');setSortKey(key as TaskSortKey);setSortDirection(direction as 'asc'|'desc');}} options={Object.entries({priority:'Priority',dueDate:'Due date',title:'Title',projectName:'Project',assignee:'Assignee',status:'Stage',createdAt:'Created date'}).flatMap(([key,label])=>[{value:key+':asc',label:label+' - ascending'},{value:key+':desc',label:label+' - descending'}])} aria-label="Sort tasks" /></AdminFilterField>
        </AdminFilterToolbar></div>
        <div className="ams-task-result-context" role="status"><span>{taskSourceEverLoaded ? layout === 'blockers' ? viewRecords.length + ' blocked tasks' + (taskScope === 'all' ? '' : ' · '+scopeLabel) : viewRecords.length + ' tasks in ' + scopeLabel : loading ? 'Loading task records' : 'Task counts unavailable'}</span><span>{layout === 'blockers' ? 'Blocked/waiting flags only; changing stage does not verify a dependency was cleared.' : layout === 'projects' ? 'Counts describe the filtered tasks, not overall project progress.' : 'Review is a task stage, not confirmed client acceptance.'}</span></div>
        {selectedIds.length > 0 && canManageTasks && layout === 'list' && <div className="ams-task-bulk" data-ams-slug="tasks-bulk-actions"><span>{selectedIds.length} selected</span><DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" disabled={bulkUpdating || updatingTaskId !== null} onClick={() => void bulkUpdateStatus('in_progress')}>Start selected</DashboardControl><DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" disabled={bulkUpdating || updatingTaskId !== null} onClick={() => void bulkUpdateStatus('done')}>Complete selected</DashboardControl></div>}

        {notice && (
          <div className="mx-4 mt-4 rounded-control border border-line bg-bg px-3 py-2 text-[11px] text-muted sm:mx-5" data-ams-slug="tasks-notice" aria-live="polite">
            {notice}{projectsTaskWorkspace && (taskReadFailed || !projectSourceAvailable) && taskSourceEverLoaded && <DashboardControl variant="action" size="compact" onClick={()=>void loadTasks(true)}>Retry</DashboardControl>}
          </div>
        )}

        {!loading && taskSourceEverLoaded && showFilteredBoard && <div className="ams-task-empty" data-ams-slug="tasks-board-empty-state"><DashboardEmptyState eyebrow={displayedQueueLabel} title="No tasks match these filters" description="Clear the filters to find delivery work. Board lanes remain available without repeating the empty state." action={<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={clearFilters}>Reset filters</DashboardControl>} /></div>}
        {loading ? (
          projectsTaskWorkspace ? (
            <div className="ams-task-empty" data-ams-slug="tasks-loading" aria-busy="true">
              <DashboardEmptyState eyebrow={displayedQueueLabel} title="Loading task records" description="Checking the tasks and projects available to you." icon={<Clock3 size={17} aria-hidden="true" />}/>
            </div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" data-ams-slug="tasks-loading">
              {[1, 2, 3, 4].map(item => <div key={item} className="h-24 animate-pulse rounded-control border border-line bg-bg" data-ams-slug={'tasks-loading-' + item} />)}
            </div>
          )
        ) : !taskSourceEverLoaded ? (
          <div className="ams-task-empty" data-ams-slug="tasks-source-unavailable"><DashboardEmptyState eyebrow="Task source" title="Tasks unavailable" description="Task records could not be loaded. Counts remain unavailable until the task source returns successfully." action={<span data-ams-slug="tasks-source-retry"><DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={() => void loadTasks(true)} ariaLabel="Retry tasks">Retry tasks</DashboardControl></span>} /></div>
        ) : filteredRecords.length === 0 && !showFilteredBoard ? (
          <div className="ams-task-empty" data-ams-slug={layout === 'board' ? 'tasks-board-empty-state' : 'tasks-empty-state'}><DashboardEmptyState eyebrow={displayedQueueLabel} title={!projectContextAvailable ? 'Selected project unavailable' : activeFilterCount ? 'No tasks match these filters' : !projectSourceAvailable ? 'Project source unavailable' : projects.length === 0 ? 'No project available for tasks' : layout === 'blockers' ? 'No blocked tasks' : 'No tasks in this queue'} description={!projectContextAvailable ? 'The selected project is not in the accessible project source. Clear the selection or refresh project records.' : activeFilterCount ? 'Change the queue or filters to find the delivery work you need.' : !projectSourceAvailable ? 'Task creation requires a verified project source. Refresh before creating work.' : projects.length === 0 ? 'Tasks require an accessible project. Open Project Registry or ask the project owner for access.' : layout === 'blockers' ? 'Tasks flagged as blocked or waiting will appear here.' : 'Tasks in this queue will appear here when recorded.'} action={activeFilterCount ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={clearFilters}>Reset filters</DashboardControl> : !projectSourceAvailable ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" onClick={()=>void loadTasks(true)}>Retry project source</DashboardControl> : projects.length === 0 && canAccessAmsRoute(currentRole, '/admin/projects', '?projects=all') ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" to={carryProjectWorkspaceContext('/admin/tasks',searchParams.toString(),'/admin/projects?projects=all')}>Project Registry</DashboardControl> : projects.length > 0 && canManageTasks ? <DashboardControl variant="primary" size="compact" className="ams-dashboard-card-action" onClick={openNewTask}>New task</DashboardControl> : undefined} /></div>
        ) : layout === 'board' ? (
          <div className="ams-task-board overflow-x-auto custom-scrollbar" data-ams-feature-slug="tasks-board-view" tabIndex={0} role="region" aria-label="Scrollable task board">
            <div className="border-b border-line px-4 py-2 text-[10px] text-muted" data-ams-slug="tasks-board-instructions">
              {canManageTasks ? 'Drag a card by its handle, or focus the handle and use the left/right arrow keys. Press Enter to open task details.' : 'Task movement is read-only for your current role.'}
            </div>
            <div className="ams-task-board-lanes">
              {boardColumns.map(column => {
                const columnTasks = filteredRecords.filter(task => task.status === column.status);
                const isDropTarget = dragOverBoardStatus === column.status;
                return (
                  <section
                    key={column.status}
                    aria-label={column.label + ' task column'}
                    className={'ams-task-board-lane flex min-w-0 flex-col rounded-card border bg-bg p-3 transition-colors ' + (isDropTarget ? 'border-accent/45 bg-accent/5' : 'border-line')}
                    data-ams-slug={'tasks-column-' + column.status}
                    data-drop-target={isDropTarget ? 'true' : 'false'}
                    onDragEnter={event => {
                      if (!canManageTasks || updatingTaskId !== null || bulkUpdating) return;
                      event.preventDefault();
                      setDragOverBoardStatus(column.status);
                    }}
                    onDragOver={event => {
                      if (!canManageTasks || updatingTaskId !== null || bulkUpdating) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      setDragOverBoardStatus(column.status);
                    }}
                    onDragLeave={event => {
                      const nextTarget = event.relatedTarget as Node | null;
                      if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
                        setDragOverBoardStatus(current => current === column.status ? null : current);
                      }
                    }}
                    onDrop={event => handleBoardTaskDrop(event, column.status)}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                      <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-fg">
                        <span className={'h-1.5 w-1.5 shrink-0 rounded-full ' + (column.status === 'todo' ? 'bg-info' : column.status === 'in_progress' ? 'bg-accent' : column.status === 'review' ? 'bg-warning' : 'bg-success')} />
                        <span>{column.label}</span>
                      </div>
                      <span className="rounded-badge border border-line bg-panel px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted">{columnTasks.length}</span>
                    </div>
                    <div className="mt-3 flex min-h-[120px] flex-col gap-2">
                      {columnTasks.map(task => {
                        const columnIndex = boardColumns.findIndex(item => item.status === task.status);
                        const isDragging = draggingBoardTaskId === task.id;
                        return (
                          <article
                            key={task.id}
                            data-ams-slug={task.slug}
                            data-dragging={isDragging ? 'true' : 'false'}
                            aria-busy={updatingTaskId === task.id}
                            className={'min-w-0 rounded-control border p-3 transition-[border-color,opacity,background-color] ' + (isDragging ? 'border-accent/40 bg-panel opacity-60' : updatingTaskId === task.id ? 'border-accent/40 bg-panel/80' : 'border-line bg-panel hover:bg-panel-hover')}
                          >
                            {updatingTaskId === task.id && (
                              <div role="status" className="mb-2 text-[10px] font-medium text-accent-text">Saving status…</div>
                            )}
                            <TaskExecutionCard task={task} formatDue={formatTaskDue} dueState={taskDueState} projectHref={getProjectDeliveryHref} onOpen={setSelectedTask} onEdit={canManageTasks ? openEditTask : undefined}
                              dragHandle={canManageTasks ? (
                                <button type="button"
                                  tabIndex={0}
                                  aria-label={'Move ' + task.title + ' between stages. Use left and right arrow keys.'}
                                  aria-keyshortcuts="ArrowLeft ArrowRight Enter Space"
                                  title="Drag to move; use left/right arrows or press Enter for details"
                                  draggable={updatingTaskId === null && !bulkUpdating}
                                  onClick={() => setSelectedTask(task)}
                                  onKeyDown={event => handleBoardTaskKeyDown(event, task)}
                                  onDragStart={event => beginBoardTaskDrag(event, task)}
                                  onDragEnd={clearBoardTaskDrag}
                                  data-drag-handle="true"
                                  className="mt-0.5 inline-flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded-control text-muted transition-colors hover:bg-bg hover:text-fg active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                >
                                  <GripVertical size={15} />
                                </button>
                              ) : undefined}
                              stageActions={canManageTasks && columnIndex < boardColumns.length - 1 ? <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" disabled={updatingTaskId !== null || bulkUpdating||!taskStageAllowed(task,boardColumns[columnIndex+1].status)} onClick={() => void updateTaskStatus(task, boardColumns[columnIndex + 1].status)} ariaLabel={'Move ' + task.title + ' to ' + boardColumns[columnIndex + 1].label}>{task.status === 'todo' ? 'Start' : task.status === 'in_progress' ? 'Send to review' : 'Mark done'}</DashboardControl> : undefined}
                            />
                          </article>
                        );
                      })}
                      {!columnTasks.length && (!showFilteredBoard || isDropTarget) && (
                        <p className="ams-task-board-lane-empty" role="status">{isDropTarget && canManageTasks ? 'Drop task here' : activeFilterCount > 0 ? 'No matching tasks' : 'No tasks in this stage'}</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ) : layout === 'projects' ? (
          <TaskProjectQueues records={filteredRecords} formatDue={formatTaskDue} dueState={taskDueState} projectHref={getProjectDeliveryHref} onOpen={setSelectedTask} onEdit={canManageTasks ? openEditTask : undefined} />
        ) : layout === 'blockers' ? (
          <TaskBlockedWork rows={pagedRecords} formatDue={formatTaskDue} dueState={taskDueState} projectHref={getProjectDeliveryHref} onOpen={setSelectedTask} onEdit={canManageTasks ? openEditTask : undefined} />
        ) : (
          <div ref={taskListRef} tabIndex={-1} className={'ams-task-list-region' + (inlineTaskInspector ? ' has-inspector' : '')}>
            <div className="ams-task-list-main">
              <TaskExecutionList rows={pagedRecords} canManage={canManageTasks} selectedIds={selectedIds} allVisibleSelected={allVisibleSelected} onSelect={toggleSelection} onSelectVisible={toggleVisibleSelection} sortKey={sortKey} sortDirection={sortDirection} onSort={setSort} onStatus={canManageTasks ? (task, status) => void updateTaskStatus(task, status) : undefined} mutating={updatingTaskId !== null || updatingSubtaskId !== null || bulkUpdating} formatDue={formatTaskDue} dueState={taskDueState} projectHref={getProjectDeliveryHref} onOpen={setSelectedTask} onEdit={canManageTasks ? openEditTask : undefined} inspectorTaskId={inlineTaskId} />
            </div>
            {inlineTaskInspector && selectedTask && <aside ref={taskInspectorRef} className="ams-task-inspector" id="task-execution-inspector" aria-labelledby="task-execution-inspector-title" onKeyDown={event => {
              if (event.key === 'Escape' && !event.defaultPrevented && !(event.target instanceof Element && event.target.closest('[role="dialog"],[role="menu"],[role="listbox"]'))) {
                event.stopPropagation();
                setSelectedTask(null);
              }
            }}>
              <header className="ams-task-inspector-header">
                <div className="min-w-0">
                  <p>Task details</p>
                  <h3 id="task-execution-inspector-title" ref={taskInspectorTitleRef} tabIndex={-1}>{selectedTask.title}</h3>
                  <span>{selectedTask.projectName}</span>
                </div>
                <Button type="button" variant="ghost" className="ams-task-inspector-close" slug="task-detail-close" aria-label="Close task detail" icon={<X size={17} aria-hidden="true" />} onClick={() => setSelectedTask(null)} />
              </header>
              <div className="ams-task-inspector-body">{taskDetailBody}</div>
              {canManageTasks && <footer className="ams-task-inspector-footer">{taskDetailFooter}</footer>}
            </aside>}
          </div>
        )}
        {(layout === 'list' || layout === 'blockers') && taskSourceEverLoaded && <AdminTablePagination total={viewRecords.length} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="tasks" slug="tasks-pagination" stablePageSizeMenu={projectsTaskWorkspace} fitPageSizeMenuWidth={projectsTaskWorkspace} />}
      </AdminPanel>

      {taskSourceEverLoaded && records.length > 0 ? (
      <details className="ams-v2-task-context" data-ams-feature-slug="tasks-kpis"><InfoDisclosureSummary>Queue context</InfoDisclosureSummary><p className="ams-task-summary-label">Queue context: {scopeLabel}. Totals use the underlying queue before worksheet, text and field filters. Signals may overlap.</p>
        <AdminMetricStrip slug="tasks-kpis"
          className="sm:grid-cols-2 lg:grid-cols-4"
          metrics={[
            {
              id: 'tasks-scope',
              slug: 'tasks-kpi-scope',
              label: scopeLabel,
              sparkline:recentKpiSeries<TaskRecord>(taskSourceEverLoaded?scopedRecords:null,t=>t.dueDate),sparklineLabel:'30d · task due dates',
              value: metrics.total,
              context: taskScope === 'all' ? 'Across project delivery work' : 'Tasks currently in this queue',

              icon: <FolderKanban size={15} />,
            },
            {
              id: 'tasks-open',
              slug: 'tasks-kpi-open',
              label: 'Open Work',
              sparkline:recentKpiSeries<TaskRecord>(taskSourceEverLoaded?scopedRecords.filter(t=>t.status!=='done'):null,t=>t.dueDate),sparklineLabel:'30d · open task due dates',
              value: metrics.open,
              context: metrics.highPriority + ' high / urgent',

              toneClassName: 'text-info',
              icon: <Clock3 size={15} />,
            },
            {
              id: 'tasks-review',
              slug: 'tasks-kpi-review',
              label: 'Review Queue',
              sparkline:recentKpiSeries<TaskRecord>(taskSourceEverLoaded?scopedRecords.filter(t=>t.status==='review'):null,t=>t.dueDate),sparklineLabel:'30d · review task due dates',
              value: metrics.review,
              context: 'Awaiting review or QA',

              toneClassName: 'text-warning',
              icon: <AlertTriangle size={15} />,
            },
            {
              id: 'tasks-risk',
              slug: 'tasks-kpi-risk',
              label: taskScope === 'completed' ? 'Completed' : 'Risk Signals',
              value: taskScope === 'completed' ? metrics.total : metrics.blocked + metrics.dueSoon,
              context: taskScope === 'completed' ? 'Completed tasks in scope' : 'Blocked + due soon / overdue',

              toneClassName: taskScope === 'completed' ? 'text-success' : taskSourceEverLoaded && metrics.blocked + metrics.dueSoon > 0 ? 'text-danger' : 'text-muted',
              icon: taskScope === 'completed' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />,
            },
          ].map(metric => ({...metric, value: taskSourceEverLoaded ? metric.value : '—', context: taskSourceEverLoaded ? metric.context : loading ? 'Loading task records' : 'Task data unavailable'}))}
        />
      </details>
      ) : null}

      {!loading && workloadByAssignee.length > 0 && (
        <AdminPanel
          className="ams-task-panel ams-operational-panel ams-overview-panel"
          title="Open task distribution"
          description="Open task volume and delivery risk by assignee for the selected reporting period."
          slug="tasks-team-workload"
          bodyClassName="p-3 sm:p-4"
          actions={<span className="text-[10px] text-muted">Task count, not logged hours</span>}
        >
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-ams-feature-slug="tasks-workload-distribution">
            {workloadByAssignee.map(owner => (
              <button
                key={owner.key}
                type="button"
                onClick={() => selectWorkloadOwner(owner)}
                aria-label={'View task queue for ' + owner.name}
                data-ams-slug={'tasks-workload-owner-' + slugify(owner.key)}
                className="group min-w-0 rounded-control border border-line bg-bg p-3 text-left transition-colors hover:border-accent/35 hover:bg-panel-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-fg">{owner.name}</div>
                    <div className="mt-1 text-[10px] text-muted">{owner.open} open {owner.open === 1 ? 'task' : 'tasks'}</div>
                  </div>
                  <span className="shrink-0 rounded-badge border border-line bg-panel px-2 py-1 text-[10px] font-semibold tabular-nums text-fg">
                    {owner.open}
                  </span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                  <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: Math.max(5, owner.open / workloadMaxOpen * 100) + '%' }} />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {owner.highPriority > 0 && <span className="rounded-badge border border-warning/25 bg-warning/10 px-1.5 py-1 text-[9px] font-medium text-warning">{owner.highPriority} high/urgent</span>}
                  {owner.overdue > 0 && <span className="rounded-badge border border-danger/25 bg-danger/10 px-1.5 py-1 text-[9px] font-medium text-danger">{owner.overdue} overdue</span>}
                  {owner.blocked > 0 && <span className="rounded-badge border border-danger/25 bg-danger/10 px-1.5 py-1 text-[9px] font-medium text-danger">{owner.blocked} blocked</span>}
                  {owner.highPriority === 0 && owner.overdue === 0 && owner.blocked === 0 && <span className="text-[10px] text-muted">No priority or blocker signals</span>}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-line pt-2 text-[10px] text-muted">
                  <span>Open owner queue</span>
                  <ArrowUpRight size={12} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
              </button>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-4 text-muted">
            Bars compare open task counts in the loaded reporting-period records. They do not represent available hours or individual capacity.
          </p>
        </AdminPanel>
      )}

      <Drawer slug="task-create-modal"
        open={taskFormOpen}
        onClose={() => !savingTask && setTaskFormOpen(false)}
        size="md"
        title="Create task"
        description="Add a task to an existing project delivery queue."
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setTaskFormOpen(false)} disabled={savingTask} data-ams-slug="task-create-cancel">Cancel</Button>
            <Button type="submit" variant="primary" form="tasks-create-form" loading={savingTask} data-ams-slug="task-create-submit">Create task</Button>
          </>
        )}
      >
        <form id="tasks-create-form" onSubmit={saveNewTask} className="space-y-4" data-ams-feature-slug="task-create-form">
          <div data-ams-slug="task-create-title">
            <label htmlFor="task-title" className="text-[11px] font-medium text-muted">Task title</label>
            <input id="task-title" required value={taskForm.title} onChange={event => setTaskForm(current => ({ ...current, title: event.target.value }))} className="mt-1 h-9 w-full rounded-control border border-line bg-bg px-3 text-xs text-fg outline-none focus:border-accent" placeholder="e.g. Finalize homepage responsive states" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div data-ams-slug="task-create-project"><label className="text-[11px] font-medium text-muted">Project</label><CustomSelect aria-label="Project" value={taskForm.projectId} onChange={value => setTaskForm(current => ({ ...current, projectId: value,dependencyIds:[],milestoneId:'' }))} options={projectOptions.map(([value, label]) => ({ value, label }))} triggerClassName="mt-1 h-9 min-h-9 w-full" /></div>
            <div data-ams-slug="task-create-assignee"><label className="text-[11px] font-medium text-muted">Assignee</label><CustomSelect aria-label="Assignee" value={taskForm.assignee} onChange={value => setTaskForm(current => ({ ...current, assignee: value }))} options={[{ value: '', label: 'Unassigned' }, ...assignees.map(item => ({ value: item.id, label: item.name }))]} triggerClassName="mt-1 h-9 min-h-9 w-full" /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div data-ams-slug="task-create-priority"><label className="text-[11px] font-medium text-muted">Priority</label><CustomSelect aria-label="Priority" value={taskForm.priority} onChange={value => setTaskForm(current => ({ ...current, priority: value as TaskPriority }))} options={Object.entries(taskPriorityLabel).map(([value, label]) => ({ value, label }))} triggerClassName="mt-1 h-9 min-h-9 w-full" /></div>
            <div data-ams-slug="task-create-due"><label htmlFor="task-due" className="text-[11px] font-medium text-muted">Due date</label><CustomDatePicker id="task-due" aria-label="Due date" stableDrawer required value={taskForm.dueDate} onChange={value => setTaskForm(current => ({ ...current, dueDate: value }))} className="mt-1 w-full" triggerClassName="h-10 min-h-10" /></div>
          </div>
          <TaskDependencyFields tasks={records.filter(row=>row.projectId===taskForm.projectId)} milestones={projects.find(row=>row.id===taskForm.projectId)?.milestones||[]} dependencyIds={taskForm.dependencyIds} milestoneId={taskForm.milestoneId} onDependencies={dependencyIds=>setTaskForm(current=>({...current,dependencyIds}))} onMilestone={milestoneId=>setTaskForm(current=>({...current,milestoneId}))}/>
          <div data-ams-slug="task-create-tags">
            <label htmlFor="task-tags" className="text-[11px] font-medium text-muted">Tags</label>
            <div className="relative mt-1">
              <Tag size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input id="task-tags" value={taskForm.tags} onChange={event => setTaskForm(current => ({ ...current, tags: event.target.value }))} className="h-9 w-full rounded-control border border-line bg-bg pl-9 pr-3 text-xs text-fg outline-none focus:border-accent" placeholder="qa, client, launch" />
            </div>
            <p className="mt-1 text-[10px] text-muted">Use commas to add up to six tags.</p>
          </div>
          <div data-ams-slug="task-create-subtasks">
            <label htmlFor="task-subtasks" className="text-[11px] font-medium text-muted">Subtasks</label>
            <textarea id="task-subtasks" value={taskForm.subtasks} onChange={event => setTaskForm(current => ({ ...current, subtasks: event.target.value }))} rows={3} className="mt-1 w-full resize-none rounded-control border border-line bg-bg px-3 py-2 text-xs leading-5 text-fg outline-none focus:border-accent" placeholder="One subtask per line" />
          </div>
                    <div data-ams-slug="task-create-description">
            <label htmlFor="task-description" className="text-[11px] font-medium text-muted">Description</label>
            <textarea id="task-description" value={taskForm.description} onChange={event => setTaskForm(current => ({ ...current, description: event.target.value }))} rows={4} className="mt-1 w-full resize-none rounded-control border border-line bg-bg px-3 py-2 text-xs leading-5 text-fg outline-none focus:border-accent" placeholder="Task context, acceptance note, or handoff details." />
          </div>
        </form>
      </Drawer>

      <Drawer slug="task-detail-modal"
        open={Boolean(selectedTask) && (!inlineTaskList||focusInspector)}
        onClose={() => {setSelectedTask(null);setFocusInspector(false);}}
        size="xl"
        title={selectedTask?.title || 'Task details'}
        description={selectedTask ? selectedTask.projectName : undefined}
        footer={taskDetailFooter}
      >
        {taskDetailBody}
      </Drawer>

      <Modal
        slug="task-delete-confirmation"
        open={Boolean(deleteTaskTarget)}
        onClose={() => { if (deletingTaskId === null) { setDeleteTaskTarget(null); setDeleteTaskError(null); } }}
        size="sm"
        title="Delete task?"
        description={deleteTaskTarget ? deleteTaskTarget.title : undefined}
        footer={(
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => { setDeleteTaskTarget(null); setDeleteTaskError(null); }} disabled={deletingTaskId !== null}>Cancel</Button>
            <button type="button" onClick={() => void deleteTask()} disabled={deletingTaskId !== null} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-control bg-danger px-3 text-xs font-semibold text-white disabled:opacity-50">
              {deletingTaskId !== null ? 'Deleting…' : 'Delete task'}
            </button>
          </div>
        )}
      >
        <div className="space-y-3">
          <p className="text-xs leading-5 text-muted">This removes the task from the delivery queue. Tasks with recorded time entries cannot be deleted.</p>
          {deleteTaskError && <div className="rounded-control border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-danger" role="alert">{deleteTaskError}</div>}
        </div>
      </Modal>

      <Drawer slug="task-edit-modal"
        open={Boolean(editingTask)}
        onClose={() => { if (!savingEditTask) setEditingTask(null); }}
        size="2xl"
        title="Edit task"
        description={editingTask ? editingTask.projectName : undefined}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setEditingTask(null)} disabled={savingEditTask} data-ams-slug="task-edit-cancel">Cancel</Button>
            <Button type="submit" variant="primary" form="tasks-edit-form" loading={savingEditTask} data-ams-slug="task-edit-submit">Save changes</Button>
          </>
        )}
      >
        <form id="tasks-edit-form" onSubmit={saveTaskEdit} className="space-y-4" data-ams-feature-slug="task-edit-form">
          <div data-ams-slug="task-edit-title">
            <label htmlFor="task-edit-title-input" className="text-[11px] font-medium text-muted">Task title</label>
            <input id="task-edit-title-input" required value={taskEditForm.title} onChange={event => setTaskEditForm(current => ({ ...current, title: event.target.value }))} className="mt-1 h-9 w-full rounded-control border border-line bg-bg px-3 text-xs text-fg outline-none focus:border-accent" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div data-ams-slug="task-edit-assignee">
              <label className="text-[11px] font-medium text-muted">Assignee</label>
              <CustomSelect aria-label="Assignee" value={taskEditForm.assignee} onChange={value => setTaskEditForm(current => ({ ...current, assignee: value }))} options={[{ value: '', label: 'Unassigned' }, ...assignees.map(item => ({ value: item.id, label: item.name }))]} triggerClassName="mt-1 h-9 min-h-9 w-full" />
            </div>
            <div data-ams-slug="task-edit-priority">
              <label className="text-[11px] font-medium text-muted">Priority</label>
              <CustomSelect aria-label="Priority" value={taskEditForm.priority} onChange={value => setTaskEditForm(current => ({ ...current, priority: value as TaskPriority }))} options={Object.entries(taskPriorityLabel).map(([value, label]) => ({ value, label }))} triggerClassName="mt-1 h-9 min-h-9 w-full" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div data-ams-slug="task-edit-due">
              <label htmlFor="task-edit-due-input" className="text-[11px] font-medium text-muted">Due date</label>
              <CustomDatePicker id="task-edit-due-input" aria-label="Due date" stableDrawer required value={taskEditForm.dueDate} onChange={value => setTaskEditForm(current => ({ ...current, dueDate: value }))} className="mt-1 w-full" triggerClassName="h-10 min-h-10" />
            </div>
            <div data-ams-slug="task-edit-tags">
              <label htmlFor="task-edit-tags-input" className="text-[11px] font-medium text-muted">Tags</label>
              <input id="task-edit-tags-input" value={taskEditForm.tags} onChange={event => setTaskEditForm(current => ({ ...current, tags: event.target.value }))} className="mt-1 h-9 w-full rounded-control border border-line bg-bg px-3 text-xs text-fg outline-none focus:border-accent" placeholder="qa, client, launch" />
            </div>
          </div>
          <div data-ams-slug="task-edit-subtasks">
            <label htmlFor="task-edit-subtasks-input" className="text-[11px] font-medium text-muted">Subtasks</label>
            <textarea id="task-edit-subtasks-input" value={taskEditForm.subtasks} onChange={event => setTaskEditForm(current => ({ ...current, subtasks: event.target.value }))} rows={4} className="mt-1 w-full resize-none rounded-control border border-line bg-bg px-3 py-2 text-xs leading-5 text-fg outline-none focus:border-accent" placeholder="One subtask per line" />
          </div>
          <div data-ams-slug="task-edit-description">
            <TaskDependencyFields tasks={records.filter(row=>row.projectId===editingTask?.projectId)} milestones={projects.find(row=>row.id===editingTask?.projectId)?.milestones||[]} taskId={editingTask?.id} dependencyIds={taskEditForm.dependencyIds} milestoneId={taskEditForm.milestoneId} onDependencies={dependencyIds=>setTaskEditForm(current=>({...current,dependencyIds}))} onMilestone={milestoneId=>setTaskEditForm(current=>({...current,milestoneId}))}/>
            <label htmlFor="task-edit-description-input" className="text-[11px] font-medium text-muted">Description</label>
            <textarea id="task-edit-description-input" value={taskEditForm.description} onChange={event => setTaskEditForm(current => ({ ...current, description: event.target.value }))} rows={5} className="mt-1 w-full resize-none rounded-control border border-line bg-bg px-3 py-2 text-xs leading-5 text-fg outline-none focus:border-accent" placeholder="Task context, acceptance note, or handoff details." />
          </div>
        </form>
      </Drawer>
    </AdminPageShell>
  );
};

export default TasksWorkspace;
