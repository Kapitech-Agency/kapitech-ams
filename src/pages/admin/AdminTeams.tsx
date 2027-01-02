import {useLiveRefresh} from '../../lib/liveWorkspace';
import {AllocationDirectiveWorkspace} from '../../components/admin/team/AllocationDirectiveWorkspace';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import React, { useEffect, useMemo, useState } from 'react';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  ExternalLink,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Table,
  Timer,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  UsersRound,
  WalletCards,
  X
} from 'lucide-react';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { DashboardControl, DashboardFilterGroup } from '../../components/admin/DashboardControls';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { AdminMetricStrip, AdminModuleHeader, AdminModuleNotice, AdminWorkspaceBreadcrumb, AdminPanel, AdminPageShell, AdminSectionTabs, AdminTablePagination } from '../../components/admin/AdminModulePrimitives';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import UserAvatar from '../../components/admin/UserAvatar';
import { CustomSelect } from '../../components/ui/CustomSelect';
import CustomDatePicker from '../../components/ui/CustomDatePicker';
import { Skeleton } from '../../components/ui/Skeleton';
import { Drawer } from '../../components/ui/Drawer';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Button from '../../components/ui/Button';
import { api,apiRequest } from '../../lib/apiClient';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';
import { AgencyVendor, VendorStatus, VendorType } from '../../lib/vendorStore';
import { formatNativeAmount } from '../../lib/currency';

type TeamView = 'team-directory' | 'roles-departments' | 'vendor-directory' | 'capacity-allocation' | 'skill-matrix' | 'time-logs';
type TeamDataSource = 'members' | 'vendors' | 'projects' | 'timeLogs';
type TeamSourceAvailability = Record<TeamDataSource, boolean | null>;

const TEAM_VIEW_DATA_SOURCES: Record<TeamView, TeamDataSource[]> = {
  'team-directory': ['members', 'projects', 'timeLogs'],
  'roles-departments': ['members'],
  'vendor-directory': ['vendors', 'projects'],
  'capacity-allocation': ['members', 'projects', 'timeLogs'],
  'skill-matrix': ['members', 'vendors'],
  'time-logs': ['timeLogs', 'projects'],
};

type TeamMember = {
  id: string;
  name: string;
  username: string;
  role: string;
  division: string;
  status?: string;
  slug: string;
};

type VendorRecord = AgencyVendor & {
  slug: string;
};

type SkillRecord = {
  skill: string;
  slug: string;
  vendors: number;
  vetted: number;
  active: number;
};

type ProjectTaskRecord = {
  id?: string;
  title?: string;
  status?: string;
  assignedTo?: string;
  assignee?: string;
  dueDate?: string;
};

type ResourceAllocationPlan = {
  memberId: string;
  memberName: string;
  allocationPercent: number;
  startDate: string;
  endDate: string;
};

type AllocationPlanDraft = {
  allocationPercent: string;
  startDate: string;
  endDate: string;
};

type ProjectRecord = {
  id: string;
  name: string;
  status?: string;
  slug: string;
  teamLead?: string;
  teamMembers?: string[];
  tasks?: ProjectTaskRecord[];
  techStack?: string[];
  startDate?: string;
  targetEndDate?: string;
  clientName?: string;
  clientCompany?: string;
  resourceAllocations?: ResourceAllocationPlan[];
  updatedAt?:string;
};

type TimeLog = {
  id: string;
  projectId?: string;
  projectName?: string;
  taskTitle?: string;
  user?: string;
  userId?: string;
  durationMinutes: number;
  billable?: boolean;
  date: string;
  notes?: string;
  slug: string;
};



const vendorTypeLabel: Record<VendorType, string> = {
  freelancer: 'Freelancer',
  contractor: 'Contractor',
  agency_partner: 'Agency Partner',
  saas_vendor: 'SaaS Vendor'
};

const vendorStatusLabel: Record<VendorStatus, string> = {
  active: 'Active',
  under_review: 'Review',
  inactive: 'Inactive',
  blacklisted: 'Blacklisted'
};

const vendorStatusTone: Record<VendorStatus, string> = {
  active: 'bg-success/10 text-success border-success/20',
  under_review: 'bg-warning/10 text-warning border-warning/20',
  inactive: 'bg-bg text-muted border-line',
  blacklisted: 'bg-danger/10 text-danger border-danger/20'
};

const slugify = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

const memberSlug = (member: Pick<TeamMember, 'id' | 'name'>) =>
  'team-' + slugify(member.name || member.id) + '-' + slugify(member.id);

const vendorSlug = (vendor: Pick<AgencyVendor, 'id' | 'name' | 'companyName'>) =>
  'vendor-' + slugify(vendor.name || vendor.companyName || vendor.id) + '-' + slugify(vendor.id);

const projectSlug = (project: Pick<ProjectRecord, 'id' | 'name'>) =>
  'project-' + slugify(project.name || project.id) + '-' + slugify(project.id);

const timeLogSlug = (log: Pick<TimeLog, 'id' | 'taskTitle' | 'projectName'>) =>
  'time-' + slugify(log.taskTitle || log.projectName || log.id) + '-' + slugify(log.id);

const skillSlug = (skill: string) => 'skill-' + slugify(skill);

const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
};

const startOfWeek = (value: Date) => {
  const date = new Date(value);
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return date;
};

const formatDate = (value: string) => {
  if (!value) return 'Not set';
  const parsed = new Date(value + 'T00:00:00');
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
};

const weekRangeLabel = (start: Date, endExclusive: Date) => {
  const endInclusive = new Date(endExclusive);
  endInclusive.setDate(endInclusive.getDate() - 1);
  return formatDate(dateKey(start)) + ' – ' + formatDate(dateKey(endInclusive));
};

const formatHours = (minutes: number) => {
  const safe = Math.max(0, Number(minutes) || 0);
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return hours ? hours + 'h ' + mins + 'm' : mins + 'm';
};

const downloadCsv = (filename: string, rows: Array<Array<string | number | undefined>>) => {
  const csv = rows
    .map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(','))
    .join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const roleFocus = (member: TeamMember) => {
  const role = (member.role || '').toLowerCase();
  const division = (member.division || '').toLowerCase();
  if (/frontend|web|react|ui/.test(role)) return 'Frontend & UI Engineering';
  if (/backend|software|developer|engineer/.test(role)) return 'Engineering & API';
  if (/project manager|delivery|producer/.test(role)) return 'Project Delivery & Planning';
  if (/finance|financial|accounting/.test(role) || division.includes('finance')) return 'Finance & Controls';
  if (/marketing|account|sales|growth|communication/.test(role)) return 'Client Growth & Communication';
  if (/design|creative|ux/.test(role)) return 'Design & Creative';
  if (/it|system|devops|security/.test(role)) return 'Infrastructure & Security';
  if (/operations|hr|people/.test(role) || division.includes('operations')) return 'Operations';
  return member.division || member.role || 'General Operations';
};

const emptyVendorForm = {
  name: '',
  companyName: '',
  email: '',
  phone: '',
  type: 'freelancer' as VendorType,
  primaryCategory: 'Frontend Dev' as AgencyVendor['primaryCategory'],
  skills: '',
  hourlyRate: 450000,
  rating: 5,
  location: 'Jakarta, Indonesia',
  status: 'active' as VendorStatus,
  isVetted: true,
  notes: ''
};

export const AdminTeams: React.FC = () => {
  const { matchesDate, enabled: timePeriodEnabled, clearFilter: clearTimePeriod } = useReportingPeriod();
  const location = useLocation();
  const requestedView = new URLSearchParams(location.search).get('view');
  const currentView: TeamView = location.pathname === '/admin/vendors'
    ? requestedView === 'skill-matrix' ? 'skill-matrix' : 'vendor-directory'
    : location.pathname === '/admin/time-logs'
      ? 'time-logs'
      : requestedView === 'capacity-allocation' ? 'capacity-allocation'
        : requestedView === 'roles-departments' ? 'roles-departments' : 'team-directory';
  const navigationRole = getAmsRole(getAdminSession()?.user);
  const canViewSkillMatrix = canAccessAmsRoute(navigationRole, '/admin/vendors', '?view=skill-matrix');

  const canManageVendors = hasAdminPermission('canManageVendors');
  const canManageProjects = hasAdminPermission('canManageProjects');
  const canManageTimeLogs = hasAdminPermission('canManageProjects') || hasAdminPermission('canManageKanbanTasks');
  const canDeleteAllTimeLogs = hasAdminPermission('canManageProjects');
  const canManageAdminAccounts = hasAdminPermission('canManageAdminAccounts');
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [logs, setLogs] = useState<TimeLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const [sourceAvailability, setSourceAvailability] = useState<TeamSourceAvailability>({
    members: null,
    vendors: null,
    projects: null,
    timeLogs: null,
  });
  const currentViewDataUnavailable = TEAM_VIEW_DATA_SOURCES[currentView]
    .filter(source=>navigationRole!=='People'||source==='members')
    .some((source) => sourceAvailability[source] !== true);

  // Skill Matrix combines two independent sources; failure of one should not hide the other.
  const skillMatrixMembersUnavailable = sourceAvailability.members !== true && members.length === 0;
  const skillMatrixMembersAvailable = !skillMatrixMembersUnavailable;

  const [teamSearch, setTeamSearch] = useState('');
  const [roleSearch,setRoleSearch]=useState('');
  const [capacitySurface,setCapacitySurface]=useState<'plans'|'history'>('plans');
  const [historySearch,setHistorySearch]=useState('');
  const [skillSurface,setSkillSurface]=useState<'internal'|'vendors'>('internal');
  const [skillSearch,setSkillSearch]=useState('');
  const [assignmentSearch,setAssignmentSearch]=useState('');
  const [teamDepartment, setTeamDepartment] = useState('all');
  const [teamPod, setTeamPod] = useState('all');
  const [teamStatus, setTeamStatus] = useState('all');
  const [teamDisplay, setTeamDisplay] = useState<'table' | 'grid'>('table');
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 1279px)').matches
  );
  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1279px)');
    const syncViewport = () => setIsCompactViewport(mediaQuery.matches);
    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);
    return () => mediaQuery.removeEventListener('change', syncViewport);
  }, []);
  const [teamPage, setTeamPage] = useState(1);
  const [teamPageSize, setTeamPageSize] = useState(10);
  const [memberDetail, setMemberDetail] = useState<TeamMember | null>(null);
  const [allocationTarget, setAllocationTarget] = useState<TeamMember | null>(null);
  const [allocationSavingProjectId, setAllocationSavingProjectId] = useState('');
  const [allocationPlanDrafts, setAllocationPlanDrafts] = useState<Record<string, AllocationPlanDraft>>({});

  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorCategory, setVendorCategory] = useState('all');
  const [vendorTier, setVendorTier] = useState('all');
  const [vendorAgreementStatus, setVendorAgreementStatus] = useState('active-verified');
  const [vendorPage, setVendorPage] = useState(1);
  const [vendorPageSize, setVendorPageSize] = useState(10);

  const [timeSearch, setTimeSearch] = useState('');
  const [timeProject, setTimeProject] = useState('all');
  const [timeBillable, setTimeBillable] = useState('all');
  const [capacityPage, setCapacityPage] = useState(1);
  const [capacityPageSize, setCapacityPageSize] = useState(10);
  const [allocationSearch, setAllocationSearch] = useState('');
  const [allocationProject, setAllocationProject] = useState('all');
  const [allocationMember, setAllocationMember] = useState('all');
  const [allocationPage, setAllocationPage] = useState(1);
  const [allocationPageSize, setAllocationPageSize] = useState(10);
  const [skillPage, setSkillPage] = useState(1);
  const [skillPageSize, setSkillPageSize] = useState(10);
  const [roleMatrixPage, setRoleMatrixPage] = useState(1);
  const [roleMatrixPageSize, setRoleMatrixPageSize] = useState(10);
  const [timePage, setTimePage] = useState(1);
  const [timePageSize, setTimePageSize] = useState(10);

  const [vendorFormOpen, setVendorFormOpen] = useState(false);
  const [vendorDetail, setVendorDetail] = useState<VendorRecord | null>(null);
  const [vendorDeleteTarget, setVendorDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [vendorDeleteLoading, setVendorDeleteLoading] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorRecord | null>(null);
  const [vendorForm, setVendorForm] = useState(emptyVendorForm);
  const [savingVendor, setSavingVendor] = useState(false);

  const [timeFormOpen, setTimeFormOpen] = useState(false);
  const [savingTime, setSavingTime] = useState(false);
  const [timeProjectId, setTimeProjectId] = useState('');
  const [timeTask, setTimeTask] = useState('');
  const [timeMinutes, setTimeMinutes] = useState(60);
  const [timeDate, setTimeDate] = useState(dateKey(new Date()));
  const [timeIsBillable, setTimeIsBillable] = useState(true);
  const [timeNotes, setTimeNotes] = useState('');
  const [timeDeleteTarget, setTimeDeleteTarget] = useState<TimeLog | null>(null);
  const [timeDeleteLoading, setTimeDeleteLoading] = useState(false);

  const loadData = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setNotice(null);

    try {
      const [memberRes, vendorRes, projectRes, timeRes] = await Promise.all([
        api.auth.getTaskAssignees(),
        navigationRole==='People'?Promise.resolve({success:false,data:undefined,error:undefined}):api.vendors.getAll(),
        navigationRole==='People'?Promise.resolve({success:false,data:undefined,error:undefined}):api.projects.getAll(),
        navigationRole==='People'?Promise.resolve({success:false,data:undefined,error:undefined}):api.timeLogs.getAll()
      ]);

      let nextMembers: TeamMember[] = [];
      let nextVendors: VendorRecord[] = [];
      let nextProjects: ProjectRecord[] = [];
      let nextLogs: TimeLog[] = [];
      const availableSources: TeamSourceAvailability = {
        members: memberRes.success && Array.isArray(memberRes.data?.assignees),
        vendors: vendorRes.success && Array.isArray(vendorRes.data?.vendors),
        projects: projectRes.success && Array.isArray(projectRes.data?.projects),
        timeLogs: timeRes.success && Array.isArray(timeRes.data?.timeLogs),
      };
      setSourceAvailability(availableSources);

    if (memberRes.success && Array.isArray(memberRes.data?.assignees)) {
      nextMembers = (memberRes.data!.assignees as Omit<TeamMember, 'slug'>[]).map((member) => ({
        ...member,
        slug: memberSlug(member),
      }));
    }

    if (vendorRes.success && Array.isArray(vendorRes.data?.vendors)) {
      nextVendors = (vendorRes.data!.vendors as AgencyVendor[]).map((vendor) => ({
        ...vendor,
        slug: vendorSlug(vendor),
      }));
    }

    if (projectRes.success && Array.isArray(projectRes.data?.projects)) {
      nextProjects = (projectRes.data!.projects as Omit<ProjectRecord, 'slug'>[]).map((project) => ({
        ...project,
        slug: projectSlug(project),
        teamLead: String(project.teamLead || ''),
        teamMembers: Array.isArray(project.teamMembers) ? project.teamMembers.map(String) : [],
        tasks: Array.isArray(project.tasks) ? project.tasks as ProjectTaskRecord[] : [],
        techStack: Array.isArray(project.techStack) ? project.techStack.map(String) : [],
      }));
    }

    if (timeRes.success && Array.isArray(timeRes.data?.timeLogs)) {
      nextLogs = (timeRes.data!.timeLogs as Omit<TimeLog, 'slug'>[]).map((log) => ({
        ...log,
        slug: timeLogSlug(log),
      }));
    }

      const currentViewResults = currentView === 'vendor-directory'
        ? [
            { label: 'Vendor directory', available: availableSources.vendors, error: vendorRes.error },
            { label: 'Project assignments', available: availableSources.projects, error: projectRes.error },
          ]
        : currentView === 'skill-matrix'
          ? [
              { label: 'Team directory', available: availableSources.members, error: memberRes.error },
              { label: 'Vendor skill coverage', available: availableSources.vendors, error: vendorRes.error },
            ]
          : currentView === 'time-logs'
            ? [
                { label: 'Time logs', available: availableSources.timeLogs, error: timeRes.error },
                { label: 'Project references', available: availableSources.projects, error: projectRes.error },
              ]
            : currentView === 'capacity-allocation'
              ? [
                  { label: 'Team directory', available: availableSources.members, error: memberRes.error },
                  { label: 'Capacity allocation', available: availableSources.projects, error: projectRes.error },
                  { label: 'Time logs', available: availableSources.timeLogs, error: timeRes.error },
                ]
              : currentView === 'roles-departments'||navigationRole==='People'
                ? [{ label: 'Team directory', available: availableSources.members, error: memberRes.error }]
                : [
                  { label: 'Team directory', available: availableSources.members, error: memberRes.error },
                  { label: 'Project assignments', available: availableSources.projects, error: projectRes.error },
                  { label: 'Tracked hours', available: availableSources.timeLogs, error: timeRes.error },
                ];
      const failures = currentViewResults
        .filter((item) => !item.available)
        .map((item) => item.error || item.label + ' could not be loaded.');
      if (failures.length > 0) {
        setNotice({tone:'danger',message:[...new Set(failures)].join(' ')});
      }

      setMembers(nextMembers);
      setVendors(nextVendors);
      setProjects(nextProjects);
      setLogs(nextLogs);
    } catch (error) {
      setSourceAvailability({ members: false, vendors: false, projects: false, timeLogs: false });
      setNotice({
        tone: 'danger',
        message: 'Live data refresh failed. Previously loaded records, if any, may be stale. ' + (error instanceof Error ? error.message : 'Team operations data could not be loaded.')
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useLiveRefresh(['people','projects','finance'],()=>loadData(true),{defer:()=>loading||refreshing||Boolean(memberDetail||allocationTarget||allocationSavingProjectId||vendorFormOpen||vendorDetail||timeFormOpen||savingVendor||savingTime)});
  useEffect(() => {
    void loadData();
  }, []);
  useEffect(()=>{setAssignmentSearch('');},[allocationTarget?.id]);

  useEffect(() => { setTeamPage(1); }, [teamSearch, teamDepartment, teamPod, teamStatus, teamDisplay]);
  useEffect(() => { setVendorPage(1); }, [vendorSearch, vendorCategory, vendorTier, vendorAgreementStatus]);

  const teamDivisions = useMemo(
    () => ['all', ...Array.from(new Set(members.map((member) => member.division).filter(Boolean))).sort()],
    [members]
  );

  const teamPods = useMemo(
    () => ['all', ...Array.from(new Set(projects.map((project) => project.name).filter(Boolean))).sort()],
    [projects]
  );

  const roleDepartmentRows = useMemo(() => {
    const groups = new Map<string, { division: string; role: string; members: string[]; activeMembers: number; otherStatusMembers: number }>();
    members.forEach((member) => {
      const division = String(member.division || '').trim() || 'Department not set';
      const role = String(member.role || '').trim() || 'Role not set';
      const key = division + '\\u0000' + role;
      const row = groups.get(key) || { division, role, members: [], activeMembers: 0, otherStatusMembers: 0 };
      row.members.push(member.name);
      if (String(member.status || 'active').toLowerCase() === 'active') row.activeMembers += 1;
      else row.otherStatusMembers += 1;
      groups.set(key, row);
    });
    return Array.from(groups.values()).sort((left, right) =>
      left.division.localeCompare(right.division) || left.role.localeCompare(right.role)
    );
  }, [members]);

  const visibleRoleDepartmentRows=roleDepartmentRows.filter(row=>[row.division,row.role,...row.members].join(' ').toLowerCase().includes(roleSearch.trim().toLowerCase()));

  const memberAllocation = (member: TeamMember): { label: string; tone: 'success' | 'warning' | 'neutral'; percent: number | null; minutes: number | null } => {
    const status = String(member.status || '').toLowerCase();
    const timeLogsAvailable = sourceAvailability.timeLogs === true;
    if (!timeLogsAvailable) {
      return {
        label: status.includes('leave') ? 'On Leave' : navigationRole==='People'?'See workload':sourceAvailability.timeLogs === false ? 'Time data unavailable' : 'Loading time data',
        tone: status.includes('leave') ? 'warning' : 'neutral',
        percent: null, minutes: null
      };
    }

    const start = startOfWeek(new Date());
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const minutes = logs
      .filter((log) => log.userId === member.id || (!log.userId && log.user === member.name))
      .filter((log) => {
        const date = new Date(log.date + 'T00:00:00');
        return date >= start && date < end;
      })
      .reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0);
    const percent = Math.min(160, Math.round((minutes / (40 * 60)) * 100));
    if (status.includes('leave')) return { label: 'On Leave', tone: 'warning', percent, minutes };
    if (minutes > 0) return { label: 'Time logged', tone: 'success', percent, minutes };
    return { label: 'No time logged', tone: 'neutral', percent: 0, minutes };
  };

  const memberProjects = (member: TeamMember) => projects.filter((project) => {
    if (project.status === 'completed') return false;
    const values = [
      project.teamLead || '',
      ...(project.teamMembers || [])
    ].map((value) => String(value).toLowerCase());
    const targets = [member.id, member.name, member.username, member.role].map((value) => String(value || '').toLowerCase());
    return values.some((value) => targets.some((target) => target && value.includes(target)));
  });

  const toggleProjectAssignment = async (project: ProjectRecord) => {
    const member = allocationTarget;
    if (!member || !canManageProjects || allocationSavingProjectId) return;

    const identifiers = new Set([member.id, member.name, member.username].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean));
    const currentMembers = Array.isArray(project.teamMembers) ? project.teamMembers.map(String) : [];
    const alreadyAssigned = currentMembers.some((value) => identifiers.has(value.trim().toLowerCase()));
    const nextMembers = alreadyAssigned
      ? currentMembers.filter((value) => !identifiers.has(value.trim().toLowerCase()))
      : [...currentMembers, member.id];
    const nextPlans = alreadyAssigned
      ? (project.resourceAllocations || []).filter((plan) => !identifiers.has(String(plan.memberId || '').trim().toLowerCase()))
      : (project.resourceAllocations || []);

    setAllocationSavingProjectId(project.id);
    setNotice(null);
    try {
      const response = await api.projects.update(project.id, { teamMembers: nextMembers, resourceAllocations: nextPlans,updatedAt:project.updatedAt });
      if (!response.success || !response.data?.project) {
        setNotice({ tone: 'danger', message: response.error || 'The project assignment could not be saved.' });
        return;
      }

      const updatedProject = response.data.project as ProjectRecord;
      setProjects((current) => current.map((item) => item.id === project.id
        ? { ...item, ...updatedProject, slug: item.slug }
        : item));
      setNotice({
        tone: 'success',
        message: alreadyAssigned
          ? member.name + ' was removed from ' + project.name + '.'
          : member.name + ' was assigned to ' + project.name + '.'
      });
    } catch (error) {
      setNotice({ tone: 'danger', message: error instanceof Error ? error.message : 'The project assignment could not be saved.' });
    } finally {
      setAllocationSavingProjectId('');
    }
  };
  const allocationPlanKey = (projectId: string, memberId: string) => projectId + ':' + memberId;

  const updateAllocationPlanDraft = (key: string, patch: Partial<AllocationPlanDraft>) => {
    setAllocationPlanDrafts((current) => ({
      ...current,
      [key]: { ...(current[key] || { allocationPercent: '', startDate: '', endDate: '' }), ...patch }
    }));
  };

  const saveResourcePlan = async (project: ProjectRecord) => {
    const member = allocationTarget;
    if (!member || !canManageProjects || allocationSavingProjectId) return;
    const key = allocationPlanKey(project.id, member.id);
    const existing = (project.resourceAllocations || []).find((plan) => plan.memberId === member.id);
    const draft = allocationPlanDrafts[key] || {
      allocationPercent: existing ? String(existing.allocationPercent) : '',
      startDate: existing?.startDate || project.startDate || dateKey(new Date()),
      endDate: existing?.endDate || project.targetEndDate || ''
    };
    const allocationPercent = Number(draft.allocationPercent);
    if (!Number.isFinite(allocationPercent) || allocationPercent < 1 || allocationPercent > 100) {
      setNotice({ tone: 'danger', message: 'Enter a planned allocation between 1% and 100%.' });
      return;
    }
    if (!draft.startDate || !draft.endDate || draft.endDate < draft.startDate) {
      setNotice({ tone: 'danger', message: 'Choose valid planned start and end dates.' });
      return;
    }

    const plan: ResourceAllocationPlan = {
      memberId: member.id,
      memberName: member.name,
      allocationPercent,
      startDate: draft.startDate,
      endDate: draft.endDate
    };
    const nextPlans = [...(project.resourceAllocations || []).filter((item) => item.memberId !== member.id), plan];
    setAllocationSavingProjectId(project.id);
    setNotice(null);
    try {
      const response = await api.projects.update(project.id, { resourceAllocations: nextPlans,updatedAt:project.updatedAt });
      if (!response.success || !response.data?.project) {
        setNotice({ tone: 'danger', message: response.error || 'The resource plan could not be saved.' });
        return;
      }
      const updatedProject = response.data.project as ProjectRecord;
      setProjects((current) => current.map((item) => item.id === project.id
        ? { ...item, ...updatedProject, slug: item.slug }
        : item));
      setNotice({ tone: 'success', message: 'Planned allocation saved for ' + member.name + ' on ' + project.name + '.' });
    } catch (error) {
      setNotice({ tone: 'danger', message: error instanceof Error ? error.message : 'The resource plan could not be saved.' });
    } finally {
      setAllocationSavingProjectId('');
    }
  };

  const memberCoreSkills = (member: TeamMember) => {
    const projectSkills = memberProjects(member).flatMap((project) => project.techStack || []);
    return Array.from(new Set([roleFocus(member), ...projectSkills].filter(Boolean))).slice(0, 3);
  };

  const teamRows = useMemo(() => {
    const toolbarQuery = teamSearch.trim().toLowerCase();
    return members.filter((member) => {
      const searchable = [member.name, member.username, member.role, member.division, member.id].join(' ').toLowerCase();
      const matchesToolbarSearch = !toolbarQuery || searchable.includes(toolbarQuery);
      const projectsForMember = memberProjects(member);
      const allocation = memberAllocation(member);
      const matchesDepartment = teamDepartment === 'all' || member.division === teamDepartment;
      const matchesPod = teamPod === 'all' || projectsForMember.some((project) => project.name === teamPod);
      const matchesStatus =
        teamStatus === 'all' ||
        (teamStatus === 'allocated' && allocation.label === 'Time logged') ||
        (teamStatus === 'bench' && allocation.label === 'No time logged') ||
        (teamStatus === 'leave' && allocation.label === 'On Leave') ||
        (teamStatus === 'unavailable' && ['Time data unavailable', 'Loading time data'].includes(allocation.label));
      return matchesToolbarSearch && matchesDepartment && matchesPod && matchesStatus;
    });
  }, [members, projects, logs, sourceAvailability.timeLogs, teamSearch, teamDepartment, teamPod, teamStatus]);

  const teamPageCount = Math.max(1, Math.ceil(teamRows.length / teamPageSize));
  const pagedTeamRows = teamRows.slice((teamPage - 1) * teamPageSize, teamPage * teamPageSize);


  const teamTrackedMinutes = useMemo(() => {
    const map = new Map<string, number>();
    logs.forEach((log) => {
      if (!log.userId) return;
      map.set(log.userId, (map.get(log.userId) || 0) + Number(log.durationMinutes || 0));
    });
    return map;
  }, [logs]);

  const activeProjectMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    projects.forEach((project) => {
      if (project.status === 'completed') return;
      const ids = new Set([
        ...(project.teamLead ? [project.teamLead] : []),
        ...(project.teamMembers || []),
      ].filter(Boolean));
      ids.forEach((memberId) => {
        if (!map.has(memberId)) map.set(memberId, new Set());
        map.get(memberId)!.add(project.id);
      });
    });
    return map;
  }, [projects]);

  const taskStatusMap = useMemo(() => {
    const map = new Map<string, { total: number; done: number; inProgress: number; todo: number }>();
    projects.forEach((project) => {
      (project.tasks || []).forEach((task) => {
        const memberId = String(task.assignedTo || task.assignee || '');
        if (!memberId) return;
        const current = map.get(memberId) || { total: 0, done: 0, inProgress: 0, todo: 0 };
        current.total += 1;
        if (task.status === 'done' || task.status === 'completed') current.done += 1;
        else if (task.status === 'in_progress' || task.status === 'review') current.inProgress += 1;
        else current.todo += 1;
        map.set(memberId, current);
      });
    });
    return map;
  }, [projects]);

  const currentMemberWorkload = useMemo(() => {
    const currentWeek = startOfWeek(new Date());
    const nextWeek = new Date(currentWeek);
    nextWeek.setDate(nextWeek.getDate() + 7);
    const map = new Map<string, number>();
    members.forEach((member) => {
      const minutes = logs
        .filter((log) => log.userId === member.id || (!log.userId && log.user === member.name))
        .filter((log) => {
          const date = new Date(log.date + 'T00:00:00');
          return date >= currentWeek && date < nextWeek;
        })
        .reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0);
      map.set(member.id, Math.min(160, Math.round((minutes / (40 * 60)) * 100)));
    });
    return map;
  }, [members, logs]);

  const vendorTierOf = (vendor: AgencyVendor) => {
    if (vendor.type === 'agency_partner') return 'strategic';
    if (vendor.type === 'contractor') return 'specialized';
    return 'adhoc';
  };

  const vendorAgreementState = (vendor: AgencyVendor) => {
    const contracts = vendor.contracts || [];
    const now = new Date();
    const renewal = contracts.some((contract) => {
      if (!contract.endDate || contract.status !== 'active') return false;
      const end = new Date(contract.endDate + 'T23:59:59');
      const days = Math.ceil((end.getTime() - now.getTime()) / 86400000);
      return days >= 0 && days <= 30;
    });
    if (renewal) return 'renewal';
    if (vendor.status === 'under_review') return 'review';
    if (vendor.status === 'inactive' || vendor.status === 'blacklisted') return 'archived';
    if ((vendor.contracts || []).some((contract) => contract.status === 'active') || (vendor.isVetted ?? true)) return 'active-verified';
    return 'pending';
  };

  const vendorCurrentContract = (vendor: AgencyVendor) =>
    vendor.contracts?.find((contract) => contract.status === 'active') ||
    vendor.contracts?.[0] ||
    null;

  const vendorRenewalCount = useMemo(() => {
    const now = new Date();
    return vendors.reduce((count, vendor) => count + (vendor.contracts || []).filter((contract) => {
      if (!contract.endDate || contract.status !== 'active') return false;
      const end = new Date(contract.endDate + 'T23:59:59');
      const days = Math.ceil((end.getTime() - now.getTime()) / 86400000);
      return days >= 0 && days <= 30;
    }).length, 0);
  }, [vendors]);

  const vendorMonthlyBurn = useMemo(() => {
    const totals: Record<string, number> = {};
    vendors.forEach((vendor) => {
      (vendor.contracts || []).forEach((contract) => {
        if (contract.status !== 'active' || contract.rateType !== 'monthly_retainer') return;
        totals[contract.currency] = (totals[contract.currency] || 0) + Number(contract.rateAmount || 0);
      });
    });
    return totals;
  }, [vendors]);


  const vendorMetrics = useMemo(() => ({
    total: vendors.length,
    active: vendors.filter((vendor) => vendor.status === 'active').length,
    vetted: vendors.filter((vendor) => vendor.isVetted ?? true).length,
    categories: new Set(vendors.map((vendor) => vendor.primaryCategory)).size,
    rating: vendors.length
      ? vendors.reduce((sum, vendor) => sum + Number(vendor.rating || 0), 0) / vendors.length
      : 0
  }), [vendors]);

  const vendorTierCounts = useMemo(() => ({
    strategic: vendors.filter((vendor) => vendorTierOf(vendor) === 'strategic').length,
    specialized: vendors.filter((vendor) => vendorTierOf(vendor) === 'specialized').length,
    adhoc: vendors.filter((vendor) => vendorTierOf(vendor) === 'adhoc').length
  }), [vendors]);

  const vendorRows = useMemo(() => {
    const toolbarQuery = vendorSearch.trim().toLowerCase();
    return vendors.filter((vendor) => {
      const searchable = [vendor.name, vendor.companyName || '', vendor.email, vendor.primaryCategory, ...vendor.skills, vendor.id].join(' ').toLowerCase();
      const matchesToolbarSearch = !toolbarQuery || searchable.includes(toolbarQuery);
      return matchesToolbarSearch &&
        (vendorCategory === 'all' || vendor.primaryCategory === vendorCategory) &&
        (vendorTier === 'all' || vendorTierOf(vendor) === vendorTier) &&
        (vendorAgreementStatus === 'all' || vendorAgreementState(vendor) === vendorAgreementStatus);
    }).sort((a, b) => Number(b.hourlyRate || 0) - Number(a.hourlyRate || 0));
  }, [vendors, vendorSearch, vendorCategory, vendorTier, vendorAgreementStatus]);

  const vendorPageCount = Math.max(1, Math.ceil(vendorRows.length / vendorPageSize));
  const pagedVendorRows = vendorRows.slice((vendorPage - 1) * vendorPageSize, vendorPage * vendorPageSize);

  const filteredLogs = useMemo(() => {
    const query = timeSearch.trim().toLowerCase();
    return [...logs]
      .filter((log) => {
        const haystack = [log.projectName || '', log.taskTitle || '', log.user || '', log.date, log.notes || ''].join(' ').toLowerCase();
        return matchesDate(log.date)
          && (!query || haystack.includes(query))
          && (timeProject === 'all' || log.projectId === timeProject)
          && (timeBillable === 'all' || (timeBillable === 'billable' ? log.billable !== false : log.billable === false));
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [logs, timeSearch, timeProject, timeBillable, matchesDate]);

  const timeMetrics = useMemo(() => {
    const total = filteredLogs.reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0);
    const billable = filteredLogs.filter((log) => log.billable).reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0);
    return {
      total,
      billable,
      entries: filteredLogs.length,
      contributors: new Set(filteredLogs.map((log) => log.userId || log.user || '').filter(Boolean)).size
    };
  }, [filteredLogs]);

  const weeklyCapacity = useMemo(() => {
    const current = startOfWeek(new Date());
    return Array.from({ length: 4 }, (_, index) => {
      const start = new Date(current);
      start.setDate(start.getDate() - (3 - index) * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      return {
        start,
        end,
        label: index === 3 ? 'Current week' : 'Week ' + (index + 1),
        rangeLabel: weekRangeLabel(start, end)
      };
    });
  }, []);

  const capacityRows = useMemo(() => {
    return members.map((member) => {
      const weeks = weeklyCapacity.map((week) => {
        const minutes = logs
          .filter((log) => log.userId === member.id || (!log.userId && log.user === member.name))
          .filter((log) => {
            const date = new Date(log.date + 'T00:00:00');
            return date >= week.start && date < week.end;
          })
          .reduce((sum, log) => sum + Number(log.durationMinutes || 0), 0);
        return { minutes, referencePercent: Math.min(160, Math.round((minutes / (40 * 60)) * 100)) };
      });
      return { member, weeks };
    });
  }, [members, logs, weeklyCapacity, matchesDate]);

  const futureCapacityWeeks = useMemo(() => {
    const current = startOfWeek(new Date());
    return Array.from({ length: 4 }, (_, index) => {
      const start = new Date(current);
      start.setDate(start.getDate() + (index + 1) * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      return { start, end, label: formatDate(dateKey(start)), rangeLabel: weekRangeLabel(start, end) };
    });
  }, []);

  const allocationWindow = useMemo(() => {
    if (!futureCapacityWeeks.length) return null;
    const firstDay = dateKey(futureCapacityWeeks[0].start);
    const lastWeekEnd = new Date(futureCapacityWeeks[futureCapacityWeeks.length - 1].end);
    lastWeekEnd.setDate(lastWeekEnd.getDate() - 1);
    return { startDate: firstDay, endDate: dateKey(lastWeekEnd) };
  }, [futureCapacityWeeks]);

  const [capacitySource,setCapacitySource]=useState<Array<{memberId:string;date:string;workMinutes:number|null;allocationPercent:number;projects:{id:string;percent:number}[]}>|null>(null);
  useEffect(()=>{
    let active=true;setCapacitySource(null);
    if(currentView!=='capacity-allocation'||!allocationWindow)return;
    void apiRequest<any>('/api/resources/capacity?start='+allocationWindow.startDate+'&end='+allocationWindow.endDate).then(r=>{if(active&&r.success&&Array.isArray(r.data?.rows))setCapacitySource(r.data.rows);});
    return()=>{active=false;};
  },[currentView,allocationWindow,projects]);
  const futureCapacityRows = useMemo(()=>members.map(member=>({member,weeks:futureCapacityWeeks.map(week=>{
    const rows=(capacitySource||[]).filter(r=>r.memberId===member.id&&r.date>=dateKey(week.start)&&r.date<dateKey(week.end));
    return {allocationPercent:rows.length?Math.max(...rows.map(r=>r.allocationPercent)):0,projectCount:new Set(rows.flatMap(r=>r.projects.map(p=>p.id))).size};
  })})),[members,capacitySource,futureCapacityWeeks]);
  const plannedWindowHours=(plan:ResourceAllocationPlan)=>{
    if(!capacitySource||!allocationWindow)return null;
    const days=capacitySource.filter(r=>r.memberId===plan.memberId&&r.date>=plan.startDate&&r.date<=plan.endDate);
    if(!days.length||days.some(r=>r.workMinutes===null))return null;
    return days.reduce((total,r)=>total+(r.workMinutes||0)*plan.allocationPercent/100,0)/60;
  };

  const allocationRegisterRows = useMemo(() => {
    if (!allocationWindow) return [];
    return projects
      .filter((project) => !['completed', 'on_hold'].includes(String(project.status || '')))
      .flatMap((project) => (project.resourceAllocations || []).flatMap((plan, planIndex) => {
        const startDate = String(plan.startDate || '').trim();
        const endDate = String(plan.endDate || '').trim();
        const startTime = Date.parse(startDate + 'T00:00:00');
        const endTime = Date.parse(endDate + 'T00:00:00');
        if (!startDate || !endDate || Number.isNaN(startTime) || Number.isNaN(endTime) || startTime > endTime) return [];
        if (startDate > allocationWindow.endDate || endDate < allocationWindow.startDate) return [];
        return [{
          key: project.id + ':' + String(plan.memberId) + ':' + startDate + ':' + endDate + ':' + planIndex,
          project,
          plan,
          member: members.find((member) => String(member.id) === String(plan.memberId)) || null
        }];
      }))
      .sort((a, b) =>
        String(a.plan.startDate || '').localeCompare(String(b.plan.startDate || ''))
        || String(a.member?.name || a.plan.memberName || '').localeCompare(String(b.member?.name || b.plan.memberName || ''))
        || a.project.name.localeCompare(b.project.name)
      );
  }, [projects, members, allocationWindow]);

  const filteredAllocationRows = useMemo(() => {
    const query = allocationSearch.trim().toLowerCase();
    return allocationRegisterRows.filter((row) => {
      const memberName = String(row.member?.name || row.plan.memberName || '');
      const role = String(row.member?.role || '');
      const department = String(row.member?.division || '');
      const matchesSearch = [memberName, role, department, row.project.name].some((value) => value.toLowerCase().includes(query));
      return (!query || matchesSearch)
        && (allocationProject === 'all' || String(row.project.id) === allocationProject)
        && (allocationMember === 'all' || String(row.plan.memberId) === allocationMember);
    });
  }, [allocationRegisterRows, allocationSearch, allocationProject, allocationMember]);

  const allocationPageCount = Math.max(1, Math.ceil(filteredAllocationRows.length / allocationPageSize));
  const effectiveAllocationPage = Math.min(allocationPage, allocationPageCount);
  const pagedAllocationRows = filteredAllocationRows.slice(
    (effectiveAllocationPage - 1) * allocationPageSize,
    effectiveAllocationPage * allocationPageSize
  );

  const filteredCapacityRows=capacityRows.filter(row=>[row.member.name,row.member.role,row.member.division].join(' ').toLowerCase().includes(historySearch.trim().toLowerCase()));
  const capacityPageCount = Math.max(1, Math.ceil(filteredCapacityRows.length / capacityPageSize));
  const pagedCapacityRows = filteredCapacityRows.slice((capacityPage - 1) * capacityPageSize, capacityPage * capacityPageSize);



  const skillRows = useMemo(() => {
    const map = new Map<string, SkillRecord>();
    vendors.forEach((vendor) => {
      vendor.skills.forEach((skill) => {
        const current = map.get(skill) || { skill, slug: skillSlug(skill), vendors: 0, vetted: 0, active: 0 };
        current.vendors += 1;
        if (vendor.isVetted ?? true) current.vetted += 1;
        if (vendor.status === 'active') current.active += 1;
        map.set(skill, current);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.active - a.active || b.vetted - a.vetted || a.skill.localeCompare(b.skill));
  }, [vendors]);

  const skillMatrixVendorsUnavailable = sourceAvailability.vendors !== true && skillRows.length === 0;
  const skillMatrixVendorsAvailable = !skillMatrixVendorsUnavailable;

  const visibleRoleMatrixMembers=members.filter(member=>[member.name,member.role,member.division,roleFocus(member)].join(' ').toLowerCase().includes(skillSearch.trim().toLowerCase()));
  const visibleSkillRows=skillRows.filter(row=>row.skill.toLowerCase().includes(skillSearch.trim().toLowerCase()));
  const roleMatrixPageCount = Math.max(1, Math.ceil(visibleRoleMatrixMembers.length / roleMatrixPageSize));
  const pagedRoleMatrixMembers = visibleRoleMatrixMembers.slice((roleMatrixPage - 1) * roleMatrixPageSize, roleMatrixPage * roleMatrixPageSize);

  const skillPageCount = Math.max(1, Math.ceil(visibleSkillRows.length / skillPageSize));
  const pagedSkillRows = visibleSkillRows.slice((skillPage - 1) * skillPageSize, skillPage * skillPageSize);
  const timePageCount = Math.max(1, Math.ceil(filteredLogs.length / timePageSize));
  const pagedTimeLogs = filteredLogs.slice((timePage - 1) * timePageSize, timePage * timePageSize);

  useEffect(() => { if (teamPage > teamPageCount) setTeamPage(teamPageCount); }, [teamPage, teamPageCount]);
  useEffect(() => { if (vendorPage > vendorPageCount) setVendorPage(vendorPageCount); }, [vendorPage, vendorPageCount]);
  useEffect(() => { if (capacityPage > capacityPageCount) setCapacityPage(capacityPageCount); }, [capacityPage, capacityPageCount]);
  useEffect(() => { if (skillPage > skillPageCount) setSkillPage(skillPageCount); }, [skillPage, skillPageCount]);
  useEffect(() => { if (roleMatrixPage > roleMatrixPageCount) setRoleMatrixPage(roleMatrixPageCount); }, [roleMatrixPage, roleMatrixPageCount]);
  useEffect(() => { if (timePage > timePageCount) setTimePage(timePageCount); }, [timePage, timePageCount]);

  const openVendorForm = (vendor?: AgencyVendor) => {
    if (vendor) {
      setEditingVendor(vendor);
      setVendorForm({
        name: vendor.name,
        companyName: vendor.companyName || '',
        email: vendor.email,
        phone: vendor.phone,
        type: vendor.type,
        primaryCategory: vendor.primaryCategory,
        skills: vendor.skills.join(', '),
        hourlyRate: vendor.hourlyRate,
        rating: vendor.rating,
        location: vendor.location,
        status: vendor.status,
        isVetted: vendor.isVetted ?? true,
        notes: vendor.notes || ''
      });
    } else {
      setEditingVendor(null);
      setVendorForm(emptyVendorForm);
    }
    setVendorFormOpen(true);
  };

  const saveVendor = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageVendors || savingVendor) return;
    if (!vendorForm.name.trim() || !vendorForm.email.trim()) {
      setNotice({ tone: 'danger', message: 'Vendor name and email are required.' });
      return;
    }

    setSavingVendor(true);
    const payload: AgencyVendor = {
      id: editingVendor?.id || 'vendor-' + Date.now(),
      name: vendorForm.name.trim(),
      companyName: vendorForm.companyName.trim() || undefined,
      email: vendorForm.email.trim(),
      phone: vendorForm.phone.trim(),
      type: vendorForm.type,
      primaryCategory: vendorForm.primaryCategory,
      skills: vendorForm.skills.split(',').map((skill) => skill.trim()).filter(Boolean),
      hourlyRate: Number(vendorForm.hourlyRate) || 0,
      currency: editingVendor?.currency || 'IDR',
      rating: Math.max(0, Math.min(5, Number(vendorForm.rating) || 0)),
      completedProjectsCount: editingVendor?.completedProjectsCount || 0,
      status: vendorForm.status,
      isVetted: vendorForm.isVetted,
      location: vendorForm.location.trim(),
      portfolioUrl: editingVendor?.portfolioUrl,
      githubUrl: editingVendor?.githubUrl,
      contracts: editingVendor?.contracts || [],
      notes: vendorForm.notes.trim() || undefined,
      createdAt: editingVendor?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    try {
      const response = editingVendor
        ? await api.vendors.update(payload.id, payload)
        : await api.vendors.create(payload);

      if (response.success && response.data?.vendor) {
        const saved = response.data.vendor as AgencyVendor;
        const savedWithSlug: VendorRecord = { ...saved, slug: vendorSlug(saved) };
        setVendors((current) => editingVendor
          ? current.map((item) => item.id === savedWithSlug.id ? savedWithSlug : item)
          : [savedWithSlug, ...current]);
        setVendorFormOpen(false);
        setNotice({ tone: 'success', message: editingVendor ? 'Vendor profile updated.' : 'Vendor profile created.' });
      } else {
        setNotice({ tone: 'danger', message: response.error || 'Vendor could not be saved.' });
      }
    } catch (error) {
      setNotice({ tone: 'danger', message: error instanceof Error ? error.message : 'Vendor could not be saved.' });
    } finally {
      setSavingVendor(false);
    }
  };

  const deleteVendor = async () => {
    if (!vendorDeleteTarget || !canManageVendors || vendorDeleteLoading) return;
    setVendorDeleteLoading(true);
    try {
      const response = await api.vendors.delete(vendorDeleteTarget.id);
      if (response.success) {
        setVendors((current) => current.filter((vendor) => vendor.id !== vendorDeleteTarget.id));
        setVendorDetail((current) => current?.id === vendorDeleteTarget.id ? null : current);
        setNotice({ tone: 'success', message: 'Vendor removed.' });
      } else {
        setNotice({ tone: 'danger', message: response.error || 'Vendor could not be removed.' });
      }
    } catch (error) {
      setNotice({ tone: 'danger', message: error instanceof Error ? error.message : 'Vendor could not be removed.' });
    } finally {
      setVendorDeleteTarget(null);
      setVendorDeleteLoading(false);
    }
  };

  const saveTimeLog = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageTimeLogs || savingTime) return;
    setSavingTime(true);
    const project = projects.find((item) => item.id === timeProjectId);
    try {
      const response = await api.timeLogs.create({
        projectId: timeProjectId,
        projectName: project?.name || 'General',
        taskTitle: timeTask.trim(),
        durationMinutes: Number(timeMinutes),
        billable: timeIsBillable,
        date: timeDate,
        notes: timeNotes.trim()
      });
      if (response.success && response.data?.timeLog) {
        const saved = response.data!.timeLog as Omit<TimeLog, 'slug'>;
        setLogs((current) => [{ ...saved, slug: timeLogSlug(saved) }, ...current]);
        setTimeFormOpen(false);
        setTimeTask('');
        setTimeNotes('');
        setTimePage(1);
        setNotice({ tone: 'success', message: 'Time entry saved.' });
      } else {
        setNotice({ tone: 'danger', message: response.error || 'Time entry could not be saved.' });
      }
    } catch (error) {
      setNotice({ tone: 'danger', message: error instanceof Error ? error.message : 'Time entry could not be saved.' });
    } finally {
      setSavingTime(false);
    }
  };

  const deleteTimeLog = async () => {
    if (!timeDeleteTarget || !canManageTimeLogs || timeDeleteLoading) return;
    const sessionId = (() => {
      try {
        const raw = sessionStorage.getItem('kapitech_admin_profile_v2') || localStorage.getItem('kapitech_admin_profile_v2');
        return raw ? JSON.parse(raw)?.user?.id : undefined;
      } catch {
        return undefined;
      }
    })();

    if (!canDeleteAllTimeLogs && timeDeleteTarget.userId && sessionId && timeDeleteTarget.userId !== sessionId) {
      setNotice({ tone: 'danger', message: 'You can only remove your own time entries.' });
      setTimeDeleteTarget(null);
      return;
    }

    setTimeDeleteLoading(true);
    try {
      const response = await api.timeLogs.delete(timeDeleteTarget.id);
      if (response.success) {
        setLogs((current) => current.filter((log) => log.id !== timeDeleteTarget.id));
        setNotice({ tone: 'success', message: 'Time entry removed.' });
      } else {
        setNotice({ tone: 'danger', message: response.error || 'Time entry could not be removed.' });
      }
    } catch (error) {
      setNotice({ tone: 'danger', message: error instanceof Error ? error.message : 'Time entry could not be removed.' });
    } finally {
      setTimeDeleteTarget(null);
      setTimeDeleteLoading(false);
    }
  };

  const exportCapacityComparison=()=> {
    if(currentViewDataUnavailable)return;
    downloadCsv('kapitech-capacity-allocation.csv',[
      ['Slug','Member','Role',...weeklyCapacity.map(week=>week.label+' ('+week.rangeLabel+') tracked time vs 40h reference'),'Current tracked hours',...futureCapacityWeeks.map(week=>week.label+' ('+week.rangeLabel+') planned allocation')],
      ...capacityRows.map(row=>[row.member.slug,row.member.name,row.member.role,...row.weeks.map((week) => sourceAvailability.timeLogs === true ? week.referencePercent + '% of 40h reference' : 'Unavailable'),formatHours(row.weeks[row.weeks.length-1]?.minutes??0),...(futureCapacityRows.find(item=>item.member.id===row.member.id)?.weeks||[]).map((week) => capacitySource !== null ? (week.projectCount ? week.allocationPercent + '% peak day' : 'No plan') : 'Unavailable')])
    ]);
    setNotice({tone:'success',message:'Capacity comparison CSV exported.'});
  };
  const exportCurrentView = () => {
    if (currentView === 'team-directory') {
      downloadCsv('kapitech-team-directory.csv', [
        ['Slug', 'Member', 'Username', 'Role', 'Division', 'Status', 'Tracked'],
        ...teamRows.map((member) => [member.slug, member.name, member.username, member.role, member.division, member.status || 'active', sourceAvailability.timeLogs === true ? formatHours(teamTrackedMinutes.get(member.id) ?? 0) : 'Unavailable'])
      ]);
    } else if (currentView === 'roles-departments') {
      downloadCsv('kapitech-roles-departments.csv', [
        ['Department', 'Role', 'Members', 'Active members', 'Other statuses', 'Member names'],
        ...visibleRoleDepartmentRows.map((row) => [row.division, row.role, row.members.length, row.activeMembers, row.otherStatusMembers, row.members.join(', ')])
      ]);
    } else if (currentView === 'vendor-directory') {
      downloadCsv('kapitech-vendor-directory.csv', [
        ['Slug', 'Vendor', 'Company', 'Type', 'Category', 'Rate', 'Rating', 'Status', 'Vetted'],
        ...vendorRows.map((vendor) => [vendor.slug, vendor.name, vendor.companyName || '', vendorTypeLabel[vendor.type], vendor.primaryCategory, vendor.hourlyRate, vendor.rating, vendorStatusLabel[vendor.status], vendor.isVetted ?? true ? 'Yes' : 'No'])
      ]);
    } else if (currentView === 'capacity-allocation') {
      if(capacitySurface==='plans') downloadCsv('kapitech-planned-allocations.csv', [
        ['Member','Project','Allocation %','Plan start','Plan end'],
        ...filteredAllocationRows.map(row=>[row.member?.name||row.plan.memberName,row.project.name,String(row.plan.allocationPercent),row.plan.startDate,row.plan.endDate])
      ]);
      else downloadCsv('kapitech-recorded-time-by-week.csv', [
        ['Member','Role',...weeklyCapacity.map(week=>week.rangeLabel+' tracked hours')],
        ...filteredCapacityRows.map(row=>[row.member.name,row.member.role,...row.weeks.map(week=>formatHours(week.minutes))])
      ]);
    } else if (currentView === 'skill-matrix') {
      if(skillSurface==='internal') downloadCsv('kapitech-role-focus.csv', [
        ['Member','Role','Department','Role focus'],
        ...visibleRoleMatrixMembers.map(member=>[member.name,member.role,member.division,roleFocus(member)])
      ]);
      else downloadCsv('kapitech-vendor-skill-coverage.csv', [
        ['Slug','Skill','Vendor coverage','Vetted','Active'],
        ...visibleSkillRows.map(row=>[row.slug,row.skill,row.vendors,row.vetted,row.active])
      ]);
    } else {
      downloadCsv('kapitech-time-logs.csv', [
        ['Slug', 'Date', 'Project', 'Task', 'User', 'Duration', 'Billable', 'Notes'],
        ...filteredLogs.map((log) => [log.slug, log.date, log.projectName || 'General', log.taskTitle || '', log.user || '', formatHours(log.durationMinutes), log.billable ? 'Yes' : 'No', log.notes || ''])
      ]);
    }
    setNotice({ tone: 'success', message: 'CSV exported.' });
  };

  const pageCopy: Record<TeamView, { title: string; description: string }> = {
    'team-directory': {
      title: 'Team Directory',
      description: 'Review team identities, recorded roles and linked project work.'
    },
    'roles-departments': {
      title: 'Roles & Departments',
      description: 'Review directory roles and departments, separate from access policies.'
    },
    'vendor-directory': {
      title: 'Vendor & Contractor Directory',
      description: 'External specialized agencies, freelance contractors, cloud vendors, and SLA compliance.'
    },
    'capacity-allocation': {
      title: 'Capacity Allocation',
      description: 'Plan project allocations and review recorded time. Leave calendars are not connected.'
    },
    'skill-matrix': {
      title: 'Skills & Service Matrix',
      description: 'Review internal role focus and recorded vendor skills.'
    },
    'time-logs': {
      title: 'Time Logs',
      description: 'Record and review actual project time entries.'
    }
  };

  return (
    <AdminPageShell featureSlug="team-module" className="ams-v2-team-workspace">
      <AdminModuleHeader
        className="mb-0"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Team & Resources',currentView==='skill-matrix'||currentView==='vendor-directory'?'Vendors & Freelancers':'Team & Capacity',pageCopy[currentView].title]}/>}
        title={currentView === 'team-directory' ? 'Team Directory' : pageCopy[currentView].title}
        description={pageCopy[currentView].description}
        actions={
          <>
            {currentView === 'vendor-directory' && canManageVendors && (
              <Button type="button" variant="primary" icon={<Plus size={14} />} onClick={() => openVendorForm()}>
                + Add Vendor / Contractor
              </Button>
            )}
            {currentView === 'time-logs' && canManageTimeLogs && (
              <Button type="button" variant="primary" icon={<Plus size={15} />} onClick={() => setTimeFormOpen(true)}>
                Add Time Entry
              </Button>
            )}
            {currentView === 'team-directory' && canAccessAmsRoute(navigationRole, '/admin/time-logs', '?timeView=time-logs') && (
              <DashboardControl to="/admin/time-logs?timeView=time-logs" variant="action">View recorded time</DashboardControl>
            )}
            {currentView === 'team-directory' && canManageAdminAccounts && (
              <DashboardControl to="/admin/settings?tab=rbac" variant="primary" icon={<UserPlus size={14}/>}>Invite member</DashboardControl>
            )}
            <Button type="button" variant="secondary" icon={<Download size={14} />} disabled={loading||refreshing||(currentView==='capacity-allocation'?(capacitySurface==='plans'?sourceAvailability.projects!==true:sourceAvailability.members!==true||sourceAvailability.timeLogs!==true):currentView==='skill-matrix'?(skillSurface==='internal'?sourceAvailability.members!==true:sourceAvailability.vendors!==true):currentViewDataUnavailable)} onClick={exportCurrentView}>
              Export
            </Button>
          </>
        }
      />




      {(currentView === 'team-directory' || currentView === 'roles-departments' || currentView === 'capacity-allocation') && (
        <AdminSectionTabs
          ariaLabel="Team and capacity views"
          activeKey={currentView === 'capacity-allocation' ? 'capacity-allocation' : currentView === 'roles-departments' ? 'roles-departments' : 'team-directory'}
          className="ams-operational-tabs w-full"
          items={[
            { key: 'team-directory', label: 'Team Directory', to: '/admin/team' },
            { key: 'roles-departments', label: 'Roles & Departments', to: '/admin/team?view=roles-departments' },
            { key: 'capacity-allocation', label: 'Capacity Allocation', to: '/admin/team?view=capacity-allocation' },
            { key: 'availability-workload', label: 'Availability & Workload', to: '/admin/team?preview=availability-workload' },
          ]}
        />
      )}

      {(currentView === 'vendor-directory' || currentView === 'skill-matrix') && (
        <AdminSectionTabs
          ariaLabel="Vendors and freelancers worksheets"
          activeKey={currentView === 'skill-matrix' ? 'skills-service-matrix' : 'directory'}
          className="ams-operational-tabs w-full"
          items={[
            { key: 'directory', label: 'Directory', to: '/admin/vendors' },
            ...(canViewSkillMatrix ? [{
              key: 'skills-service-matrix',
              label: 'Skills & Service Matrix',
              to: '/admin/vendors?view=skill-matrix',
            }] : []),
            { key: 'contracts-rates', label: 'Contracts & Rates', to: '/admin/vendors?preview=contracts-rates' },
            { key: 'engagement-status', label: 'Engagement Status', to: '/admin/vendors?preview=engagement-status' },
          ]}
        />
      )}

      <div className="ams-team-body">
      {navigationRole==='People'&&currentView==='team-directory'&&<AllocationDirectiveWorkspace/>}
      {notice && (
        <div className="flex items-start gap-3 rounded-card border border-line bg-panel p-3 text-xs" role="status">
          <span className={notice.tone === 'success' ? 'mt-0.5 text-success' : 'mt-0.5 text-danger'}>
            {notice.tone === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          </span>
          <span className="min-w-0 flex-1 text-fg">{notice.message}</span>{notice.tone==='danger'&&<Button type="button" variant="secondary" loading={refreshing} onClick={()=>void loadData(true)}>Retry sources</Button>}
          <button type="button" onClick={() => setNotice(null)} className="rounded-control p-1 text-muted hover:bg-bg hover:text-fg" aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      {loading ? (
        <AdminPanel title="Loading team records" description="Reading the current roster, resource and recorded delivery sources for this view." className="ams-operational-panel" bodyClassName="px-5 pb-5">
          <div className="grid gap-3" role="status" aria-live="polite" aria-label="Loading team data">{[1,2,3].map(row=><div key={row} className="flex items-center gap-3 rounded-control border border-line p-3"><Skeleton className="h-10 w-10 shrink-0 rounded-full"/><div className="flex-1 space-y-2"><Skeleton className="h-3 w-36 max-w-full"/><Skeleton className="h-3 w-24 max-w-full"/></div><Skeleton className="h-7 w-24"/></div>)}</div>
        </AdminPanel>
      ) : currentView === 'team-directory' ? (
        <div className="ams-team-view" data-ams-feature-slug="team-directory" data-ams-slug="team-directory">


          <AdminFilterToolbar
            slug="team-directory-filters" compactFields
            searchValue={teamSearch}
            onSearchChange={setTeamSearch}
            searchLabel="Search by name, role, email"
            searchPlaceholder="Search by name, role, email..."
            activeFilterCount={[teamDepartment, teamPod, teamStatus].filter(value => value !== 'all').length}
            onReset={() => { setTeamSearch(''); setTeamDepartment('all'); setTeamPod('all'); setTeamStatus('all'); }}
            actions={(
              <div className="hidden min-[1280px]:flex"><DashboardFilterGroup ariaLabel="Team display" value={teamDisplay} onChange={value=>setTeamDisplay(value as 'table'|'grid')} options={[{value:'table',label:<span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Table size={14}/>Table</span>},{value:'grid',label:<span className="inline-flex items-center gap-1.5 whitespace-nowrap"><LayoutGrid size={14}/>Grid</span>}]} /></div>
            )}
          >
            <AdminFilterField label="Department">
              <CustomSelect stable aria-label="Filter team by department" value={teamDepartment} onChange={setTeamDepartment}
                options={teamDivisions.map((value) => ({ value, label: value === 'all' ? 'Department: All' : value }))} />
            </AdminFilterField>
            <AdminFilterField label="Project">
              <CustomSelect stable aria-label="Filter team by project" value={teamPod} onChange={setTeamPod}
                options={[{ value: 'all', label: 'Project: All' }, ...teamPods.slice(1).map((value) => ({ value, label: 'Project: ' + value }))]} />
            </AdminFilterField>
            <AdminFilterField label="Recorded time">
              <CustomSelect stable aria-label="Filter team by recorded time" value={teamStatus} onChange={setTeamStatus}
                options={[
                  { value: 'all', label: 'Time: All' },
                  { value: 'allocated', label: 'Time logged' },
                  { value: 'bench', label: 'No time logged' },
                  { value: 'leave', label: 'Record status: On leave' },
                  { value: 'unavailable', label: 'Time source unavailable' }
                ]} />
            </AdminFilterField>
          </AdminFilterToolbar>
          <AdminPanel title="Team roster" description={currentViewDataUnavailable?'Directory or linked source unavailable; previously loaded records may be stale.':teamRows.length+' matching members · '+(navigationRole==='People'?'use Availability & Workload for authorized capacity and time records.':'current directory and recorded delivery context.')} className="ams-operational-panel ams-overview-panel overflow-hidden" bodyClassName="p-0">
            {pagedTeamRows.length === 0 ? (
              <DashboardEmptyState inset eyebrow="Team directory" icon={<UsersRound size={17} />}
                title={currentViewDataUnavailable ? 'Team data unavailable' : 'No team members found'}
                description={currentViewDataUnavailable
                  ? 'The live data source did not return all records needed for this view. Try again if the source remains unavailable.'
                  : (teamSearch || teamDepartment !== 'all' || teamPod !== 'all' || teamStatus !== 'all')
                    ? 'No team members match the selected filters.'
                    : 'No team members are recorded in the current directory.'}
                action={currentViewDataUnavailable
                  ? <Button type="button" variant="secondary" onClick={() => void loadData(true)}>Retry</Button>
                  : (teamSearch || teamDepartment !== 'all' || teamPod !== 'all' || teamStatus !== 'all')
                    ? <Button type="button" variant="secondary" onClick={() => { setTeamSearch(''); setTeamDepartment('all'); setTeamPod('all'); setTeamStatus('all'); }}>Clear filters</Button>
                    : undefined}
              />
            ) : teamDisplay === 'table' && !isCompactViewport ? (
              <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable team directory table">
                  <table className="ams-teams-table ams-team-directory-table ams-team-compact-roster w-full min-w-[960px]">
                    <thead><tr>
                      <th className="w-[22%]">Team member</th>
                      <th className="w-[18%]">Department / role</th>
                      <th className="w-[10%]">Active projects</th>
                      <th className="w-[16%]">Recorded time this week</th>
                      <th className="w-[22%]">Role focus / project technologies</th>
                      <th className={(canManageProjects?"w-[94px]":"w-[54px]")+" text-right ams-register-actions-cell"}>Actions</th>
                    </tr></thead>
                    <tbody>
                      {pagedTeamRows.map((member) => {
                        const allocation = memberAllocation(member);
                        const projectsForMember = memberProjects(member);
                        const skills = memberCoreSkills(member);
                        return (
                          <tr key={member.id} data-ams-slug={member.slug} className="transition-colors hover:bg-bg/40">
                            <td>
                              <button type="button" className="ams-v2-team-identity" onClick={() => setMemberDetail(member)} aria-label={'View team profile for ' + member.name}><UserAvatar name={member.name} size="md"/><span>{member.name}</span></button>
                            </td>
                            <td>
                              <p className="font-medium text-fg">{member.division || 'Department not recorded'}</p>
                              <p className="mt-1 text-[10px] text-muted">{member.role || 'Role not recorded'}</p>
                            </td>
                            <td>
                              <p className="font-semibold tabular-nums text-fg">{sourceAvailability.projects === true ? projectsForMember.length : '—'}</p>
                              <span className="sr-only">{sourceAvailability.projects === true ? 'Linked projects' : navigationRole==='People'?'See Availability & Workload':sourceAvailability.projects === false ? 'Project data unavailable' : 'Loading project data'}</span>
                            </td>
                            <td>
                              <div className="ams-v2-team-recorded-time">
                                <strong>{allocation.minutes===null ? '—' : formatHours(allocation.minutes)}</strong>
                                <span className={allocation.tone==='warning' ? 'text-warning' : 'text-muted'}>{allocation.label}</span>
                                {allocation.percent!==null && allocation.percent>0 && <span title={allocation.percent+'% of 40h baseline'}>{allocation.percent}% of 40h</span>}
                              </div>
                            </td>
                            <td>
                              <div className="flex max-w-[260px] flex-wrap gap-1.5">
                                {skills.slice(0, 2).map((skill) => <span key={skill} className="max-w-full break-words rounded-badge border border-line bg-bg px-2 py-0.5 text-[10px] font-medium text-fg">{skill}</span>)}{skills.length>2 && <span className="text-[10px] text-muted" title="View full skill list in profile">+{skills.length-2}</span>}
                              </div>
                            </td>
                            <td className="ams-register-actions-cell">
                              <div className="ams-table-actions">
                                <Button type="button" variant="secondary" className="ams-table-action h-8 w-8 px-0" icon={<Eye size={14} />} title="View Profile" aria-label={'View profile for ' + member.name} onClick={() => setMemberDetail(member)} />
                                {canManageProjects&&<Button type="button" variant="secondary" className="ams-table-action h-8 w-8 px-0" icon={<UserPlus size={14} />} title="Allocate" aria-label={'Allocate ' + member.name} onClick={() => setAllocationTarget(member)} />}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
              </div>
          ) : (
            <div className="grid gap-3 px-4 pb-4 md:grid-cols-2 xl:grid-cols-3">
              {pagedTeamRows.map((member) => {
                const allocation = memberAllocation(member);
                const projectsForMember = memberProjects(member);
                const skills = memberCoreSkills(member);
                return (
                  <article key={member.id} data-ams-slug={member.slug} className="rounded-card border border-line bg-panel p-4 transition-colors hover:bg-panel-hover">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" className="ams-v2-team-identity" onClick={() => setMemberDetail(member)} aria-label={'View team profile for ' + member.name}><UserAvatar name={member.name} size="md"/><span>{member.name}</span></button>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                      <div><p className="text-muted">Department / role</p><p className="mt-1 font-medium text-fg">{member.division || 'Department not recorded'}</p><p className="mt-1 text-[10px] text-muted">{member.role || 'Role not recorded'}</p></div>
                      <div><p className="text-muted">Active projects</p><p className="mt-1 font-semibold tabular-nums text-fg">{sourceAvailability.projects === true ? projectsForMember.length : '—'}</p><span className="sr-only">{sourceAvailability.projects === true ? 'Linked projects' : navigationRole==='People'?'See Availability & Workload':sourceAvailability.projects === false ? 'Project data unavailable' : 'Loading project data'}</span></div>
                    </div>
                    <div className="mt-4 border-t border-line pt-3">
                      <div className="ams-v2-team-recorded-time"><span>Time logged this week</span><strong>{allocation.minutes===null ? '—' : formatHours(allocation.minutes)}</strong><span className={allocation.tone==='warning' ? 'text-warning' : 'text-muted'}>{allocation.label}</span>{allocation.percent!==null && allocation.percent>0 && <><span>{allocation.percent}% of 40h baseline</span><div className="ams-v2-team-reference"><span style={{width:Math.min(100,allocation.percent)+'%'}}/></div></>}</div>
                    </div>
                    <div className="mt-4">
                      <p className="mb-1.5 text-[10px] text-muted">Role focus / project technologies</p>
                      <div className="flex flex-wrap gap-1.5">
                        {skills.map((skill) => <span key={skill} className="rounded-badge border border-line bg-bg px-2 py-0.5 text-[10px] text-fg">{skill}</span>)}
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end gap-2">
                      <Button type="button" variant="secondary" className="h-8 w-8 px-0" icon={<Eye size={14} />} title="View Profile" aria-label={'View profile for ' + member.name} onClick={() => setMemberDetail(member)} />
                      {canManageProjects&&<Button type="button" variant="primary" className="h-8 w-8 px-0" icon={<UserPlus size={14} />} title="Allocate" aria-label={'Allocate ' + member.name} onClick={() => setAllocationTarget(member)} />}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <AdminTablePagination total={teamRows.length} page={teamPage} pageSize={teamPageSize} onPageChange={setTeamPage} onPageSizeChange={setTeamPageSize} itemLabel="members" slug="team-directory-pagination" />
          </AdminPanel>




                    
        </div>
      ) : currentView === 'roles-departments' ? (
        <div className="ams-team-view" data-ams-feature-slug="team-roles-departments" data-ams-slug="team-roles-departments">
          <AdminFilterToolbar slug="team-role-directory-search" searchValue={roleSearch} onSearchChange={setRoleSearch} searchLabel="Search roles and departments" searchPlaceholder="Department, role or member" activeFilterCount={0} onReset={()=>setRoleSearch('')}/>
          <AdminPanel slug="team-roles-departments-matrix" title="Department and role matrix" description="Counts are grouped from current team member records. Role and division labels describe the roster, not system access. Manage access policies in Settings → Users & Access." className="overflow-hidden">
            {currentViewDataUnavailable ? (
              <div className="p-5 text-xs leading-5 text-muted" role="status">Team member data is unavailable. Refresh to retry; group counts are not shown as zero.</div>
            ) : visibleRoleDepartmentRows.length === 0 ? (
              <div className="p-5 text-xs leading-5 text-muted" role="status">No team member records are available for grouping.</div>
            ) : (
              <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable department and role matrix">
                <table className="ams-teams-table min-w-[820px] table-fixed">
                  <thead><tr>
                    <th className="w-[20%]">Department</th><th className="w-[20%]">Role</th><th className="w-[12%] text-right">Members</th><th className="w-[14%] text-right">Active</th><th className="w-[14%] text-right">Other status</th><th className="w-[20%]">Member names</th>
                  </tr></thead>
                  <tbody>
                    {visibleRoleDepartmentRows.map((row) => (
                      <tr key={row.division + ':' + row.role} data-ams-slug={'team-role-group-' + row.division.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + row.role.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
                        <td className="font-medium text-fg">{row.division}</td><td className="text-fg">{row.role}</td><td className="text-right font-semibold tabular-nums text-fg">{row.members.length}</td><td className="text-right tabular-nums text-fg">{row.activeMembers}</td><td className="text-right tabular-nums text-muted">{row.otherStatusMembers}</td><td className="max-w-[240px] text-xs leading-5 text-muted">{row.members.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminPanel>
          
        </div>
      ) : currentView === 'vendor-directory' ? (
        <div className="ams-team-view" data-ams-feature-slug="vendor-directory" data-ams-slug="vendor-directory">
          <section className="rounded-card border border-line bg-panel p-4" data-ams-feature-slug="vendor-directory-filters" data-ams-slug="vendor-directory-filters">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-1 flex-col gap-2 xl:flex-row xl:items-center">
                <label className="relative min-w-0 flex-1 xl:max-w-sm">
                  <span className="sr-only">Search vendor directory</span>
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input value={vendorSearch} onChange={(event) => setVendorSearch(event.target.value)} placeholder="Search by company or freelancer name..." aria-label="Search by company or freelancer name" className="h-9 w-full rounded-control border border-line bg-bg pl-9 pr-3 text-xs text-fg outline-none placeholder:text-muted focus:border-accent" />
                </label>
                <div className="flex max-w-full items-center gap-1.5 overflow-x-auto rounded-control border border-line bg-bg p-0.5 custom-scrollbar">
                  {[
                    { value: 'all', label: 'All Tiers' },
                    { value: 'strategic', label: 'Strategic' },
                    { value: 'specialized', label: 'Specialized' },
                    { value: 'adhoc', label: 'Ad-hoc' }
                  ].map((option) => (
                    <button key={option.value} type="button" onClick={() => setVendorTier(option.value)} className={'inline-flex h-8 shrink-0 items-center rounded-control px-2.5 text-[10px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ' + (vendorTier === option.value ? 'bg-panel text-fg border border-line' : 'text-muted hover:text-fg')}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <CustomSelect
                  value={vendorCategory}
                  onChange={setVendorCategory}
                  options={[{ value: 'all', label: 'Service Category: All' }, ...Array.from(new Set(vendors.map((vendor) => vendor.primaryCategory))).sort().map((value) => ({ value, label: value }))]}
                  triggerClassName="h-9 min-h-9 w-full sm:w-[185px]"
                />
                <CustomSelect
                  value={vendorAgreementStatus}
                  onChange={setVendorAgreementStatus}
                  options={[
                    { value: 'active-verified', label: 'Status: Active & Verified' },
                    { value: 'renewal', label: 'Under Renewal Review' },
                    { value: 'pending', label: 'Pending Signature' },
                    { value: 'archived', label: 'Archived' },
                    { value: 'all', label: 'Status: All' }
                  ]}
                  triggerClassName="h-9 min-h-9 w-full sm:w-[185px]"
                />
                <Button type="button" variant="secondary" icon={<Download size={14} />} onClick={exportCurrentView}>Export</Button>
              </div>
            </div>
          </section>

          <AdminPanel slug="vendor-directory-table" title="Vendor & Contractor Directory" description={currentViewDataUnavailable
            ? (vendorRows.length > 0 ? 'Vendor source unavailable. Previously loaded records remain visible.' : 'Vendor data unavailable. Refresh to retry; vendor count is not available.')
            : vendorRows.length + ' external vendors · sorted by rate high to low'} className="overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable vendor and contractor directory table">
              {pagedVendorRows.length === 0 ? (
                <div className="min-h-[180px] px-5 py-10 text-center">
                  <Users size={22} className="mx-auto text-muted" />
                  <p className="mt-3 text-sm font-medium text-fg">{currentViewDataUnavailable ? 'Vendor data unavailable' : 'No vendors found'}</p>
                  <p className="mt-1 text-xs text-muted">{currentViewDataUnavailable ? 'The live vendor or project source did not return the records needed for this view. Try again if the source remains unavailable.' : 'Adjust search, tier, category, or agreement filters.'}</p>
                </div>
              ) : (
                <table className="ams-teams-table ams-team-directory-table w-full min-w-[1020px] table-fixed">
                  <thead><tr>
                    <th className="w-[26%]">Vendor & Specialty</th>
                    <th className="w-[13%]">Type</th>
                    <th className="w-[16%] text-right">Rate / Retainer</th>
                    <th className="w-[16%]">Current Projects</th>
                    <th className="w-[14%]">NDA & Contract</th>
                    <th className="w-[108px] text-right ams-register-actions-cell">Actions</th>
                  </tr></thead>
                  <tbody>
                    {pagedVendorRows.map((vendor, index) => {
                      const agreement = vendorAgreementState(vendor);
                      const contract = vendorCurrentContract(vendor);
                      const tier = vendorTierOf(vendor);
                      const renewalAction = agreement === 'renewal' ? 'Renew' : agreement === 'review' ? 'Review' : 'Manage Contract';
                      const rateValue = contract ? formatNativeAmount(contract.rateAmount, contract.currency) : formatNativeAmount(vendor.hourlyRate, vendor.currency);
                      const rateSuffix = contract ? (contract.rateType === 'monthly_retainer' ? '/ mo' : contract.rateType === 'project' ? '/ project' : '/ hr') : '/ hr';
                      return (
                        <tr key={vendor.id} data-ams-slug={vendor.slug} className="transition-colors hover:bg-bg/40">
                          <td>
                            <button type="button" className="flex items-center gap-3 text-left" onClick={() => setVendorDetail(vendor)}>
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-muted">
                                {tier === 'strategic' ? <UsersRound size={18} /> : tier === 'specialized' ? <ShieldCheck size={18} /> : <Users size={18} />}
                              </span>
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-fg hover:text-accent-text">{vendor.companyName || vendor.name}</span>
                                  <span className="rounded-badge border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted">{tier.toUpperCase()}</span>
                                </span>
                                <span className="mt-1 block text-[10px] text-muted">{vendor.primaryCategory}</span>
                              </span>
                            </button>
                          </td>
                          <td>
                            <span className="inline-flex rounded-badge border border-line bg-bg px-2 py-0.5 text-[10px] font-medium text-fg">{vendorTypeLabel[vendor.type]}</span>
                          </td>
                          <td className="text-right font-semibold tabular-nums whitespace-nowrap text-fg">{rateValue} <span className="text-[10px] font-normal text-muted">{rateSuffix}</span></td>
                          <td>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-fg">{contract?.status === 'active' ? contract.title : 'No active project'}</p>
                              <p className="mt-1 text-[10px] text-muted">{vendor.completedProjectsCount || 0} completed assignments</p>
                            </div>
                          </td>
                          <td>
                            <span className={'inline-flex items-center gap-1.5 rounded-badge border px-2.5 py-0.5 text-[10px] font-semibold ' + (
                              agreement === 'active-verified' ? 'border-success/20 bg-success/10 text-success' :
                              agreement === 'renewal' ? 'border-warning/20 bg-warning/10 text-warning' :
                              agreement === 'review' ? 'border-warning/20 bg-warning/10 text-warning' :
                              agreement === 'archived' ? 'border-line bg-bg text-muted' :
                              'border-info/20 bg-info/10 text-info'
                            )}>
                              <span className="h-1.5 w-1.5 rounded-full bg-current" />
                              {agreement === 'active-verified' ? 'Signed & Valid' : agreement === 'renewal' ? 'Renewal Due' : agreement === 'review' ? 'Under Review' : agreement === 'archived' ? 'Archived' : 'Pending Signature'}
                            </span>
                          </td>
                          <td>
                            <div className="ams-table-actions">
                              {renewalAction === 'Renew' ? (
                                <Button type="button" variant="secondary" className="h-8 w-8 border-warning/30 bg-warning/10 px-0 text-warning" icon={<RefreshCw size={14} />} title="Renew contract" aria-label={'Renew contract for ' + (vendor.companyName || vendor.name)} onClick={() => setVendorDetail(vendor)} />
                              ) : renewalAction === 'Review' ? (
                                <Button type="button" variant="secondary" className="h-8 w-8 border-warning/30 bg-warning/10 px-0 text-warning" icon={<ShieldCheck size={14} />} title="Review vendor" aria-label={'Review ' + (vendor.companyName || vendor.name)} onClick={() => openVendorForm(vendor)} />
                              ) : (
                                <Button type="button" variant="secondary" className="h-8 w-8 px-0" icon={<Edit3 size={14} />} title="Manage contract" aria-label={'Manage contract for ' + (vendor.companyName || vendor.name)} onClick={() => setVendorDetail(vendor)} />
                              )}
                              <Link to="/admin/finance?tab=accounts-payable" className="ams-table-action inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-bg hover:text-fg" title="View payables" aria-label={'View payables for ' + (vendor.companyName || vendor.name)}>
                                <ReceiptText size={14} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <AdminTablePagination total={vendorRows.length} page={vendorPage} pageSize={vendorPageSize} onPageChange={setVendorPage} onPageSizeChange={setVendorPageSize} itemLabel="external vendors" secondaryLabel="Sorted by Rate (High to Low)" slug="vendor-directory-pagination" />
          </AdminPanel>

          <AdminMetricStrip className="gap-4"
                      metrics={[
                        {
                          id: 'active-contractors',
                          slug: 'vendor-directory-kpi-active-contractors',
                          label: 'Active Contractors',
                          value: currentViewDataUnavailable ? '—' : vendors.filter((vendor) => vendor.status === 'active').length,
                          context: currentViewDataUnavailable ? 'Live source unavailable' : vendorTierCounts.strategic + ' Dedicated · ' + (vendorTierCounts.specialized + vendorTierCounts.adhoc) + ' On-Demand',
                          
                          icon: <UsersRound size={15} />
                        },
                        {
                          id: 'external-burn',
                          slug: 'vendor-directory-kpi-external-burn',
                          label: 'Monthly External Burn',
                          value: currentViewDataUnavailable ? '—' : Object.keys(vendorMonthlyBurn).length === 1
                            ? formatNativeAmount(vendorMonthlyBurn[Object.keys(vendorMonthlyBurn)[0]], Object.keys(vendorMonthlyBurn)[0] as 'IDR' | 'USD')
                            : Object.keys(vendorMonthlyBurn).length > 1 ? 'Mixed' : '—',
                          context: currentViewDataUnavailable ? 'Live source unavailable' : Object.entries(vendorMonthlyBurn).map(([currency, amount]) => formatNativeAmount(Number(amount), currency as 'IDR' | 'USD')).join(' · ') || 'No active monthly retainers',
                          
                          icon: <TrendingUp size={15} />
                        },
                        {
                          id: 'renewals',
                          slug: 'vendor-directory-kpi-renewals',
                          label: 'Contract Renewals Due',
                          value: currentViewDataUnavailable ? '—' : vendorRenewalCount,
                          context: currentViewDataUnavailable ? 'Live source unavailable' : 'Action required within 30 days',
                          
                          icon: <CalendarDays size={15} className="text-warning" />,
                          toneClassName: 'text-warning'
                        }
                      ]}
                    />


                    
        </div>
      ) : currentView === 'capacity-allocation' ? (
        <div className="ams-team-view" data-ams-feature-slug="capacity-allocation" data-ams-slug="capacity-allocation">
          <DashboardFilterGroup ariaLabel="Allocation workspace" value={capacitySurface} onChange={value=>setCapacitySurface(value as 'plans'|'history')} options={[{value:'plans',label:'Saved plans'},{value:'history',label:'Recorded time'}]}/>
          {capacitySurface==='plans'&&<>
          <AdminFilterToolbar
            slug="capacity-allocation-filters" compactFields
            searchValue={allocationSearch}
            onSearchChange={(value) => { setAllocationSearch(value); setAllocationPage(1); }}
            searchPlaceholder="Search resource or project..."
            searchLabel="Search planned allocations"
            activeFilterCount={Number(allocationProject!=='all')+Number(allocationMember!=='all')}
            onReset={()=>{setAllocationSearch('');setAllocationProject('all');setAllocationMember('all');setAllocationPage(1);}}
          >
            <AdminFilterField label="Project"><CustomSelect stable aria-label="Filter planned allocations by project"
              value={allocationProject}
              onChange={(value) => { setAllocationProject(value); setAllocationPage(1); }}
              options={[
                { value: 'all', label: 'Project: All' },
                ...projects
                  .filter((project) => !['completed', 'on_hold'].includes(String(project.status || '')))
                  .map((project) => ({ value: String(project.id), label: project.name }))
              ]}
              triggerClassName="w-full"
            /></AdminFilterField>
            <AdminFilterField label="Member"><CustomSelect stable aria-label="Filter planned allocations by member"
              value={allocationMember}
              onChange={(value) => { setAllocationMember(value); setAllocationPage(1); }}
              options={[
                { value: 'all', label: 'Member: All' },
                ...members.map((member) => ({ value: String(member.id), label: member.name }))
              ]}
              triggerClassName="w-full"
            /></AdminFilterField>
          </AdminFilterToolbar>

          <AdminPanel
            slug="capacity-allocation-register"
            title="Planned resource allocations"
            description={allocationWindow
              ? 'Saved project-member plans overlapping ' + formatDate(allocationWindow.startDate) + ' to ' + formatDate(allocationWindow.endDate) + '. Planned hours use recorded work schedules; missing schedules stay unknown.'
              : 'The upcoming allocation window is not available.'}
            className="overflow-hidden"
            actions={<DashboardControl variant="action" size="compact" icon={<Download size={14}/>} disabled={currentViewDataUnavailable} onClick={exportCapacityComparison}>Export comparison</DashboardControl>}
          >
            {sourceAvailability.projects !== true || pagedAllocationRows.length === 0 ? <DashboardEmptyState inset eyebrow="Planned allocations" icon={<CalendarDays size={17}/>} title={sourceAvailability.projects === false ? 'Project allocation source unavailable. Refresh to retry.' : sourceAvailability.projects === null ? 'Loading saved project allocations...' : allocationRegisterRows.length === 0 ? 'No dated resource allocations overlap the next four weeks.' : 'No allocations match these filters.'} description={sourceAvailability.projects !== true ? 'Refresh after the project source is available.' : allocationRegisterRows.length === 0 ? 'Create a dated resource plan from an existing project and member.' : 'Adjust the project, member or text search.'} action={sourceAvailability.projects === false ? <DashboardControl variant="quiet" onClick={() => void loadData(true)}>Refresh</DashboardControl> : allocationRegisterRows.length > 0 ? <DashboardControl variant="quiet" onClick={()=>{setAllocationSearch('');setAllocationProject('all');setAllocationMember('all');setAllocationPage(1);}}>Reset filters</DashboardControl> : sourceAvailability.projects===true && projects.length===0 && canAccessAmsRoute(navigationRole, '/admin/projects', '?projects=all') ? <DashboardControl to="/admin/projects?projects=all" variant="quiet">Open Project Registry</DashboardControl> : undefined} /> : <>
            <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable planned resource allocation register">
              <table className="ams-teams-table min-w-[960px] table-fixed">
                <thead>
                  <tr>
                    <th className="w-[25%]">Resource & role</th>
                    <th className="w-[27%]">Project</th>
                    <th className="w-[14%] text-right">Allocation %</th>
                    <th className="w-[16%] text-right">Planned hours in period</th>
                    <th className="w-[18%]">Planned date range</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedAllocationRows.map((row) => (
                    <tr key={row.key} data-ams-slug={row.key} className="transition-colors hover:bg-bg/40">
                      <td>
                        <p className="font-medium text-fg">{row.member?.name || row.plan.memberName || 'Team member not identified'}</p>
                        <p className="mt-1 text-[10px] text-muted">
                          {row.member
                            ? (row.member.role || 'Role not set') + ' · ' + (row.member.division || 'Department not set')
                            : 'Directory details unavailable'}
                        </p>
                      </td>
                      <td>
                        <p className="font-medium text-fg">{row.project.name}</p>
                        <p className="mt-1 text-[10px] text-muted">Saved project record</p>
                      </td>
                      <td className="text-right font-semibold tabular-nums text-fg">
                        {typeof row.plan.allocationPercent === 'number' && Number.isFinite(row.plan.allocationPercent)
                          ? row.plan.allocationPercent + '%'
                          : '—'}
                      </td>
                      <td className="text-right tabular-nums text-fg">
                        {plannedWindowHours(row.plan)!==null ? plannedWindowHours(row.plan)!.toFixed(1)+'h' : 'Schedule unknown'}
                      </td>
                      <td className="tabular-nums text-muted">
                        <p>{formatDate(row.plan.startDate)}</p>
                        <p className="mt-1 text-[10px]">to {formatDate(row.plan.endDate)}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sourceAvailability.projects === true && filteredAllocationRows.length > 0 && (
              <AdminTablePagination
                total={filteredAllocationRows.length}
                page={effectiveAllocationPage}
                pageSize={allocationPageSize}
                onPageChange={setAllocationPage}
                onPageSizeChange={(value) => { setAllocationPageSize(value); setAllocationPage(1); }}
                itemLabel="planned allocations"
                slug="capacity-allocation-register-pagination"
              />
            )}
          </>}
          </AdminPanel>

          </>}
          {capacitySurface==='history'&&<>
          <AdminFilterToolbar slug="team-capacity-history-search" searchValue={historySearch} onSearchChange={value=>{setHistorySearch(value);setCapacityPage(1);}} searchLabel="Search recorded time by member" searchPlaceholder="Search member, role or department…" activeFilterCount={0} onReset={()=>{setHistorySearch('');setCapacityPage(1);}}
            actions={canAccessAmsRoute(navigationRole, '/admin/time-logs', '?timeView=time-logs') ? <DashboardControl to="/admin/time-logs?timeView=time-logs" variant="action" size="compact" icon={<Timer size={14}/>} trailingIcon={<ExternalLink size={13}/>}>Time Logs</DashboardControl> : undefined}/>
          <AdminMetricStrip slug="team-recorded-weekly-summary" metrics={weeklyCapacity.map((week,index)=>({
            id:'recorded-week-'+index,
            label:week.label,
            value: sourceAvailability.members===true && sourceAvailability.timeLogs===true
              ? formatHours(filteredCapacityRows.reduce((total,row)=>total+row.weeks[index].minutes,0))
              : '—',
            context:week.rangeLabel,
            icon:<Timer size={15}/>,
          }))}/>
          <AdminPanel
            slug="capacity-allocation-table"
            title="Recorded time by member"
            description="Saved hours for matching directory members, over the current and three previous calendar weeks."
            className="ams-operational-panel ams-overview-panel overflow-hidden"
            bodyClassName="p-0"
          >
            {sourceAvailability.members!==true || sourceAvailability.timeLogs!==true ? (
              <DashboardEmptyState inset icon={<Timer size={17}/>} title={sourceAvailability.members===false ? 'Team directory source unavailable. Refresh to retry.' : sourceAvailability.timeLogs===false ? 'Time log source unavailable. Refresh to retry.' : 'Loading recorded time'} description="Recorded hours cannot be confirmed until both sources are available." action={sourceAvailability.members===false||sourceAvailability.timeLogs===false ? <DashboardControl variant="quiet" onClick={()=>void loadData(true)}>Retry sources</DashboardControl>:undefined}/>
            ) : filteredCapacityRows.length===0 ? (
              <DashboardEmptyState inset icon={<UsersRound size={17}/>} title={historySearch.trim()?'No matching members':'No team members recorded'} description={historySearch.trim()?'Try a different name, role or department.':'Recorded hours will appear for saved directory members.'} action={historySearch.trim()?<DashboardControl variant="quiet" onClick={()=>{setHistorySearch('');setCapacityPage(1);}}>Reset search</DashboardControl>:undefined}/>
            ) : <>
            <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable recorded time table">
              <table className="ams-teams-table ams-team-history-table w-full min-w-[780px] table-fixed">
                <thead><tr>
                  <th scope="col" className="w-[28%]">Team member</th>
                  {weeklyCapacity.map((week,index) => (
                    <th scope="col" key={week.label} className={'w-[18%] '+(index===weeklyCapacity.length-1?'ams-team-history-current':'')}>
                      <span className="block text-fg">{week.label}</span>
                      <span className="block text-[10px] font-normal text-muted">{week.rangeLabel}</span>
                    </th>
                  ))}
                </tr></thead>
                <tbody>
                  {pagedCapacityRows.map((row) => (
                    <tr key={row.member.id} data-ams-slug={row.member.slug} className="transition-colors hover:bg-bg/40">
                      <td>
                        <div className="min-w-0"><p className="font-medium text-fg break-words">{row.member.name}</p>
                        <p className="text-[11px] text-muted break-words">{[row.member.role,row.member.division].filter(Boolean).join(' · ') || 'Role not recorded'}</p></div>
                      </td>
                      {row.weeks.map((week, index) => (
                        <td key={index} className={index===weeklyCapacity.length-1?'ams-team-history-current':''}>
                          <div className="ams-team-history-value">
                            <div><strong className="ams-v2-team-week-hours">{sourceAvailability.timeLogs === true ? formatHours(week.minutes) : sourceAvailability.timeLogs === false ? '—' : 'Loading'}</strong>
                            <span className="text-[11px] tabular-nums text-muted">{sourceAvailability.timeLogs === true ? week.referencePercent + '%' : 'Unavailable'}</span></div>
                            <div className="ams-v2-team-reference" aria-hidden="true"><span style={{width:sourceAvailability.timeLogs===true?Math.min(100,week.referencePercent)+'%':'0%'}}/></div>
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <AdminTablePagination total={filteredCapacityRows.length} page={capacityPage} pageSize={capacityPageSize} onPageChange={setCapacityPage} onPageSizeChange={setCapacityPageSize} itemLabel="members" slug="capacity-allocation-pagination" />
            </>}
            <div className="ams-team-history-legend"><span className="ams-team-history-key" aria-hidden="true"/><p><strong>Hours · % of 40h ref.</strong> Percentages use a 40h/week reference only; they do not confirm capacity or availability. Recorded hours remain separate from planned allocations.</p></div>
          </AdminPanel></>}
        </div>
      ) : currentView === 'skill-matrix' ? (
        <div className="ams-team-view" data-ams-feature-slug="skill-matrix" data-ams-slug="skill-matrix">
          <AdminMetricStrip className="gap-4"
            metrics={[
              { id: 'internal',
                slug: 'skill-matrix-kpi-internal-members', label: 'Internal members', value: skillMatrixMembersUnavailable ? '—' : members.length, context: sourceAvailability.members === false ? 'Team directory source unavailable' : sourceAvailability.members === null ? 'Loading team directory' : 'Role-aligned capability focus',  icon: <UsersRound size={15} /> },
              { id: 'vendorSkills',
                slug: 'skill-matrix-kpi-vendor-skills', label: 'Vendor skills', value: skillMatrixVendorsUnavailable ? '—' : skillRows.length, context: sourceAvailability.vendors === false ? 'Vendor directory source unavailable' : sourceAvailability.vendors === null ? 'Loading vendor directory' : 'Distinct external skills',  icon: <BarChart3 size={15} /> },
              { id: 'vettedCoverage',
                slug: 'skill-matrix-kpi-vetted-coverage', label: 'Vetted coverage', value: skillMatrixVendorsUnavailable ? '—' : skillRows.length ? Math.round((skillRows.filter((row) => row.vetted > 0).length / skillRows.length) * 100) + '%' : '—', context: sourceAvailability.vendors === false ? 'Vendor directory source unavailable' : sourceAvailability.vendors === null ? 'Loading vendor directory' : skillRows.length ? 'Skills with vetted coverage' : 'No vendor skills recorded',  icon: <ShieldCheck size={15} />, toneClassName: skillRows.length ? 'text-success' : 'text-muted' },
              { id: 'activeCoverage',
                slug: 'skill-matrix-kpi-active-coverage', label: 'Active skill coverage', value: skillMatrixVendorsUnavailable ? '—' : skillRows.length ? Math.round((skillRows.filter((row) => row.active > 0).length / skillRows.length) * 100) + '%' : '—', context: sourceAvailability.vendors === false ? 'Vendor directory source unavailable' : sourceAvailability.vendors === null ? 'Loading vendor directory' : skillRows.length ? 'Skills with active vendors' : 'No vendor skills recorded',  icon: <CheckCircle2 size={15} />, toneClassName: skillRows.length ? 'text-success' : 'text-muted' }
            ]}
          />

          <DashboardFilterGroup ariaLabel="Skills workspace" value={skillSurface} onChange={value=>{setSkillSurface(value as 'internal'|'vendors');setSkillSearch('');setSkillPage(1);setRoleMatrixPage(1);}} options={[{value:'internal',label:'Internal role focus'},{value:'vendors',label:'Vendor skills'}]}/>
          <AdminFilterToolbar slug="team-skill-matrix-search" searchValue={skillSearch} onSearchChange={value=>{setSkillSearch(value);setSkillPage(1);setRoleMatrixPage(1);}} searchLabel="Search skill matrix" searchPlaceholder={skillSurface==='internal'?'Member, role or department':'Search vendor skill'} activeFilterCount={0} onReset={()=>{setSkillSearch('');setSkillPage(1);setRoleMatrixPage(1);}}/>
          {skillSurface==='internal'&&<AdminPanel slug="skill-matrix-internal-role-matrix" title="Internal role matrix" description="Role-aligned focus derived from the server-provided role and division. It is not a self-reported proficiency score." className="overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable internal skill matrix table">
              <table className="ams-teams-table min-w-[900px] table-fixed">
                <thead><tr>
                  <th className="w-[26%]">Member</th>
                  <th className="w-[23%]">Role</th>
                  <th className="w-[18%]">Division</th>
                  <th className="w-[33%]">Primary capability focus</th>
                </tr></thead>
                <tbody>
                  {skillMatrixMembersUnavailable && (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-xs text-muted">
                      {sourceAvailability.members === false ? 'Internal team records unavailable. Refresh to retry.' : 'Loading internal team records...'}
                    </td></tr>
                  )}
                  {!skillMatrixMembersUnavailable && pagedRoleMatrixMembers.length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-xs text-muted">No internal team members found.</td></tr>
                  )}
                  {skillMatrixMembersAvailable && pagedRoleMatrixMembers.map((member) => (
                    <tr key={member.id} data-ams-slug={member.slug} className="transition-colors hover:bg-bg/40">
                      <td>
                        <ProfileIdentity profile={{ id: member.id, name: member.name, username: member.username }} showRole={false} />
                      </td>
                      <td className="text-fg">{member.role || 'Not assigned'}</td>
                      <td className="text-muted">{member.division || 'Department not recorded'}</td>
                      <td>
                        <span className="inline-flex rounded-badge border border-line bg-bg px-2.5 py-1 text-[10px] font-medium text-fg">{roleFocus(member)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {skillMatrixMembersAvailable && <AdminTablePagination total={visibleRoleMatrixMembers.length} page={roleMatrixPage} pageSize={roleMatrixPageSize} onPageChange={setRoleMatrixPage} onPageSizeChange={setRoleMatrixPageSize} itemLabel="members" slug="skill-matrix-role-matrix-pagination" />}
          </AdminPanel>}

          {skillSurface==='vendors'&&<AdminPanel slug="skill-matrix-vendor-skill-coverage" title="Vendor skill coverage" description={sourceAvailability.vendors === false
            ? (skillRows.length > 0 ? 'Vendor source unavailable. Previously loaded skill coverage remains visible.' : 'Vendor skill data unavailable. Refresh to retry; skill count is not available.')
            : sourceAvailability.vendors === null
              ? (skillRows.length > 0 ? 'Loading vendor source. Existing loaded skill coverage remains visible.' : 'Loading vendor skill data...')
              : skillRows.length + ' distinct skills reported by the vendor directory.'} className="overflow-hidden">
            {skillMatrixVendorsUnavailable || pagedSkillRows.length === 0 ? <DashboardEmptyState inset eyebrow="Vendor skill coverage" title={sourceAvailability.vendors === false ? 'Vendor skill data unavailable. Refresh to retry.' : sourceAvailability.vendors === null ? 'Loading vendor skill data...' : 'No vendor skills have been recorded.'} description={sourceAvailability.vendors === true ? 'Recorded vendor skills appear here when the directory contains them.' : 'Review the source before relying on skill coverage.'} icon={<UsersRound size={17}/>} action={sourceAvailability.vendors === true ? <DashboardControl variant="quiet" to="/admin/vendors">Open vendor directory</DashboardControl> : sourceAvailability.vendors === false ? <DashboardControl variant="quiet" onClick={() => void loadData(true)}>Refresh</DashboardControl> : undefined} /> : <>
            <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable vendor skill coverage table">
              <table className="ams-teams-table min-w-[800px] table-fixed">
                <thead><tr>
                  <th className="w-[44%]">Skill</th>
                  <th className="w-[18%] text-right">Vendors</th>
                  <th className="w-[18%] text-right">Vetted</th>
                  <th className="w-[20%] text-right">Active</th>
                </tr></thead>
                <tbody>
                  {skillMatrixVendorsAvailable && pagedSkillRows.map((row) => (
                    <tr key={row.slug} data-ams-slug={row.slug} className="transition-colors hover:bg-bg/40">
                      <td>
                        <p className="font-medium text-fg">{row.skill}</p>
                      </td>
                      <td className="text-right font-semibold tabular-nums">{row.vendors}</td>
                      <td className="text-right font-semibold tabular-nums text-success">{row.vetted}</td>
                      <td className="text-right font-semibold tabular-nums">{row.active}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(sourceAvailability.vendors === true || skillRows.length > 0) && <AdminTablePagination total={visibleSkillRows.length} page={skillPage} pageSize={skillPageSize} onPageChange={setSkillPage} onPageSizeChange={setSkillPageSize} itemLabel="skills" slug="skill-matrix-pagination" />}
          </>}
          </AdminPanel>}
        </div>
      ) : (
        <div className="ams-team-view" data-ams-feature-slug="time-logs" data-ams-slug="time-logs">
<div data-ams-feature-slug="time-logs-filters">
          

                      <AdminFilterToolbar slug="time-logs-filters" searchValue={timeSearch} onSearchChange={setTimeSearch} searchPlaceholder="Search project, task, user..." searchLabel="Search time logs" activeFilterCount={Number(timeProject!=='all')+Number(timeBillable!=='all')+Number(timePeriodEnabled)} onReset={()=>{clearTimePeriod();setTimeSearch('');setTimeProject('all');setTimeBillable('all');}} actions={<AdminComponentPeriodControl scopeLabel="Entry dates" />}>
            <AdminFilterField label="Project"><CustomSelect stable aria-label="Filter time logs by project"
              value={timeProject}
              onChange={setTimeProject}
              options={[{ value: 'all', label: 'All projects' }, ...projects.map((project) => ({ value: project.id, label: project.name }))]}
              triggerClassName="w-full"
            /></AdminFilterField>
            <AdminFilterField label="Billing classification"><CustomSelect stable aria-label="Filter time logs by billing classification"
              value={timeBillable}
              onChange={setTimeBillable}
              options={[{ value: 'all', label: 'All time types' }, { value: 'billable', label: 'Billable' }, { value: 'non-billable', label: 'Non-billable' }]}
              triggerClassName="w-full"
            /></AdminFilterField>
          </AdminFilterToolbar>
          </div>

          <Drawer
            open={timeFormOpen && canManageTimeLogs}
            onClose={() => { if (!savingTime) setTimeFormOpen(false); }}
            closeOnEscape={!savingTime}
            size="lg"
            title="New time entry"
            description="Record actual delivery time against a project and task."
            footer={(
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setTimeFormOpen(false)} disabled={savingTime}>Cancel</Button>
                <Button type="submit" form="team-time-entry-form" variant="primary" loading={savingTime}>Save entry</Button>
              </div>
            )}
          >
            <form id="team-time-entry-form" onSubmit={saveTimeLog} className="space-y-4 p-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label className="space-y-1.5">
                  <span className="text-[11px] text-muted">Project</span>
                  <CustomSelect value={timeProjectId} onChange={setTimeProjectId} options={[{ value: '', label: 'General' }, ...projects.map((project) => ({ value: project.id, label: project.name }))]} />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[11px] text-muted">Task</span>
                  <input value={timeTask} onChange={(event) => setTimeTask(event.target.value)} placeholder="Task or activity" className="ams-control w-full" />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[11px] text-muted">Duration (minutes)</span>
                  <input type="number" min={1} max={1440} value={timeMinutes} onChange={(event) => setTimeMinutes(Number(event.target.value))} className="ams-control w-full" />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[11px] text-muted">Date</span>
                  <input type="date" value={timeDate} onChange={(event) => setTimeDate(event.target.value)} className="ams-control w-full" />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="space-y-1.5">
                  <span className="text-[11px] text-muted">Notes</span>
                  <input value={timeNotes} onChange={(event) => setTimeNotes(event.target.value)} placeholder="Optional context" className="ams-control w-full" />
                </label>
                <label className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs">
                  <input type="checkbox" checked={timeIsBillable} onChange={(event) => setTimeIsBillable(event.target.checked)} className="accent-accent" />
                  Billable
                </label>
              </div>
            </form>
          </Drawer>

          <AdminPanel slug="time-logs-ledger" title="Time log ledger" description={currentViewDataUnavailable
            ? (filteredLogs.length > 0 ? 'Time log source unavailable. Previously loaded entries remain visible.' : 'Time log data unavailable. Refresh to retry; entry count is not available.')
            : filteredLogs.length + ' entries visible'} className="overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable time log ledger table">
              {filteredLogs.length === 0 ? (
                <div className="min-h-[180px] px-5 py-10 text-center">
                  <Timer size={22} className="mx-auto text-muted" />
                  <p className="mt-3 text-sm font-medium text-fg">{currentViewDataUnavailable ? 'Time log data unavailable' : 'No time logs found'}</p>
                  <p className="mt-1 text-xs text-muted">{currentViewDataUnavailable ? 'The live time log or project source did not return the records needed for this view. Try again if the source remains unavailable.' : 'Adjust the filters or add a time entry.'}</p>
                </div>
              ) : (
                <table className="ams-teams-table min-w-[1040px] table-fixed">
                  <thead><tr>
                    <th className="w-[12%]">Date</th>
                    <th className="w-[25%]">Project & task</th>
                    <th className="w-[18%]">User</th>
                    <th className="w-[12%] text-right">Duration</th>
                    <th className="w-[12%]">Type</th>
                    <th className="w-[17%]">Notes</th>
                    <th className="w-[48px] text-right">Action</th>
                  </tr></thead>
                  <tbody>
                    {pagedTimeLogs.map((log) => (
                      <tr key={log.id} data-ams-slug={log.slug} className="transition-colors hover:bg-bg/40">
                        <td className="tabular-nums text-muted">{formatDate(log.date)}</td>
                        <td>
                          <p className="font-medium text-fg">{log.projectName || 'General'}</p>
                          <p className="mt-1 truncate text-[10px] text-muted">{log.taskTitle || 'General activity'}</p>
                        </td>
                        <td>{log.user ? <ProfileIdentity profile={{ id: log.userId, name: log.user, contextLabel: 'Time entry' }} showRole={false} /> : <span className="text-xs text-muted">—</span>}</td>
                        <td className="text-right font-semibold tabular-nums">{formatHours(log.durationMinutes)}</td>
                        <td><span className="inline-flex rounded-badge border border-line bg-bg px-2 py-1 text-[10px] font-medium text-muted">{log.billable ? 'Billable' : 'Non-billable'}</span></td>
                        <td className="max-w-[260px] truncate text-xs text-muted">{log.notes || '—'}</td>
                        <td>
                          {canManageTimeLogs && (
                            <div className="ams-table-actions">
                              <button type="button" onClick={() => setTimeDeleteTarget(log)} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:border-danger/30 hover:bg-danger/10 hover:text-danger" title="Delete time entry" aria-label="Delete time entry">
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <AdminTablePagination total={filteredLogs.length} page={timePage} pageSize={timePageSize} onPageChange={setTimePage} onPageSizeChange={setTimePageSize} itemLabel="time entries" slug="time-logs-pagination" />
          </AdminPanel>

          <AdminMetricStrip className="gap-4"
                      metrics={[
                        { id: 'tracked',
                          slug: 'time-logs-kpi-tracked', label: 'Tracked time', value: currentViewDataUnavailable ? '—' : formatHours(timeMetrics.total), context: currentViewDataUnavailable ? 'Live source unavailable' : 'Current filters',  icon: <Timer size={15} />, toneClassName: 'text-accent-text' },
                        { id: 'billable',
                          slug: 'time-logs-kpi-billable', label: 'Billable time', value: currentViewDataUnavailable ? '—' : formatHours(timeMetrics.billable), context: currentViewDataUnavailable ? 'Live source unavailable' : 'Billable entries',  icon: <WalletCards size={15} /> },
                        { id: 'entries',
                          slug: 'time-logs-kpi-entries', label: 'Entries', value: currentViewDataUnavailable ? '—' : timeMetrics.entries, context: currentViewDataUnavailable ? 'Live source unavailable' : timeMetrics.contributors + ' contributors',  icon: <CalendarDays size={15} /> },
                        { id: 'contributors',
                          slug: 'time-logs-kpi-contributors', label: 'Contributors', value: currentViewDataUnavailable ? '—' : timeMetrics.contributors, context: currentViewDataUnavailable ? 'Live source unavailable' : 'Users in filtered log',  icon: <UsersRound size={15} /> }
                      ]}
                    />


                    
        </div>
      )}

      </div>

      <Drawer
        slug="team-member-detail-drawer"
        open={Boolean(memberDetail)}
        onClose={() => setMemberDetail(null)}
        title={memberDetail?.name || 'Team Member'}
        description={memberDetail ? 'Team member profile · ' + memberDetail.slug : undefined}
        size="lg"
        footer={(
          <div className="flex justify-end gap-2">
            {canManageProjects&&<Link to="/admin/projects" className="inline-flex min-h-9 items-center rounded-control border border-line bg-panel px-3 text-xs font-medium text-fg hover:bg-bg">Open Projects</Link>}
            {canManageProjects&&<Button type="button" variant="primary" onClick={() => { const member = memberDetail; setMemberDetail(null); setAllocationTarget(member); }}>Allocate</Button>}
          </div>
        )}
      >
        {memberDetail && (
          <div className="ams-drawer-sections">
            <div className="ams-drawer-field-grid">
              <div className="rounded-control border border-line bg-bg p-3">
                <p className="text-[10px] text-muted">Role</p>
                <p className="mt-1 text-sm font-medium text-fg">{memberDetail.role || 'Not assigned'}</p>
              </div>
              <div className="rounded-control border border-line bg-bg p-3">
                <p className="text-[10px] text-muted">Department</p>
                <p className="mt-1 text-sm font-medium text-fg">{memberDetail.division || 'Not assigned'}</p>
              </div>
              <div className="rounded-control border border-line bg-bg p-3">
                <p className="text-[10px] text-muted">Recorded time · 40h reference</p>
                <p className="mt-1 text-sm font-semibold text-fg">{memberAllocation(memberDetail).label} · {memberAllocation(memberDetail).percent === null ? '—' : memberAllocation(memberDetail).percent + '%'}</p>
              </div>
              <div className="rounded-control border border-line bg-bg p-3">
                <p className="text-[10px] text-muted">Slug</p>
                <p className="mt-1 break-all font-mono text-[10px] text-fg">{memberDetail.slug}</p>
              </div>
            </div>
            <div className="rounded-control border border-line bg-bg p-4">
              <p className="text-xs font-medium text-muted">Active Projects</p>
              <div className="mt-2 space-y-2">
                {sourceAvailability.projects !== true ? (
                  <p className="text-xs text-muted">{sourceAvailability.projects === false ? 'Project assignment data unavailable. Refresh to retry.' : 'Loading project assignments.'}</p>
                ) : memberProjects(memberDetail).length ? memberProjects(memberDetail).map((project) => (
                  <div key={project.id} className="flex items-center justify-between gap-3 rounded-control border border-line bg-panel px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-fg">{project.name}</p>
                      <p className="mt-1 text-[10px] text-muted">{project.status || 'Active'}</p>
                    </div>
                    <span className="font-mono text-[10px] text-muted">{project.slug}</span>
                  </div>
                )) : <p className="text-xs text-muted">No active project assignments found.</p>}
              </div>
            </div>
            <div className="rounded-control border border-line bg-bg p-4">
              <p className="text-xs font-medium text-muted">Role focus and linked project technologies</p>
              <p className="mt-1 text-xs text-muted">Context only, not verified individual proficiency.</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {memberCoreSkills(memberDetail).map((skill) => <span key={skill} className="rounded-badge border border-line bg-panel px-2.5 py-1 text-[10px] text-fg">{skill}</span>)}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={Boolean(allocationTarget)}
        onClose={() => {if(!allocationSavingProjectId)setAllocationTarget(null);}}
        slug="team-allocation-editor"
        title="Allocate team member"
        description={allocationTarget ? 'Assign or remove ' + allocationTarget.name + ' from active projects. Time-tracked hours below are historical actuals, not a forecast.' : undefined}
        size="2xl"
        footer={<><DashboardControl to="/admin/projects" variant="action">Open projects</DashboardControl><Button type="button" variant="secondary" onClick={()=>setAllocationTarget(null)} disabled={Boolean(allocationSavingProjectId)}>Close</Button></>}
      >
        {allocationTarget && (
          <div className="ams-billing-editor ams-finance-spend-editor ams-drawer-sections">
            <div className="rounded-control border border-line bg-bg p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-fg">{allocationTarget.name}</p>
                  <p className="mt-1 text-xs text-muted">{allocationTarget.role} · {allocationTarget.division}</p>
                </div>
                <span className="font-mono text-[10px] text-muted">{allocationTarget.slug}</span>
              </div>
              <div className="mt-3">
                <p className="text-[10px] text-muted">Time tracked this week · 40h reference</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-fg">{memberAllocation(allocationTarget).percent === null ? '—' : memberAllocation(allocationTarget).percent + '%'}</p>
              </div>
            </div>
            <div className="rounded-control border border-line bg-bg p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-muted">Project assignment & planned allocation</p>
                <span className="text-[10px] text-muted">{sourceAvailability.projects === true ? memberProjects(allocationTarget).length + ' assigned' : sourceAvailability.projects === false ? 'Assignments unavailable' : 'Loading assignments'}</span>
              </div>
              <p className="mt-1 text-xs leading-4 text-muted">Assign to a project, then set the planned weekly allocation and dates. Leave calendars are not connected.</p>
              <div className="mt-3"><AdminFilterToolbar slug="team-assignments-search" searchValue={assignmentSearch} onSearchChange={setAssignmentSearch} searchLabel="Search available projects" searchPlaceholder="Search project or client" activeFilterCount={0} onReset={()=>setAssignmentSearch('')}/></div>
              <div className="mt-3 space-y-3">
                {sourceAvailability.projects !== true ? (
                  <p className="rounded-control border border-dashed border-line px-3 py-6 text-center text-xs text-muted">{sourceAvailability.projects === false ? 'Project data unavailable. Refresh to retry.' : 'Loading project data.'}</p>
                ) : projects.filter(project=>project.status!=='completed'&&[project.name,project.clientName,project.clientCompany].join(' ').toLowerCase().includes(assignmentSearch.trim().toLowerCase())).length ? projects.filter(project=>project.status!=='completed'&&[project.name,project.clientName,project.clientCompany].join(' ').toLowerCase().includes(assignmentSearch.trim().toLowerCase())).map((project) => {
                  const identifiers = new Set([allocationTarget.id, allocationTarget.name, allocationTarget.username].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean));
                  const memberEntries = Array.isArray(project.teamMembers) ? project.teamMembers.map(String) : [];
                  const isAssigned = memberEntries.some((value) => identifiers.has(value.trim().toLowerCase()));
                  const isLead = identifiers.has(String(project.teamLead || '').trim().toLowerCase());
                  const plan = (project.resourceAllocations || []).find((item) => item.memberId === allocationTarget.id);
                  const key = allocationPlanKey(project.id, allocationTarget.id);
                  const draft = allocationPlanDrafts[key] || {
                    allocationPercent: plan ? String(plan.allocationPercent) : '',
                    startDate: plan?.startDate || project.startDate || dateKey(new Date()),
                    endDate: plan?.endDate || project.targetEndDate || ''
                  };
                  const planned = Boolean(plan);
                  return (
                    <div key={project.id} className="rounded-control border border-line bg-panel px-3 py-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-fg">{project.name}</p>
                          <p className="mt-1 text-[10px] text-muted">{project.clientName || project.clientCompany || 'Client not linked'} · {project.status || 'Active'} · Due {formatDate(project.targetEndDate || '')}</p>
                          <p className="mt-1 text-[10px] text-muted">{planned ? 'Planned at ' + plan.allocationPercent + '% from ' + formatDate(plan.startDate) + ' to ' + formatDate(plan.endDate) : 'No dated allocation plan saved'}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className={'rounded-badge border px-2 py-1 text-[10px] font-medium ' + (isLead || isAssigned ? 'border-success/20 bg-success/10 text-success' : 'border-line bg-bg text-muted')}>{isLead ? 'Project lead' : isAssigned ? 'Assigned' : 'Unassigned'}</span>
                          <Button type="button" variant={isAssigned ? 'secondary' : 'primary'} className="h-8 px-2 text-[10px]" onClick={() => void toggleProjectAssignment(project)} disabled={!canManageProjects || isLead || Boolean(allocationSavingProjectId)} loading={allocationSavingProjectId === project.id}>{isLead ? 'Lead' : isAssigned ? 'Remove' : 'Assign'}</Button>
                        </div>
                      </div>
                      {(isAssigned || isLead) && (
                        <div className="mt-3 ams-drawer-field-grid">
                          <label className="ams-accounting-field">
                            <span className="text-[10px] text-muted">Planned weekly allocation (%)</span>
                            <input type="number" min="1" max="100" step="1" value={draft.allocationPercent} onChange={(event) => updateAllocationPlanDraft(key, { allocationPercent: event.target.value })} className="ams-control w-full" placeholder="1–100" aria-label={'Planned allocation percentage for ' + project.name} disabled={!canManageProjects} />
                          </label>
                          <label className="ams-accounting-field">
                            <span className="text-[10px] text-muted">Plan start</span>
                            <CustomDatePicker stableDrawer type="date" value={draft.startDate} onChange={value=>updateAllocationPlanDraft(key,{startDate:value})} className="w-full" triggerClassName="h-10 min-h-10" aria-label={'Allocation start date for ' + project.name} disabled={!canManageProjects}/>
                          </label>
                          <label className="ams-accounting-field">
                            <span className="text-[10px] text-muted">Plan end</span>
                            <CustomDatePicker stableDrawer type="date" value={draft.endDate} min={draft.startDate || undefined} onChange={value=>updateAllocationPlanDraft(key,{endDate:value})} className="w-full" triggerClassName="h-10 min-h-10" aria-label={'Allocation end date for ' + project.name} disabled={!canManageProjects}/>
                          </label>
                          <div className="flex items-end">
                            <Button type="button" variant="secondary" className="h-10 min-h-10 w-full justify-center" onClick={() => void saveResourcePlan(project)} disabled={!canManageProjects || Boolean(allocationSavingProjectId)} loading={allocationSavingProjectId === project.id}>{planned ? 'Update plan' : 'Save plan'}</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }) : <p className="rounded-control border border-dashed border-line px-3 py-6 text-center text-xs text-muted">No active projects match this search.</p>}
              </div>
            </div>

          </div>
        )}
      </Drawer>

      <Drawer
        open={vendorFormOpen}
        onClose={() => !savingVendor && setVendorFormOpen(false)}
        title={editingVendor ? 'Edit vendor' : 'Add vendor'}
        description="Maintain the vendor directory using the existing AMS vendor record."
        size="3xl"
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setVendorFormOpen(false)} disabled={savingVendor}>Cancel</Button>
            <Button type="submit" form="team-vendor-form" variant="primary" loading={savingVendor}>{editingVendor ? 'Save changes' : 'Create vendor'}</Button>
          </>
        )}
      >
        <form id="team-vendor-form" onSubmit={saveVendor} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Name</span><input value={vendorForm.name} onChange={(event) => setVendorForm((current) => ({ ...current, name: event.target.value }))} className="ams-control w-full" required /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Company</span><input value={vendorForm.companyName} onChange={(event) => setVendorForm((current) => ({ ...current, companyName: event.target.value }))} className="ams-control w-full" /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Email</span><input type="email" value={vendorForm.email} onChange={(event) => setVendorForm((current) => ({ ...current, email: event.target.value }))} className="ams-control w-full" required /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Phone</span><input value={vendorForm.phone} onChange={(event) => setVendorForm((current) => ({ ...current, phone: event.target.value }))} className="ams-control w-full" /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Type</span><CustomSelect stable aria-label="Type" value={vendorForm.type} onChange={(value) => setVendorForm((current) => ({ ...current, type: value as VendorType }))} options={Object.keys(vendorTypeLabel).map((value) => ({ value, label: vendorTypeLabel[value as VendorType] }))} /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Primary capability</span><CustomSelect stable aria-label="Primary capability" value={vendorForm.primaryCategory} onChange={(value) => setVendorForm((current) => ({ ...current, primaryCategory: value as AgencyVendor['primaryCategory'] }))} options={['Frontend Dev', 'Backend Dev', 'UI/UX Design', 'DevOps & Cloud', 'SEO & Copy', '3D & Motion', 'Legal & Accounting'].map((value) => ({ value, label: value }))} /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Hourly rate</span><input type="number" min={0} value={vendorForm.hourlyRate} onChange={(event) => setVendorForm((current) => ({ ...current, hourlyRate: Number(event.target.value) }))} className="ams-control w-full" /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Rating</span><input type="number" min={0} max={5} step={0.1} value={vendorForm.rating} onChange={(event) => setVendorForm((current) => ({ ...current, rating: Number(event.target.value) }))} className="ams-control w-full" /></label>
            <label className="space-y-1.5 sm:col-span-2"><span className="text-[11px] text-muted">Skills</span><input value={vendorForm.skills} onChange={(event) => setVendorForm((current) => ({ ...current, skills: event.target.value }))} placeholder="React, TypeScript, Tailwind CSS" className="ams-control w-full" /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Location</span><input value={vendorForm.location} onChange={(event) => setVendorForm((current) => ({ ...current, location: event.target.value }))} className="ams-control w-full" /></label>
            <label className="space-y-1.5"><span className="text-[11px] text-muted">Status</span><CustomSelect stable aria-label="Status" value={vendorForm.status} onChange={(value) => setVendorForm((current) => ({ ...current, status: value as VendorStatus }))} options={Object.keys(vendorStatusLabel).map((value) => ({ value, label: vendorStatusLabel[value as VendorStatus] }))} /></label>
            <label className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs sm:col-span-2"><input type="checkbox" checked={vendorForm.isVetted} onChange={(event) => setVendorForm((current) => ({ ...current, isVetted: event.target.checked }))} className="accent-accent" /> Vetted</label>
            <label className="space-y-1.5 sm:col-span-2"><span className="text-[11px] text-muted">Notes</span><textarea value={vendorForm.notes} onChange={(event) => setVendorForm((current) => ({ ...current, notes: event.target.value }))} rows={3} className="ams-control w-full" /></label>
          </div>

        </form>
      </Drawer>

      <Drawer
        slug="team-vendor-detail-drawer"
        open={Boolean(vendorDetail)}
        onClose={() => setVendorDetail(null)}
        title={vendorDetail?.companyName || vendorDetail?.name || 'Vendor'}
        description={(vendorDetail?.primaryCategory || '') + (vendorDetail ? ' · ' + vendorDetail.slug : '')}
        size="xl"
        footer={(
          <div className="flex flex-wrap justify-end gap-2">
            {vendorDetail?.portfolioUrl && <a href={vendorDetail.portfolioUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-panel px-3 text-xs text-muted hover:bg-bg hover:text-fg"><ExternalLink size={14} />Portfolio</a>}
            {vendorDetail?.githubUrl && <a href={vendorDetail.githubUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-panel px-3 text-xs text-muted hover:bg-bg hover:text-fg"><ExternalLink size={14} />GitHub</a>}
            {canManageVendors && vendorDetail && <Button type="button" variant="primary" icon={<Edit3 size={14} />} onClick={() => { const vendor = vendorDetail; setVendorDetail(null); openVendorForm(vendor); }}>Edit vendor</Button>}
          </div>
        )}
      >
        {vendorDetail && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Contact</p><p className="mt-1 text-sm font-medium text-fg">{vendorDetail.name}</p><p className="mt-1 text-xs text-muted">{vendorDetail.email}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Commercial</p><p className="mt-1 text-sm font-medium tabular-nums text-fg">{formatNativeAmount(vendorDetail.hourlyRate, vendorDetail.currency)}/hr</p><p className="mt-1 text-xs text-warning">{vendorDetail.rating.toFixed(1)} rating</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Location</p><p className="mt-1 text-sm text-fg">{vendorDetail.location || 'Not set'}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Status</p><div className="mt-1 flex flex-wrap gap-1.5"><span className={'inline-flex rounded-badge border px-2 py-1 text-[10px] font-semibold ' + vendorStatusTone[vendorDetail.status]}>{vendorStatusLabel[vendorDetail.status]}</span>{(vendorDetail.isVetted ?? true) && <span className="inline-flex rounded-badge border border-accent/20 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent-text">Vetted</span>}</div></div>
            </div>
            <div className="rounded-control border border-line bg-bg p-4">
              <p className="text-xs font-medium text-muted">Skills</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{vendorDetail.skills.map((skill) => <span key={skill} className="rounded-chip border border-line bg-panel px-2.5 py-1 text-[10px] text-muted">{skill}</span>)}</div>
            </div>
            {vendorDetail.contracts.length > 0 && (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable vendor contracts table">
                <table className="ams-teams-table min-w-[640px] border-separate border-spacing-0 text-xs align-middle">
                  <thead><tr><th>Contract</th><th>Period</th><th>Rate</th><th>Status</th></tr></thead>
                  <tbody>{vendorDetail.contracts.map((contract) => <tr key={contract.id}><td className="font-medium text-fg">{contract.title}</td><td className="tabular-nums text-muted">{formatDate(contract.startDate)}{contract.endDate ? ' · ' + formatDate(contract.endDate) : ''}</td><td className="tabular-nums text-fg">{formatNativeAmount(contract.rateAmount, contract.currency)}</td><td><span className="rounded-badge border border-line bg-bg px-2 py-1 text-[10px] text-muted">{contract.status}</span></td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(vendorDeleteTarget)}
        onClose={() => { if (!vendorDeleteLoading) setVendorDeleteTarget(null); }}
        loading={vendorDeleteLoading}
        title="Delete vendor"
        description={vendorDeleteTarget ? 'Remove ' + vendorDeleteTarget.name + ' from the vendor directory.' : 'Remove this vendor from the directory.'}
        confirmLabel="Delete"
        onConfirm={() => void deleteVendor()}
      />

      <ConfirmDialog
        open={Boolean(timeDeleteTarget)}
        onClose={() => { if (!timeDeleteLoading) setTimeDeleteTarget(null); }}
        loading={timeDeleteLoading}
        title="Delete time entry"
        description={timeDeleteTarget ? (timeDeleteTarget.projectName || 'General') + ' · ' + (timeDeleteTarget.taskTitle || 'General activity') + ' · ' + formatHours(timeDeleteTarget.durationMinutes) : 'Remove this time entry.'}
        confirmLabel="Delete"
        onConfirm={() => void deleteTimeLog()}
      />
    </AdminPageShell>
  );
};
