import {canAccessAmsRoute,getAmsRole} from '../../lib/amsNavigationAccess';
import {DashboardControl} from '../../components/admin/DashboardControls';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {recentKpiSeries} from '../../lib/kpiComparison';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { Plus, Trash2, RefreshCw, CalendarDays, Timer, ReceiptText } from 'lucide-react';
import { api } from '../../lib/apiClient';
import { CustomSelect } from '../../components/ui/CustomSelect';
import CustomDatePicker from '../../components/ui/CustomDatePicker';
import { Modal } from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { toSlug } from '../../lib/slug';
import Button from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { AdminMetricStrip, AdminModuleHeader, AdminWorkspaceBreadcrumb, AdminModuleNotice, AdminPageShell, AdminPanel, AdminSectionTabs, AdminTablePagination } from '../../components/admin/AdminModulePrimitives';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import { Drawer } from '../../components/ui/Drawer';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';


const isUnknownMutationOutcome = (response: { success: boolean; status?: number }) =>
  !response.success && (response.status === undefined || response.status >= 500);

type TimeLog = {
  id: string;
  projectId?: string;
  projectName?: string;
  taskId?: string;
  taskTitle?: string;
  user?: string;
  userId?: string;
  durationMinutes: number;
  billable?: boolean;
  date: string;
  notes?: string;
  createdAt: string;
  slug?: string;
};

type TimeTrackingView = 'time-logs' | 'billable-time' | 'time-by-project';
type BillingFilter = 'all' | 'billable' | 'non-billable' | 'unclassified';
type ProjectTimeSummary = {
  key: string;
  projectName: string;
  entryCount: number;
  totalMinutes: number;
  billableMinutes: number;
  nonBillableMinutes: number;
  unclassifiedMinutes: number;
};

const getTimeLogPersonKey = (log: TimeLog) =>
  log.userId ? 'id:' + log.userId : log.user?.trim() ? 'name:' + log.user.trim() : 'unassigned';

const getTimeLogBillingLabel = (billable?: boolean) =>
  billable === true ? 'Billable' : billable === false ? 'Non-billable' : 'Unclassified';

export const AdminTimeLogs: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTimeView = searchParams.get('timeView');
  const timeView: TimeTrackingView = requestedTimeView === 'billable-time' || requestedTimeView === 'time-by-project'
    ? requestedTimeView
    : 'time-logs';
  const { matchesDate, value: reportPeriodValue, enabled: reportPeriodEnabled, clearFilter: clearEntryPeriod } = useReportingPeriod();

  useEffect(() => {
    if (!requestedTimeView) return;
    const supportedViews: readonly string[] = ['time-logs', 'billable-time', 'time-by-project'];
    if (supportedViews.includes(requestedTimeView)) return;
    const next = new URLSearchParams(searchParams);
    next.set('timeView', 'time-logs');
    setSearchParams(next, { replace: true });
  }, [requestedTimeView, searchParams, setSearchParams]);
  const canManage = hasAdminPermission('canManageProjects') || hasAdminPermission('canManageKanbanTasks');
  const canDeleteAll = hasAdminPermission('canManageProjects');
  const canOpenTaskWork=canAccessAmsRoute(getAmsRole(getAdminSession()?.user),'/admin/tasks','?taskscope=my');
  const [logs, setLogs] = useState<TimeLog[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [timeSourceAvailable,setTimeSourceAvailable]=useState<boolean|null>(null);
  const [projectSourceAvailable,setProjectSourceAvailable]=useState<boolean|null>(null);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formDirty,setFormDirty]=useState(false);
  const [discardTimeDraft,setDiscardTimeDraft]=useState(false);
  const closeTimeEditor=()=>{if(saving)return;if(formDirty)setDiscardTimeDraft(true);else setFormOpen(false);};
  const [status, setStatus] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'success' | 'error' | 'info'>('info');
  const [canRetryLoad, setCanRetryLoad] = useState(false);
  const showStatus = (message: string | null, tone: 'success' | 'error' | 'info' = 'error', retryLoad = false) => {
    setStatus(message);
    setCanRetryLoad(Boolean(message && retryLoad));
    if (message) setStatusTone(tone);
  };
  const [projectId, setProjectId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [taskId, setTaskId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const selectedProject = projects.find((project) => project.id === projectId);
  const selectedProjectTasks: Array<{ id: string; title: string }> = Array.isArray(selectedProject?.tasks)
    ? selectedProject.tasks.filter((task: any) => task && typeof task.id === 'string' && typeof task.title === 'string')
    : [];
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [date, setDate] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [billable, setBillable] = useState(true);
  const [billingFilter, setBillingFilter] = useState<BillingFilter>('all');
  const [personFilter, setPersonFilter] = useState('all');
  const [registerSearch,setRegisterSearch]=useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [notes, setNotes] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TimeLog | null>(null);

  const load = async (showLoading = true, background=false): Promise<boolean> => {
    if (showLoading) setLoading(true); else setRefreshing(true);
    if(!background || (statusTone==='error'&&canRetryLoad))showStatus(null);
    try {
      const [logsRes, projectsRes] = await Promise.all([
        api.timeLogs.getAll(),
        api.projects.getAll()
      ]);
      const logsLoaded = logsRes.success && Array.isArray(logsRes.data?.timeLogs);
      setTimeSourceAvailable(Boolean(logsLoaded));
      setProjectSourceAvailable(Boolean(projectsRes?.success&&Array.isArray(projectsRes.data?.projects)));

      if (logsLoaded) {
        setLogs(logsRes.data!.timeLogs.map((log: TimeLog) => ({
          ...log,
          slug: log.slug || toSlug((log.taskTitle || log.projectName || 'time-log') + '-' + log.id, 'time-log-record')
        })));
      } else {
        showStatus(logsRes.error || 'Unable to load time logs. Previously loaded records are kept.', 'error', true);
      }

      if (projectsRes?.success && Array.isArray(projectsRes.data?.projects)) {
        setProjects(projectsRes.data.projects.map((project: any) => ({
          ...project,
          slug: project.slug || toSlug(project.name || project.id, 'project-record')
        })));
      } else if (!projectsRes?.success && logsLoaded) {
        showStatus(projectsRes?.error || 'Unable to load projects. Previously loaded project options are kept.', 'error', true);
      }
      return logsLoaded;
    } catch (error) {
      setTimeSourceAvailable(false);setProjectSourceAvailable(false);
      showStatus(error instanceof Error ? error.message : 'Unable to load time logs. Previously loaded records are kept.', 'error', true);
      return false;
    } finally {
      if (showLoading) setLoading(false); else setRefreshing(false);
    }
  };

  useLiveRefresh(['people','tasks','projects'],()=>load(false,true),{defer:()=>loading||refreshing||formOpen||saving||Boolean(deleteTarget)||discardTimeDraft});
  useEffect(() => { void load(); }, []);


  const periodLogs = useMemo(() => logs.filter((log) => matchesDate(log.date)), [logs, matchesDate]);

  const personOptions = useMemo(() => {
    const options = new Map<string, string>();
    periodLogs.forEach((log) => {
      const key = getTimeLogPersonKey(log);
      const label = log.user?.trim() || 'Unassigned / unknown';
      if (!options.has(key)) options.set(key, label);
    });
    return Array.from(options.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [periodLogs]);

  useEffect(() => {
    if (personFilter !== 'all' && !personOptions.some((option) => option.value === personFilter)) {
      setPersonFilter('all');
    }
  }, [personFilter, personOptions]);

  const personScopedLogs = useMemo(
    () => periodLogs.filter((log) => personFilter === 'all' || getTimeLogPersonKey(log) === personFilter),
    [periodLogs, personFilter]
  );

  const projectTimeSummary = useMemo(() => {
    const groups = new Map<string, ProjectTimeSummary>();
    personScopedLogs.forEach((log) => {
      const key = log.projectId ? 'id:' + log.projectId : log.projectName ? 'name:' + log.projectName : 'unassigned';
      const current = groups.get(key) || {
        key,
        projectName: log.projectName?.trim() || 'Unassigned / general',
        entryCount: 0,
        totalMinutes: 0,
        billableMinutes: 0,
        nonBillableMinutes: 0,
        unclassifiedMinutes: 0,
      };
      current.entryCount += 1;
      current.totalMinutes += Number(log.durationMinutes || 0);
      if (log.billable === true) current.billableMinutes += Number(log.durationMinutes || 0);
      else if (log.billable === false) current.nonBillableMinutes += Number(log.durationMinutes || 0);
      else current.unclassifiedMinutes += Number(log.durationMinutes || 0);
      groups.set(key, current);
    });
    return Array.from(groups.values()).sort((a, b) => b.totalMinutes - a.totalMinutes || a.projectName.localeCompare(b.projectName));
  }, [personScopedLogs]);

  useEffect(() => {
    if (projectFilter !== 'all' && !projectTimeSummary.some((item) => item.key === projectFilter)) {
      setProjectFilter('all');
    }
  }, [projectFilter, projectTimeSummary]);

  const scopedLogs = useMemo(() => personScopedLogs.filter((log) => {
    if (projectFilter === 'all') return true;
    const key = log.projectId ? 'id:' + log.projectId : log.projectName ? 'name:' + log.projectName : 'unassigned';
    return key === projectFilter;
  }), [personScopedLogs, projectFilter]);

  const totalMinutes = useMemo(() => scopedLogs.reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0), [scopedLogs]);
  const billableLogs = useMemo(() => scopedLogs.filter((log) => log.billable === true), [scopedLogs]);
  const nonBillableLogs = useMemo(() => scopedLogs.filter((log) => log.billable === false), [scopedLogs]);
  const unclassifiedLogs = useMemo(() => scopedLogs.filter((log) => typeof log.billable !== 'boolean'), [scopedLogs]);
  const billableMinutes = useMemo(() => billableLogs.reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0), [billableLogs]);
  const nonBillableMinutes = useMemo(() => nonBillableLogs.reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0), [nonBillableLogs]);
  const unclassifiedMinutes = useMemo(() => unclassifiedLogs.reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0), [unclassifiedLogs]);

  const filteredLogs = useMemo(() => scopedLogs.filter((log) => {
    const query=registerSearch.trim().toLowerCase();
    if(query && ![log.user,log.projectName,log.taskTitle,log.date,log.notes].some(value=>String(value||'').toLowerCase().includes(query))) return false;
    if (timeView === 'billable-time' && billingFilter !== 'all') {
      if (billingFilter === 'billable') return log.billable === true;
      if (billingFilter === 'non-billable') return log.billable === false;
      return typeof log.billable !== 'boolean';
    }
    return true;
  }), [scopedLogs, timeView, billingFilter,registerSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const pagedLogs = filteredLogs.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [reportPeriodValue, reportPeriodEnabled, timeView, billingFilter, personFilter, projectFilter, registerSearch]);
  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const formatMinutes = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hours ? `${hours}h ${mins}m` : `${mins}m`;
  };

  const handleProjectChange = (id: string) => {
    setFormDirty(true);
    setProjectId(id);
    const project = projects.find(item => item.id === id);
    setProjectName(project?.name || '');
    setTaskId('');
    setTaskTitle('');
  };

  const handleTaskChange = (id: string) => {
    setFormDirty(true);
    setTaskId(id);
    const task = selectedProjectTasks.find((item) => item.id === id);
    if (task) setTaskTitle(task.title);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canManage || saving) return;
    if (!projectId) {
      showStatus('Select a project before logging time.');
      return;
    }
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) {
      showStatus('Duration must be between 1 and 1,440 minutes.');
      return;
    }
    setSaving(true);
    showStatus(null);
    try {
      const res = await api.timeLogs.create({
        projectId,
        projectName,
        taskId: taskId || undefined,
        taskTitle,
        durationMinutes,
        billable,
        date,
        notes
      });
      if (res.success && res.data?.timeLog) {
        setLogs(current => [res.data!.timeLog, ...current]);
        setPage(1);
        setTaskId('');
        setTaskTitle('');
        setNotes('');
        setFormDirty(false);setFormOpen(false);
        showStatus('Time entry saved.', 'success');
      } else {
        const unknownOutcome = isUnknownMutationOutcome(res)
          || (res.success && !res.data?.timeLog);
        if (unknownOutcome) {
          const refreshed = await load(false);
          setProjectId('');
          setProjectName('');
          setTaskId('');
          setTaskTitle('');
          setDurationMinutes(60);
          setBillable(true);
          setNotes('');
          showStatus((res.error || 'Time entry result could not be confirmed.') + (refreshed
            ? ' The canonical time log list was refreshed. Inspect it before entering the same work again.'
            : ' The time log list could not be confirmed. Do not retry until the server state has been checked.'), 'info', !refreshed);
        } else {
          showStatus(res.error || 'Time entry could not be saved.');
        }
      }
    } catch (error) {
      const refreshed = await load(false);
      setProjectId('');
      setProjectName('');
      setTaskId('');
      setTaskTitle('');
      setDurationMinutes(60);
      setBillable(true);
      setNotes('');
      showStatus((error instanceof Error ? error.message : 'Time entry result could not be confirmed.') + (refreshed
        ? ' The canonical time log list was refreshed. Inspect it before entering the same work again.'
        : ' The time log list could not be confirmed. Do not retry until the server state has been checked.'), 'info', !refreshed);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (log: TimeLog) => {
    if (!canManage || (!canDeleteAll && log.userId !== getAdminSession()?.user?.id)) return;
    setDeleteTarget(log);
  };

  const confirmRemove = async (log: TimeLog) => {
    try {
      const res = await api.timeLogs.delete(log.id);
      if (res.success) {
        setLogs(current => current.filter(item => item.id !== log.id));
        showStatus('Time entry deleted.', 'success');
      } else if (isUnknownMutationOutcome(res)) {
        const refreshed = await load(false);
        showStatus((res.error || 'Time entry deletion result could not be confirmed.') + (refreshed
          ? ' The canonical time log list was refreshed. Inspect it before trying again.'
          : ' The time log list could not be confirmed. Do not retry until the server state has been checked.'), 'info', !refreshed);
      } else {
        showStatus(res.error || 'Time entry could not be deleted.');
      }
    } catch (error) {
      const refreshed = await load(false);
      showStatus((error instanceof Error ? error.message : 'Time entry deletion result could not be confirmed.') + (refreshed
        ? ' The canonical time log list was refreshed. Inspect it before trying again.'
        : ' The time log list could not be confirmed. Do not retry until the server state has been checked.'), 'info', !refreshed);
    } finally {
      setDeleteTarget(null);
    }
  };

  const confirmedTimeEmpty = !loading && timeSourceAvailable===true && logs.length===0;
  return (
    <AdminPageShell featureSlug="time-tracking-module" className="ams-v2-team-workspace">
      <AdminModuleHeader slug="time-tracking-header"
        className="mb-0"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Team & Resources','Team & Capacity',timeView==='time-logs'?'Time Logs':timeView==='billable-time'?'Billable / Non-billable':'Time by Project']}/>}
        title={timeView==='time-logs'?'Time Logs':timeView==='billable-time'?'Billable / Non-billable':'Time by Project'}
        description={timeView === 'time-logs'
          ? 'Review recorded task time and authorized corrections.'
          : timeView === 'billable-time'
            ? 'Review recorded billable, non-billable, and unclassified time in the selected reporting period.'
            : 'Compare recorded delivery time by project and inspect the underlying canonical time entries.'}
        actions={
          <>
            {canAccessAmsRoute(getAmsRole(getAdminSession()?.user),'/admin/team','?view=capacity-allocation')&&<DashboardControl to="/admin/team?view=capacity-allocation" variant="action" showArrow={false}>Back to Team & Capacity</DashboardControl>}
            {canOpenTaskWork&&<DashboardControl to="/admin/tasks?taskscope=my" variant="action">Open Tasks & Execution</DashboardControl>}

          </>
        }
      />






      <AdminSectionTabs
        ariaLabel="Recorded time reports"
        activeKey={timeView}
        className="ams-operational-tabs w-full"
        items={[
          { key: 'time-logs', label: 'Time Logs', to: '/admin/time-logs?timeView=time-logs' },
          { key: 'my-timesheet', label: 'My Timesheet', to: '/admin/time-logs?preview=my-timesheet' },
          { key: 'timesheet-control', label: 'Timesheet Control', to: '/admin/time-logs?preview=timesheet-control' },
          { key: 'billable-time', label: 'Billable / Non-billable', to: '/admin/time-logs?timeView=billable-time' },
          { key: 'time-by-project', label: 'Time by Project', to: '/admin/time-logs?timeView=time-by-project' },
        ]}
      />



        <Drawer
          slug="time-entry-drawer"
          open={formOpen}
          onClose={closeTimeEditor}
          closeOnEscape={!saving}
          size="2xl"
          title="New time entry"
          description="Record project time, billable hours, and activity notes."
          footer={(
            <>
              <Button type="button" variant="secondary" onClick={closeTimeEditor} disabled={saving}>Cancel</Button>
              <Button type="submit" form="time-entry-form" variant="primary" loading={saving} disabled={saving||projectSourceAvailable!==true}>Add entry</Button>
            </>
          )}
        >
          {canManage && (
            <form id="time-entry-form" data-ams-feature-slug="time-tracking-create-form" data-ams-slug="time-tracking-create-form" onSubmit={submit} className="ams-billing-editor ams-finance-spend-editor ams-drawer-sections" onChange={()=>setFormDirty(true)}>
              {status&&statusTone==='error'&&<AdminModuleNotice tone="danger">{status}</AdminModuleNotice>}
              {projectSourceAvailable!==true&&<AdminModuleNotice tone="warning">Project source unavailable. Close this form and retry the source before recording time.</AdminModuleNotice>}
              <section data-ams-drawer-layout="sections" aria-labelledby="time-entry-project" className="ams-drawer-form-section">
                <div><h3 id="time-entry-project" className="text-sm font-semibold text-fg">Project and activity</h3><p className="mt-1 text-xs text-muted">Choose a project and optionally link its task.</p></div>
                <div className="ams-drawer-field-grid">
                  <label className="ams-accounting-field">
                    <span className="text-xs font-medium text-muted">Project</span>
                    <CustomSelect stable withinDrawer aria-label="Project" disabled={projectSourceAvailable!==true} className="w-full" triggerClassName="w-full h-10 min-h-10" value={projectId} onChange={handleProjectChange} options={[{ value: "", label: "Select project" }, ...projects.map(project => ({ value: project.id, label: project.name }))]} />
                  </label>
                  <label className="ams-accounting-field">
                    <span className="text-xs font-medium text-muted">Linked task</span>
                    <CustomSelect stable withinDrawer value={taskId} onChange={handleTaskChange} options={[{ value: "", label: "No linked task" }, ...selectedProjectTasks.map(task => ({ value: task.id, label: task.title }))]} disabled={projectSourceAvailable!==true||!projectId || selectedProjectTasks.length === 0} aria-label="Linked task" className="w-full" triggerClassName="w-full h-10" slug="time-entry-task-select" />
                  </label>
                  <label className="ams-accounting-field ams-accounting-field-full">
                    <span className="text-xs font-medium text-muted">Task / activity</span>
                    <input value={taskTitle} onChange={event => { setTaskTitle(event.target.value); if (selectedProjectTasks.find(task => task.id === taskId)?.title !== event.target.value) setTaskId(''); }} placeholder="Describe the work" className="ams-control w-full" />
                  </label>
                </div>
              </section>
              <section data-ams-drawer-layout="sections" aria-labelledby="time-entry-duration" className="ams-drawer-form-section border-t border-line">
                <div><h3 id="time-entry-duration" className="text-sm font-semibold text-fg">Recorded time</h3><p className="mt-1 text-xs text-muted">Enter actual duration and date, not a capacity estimate.</p></div>
                <div className="ams-drawer-field-grid">
                  <label className="ams-accounting-field">
                    <span className="text-xs font-medium text-muted">Duration (minutes)</span>
                    <input type="number" min={1} max={1440} value={durationMinutes} onChange={event => setDurationMinutes(Number(event.target.value))} className="ams-control w-full" />
                  </label>
                  <label className="ams-accounting-field">
                    <span className="text-xs font-medium text-muted">Date</span>
                    <CustomDatePicker stableDrawer aria-label="Entry date" type="date" value={date} onChange={value=>{setFormDirty(true);setDate(value);}} className="w-full" triggerClassName="w-full h-10 min-h-10"/>
                  </label>
                </div>

                <label className="flex min-h-10 items-center gap-2 rounded-control border border-line bg-panel px-3 text-xs text-fg">
                  <input type="checkbox" checked={billable} onChange={event => setBillable(event.target.checked)} className="accent-accent" />
                  Billable time
                </label>
              </section>
              <section data-ams-drawer-layout="sections" aria-labelledby="time-entry-notes" className="ams-drawer-form-section border-t border-line">
                <div><h3 id="time-entry-notes" className="text-sm font-semibold text-fg">Notes</h3><p className="mt-1 text-xs text-muted">Optional context about the recorded work.</p></div>
                <textarea value={notes} onChange={event=>setNotes(event.target.value)} rows={3} aria-label="Notes" placeholder="Optional context" className="ams-control w-full min-h-[88px] resize-y"/>
              </section>
            </form>
          )}
        </Drawer>

      <div className="ams-team-body">
        {status && (
          <div role={statusTone === 'error' ? 'alert' : 'status'} aria-live={statusTone === 'error' ? 'assertive' : 'polite'} className={'flex flex-col gap-2 rounded-card border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ' + (statusTone === 'error' ? 'border-danger/30 bg-danger/10 text-danger' : statusTone === 'success' ? 'border-success/25 bg-success/10 text-success' : 'border-line bg-panel text-fg')}>
            <span className="min-w-0">{status}</span>
            {statusTone === 'error' && canRetryLoad && <Button type="button" variant="secondary" icon={<RefreshCw size={13} />} loading={loading} onClick={() => void load()} className="shrink-0 self-start sm:self-auto">Retry loading</Button>}
          </div>
        )}


      {!confirmedTimeEmpty && <AdminFilterToolbar slug="time-tracking-filters" compactFields ariaLabel="Time entry scope" searchLabel="Search time entries" searchPlaceholder="Search team member, project, task or notes…" searchValue={registerSearch} onSearchChange={setRegisterSearch}
        activeFilterCount={Number(personFilter!=='all')+Number(projectFilter!=='all')+Number(timeView==='billable-time' && billingFilter!=='all')+Number(reportPeriodEnabled)}
        onReset={()=>{clearEntryPeriod();setRegisterSearch('');setPersonFilter('all');setProjectFilter('all');setBillingFilter('all');setPage(1);}} actions={<AdminComponentPeriodControl scopeLabel="Entry dates" matchDesktopWidth />}>
        <AdminFilterField label="Team member"><CustomSelect stable value={personFilter} onChange={setPersonFilter} options={[{ value: 'all', label: 'All team members' }, ...personOptions]} aria-label="Filter time entries by team member" slug="time-tracking-person-filter" className="w-full" triggerClassName="w-full justify-between" /></AdminFilterField>
        <AdminFilterField label="Project"><CustomSelect stable value={projectFilter} onChange={setProjectFilter} options={[{ value: 'all', label: 'All projects' }, ...projectTimeSummary.map((item) => ({ value: item.key, label: item.projectName }))]} aria-label="Filter time entries by project" slug="time-tracking-project-filter" className="w-full" triggerClassName="w-full justify-between" /></AdminFilterField>
        {timeView==='billable-time' && <AdminFilterField label="Billing classification"><CustomSelect stable
                value={billingFilter}
                onChange={(value) => setBillingFilter(value as BillingFilter)}
                options={[
                  { value: 'all', label: 'All billing types' },
                  { value: 'billable', label: 'Billable only' },
                  { value: 'non-billable', label: 'Non-billable only' },
                  { value: 'unclassified', label: 'Unclassified only' },
                ]}
                aria-label="Filter entries by billing classification"
                slug="time-tracking-billing-filter"
                className="w-full"
                triggerClassName="w-full justify-between"
              /></AdminFilterField>}
      </AdminFilterToolbar>}
              <div className={confirmedTimeEmpty ? "ams-v2-team-start-lanes ams-v2-time-empty-lanes" : "min-w-0"}><section data-ams-feature-slug="time-tracking-ledger" data-ams-slug="time-tracking-ledger" className="ams-operational-panel rounded-card border border-line bg-panel overflow-hidden">
          <div className="ams-admin-panel-header border-b border-line flex flex-col sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">{timeView === 'time-logs' ? 'Time log register' : timeView === 'billable-time' ? 'Time entries by billing type' : projectFilter === 'all' ? 'Project time entries' : 'Selected project entries'}</h2>
              <p className="text-xs text-muted mt-1">{loading ? 'Loading…' : timeSourceAvailable!==true?'Source unavailable · previously loaded records may be stale':confirmedTimeEmpty ? '0 recorded time entries' : `${filteredLogs.length} entries match the current scope`}</p>
            </div>
          </div>

          <p className="px-4 pb-3 text-xs text-muted">{confirmedTimeEmpty ? "Time totals will reflect recorded dates and selected member or project scope." : "Reporting totals use recorded dates, member and project scope; text search narrows the register only."}</p>
          {loading ? (
            <div className="space-y-0" role="status" aria-label="Loading time entries">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="grid grid-cols-[110px_minmax(220px,1fr)_120px_100px_110px_72px] items-center gap-4 border-b border-line px-4 py-3 last:border-b-0">
                  <Skeleton className="h-3 w-20" />
                  <div className="space-y-2">
                    <Skeleton className="h-3 w-32 max-w-full" />
                    <Skeleton className="h-3 w-24 max-w-full" />
                  </div>
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-5 w-20 rounded-badge" />
                  <Skeleton className="h-8 w-8 rounded-control" />
                </div>
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <DashboardEmptyState inset eyebrow="Time log register" icon={<Timer size={17}/>}
              title={timeSourceAvailable!==true ? 'Time entry source needs review' : timeView==='time-logs' && logs.length===0 ? 'No time entries yet' : confirmedTimeEmpty ? 'No time entries yet' : timeView==='billable-time' && billingFilter!=='all' ? 'No entries match this billing filter in the selected period' : projectFilter!=='all' ? 'No entries match the selected project in this period' : 'No matching time entries'}
              description={timeSourceAvailable!==true ? 'Retry the source before confirming an empty log.' : logs.length===0 ? 'Record delivery time from Tasks & Execution when submitting work for review or completion.' : 'Adjust the search, scope or reporting period to inspect time entries.'}
              action={timeSourceAvailable!==true ? <Button variant="secondary" onClick={()=>void load()}>Retry</Button> : registerSearch || personFilter!=='all' || projectFilter!=='all' || billingFilter!=='all' ? <Button variant="secondary" onClick={()=>{setRegisterSearch('');setPersonFilter('all');setProjectFilter('all');setBillingFilter('all');setPage(1);}}>Reset filters</Button> : confirmedTimeEmpty && canOpenTaskWork ? <DashboardControl to="/admin/tasks?taskscope=my" variant="action">Open Tasks & Execution</DashboardControl> : undefined}/>

          ) : (
            <>
              <div className="grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="time-log-mobile-cards" role="list" aria-label="Time entry cards">
                {pagedLogs.map(log => (
                  <article key={log.id} role="listitem" data-ams-slug={'time-log-card-' + log.id} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] tabular-nums text-muted">{log.date}</p>
                        <h3 className="mt-1 break-words text-sm font-semibold text-fg">{log.projectName || 'General'}</h3>
                        <p className="mt-1 break-words text-xs leading-5 text-muted">{log.taskTitle || 'General activity'}</p>
                      </div>
                      <span className="shrink-0 rounded-badge border border-line bg-panel px-2 py-1 text-[10px] font-semibold tabular-nums text-fg">{formatMinutes(Number(log.durationMinutes || 0))}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-3">
                      <div className="min-w-0">
                        <p className="text-[10px] text-muted">Team member</p>
                        <div className="mt-1">{log.user ? <ProfileIdentity profile={{ name: log.user, contextLabel: 'Time entry', id: log.userId }} showRole={false} size="sm" /> : <span className="text-xs text-muted">—</span>}</div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-muted">Billing type</p>
                        <span className="mt-1 inline-flex rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-fg">{getTimeLogBillingLabel(log.billable)}</span>
                      </div>
                    </div>
                    {(canDeleteAll || log.userId === getAdminSession()?.user?.id) && (
                      <div className="mt-3 flex justify-end">
                        <button type="button" onClick={() => void remove(log)} aria-label={'Delete time entry for ' + (log.user || 'team member') + ' on ' + log.date} className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-danger/20 bg-danger/5 px-3 text-[11px] font-medium text-danger hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                          <Trash2 size={13} />Delete entry
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
              <div className="hidden min-[1280px]:block overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable time log register">
              <table className="ams-table w-full min-w-[760px] text-left">
                <thead className="bg-bg text-xs normal-case tracking-normal text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Project / Task</th>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Duration</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pagedLogs.map(log => (
                    <tr key={log.id} className="hover:bg-panel-hover">
                      <td className="px-4 py-3 text-xs text-fg whitespace-nowrap">{log.date}</td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-fg">{log.projectName || 'General'}</div>
                        <div className="text-[11px] text-muted mt-0.5">{log.taskTitle || 'General activity'}</div>
                      </td>
                      <td className="px-4 py-3">{log.user ? <ProfileIdentity profile={{ name: log.user, contextLabel: 'Time entry', id: log.userId }} showRole={false} /> : <span className="text-xs text-muted">—</span>}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-fg">{formatMinutes(Number(log.durationMinutes || 0))}</td>
                      <td className="px-4 py-3"><span className="inline-flex px-2 py-1 rounded-badge border border-line text-[10px] text-fg">{getTimeLogBillingLabel(log.billable)}</span></td>
                      <td className="px-4 py-3 text-right">
                        {(canDeleteAll || log.userId === getAdminSession()?.user?.id) && (
                          <button onClick={() => void remove(log)} className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-control text-muted hover:text-danger hover:bg-accent/10" title="Delete time entry">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              <AdminTablePagination total={filteredLogs.length} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="time entries" slug="time-tracking-pagination" />
            </>
          )}
        </section>
        {confirmedTimeEmpty && <AdminPanel title={timeView==='billable-time' ? 'Billing classification' : timeView==='time-by-project' ? 'Project time' : 'Recorded time'} description="Saved entries in the current scope, not scheduled capacity." className="ams-operational-panel ams-overview-panel" headerDivider={false} bodyClassName="ams-v2-team-totals">
          {timeView==='billable-time' ? <><div><span>Billable</span><strong>{formatMinutes(billableMinutes)}</strong></div><div><span>Non-billable</span><strong>{formatMinutes(nonBillableMinutes)}</strong></div><div><span>Unclassified</span><strong>{formatMinutes(unclassifiedMinutes)}</strong></div></> : <><div><span>Tracked time</span><strong>{formatMinutes(totalMinutes)}</strong></div><div><span>Billable time</span><strong>{formatMinutes(billableMinutes)}</strong></div><div><span>Entries</span><strong>{scopedLogs.length}</strong></div></>}
          <p>{timeView==='time-by-project' ? 'Project totals appear only after saved project time is recorded.' : 'Record real delivery time. No hours are estimated.'}</p>
        </AdminPanel>}</div>

      {timeView === 'billable-time' && !confirmedTimeEmpty && (
        <section className="ams-team-summary rounded-card border border-line bg-panel" data-ams-feature-slug="time-billing-classification-summary" aria-label="Billing classification summary">
          <div>
            <h2 className="text-sm font-semibold text-fg">Billing classification</h2>
            <p className="mt-1 text-xs leading-5 text-muted">Totals use the selected reporting period, team member, and project scope. Entries without a recorded billing flag remain unclassified.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { key: 'billable', label: 'Billable', entries: billableLogs.length, minutes: billableMinutes },
              { key: 'non-billable', label: 'Non-billable', entries: nonBillableLogs.length, minutes: nonBillableMinutes },
              { key: 'unclassified', label: 'Unclassified', entries: unclassifiedLogs.length, minutes: unclassifiedMinutes },
            ].map((item) => (
              <div key={item.key} className="min-w-0 rounded-control border border-line bg-bg p-3">
                <div className="text-[11px] font-medium text-muted">{item.label}</div>
                <div className="mt-1.5 text-lg font-semibold tabular-nums text-fg">{timeSourceAvailable!==true ? '—' : formatMinutes(item.minutes)}</div>
                <div className="mt-1 text-[11px] text-muted">{timeSourceAvailable!==true?'—':item.entries} entries</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {timeView === 'time-by-project' && !confirmedTimeEmpty && (
        <section className="ams-team-summary rounded-card border border-line bg-panel" data-ams-feature-slug="time-by-project-summary" aria-label="Recorded time by project">
          <div>
            <h2 className="text-sm font-semibold text-fg">Recorded time by project</h2>
            <p className="mt-1 text-xs leading-5 text-muted">Grouping uses canonical entries in the selected reporting period and team-member scope. Select a project card to update the register scope above.</p>
          </div>
          {timeSourceAvailable!==true||projectTimeSummary.length === 0 ? (
            <DashboardEmptyState eyebrow="Project time" icon={<Timer size={17}/>} title={timeSourceAvailable!==true ? 'Project time unavailable' : 'No recorded project time'} description={timeSourceAvailable!==true ? 'Source needs review before confirming project time.' : 'No time entries exist in the selected reporting period and team-member scope.'} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {projectTimeSummary.map((item) => {
                const selected = projectFilter === item.key;
                return (
                  <button key={item.key} type="button" aria-pressed={selected}
                    onClick={() => setProjectFilter((current) => current === item.key ? 'all' : item.key)}
                    className={'min-w-0 rounded-control border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' + (selected ? 'border-accent/40 bg-accent/5' : 'border-line bg-bg hover:border-accent/25')}>
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-xs font-semibold text-fg">{item.projectName}</span>
                      <span className="shrink-0 rounded-badge border border-line bg-panel px-2 py-0.5 text-[10px] tabular-nums text-muted">{item.entryCount} entries</span>
                    </div>
                    <div className="mt-3 text-lg font-semibold tabular-nums text-fg">{formatMinutes(item.totalMinutes)}</div>
                    <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2 text-[10px]">
                      <div><span className="block text-muted">Billable</span><span className="mt-1 block font-medium tabular-nums text-fg">{formatMinutes(item.billableMinutes)}</span></div>
                      <div><span className="block text-muted">Non-billable</span><span className="mt-1 block font-medium tabular-nums text-fg">{formatMinutes(item.nonBillableMinutes)}</span></div>
                    </div>
                    {item.unclassifiedMinutes > 0 && <p className="mt-2 text-[10px] leading-4 text-muted">Unclassified billing flag: {formatMinutes(item.unclassifiedMinutes)}</p>}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {timeView === 'time-logs' && !confirmedTimeEmpty && (
        <AdminMetricStrip className="gap-4" slug="time-tracking-kpis"
        metrics={[
          {
            id: 'tracked-time',
            label: 'Tracked time',
            sparkline:recentKpiSeries<TimeLog>(timeSourceAvailable===true?scopedLogs:null,l=>l.date,l=>Number(l.durationMinutes||0)),sparklineLabel:'30d · scoped minutes',
            value: formatMinutes(totalMinutes),
            icon: <Timer size={15} />,
            toneClassName: 'text-info'
          },
          {
            id: 'billable-time',
            label: 'Billable time',
            sparkline:recentKpiSeries<TimeLog>(timeSourceAvailable===true?billableLogs:null,l=>l.date,l=>Number(l.durationMinutes||0)),sparklineLabel:'30d · billable minutes',
            value: formatMinutes(billableMinutes),
            icon: <ReceiptText size={15} />,
            toneClassName: 'text-success'
          },
          {
            id: 'entries',
            label: 'Entries',
            sparkline:recentKpiSeries<TimeLog>(timeSourceAvailable===true?scopedLogs:null,l=>l.date),sparklineLabel:'30d · scoped entries',
            value: String(scopedLogs.length),
            icon: <CalendarDays size={15} />,
            toneClassName: 'text-muted'
          }
        ].map(metric=>loading && logs.length===0 ? {...metric,value:'—',context:'Loading time entries'} : timeSourceAvailable!==true ? {...metric,value:'—',context:'Source needs review'} : metric)}
      />



      )}

      </div>

      <ConfirmDialog open={discardTimeDraft} onClose={()=>setDiscardTimeDraft(false)} title="Discard unsaved time entry?" description="The unsaved changes in this entry will be discarded." confirmLabel="Discard" onConfirm={()=>{setDiscardTimeDraft(false);setFormDirty(false);setFormOpen(false);setProjectId('');setProjectName('');setTaskId('');setTaskTitle('');setDurationMinutes(60);setDate(new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10));setBillable(true);setNotes('');}}/>
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete time entry"
        description={deleteTarget ? `${deleteTarget.projectName || 'General'} · ${deleteTarget.taskTitle || 'General activity'} · ${formatMinutes(Number(deleteTarget.durationMinutes || 0))}. This entry will be removed from the time log.` : 'This entry will be removed from the time log.'}
        confirmLabel="Delete"
        onConfirm={() => { if (deleteTarget) void confirmRemove(deleteTarget); }}
      />
    </AdminPageShell>
  );
};
