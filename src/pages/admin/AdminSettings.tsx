import {OwnSessionsWorkspace} from '../../components/admin/OwnSessionsWorkspace';
import {InfoDisclosureSummary} from '../../components/ui/InfoDisclosureSummary';
import {apiRequest} from '../../lib/apiClient';
import {useLiveRefresh,useLiveSyncStatus} from '../../lib/liveWorkspace';
import { ACCESS_LEVELS, ACCESS_PROFILES, businessRolesForLevel, displayAccessIdentity, type AccessLevel, type BusinessRole } from '../../lib/amsAccessPolicy';
import {WorkspaceReferenceSettings} from '../../components/admin/ReferenceCurrencyControls';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './AdminSettingsWorkspace.css';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Clock3,
  Database,
  Download,
  FileCheck2,
  KeyRound,
  Layers,
  Landmark,
  Lock,
  Palette,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { AdminMetricCard, AdminMetricStrip, AdminPanel, AdminStatusBadge, AdminModuleHeader, AdminModuleNotice, AdminPageShell, AdminSectionTabs, AdminWorkspaceTabs, AdminTablePagination, AdminWorkspaceNavigationContext, AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';
import {
  AdminAccount,
  StakeholderPermissions,
  SecurityAuditLog,
  createAdminAccount,
  deleteAdminAccount,
  getAdminSession,
  getStoredAdminCredentials,
  isMasterAdministrator,
  updateAdminCredentials,
  cacheAdminSession
} from '../../lib/adminAuth';
import { SiteMetaSettings } from '../../lib/cmsStore';
import { api } from '../../lib/apiClient';
import { AdminFilterField, AdminFilterToolbar } from '../../components/admin/AdminFilterToolbar';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { DashboardControl } from '../../components/admin/DashboardControls';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { createQrCode, qrCodeToPath } from '../../lib/qrcodegen';
import { visibleSettingsGroups, resolveSettingsWorksheet, worksheetHref } from '../../lib/settingsCatalog';
import { SettingsSearch, SettingsConfigurationWorkspace, NotificationChannelsWorkspace, NotificationDeliveryHistoryWorkspace } from '../../components/admin/SettingsConfigurationWorkspace';
import { SettingsEditorSection, SettingsField } from '../../components/admin/SettingsEditorPrimitives';

type SettingsTab = 'overview' | 'audit' | 'security' | 'integrations';
type IntegrationView = 'overview' | 'website-cms' | 'kopra-h2h' | 'diagnostics';
type SystemView = 'status' | 'migrations' | 'backups';
type AccessView = 'accounts' | 'roles' | 'security';
const kopraSections = [
  { key: 'status', label: 'Overview & Status' },
  { key: 'connection', label: 'Connection & Environment' },
  { key: 'accounts', label: 'Accounts & Mapping' },
  { key: 'sync', label: 'Synchronization & Diagnostics' },
  { key: 'audit', label: 'Audit Trail' },
] as const;
const kopraUrl = '/admin/settings?tab=integrations&integration=kopra-h2h';
const permissionGroups: { title: string; items: [keyof StakeholderPermissions, string][] }[] = [
  { title: 'Finance', items: [['canViewFinancials', 'View financial records'], ['canManageInvoices', 'Manage invoices'], ['canApproveBudgets', 'Approve budgets']] },
  { title: 'Clients & delivery', items: [['canManageCrm', 'Manage inquiries & client relationships'], ['canAccessAssignedSales', 'Additional assigned Sales access'], ['canManageClients', 'Manage clients'], ['canManageProjects', 'Manage projects'], ['canManageKanbanTasks', 'Manage tasks'], ['canManageVendors', 'Manage vendors']] },
  { title: 'Website & administration', items: [['canManageCmsContent', 'Manage website content'], ['canAccessServerAndApi', 'Access server & API settings'], ['canRunDataMigration', 'Run data migrations'], ['canViewSecurityAuditLogs', 'View security audit logs'], ['canManageAdminAccounts', 'Manage admin accounts']] },
];
type AuditOutcome = 'all' | 'success' | 'attention';
type AuditLogDetail = SecurityAuditLog & { actorRole?: string; userAgent?: string };

type BackupRecord = {
  createdAt: string;
  sizeBytes: number;
};

type SecurityStatus = {
  encryptionAtRest: boolean;
  privateDocumentEncryption: boolean;
  mfaRequired: boolean;
  activeUserCount: number;
  mfaEnabledCount: number;
  mfaCoveragePercent: number;
  backupCount: number;
  latestBackupAt: string | null;
  latestBackupAgeMinutes: number | null;
  backupFresh: boolean;
  backupIntegrity: {
    valid: boolean;
    checkedAt: string;
    latestName?: string;
    reason?: string;
  };
  restoreVerified: boolean | null;
  restoreVerifiedAt: string | null;
};

// Readiness presentation consumes the existing server response; it never computes readiness locally.
type ProductionReadiness = {
  productionReady: boolean;
  gates: Record<string, boolean>;
  status?: {
    datasource?: string;
    reason?: string;
    migrations?: { requiredMigrationCount: number; required: string[]; applied: string[]; checksumComplete: boolean; complete: boolean; error?: string | null };
  };
};

const formatUtc = (value?: string | null) => {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC'
  }).format(date) + ' UTC';
};

const formatSize = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, index);
  return value >= 10 || index === 0 ? value.toFixed(0) + ' ' + units[index] : value.toFixed(2) + ' ' + units[index];
};

const archiveIdentifier = (createdAt: string, index: number) => {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return 'ams_prod_snapshot_' + String(index + 1).padStart(2, '0') + '.tar.zst';
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, '');
  return 'ams_prod_snapshot_' + stamp + '.tar.zst';
};

const statusClasses = {
  success: 'border-success/20 bg-success/10 text-success',
  warning: 'border-warning/20 bg-warning/10 text-warning',
  danger: 'border-danger/20 bg-danger/10 text-danger',
  info: 'border-info/20 bg-info/10 text-info',
  neutral: 'border-line bg-bg text-muted'
} as const;

const StatusBadge: React.FC<{
  tone?: keyof typeof statusClasses;
  label: string;
  icon?: React.ReactNode;
}> = ({ tone = 'neutral', label, icon }) => (
  <AdminStatusBadge tone={tone} icon={icon || <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}>{label}</AdminStatusBadge>
);

const accountMfaLabel = (value: boolean | undefined) =>
  value === true ? 'Enabled' : value === false ? 'Not configured' : 'Not reported';

const accountMfaTone = (value: boolean | undefined): keyof typeof statusClasses =>
  value === true ? 'success' : value === false ? 'warning' : 'neutral';

const SummaryCard: React.FC<{
  label: string;
  value: string;
  context: string;
  status: string;
  tone: keyof typeof statusClasses;
  icon: React.ReactNode;
}> = ({ label, value, context, status, tone, icon }) => (
  <AdminMetricCard label={label} value={value} context={context} icon={icon} change={<StatusBadge tone={tone} label={status} />}
    toneClassName={tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'info' ? 'text-info' : 'text-muted'} />
);

const MigrationWorkspace: React.FC<{readiness: ProductionReadiness | null; loading: boolean; stale: boolean; onRefresh: () => void}> = ({readiness, loading, stale, onRefresh}) => {
  const migration = readiness?.status?.migrations;
  const known = Boolean(migration && !migration.error && Array.isArray(migration.required) && Array.isArray(migration.applied));
  const versions = known && migration ? [...new Set([...migration.required, ...migration.applied])] : [];
  return <>
    <AdminMetricStrip className="ams-settings-metric-strip" metrics={[
      {label:'Required migrations',value:known ? String(migration!.requiredMigrationCount) : '—',context:'Server migration manifest',icon:<Layers size={15}/>},
      {label:'Applied migrations',value:known ? String(migration!.applied.length) : '—',context:'Database migration history',icon:<Database size={15}/>},
      {label:'Checksum validation',value:known ? (migration!.checksumComplete ? 'Verified' : 'Review required') : 'Not reported',context:'Server integrity result',icon:<FileCheck2 size={15}/>},
      {label:'Migration readiness',value:known ? (migration!.complete ? 'Ready' : 'Review required') : 'Not reported',context:'Current server gate',icon:<ShieldCheck size={15}/>},
    ]}/>
    <AdminPanel title="Migration register" description="Read-only required and applied versions from production readiness." actions={(stale||!readiness&&!loading)?<Button variant="secondary" onClick={onRefresh} loading={loading} icon={<Activity size={15}/>}>Retry status</Button>:undefined} className="ams-overview-panel" bodyClassName="min-w-0">
      {loading && <div className="px-4 py-3 text-xs text-muted" role="status">Refreshing migration evidence…</div>}
      {stale && <div className="px-4 py-3 text-xs text-warning" role="status">Some system checks could not refresh. Review the source status before relying on these results.</div>}
      {!known || !versions.length ? <DashboardEmptyState inset eyebrow="Migration register" icon={<Database size={17}/>} title={loading ? 'Checking migration status' : known ? 'No versions returned' : 'Migration evidence unavailable'} description={known ? 'The server did not return migration versions.' : 'Required and applied versions cannot be verified from the current response.'}/> :
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Migration versions">
          <table className="settings-system-table w-full"><thead><tr><th>Version</th><th>Required</th><th>Applied</th><th>Status</th></tr></thead>
            <tbody>{versions.map(version => { const required = migration!.required.includes(version); const applied = migration!.applied.includes(version); return <tr key={version}><td className="font-mono text-xs text-fg">{version}</td><td>{required ? 'Yes' : 'No'}</td><td>{applied ? 'Yes' : 'No'}</td><td><AdminStatusBadge tone={required && applied ? 'neutral' : 'warning'}>{required && applied ? 'Applied' : required ? 'Pending' : 'Extra version'}</AdminStatusBadge></td></tr>; })}</tbody>
          </table>
        </div>}
    </AdminPanel>
  </>;
};

type KopraSection = typeof kopraSections[number]['key'];
const KopraSettingsPreview: React.FC<{activeSection: KopraSection}> = ({activeSection}) => {
  const [preparation,setPreparation]=useState<{state:string;networkEnabled:boolean;fsdVerified:boolean;bankUatVerified:boolean;profiles:Array<{profile:string;configured:number;required:number}>}|null>(null);
  const [preparationError,setPreparationError]=useState(false);
  useEffect(()=>{let active=true;void apiRequest<any>('/api/integrations/kopra/preparation').then(r=>{if(!active)return;if(r.success&&r.data?.state==='disabled')setPreparation(r.data);else setPreparationError(true);});return()=>{active=false;};},[]);

  const fields = (rows: [string, string][]) => <dl className="divide-y divide-line">{rows.map(([label, value]) => <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3"><dt className="text-xs text-muted">{label}</dt><dd className="text-xs font-medium text-fg">{value}</dd></div>)}</dl>;
  const unavailableRegister = (title: string, description: string, cols: string[], empty: string) => (
    <AdminPanel title={title} description={description} className="ams-overview-panel" actions={<AdminStatusBadge tone="neutral">Source not connected</AdminStatusBadge>}>
      <div className="overflow-x-auto" role="region" tabIndex={0} aria-label={title}><table className="settings-system-table min-w-max w-full"><thead><tr>{cols.map(col => <th key={col}>{col}</th>)}</tr></thead><tbody><tr><td colSpan={cols.length}><DashboardEmptyState eyebrow={title} icon={<Landmark size={17}/>} title={empty} description="No provider evidence is available. This is not a confirmed empty register."/></td></tr></tbody></table></div>
    </AdminPanel>
  );
  return <section className="space-y-4 min-w-0" data-ams-feature-slug="settings-kopra-preview">
    <AdminModuleNotice tone="warning"><strong>Integration preparation · mock only.</strong> Kopra is not connected. Local adapter, protected staging records and mock validation are prepared; official bank FSD/TSD, credentials, UAT and activation are still pending. No bank calls, credential changes or transfers are enabled.</AdminModuleNotice>
    <AdminSectionTabs ariaLabel="Kopra integration sections" activeKey={activeSection} overflow="scroll" items={kopraSections.map(section => ({...section, to: kopraUrl + '&kopra=' + section.key}))}/>
    {activeSection === 'status' && <>
      <AdminMetricStrip className="ams-settings-metric-strip" metrics={[
        { label:'Connection', value:'Not connected', context:'Mock preparation only; activation pending', icon:<Landmark size={15}/> },
        { label:'Environment', value:'Not verified', context:'No verified environment', icon:<Layers size={15}/> },
        { label:'Mapped accounts', value:'—', context:'Source not connected', icon:<Database size={15}/> },
        { label:'Last synchronization', value:'—', context:'No provider result', icon:<Clock3 size={15}/> },
      ]}/>
      <div className="grid gap-3 lg:grid-cols-2 items-stretch">
        <AdminPanel title="Integration readiness" description="Provider activation prerequisites." className="ams-overview-panel" bodyClassName="px-4 py-2">
          {fields([['Service agreement','Not verified'],['Approved test environment','Not verified'],['Connection & credentials','Bank-provided profiles pending'],['Local adapter','Mock validation prepared'],['FSD / TSD','Not verified'],['Account mapping','Not available'],['Production approval','Not verified']])}
        </AdminPanel>
        <AdminPanel title="Banking operations" description="Manual finance workflow remains available." className="ams-overview-panel" bodyClassName="p-4 space-y-3">
          <p className="text-xs text-muted">Live balances, statements, beneficiary checks and transfers require verified provider activation. Continue recording completed transactions manually in Finance.</p>
          <DashboardControl to={kopraUrl+'&kopra=connection'} className="ams-dashboard-card-action">Review connection prerequisites</DashboardControl>
        </AdminPanel>
      </div>
    </>}
    {activeSection === 'connection' && <div className="grid gap-3 lg:grid-cols-2 items-stretch">
      <AdminPanel title="Connection & environment" description="Environment and service settings are server-owned." className="ams-overview-panel" bodyClassName="p-4 space-y-3">
        <label className="block"><span className="mb-1 block text-xs text-muted">Environment</span><input className="ams-control w-full" value="Not verified" readOnly/></label>
        <label className="block"><span className="mb-1 block text-xs text-muted">Service activation</span><input className="ams-control w-full" value="Pending provider enrollment" readOnly/></label>
        <label className="block"><span className="mb-1 block text-xs text-muted">Incident / submission control</span><input className="ams-control w-full" value="Submission disabled; separate owner release required" readOnly/></label>
        <Button variant="secondary" disabled icon={<Activity size={15}/>}>Test connection</Button>
      </AdminPanel>
      <AdminPanel title="Credential & certificate status" description="Secret values must remain on the server." className="ams-overview-panel" bodyClassName="px-4 py-2">
        {fields([['Credential configuration','Provisioning pending'],['Certificate expiry','Not reported'],['Network authorization','Not verified'],['Production enablement','Unavailable'],...(preparation?.profiles||[]).map(p=>[p.profile+' fields',p.configured+' / '+p.required+' configured (not verified)'] as [string,string])])}
        {preparationError&&<AdminModuleNotice tone="warning">Server preparation status unavailable. No bank connection or activation is inferred.</AdminModuleNotice>}
        {preparation&&<AdminModuleNotice tone="info">Delivery disabled by release guard. Configuration presence alone is not a verified connection.</AdminModuleNotice>}
        <AdminModuleNotice tone="info">Credential entry, rotation and production activation will only be available through an approved server-managed configuration.</AdminModuleNotice>
      </AdminPanel>
    </div>}
    {activeSection === 'accounts' && <>
      {unavailableRegister('Authorized account mapping','Map provider accounts to existing Finance bank account records.', ['Bank account (masked)','Currency','Finance account','Mapping status'], 'Account mapping unavailable')}
    </>}
    {activeSection === 'sync' && <>
      <div className="grid gap-3 lg:grid-cols-2 items-stretch">
        <AdminPanel title="Synchronization policy" description="Provider-supported schedules and checkpoints." className="ams-overview-panel" bodyClassName="px-4 py-2">{fields([['Balance inquiry','Not activated'],['Statement synchronization','Not activated'],['Last checkpoint','Not reported'],['Callback status','Not reported']])}</AdminPanel>
        <AdminPanel title="Connection diagnostics" description="Redacted service results only." className="ams-overview-panel" bodyClassName="px-4 py-2">{fields([['Last connection test','Not reported'],['Last successful sync','Not reported'],['Incident mode','Not available']])}</AdminPanel>
      </div>
      {unavailableRegister('Synchronization history','Provider responses and redacted diagnostics.', ['Time','Service','Reference','Outcome'], 'Diagnostics source unavailable')}
    </>}
    {activeSection === 'audit' && unavailableRegister('Integration audit trail','Read-only history of authorized configuration events.', ['Timestamp','Actor','Event','Outcome'], 'Integration audit source unavailable')}
  </section>;
};

export const AdminSettings: React.FC = () => {
  const { matchesDate, value: reportPeriodValue, enabled: reportPeriodEnabled, clearFilter: clearAuditPeriod } = useReportingPeriod();
  const [searchParams, setSearchParams] = useSearchParams();
  const session = getAdminSession();
  const storedCreds = getStoredAdminCredentials() ?? {
    username: '',
    email: '',
    displayName: '',
    role: 'Unknown',
    division: 'Operations',
    mfaEnabled: false
  };

  const isSuperAdmin = isMasterAdministrator(session?.user);
  const canAccessServer =
    isSuperAdmin ||
    Boolean(session?.user?.permissions?.canAccessServerAndApi);
  const canManageAdminAccounts =
    isSuperAdmin ||
    Boolean(session?.user?.permissions?.canManageAdminAccounts);
  const canViewAuditLogs =
    isSuperAdmin ||
    Boolean(session?.user?.permissions?.canViewSecurityAuditLogs);
  const isCurrentMaster = isSuperAdmin;
  // Users who must enroll in MFA can reach their own security setup without admin-management permissions.
  const mfaSetupRequired = searchParams.get('mfaRequired') === '1' || session?.user?.mfaEnabled !== true;
  const normalizeTab = (value: string | null): SettingsTab => {
    if (value === 'audit') return 'audit';
    if (value === 'security' || value === 'profile' || value === 'rbac') return 'security';
    if (value === 'integrations' || value === 'branding' || value === 'api') return 'integrations';
    return 'overview';
  };

  const requestedTabParam = searchParams.get('tab');
  const requestedTab = normalizeTab(requestedTabParam);
  const requestedIntegration = searchParams.get('integration');
  const hasIntegrationParameter = searchParams.has('integration');
  const integrationView: IntegrationView = requestedIntegration === 'website-cms' || requestedIntegration === 'kopra-h2h' || requestedIntegration==='diagnostics' ? requestedIntegration : 'overview';
  const systemParam = searchParams.get('system');
  const systemView: SystemView = systemParam === 'migrations' || systemParam === 'backups' ? systemParam : 'status';
  const accessParam = searchParams.get('access');
  const accessView: AccessView = mfaSetupRequired || !canManageAdminAccounts || requestedTabParam === 'profile' || accessParam === 'security'
    ? 'security' : accessParam === 'roles' || requestedTabParam === 'rbac' ? 'roles' : 'accounts';
  const kopraSection = kopraSections.find(section => section.key === searchParams.get('kopra'))?.key ?? 'status';
  const fallbackTab: SettingsTab = canAccessServer ? 'overview' : canViewAuditLogs ? 'audit' : (mfaSetupRequired || canManageAdminAccounts) ? 'security' : 'overview';

  const activeTab: SettingsTab = mfaSetupRequired ? 'security' :
      ((requestedTab === 'overview' || requestedTab === 'integrations') && !canAccessServer) ||
      (requestedTab === 'audit' && !canViewAuditLogs) ||
      (requestedTab === 'security' && !mfaSetupRequired && !canManageAdminAccounts && !canAccessServer)
        ? fallbackTab
        : requestedTab;

  const settingsGroups = visibleSettingsGroups({canAccessServer,canManageAdminAccounts,canViewAuditLogs,mfaSetupRequired});
  const selection = resolveSettingsWorksheet(settingsGroups,searchParams,activeTab);
  const activeGroup = selection?.group;
  const activeWorksheet = selection?.worksheet;
  const liveStatus = useLiveSyncStatus();
  const isReferenceSettings = activeGroup?.key==='finance' && activeWorksheet?.key==='currency';
  const isPreview = Boolean(activeWorksheet && activeWorksheet.layout !== 'existing');
  const isNotifications = activeGroup?.key === 'notifications' && activeWorksheet?.key === 'channels';
  const isDeliveryHistory=activeGroup?.key==='notifications'&&activeWorksheet?.key==='delivery-history';
  const isOwnSessions=activeGroup?.key==='security'&&activeWorksheet?.key==='devices';
  const isAccountLifecycle=activeGroup?.key==='security'&&activeWorksheet?.key==='account-lifecycle';
  const isExisting = !isPreview && !isNotifications && !isDeliveryHistory && !isOwnSessions && !isAccountLifecycle;

  useEffect(() => {
    const invalidIntegration = hasIntegrationParameter && (activeTab !== 'integrations' || (requestedIntegration !== 'website-cms' && requestedIntegration !== 'kopra-h2h' && requestedIntegration!=='diagnostics'));
    const invalidSystem = systemParam !== null && (activeTab !== 'overview' || !['status', 'migrations', 'backups'].includes(systemParam));
    const invalidAccess = accessParam !== null && (activeTab !== 'security' || !['accounts', 'roles', 'security'].includes(accessParam));
    const invalidKopra = searchParams.has('kopra') && (activeTab !== 'integrations' || integrationView !== 'kopra-h2h' || !kopraSections.some(section => section.key === searchParams.get('kopra')));
    const scopedGroup = searchParams.get('settingsGroup'), scopedSheet = searchParams.get('worksheet');
    const invalidScope = Boolean((scopedGroup && activeGroup?.key !== scopedGroup) || (scopedSheet && (!scopedGroup || activeWorksheet?.key !== scopedSheet)));
    if (activeTab !== requestedTab || (requestedTabParam !== null && requestedTabParam !== activeTab) || invalidIntegration || invalidSystem || invalidAccess || invalidKopra || invalidScope) {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        next.set('tab', activeTab);
        if (invalidIntegration) next.delete('integration');
        if (invalidSystem) next.delete('system');
        if (invalidAccess) next.delete('access');
        if (invalidKopra) next.delete('kopra');
        if (invalidScope) { next.delete('settingsGroup'); next.delete('worksheet'); }
        if (activeTab === 'security' && requestedTabParam === 'profile') next.set('access', 'security');
        if (activeTab === 'security' && requestedTabParam === 'rbac') next.set('access', 'roles');
        return next;
      }, { replace: true });
    }
  }, [activeTab, requestedTab, requestedTabParam, hasIntegrationParameter, requestedIntegration, integrationView, systemParam, accessParam, activeGroup?.key, activeWorksheet?.key, searchParams, setSearchParams]);

  const [settingsQuery,setSettingsQuery] = useState('');
  const categoryItems = settingsGroups.map(group=>({key:group.key,label:group.label,to:worksheetHref(group,group.worksheets[0]),slug:'settings-group-'+group.key}));
  const worksheetItems = activeGroup?.worksheets.map(sheet=>({key:sheet.key,label:sheet.label,to:worksheetHref(activeGroup,sheet),slug:'settings-worksheet-'+sheet.key})) ?? [];
  useEffect(()=>{setSettingsQuery('')},[activeGroup?.key,activeWorksheet?.key]);

  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [backupLoadError, setBackupLoadError] = useState<string | null>(null);
  const [backupRetentionDays, setBackupRetentionDays] = useState(0);
  const [backupIntegrity, setBackupIntegrity] = useState<{
    valid: boolean;
    checkedAt?: string;
    latestName?: string;
    reason?: string;
  } | null>(null);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus | null>(null);
  const [notificationStatus, setNotificationStatus] = useState<'available' | 'unavailable' | 'checking'>('checking');
  const [integrationDiagnostics,setIntegrationDiagnostics]=useState<Awaited<ReturnType<typeof api.system.integrationDiagnostics>>['data']|null>(null);
  const [diagnosticsLoading,setDiagnosticsLoading]=useState(false);
  const [diagnosticsError,setDiagnosticsError]=useState(false);
  const [productionReadiness, setProductionReadiness] = useState<ProductionReadiness | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [integrityLoading, setIntegrityLoading] = useState(false);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [overviewMessage, setOverviewMessage] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);
  const [overviewLoadError, setOverviewLoadError] = useState<string | null>(null);

  const reportedDatasource = productionReadiness?.status?.datasource?.trim();
  const integrationDatasourceLabel = reportedDatasource || (overviewLoading && !productionReadiness ? 'Checking…' : 'Not reported');
  const documentStorageGate = productionReadiness?.gates?.documentStorage;
  const documentVaultLabel = documentStorageGate === true
    ? 'Ready'
    : documentStorageGate === false
      ? 'Review required'
      : overviewLoading
        ? 'Checking…'
        : 'Not reported';
  const backupRecoveryState: 'verified' | 'review' | 'unknown' =
    securityStatus?.backupFresh === true
      && securityStatus.backupIntegrity.valid === true
      && securityStatus.restoreVerified === true
      ? 'verified'
      : securityStatus?.backupFresh === false
        || securityStatus?.backupIntegrity.valid === false
        || securityStatus?.restoreVerified === false
          ? 'review'
          : 'unknown';
  const backupRecoveryLabel = backupRecoveryState === 'verified'
    ? 'Recovery verified'
    : backupRecoveryState === 'review'
      ? 'Review required'
      : overviewLoading
        ? 'Checking…'
        : 'Not verified';

  const [logs, setLogs] = useState<SecurityAuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditActorFilter, setAuditActorFilter] = useState('all');
  const [auditEventFilter, setAuditEventFilter] = useState('all');
  const [auditOutcome, setAuditOutcome] = useState<AuditOutcome>('all');
  const [selectedAuditLog, setSelectedAuditLog] = useState<AuditLogDetail | null>(null);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(10);

  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [roleAccountId, setRoleAccountId] = useState('');
  const roleAccount = accounts.find(account => account.id === roleAccountId) ?? accounts[0];
  const [accountSearch, setAccountSearch] = useState('');
  const [accountRoleFilter, setAccountRoleFilter] = useState('all');
  const [accountStatusFilter, setAccountStatusFilter] = useState<AdminAccount['status'] | 'all'>('all');
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [accountFormMessage, setAccountFormMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [deleteAccountMessage, setDeleteAccountMessage] = useState<string | null>(null);
  const [accountPage, setAccountPage] = useState(1);
  const [accountPageSize, setAccountPageSize] = useState(10);
  const [isAddAccountModalOpen, setIsAddAccountModalOpen] = useState(false);
  const [editingAccount,setEditingAccount]=useState<AdminAccount|null>(null);
  const [profileReviewed,setProfileReviewed]=useState(false);
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);
  const [accountMessage, setAccountMessage] = useState<{ success: boolean; text: string } | null>(null);

  const [newAccName, setNewAccName] = useState('');
  const [newAccUsername, setNewAccUsername] = useState('');
  const [newAccEmail, setNewAccEmail] = useState('');
  const [newAccPassword, setNewAccPassword] = useState('');
  const [newAccLevel,setNewAccLevel] = useState<AccessLevel>('Staff');
  const [assignedSales,setAssignedSales]=useState(false);
  const [newAccStatus,setNewAccStatus]=useState<'active'|'suspended'>('active');
  const [newAccRole,setNewAccRole] = useState<BusinessRole>('Creative Staff');
  const newAccDivision=ACCESS_PROFILES[newAccRole].division;
  useEffect(()=>{setProfileReviewed(false)},[newAccName,newAccLevel,newAccRole,newAccStatus,assignedSales]);

  const [username] = useState(storedCreds.username);
  const [email] = useState(storedCreds.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityStatusMessage, setSecurityStatusMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [securitySaving, setSecuritySaving] = useState(false);

  const [mfaEnabled, setMfaEnabled] = useState(Boolean(storedCreds.mfaEnabled));
  const [mfaMode, setMfaMode] = useState<'idle' | 'setup' | 'disable'>('idle');
  const [mfaSetupData, setMfaSetupData] = useState<{ secret: string; otpAuthUri: string } | null>(null);
  const [mfaSetupCode, setMfaSetupCode] = useState('');
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[] | null>(null);
  const [mfaRecoverySaved, setMfaRecoverySaved] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaMessage, setMfaMessage] = useState<{ success: boolean; text: string } | null>(null);
  const mfaQrCode = useMemo(
    () => (mfaSetupData ? createQrCode(mfaSetupData.otpAuthUri) : null),
    [mfaSetupData]
  );

  const syncSecuritySession = useCallback(async () => {
    try {
      const me = await api.auth.me();
      if (me.success && me.data?.user) {
        cacheAdminSession(me.data.user, session?.rememberMe ?? true);
        setMfaEnabled(Boolean(me.data.user.mfaEnabled));
      }
    } catch {
      // Keep the current UI state when the profile refresh is temporarily unavailable.
    }
  }, [session?.rememberMe]);

  const handleStartMfaSetup = async () => {
    if (mfaLoading || mfaEnabled) return;
    setMfaLoading(true);
    setMfaMessage(null);
    try {
      const res = await api.auth.mfaSetupStart();
      if (!res.success || !res.data?.success || !res.data.secret || !res.data.otpAuthUri) {
        throw new Error(res.error || 'MFA setup could not be started.');
      }
      setMfaSetupData({
        secret: res.data.secret,
        otpAuthUri: res.data.otpAuthUri
      });
      setMfaSetupCode('');
      setMfaRecoveryCodes(null);
      setMfaRecoverySaved(false);
      setMfaMode('setup');
    } catch (error) {
      setMfaMessage({
        success: false,
        text: error instanceof Error ? error.message : 'MFA setup could not be started. Try again.'
      });
    } finally {
      setMfaLoading(false);
    }
  };

  const handleVerifyMfaSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mfaLoading) return;
    const code = mfaSetupCode.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(code)) {
      setMfaMessage({ success: false, text: 'Enter the 6-digit TOTP code from your authenticator app.' });
      return;
    }

    setMfaLoading(true);
    setMfaMessage(null);
    try {
      const res = await api.auth.mfaSetupVerify(code);
      if (!res.success || !res.data?.success || !res.data.mfaEnabled) {
        throw new Error(res.error || 'MFA verification failed. Check the authenticator code and try again.');
      }
      setMfaEnabled(true);
      setMfaRecoveryCodes(Array.isArray(res.data.mfaRecoveryCodes) ? res.data.mfaRecoveryCodes : []);
      setMfaRecoverySaved(false);
      setMfaMode('idle');
      setMfaSetupCode('');
      setMfaMessage({ success: true, text: 'MFA is enabled. Save the recovery codes before leaving this page.' });
      await syncSecuritySession();
    } catch (error) {
      setMfaMessage({
        success: false,
        text: error instanceof Error ? error.message : 'MFA verification failed. Check the code and try again.'
      });
    } finally {
      setMfaLoading(false);
    }
  };

  const handleDisableMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mfaLoading || !mfaEnabled) return;
    if (!mfaDisablePassword || !/^\d{6}$/.test(mfaDisableCode)) {
      setMfaMessage({ success: false, text: 'Enter the current password and 6-digit MFA code to disable MFA.' });
      return;
    }

    setMfaLoading(true);
    setMfaMessage(null);
    try {
      const res = await api.auth.mfaDisable(mfaDisablePassword, mfaDisableCode);
      if (!res.success || !res.data?.success || res.data.mfaEnabled) {
        throw new Error(res.error || 'MFA could not be disabled. Check the password and current MFA code.');
      }
      setMfaEnabled(false);
      setMfaMode('idle');
      setMfaDisablePassword('');
      setMfaDisableCode('');
      setMfaRecoveryCodes(null);
      setMfaMessage({ success: true, text: 'MFA has been disabled for this account.' });
      await syncSecuritySession();
    } catch (error) {
      setMfaMessage({
        success: false,
        text: error instanceof Error ? error.message : 'MFA could not be disabled. Try again.'
      });
    } finally {
      setMfaLoading(false);
    }
  };

  const copyMfaValue = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMfaMessage({ success: true, text: 'Copied to clipboard.' });
    } catch {
      setMfaMessage({ success: false, text: 'Could not copy to clipboard. Copy the value manually.' });
    }
  };

  const downloadRecoveryCodes = () => {
    if (!mfaRecoveryCodes?.length) return;
    const blob = new Blob([mfaRecoveryCodes.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'kapitech-ams-mfa-recovery-codes.txt';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const [metaSettings, setMetaSettings] = useState<SiteMetaSettings>({
    siteTitle: '',
    siteDescription: '',
    contactReceiverEmail: '',
    defaultLanguage: 'en',
    enableLiveChat: false,
    enableSoundAlerts: false,
    maintenanceMode: false
  });
  const [metaSaving, setMetaSaving] = useState(false);
  const [metaLoadState, setMetaLoadState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [metaMessage, setMetaMessage] = useState<{ success: boolean; text: string } | null>(null);

  const loadDiagnostics=useCallback(async()=>{
    if(!canAccessServer)return;setDiagnosticsLoading(true);setDiagnosticsError(false);
    try{const r=await api.system.integrationDiagnostics();if(!r.success||!r.data)throw Error('unavailable');setIntegrationDiagnostics(r.data);}catch{setDiagnosticsError(true);}finally{setDiagnosticsLoading(false);}
  },[canAccessServer]);
  const loadOverview = useCallback(async () => {
    if (!canAccessServer) return;
    setOverviewLoading(true);
    setOverviewLoadError(null);
    setNotificationStatus('checking');
    try {
      const [backupRes, securityRes, notificationRes, readinessRes] = await Promise.all([
        api.system.getBackups().catch(() => null),
        api.system.securityStatus().catch(() => null),
        api.notifications.getSettings().catch(() => null),
        api.system.productionReadiness().catch(() => null)
      ]);
      const failures: string[] = [];

      if (backupRes?.success && backupRes.data) {
        setBackups(Array.isArray(backupRes.data.backups) ? backupRes.data.backups : []);
        setBackupLoadError(null);
        const res = backupRes;
        setBackupRetentionDays(Number(res.data.retention ?? res.data.retentionDays ?? 14));
      } else {
        const backupError = backupRes && 'error' in backupRes ? backupRes.error : undefined;
        setBackupLoadError(backupError || 'Backup status could not be loaded. Retry to refresh the latest server data.');
        failures.push('backup status');
      }

      if (securityRes?.success && securityRes.data?.status) {
        setSecurityStatus(securityRes.data.status);
        setBackupIntegrity(securityRes.data.status.backupIntegrity);
      } else {
        failures.push('security status');
      }

      if (notificationRes?.success) {
        setNotificationStatus('available');
      } else {
        setNotificationStatus('unavailable');
        failures.push('notification status');
      }

      // The existing readiness endpoint returns HTTP 409 for a valid not-ready result.
      if ((readinessRes?.success || readinessRes?.status === 409) && readinessRes.data
        && typeof readinessRes.data.productionReady === 'boolean' && readinessRes.data.gates) {
        setProductionReadiness(readinessRes.data);
      } else {
        failures.push('production readiness');
      }

      setOverviewLoadError(
        failures.length
          ? 'Some system status could not be loaded: ' + failures.join(', ') + '. Retry to refresh the latest server data.'
          : null
      );
    } catch (error) {
      setNotificationStatus('unavailable');
      setOverviewLoadError(error instanceof Error ? error.message : 'System status could not be loaded. Try again.');
    } finally {
      setOverviewLoading(false);
    }
  }, [canAccessServer]);

  const loadAuditLogs = useCallback(async () => {
    if (!canViewAuditLogs) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const response = await api.auditLogs.getAll();
      if (!response.success || !Array.isArray(response.data?.logs)) {
        throw new Error(response.error || 'Audit logs could not be loaded. Try again.');
      }
      setLogs(response.data.logs);
    } catch (error) {
      setAuditError(error instanceof Error ? error.message : 'Audit logs could not be loaded. Try again.');
    } finally {
      setAuditLoading(false);
    }
  }, [canViewAuditLogs]);

  const loadAccounts = useCallback(async () => {
    if (!canManageAdminAccounts) return;
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const response = await api.auth.getUsers();
      if (!response.success || !Array.isArray(response.data?.users)) {
        throw new Error(response.error || 'Admin accounts could not be loaded. Try again.');
      }
      setAccounts(response.data.users);
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Admin accounts could not be loaded. Try again.');
    } finally {
      setAccountsLoading(false);
    }
  }, [canManageAdminAccounts]);

  const loadMeta = useCallback(async () => {
    setMetaLoadState('loading');
    setMetaMessage(null);
    try {
      const res = await api.cms.getSettings();
      if (!res.success || !res.data?.settings) {
        setMetaLoadState('unavailable');
        setMetaMessage({ success: false, text: res.error || 'Brand and metadata settings could not be loaded. Try again.' });
        return;
      }
      setMetaSettings(current => ({
        ...current,
        ...res.data.settings
      }));
      setMetaLoadState('ready');
    } catch (error) {
      setMetaLoadState('unavailable');
      setMetaMessage({ success: false, text: error instanceof Error ? error.message : 'Brand and metadata settings could not be loaded. Try again.' });
    }
  }, []);

  useLiveRefresh(['settings'],async()=>{if(isExisting&&activeTab==='overview')await loadOverview();if(isExisting&&activeTab==='audit')await loadAuditLogs();if(canManageAdminAccounts&&activeTab==='security')await loadAccounts();if(canAccessServer&&activeTab==='integrations'&&integrationView==='diagnostics')await loadDiagnostics();},{defer:()=>overviewLoading||auditLoading||diagnosticsLoading,minInterval:2000});
  useEffect(() => {
    if (isExisting && activeTab === 'overview') void loadOverview();
    if (isExisting && activeTab === 'audit') void loadAuditLogs();
    if (isExisting && activeTab === 'security') {
      if (canManageAdminAccounts) void loadAccounts();
      if (canAccessServer) void loadOverview();
    }
    if (isExisting && activeTab === 'integrations') {
      if (canAccessServer) { if(integrationView==='diagnostics')void loadDiagnostics();else {void loadOverview(); if(integrationView === 'website-cms') void loadMeta();} }
    }
  }, [isExisting, activeTab, integrationView, canAccessServer, canManageAdminAccounts, loadAccounts, loadAuditLogs, loadMeta, loadOverview,loadDiagnostics]);

  const triggerIntegrityCheck = async () => {
    if (!canAccessServer || integrityLoading) return;
    setIntegrityLoading(true);
    setOverviewMessage(null);
    try {
      const [backupCheck, auditCheck] = await Promise.all([
        api.system.backupIntegrity(),
        api.auditLogs.integrity()
      ]);
      if (backupCheck.success && backupCheck.data?.integrity) {
        setBackupIntegrity(backupCheck.data.integrity);
      }
      const valid = Boolean(backupCheck.success && backupCheck.data?.integrity?.valid) && Boolean(auditCheck.success && auditCheck.data?.integrity?.valid);
      setOverviewMessage({
        tone: valid ? 'success' : 'warning',
        text: valid ? 'Integrity checks completed successfully.' : 'Integrity checks completed with attention required.'
      });
      await loadOverview();
    } catch (error) {
      setOverviewMessage({
        tone: 'danger',
        text: error instanceof Error ? error.message : 'Integrity checks could not be completed. Try again.'
      });
    } finally {
      setIntegrityLoading(false);
    }
  };

  const createSnapshot = async () => {
    if (!canAccessServer || snapshotLoading) return;
    setSnapshotLoading(true);
    setOverviewMessage(null);
    try {
      const res = await api.system.createBackup();
      if (res.success) {
        setOverviewMessage({ tone: 'success', text: 'Production snapshot created successfully.' });
        await loadOverview();
      } else {
        setOverviewMessage({ tone: 'danger', text: res.error || 'Snapshot creation failed. Try again.' });
      }
    } catch (error) {
      setOverviewMessage({ tone: 'danger', text: error instanceof Error ? error.message : 'Snapshot creation failed. Try again.' });
    } finally {
      setSnapshotLoading(false);
    }
  };

  const handleExportLogs = () => {
    if (filteredLogs.length === 0) return;
    const rows = [
      ['Timestamp (UTC)', 'Actor', 'Event', 'Details', 'Origin / IP', 'Status'],
      ...filteredLogs.map((log) => [
        formatUtc(log.timestamp),
        log.actor,
        log.action,
        log.details,
        log.ip || 'Unknown',
        log.severity === 'critical' ? 'Critical' : log.severity === 'warning' ? 'Warning' : 'Success'
      ])
    ];
    const safeAuditCsvCell = (cell: unknown) => {
      const raw = String(cell ?? '');
      const safeValue = /^[\s\u0000-\u001f]*[=+\-@]/.test(raw) ? "'" + raw : raw;
      return '"' + safeValue.replace(/"/g, '""') + '"';
    };
    const csv = rows
      .map((row) => row.map(safeAuditCsvCell).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech_security_audit_' + new Date().toISOString().slice(0, 10) + '.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  // Operational backup history is not a business reporting-period register; keep the latest server snapshots visible.

  const auditActorOptions = useMemo(
    () => Array.from(new Set<string>(logs.map((log): string => log.actor || 'System'))).sort((left, right) => left.localeCompare(right)),
    [logs]
  );
  const auditEventOptions = useMemo(
    () => Array.from(new Set<string>(logs.map((log): string => log.action).filter(Boolean))).sort((left, right) => left.localeCompare(right)),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const query = auditQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (!matchesDate(log.timestamp)) return false;
      const matchesActor = auditActorFilter === 'all' || (log.actor || 'System') === auditActorFilter;
      const matchesEvent = auditEventFilter === 'all' || log.action === auditEventFilter;
      const matchesQuery = !query || [log.actor, log.action, log.details, log.ip].some((value) => String(value || '').toLowerCase().includes(query));
      const matchesOutcome =
        auditOutcome === 'all' ||
        (auditOutcome === 'success' && log.severity === 'info') ||
        (auditOutcome === 'attention' && (log.severity === 'warning' || log.severity === 'critical'));
      return matchesActor && matchesEvent && matchesQuery && matchesOutcome;
    });
  }, [auditActorFilter, auditEventFilter, auditOutcome, auditQuery, logs, matchesDate]);

  useEffect(() => {
    setAuditPage(1);
  }, [auditActorFilter, auditEventFilter, auditOutcome, auditQuery, reportPeriodValue, reportPeriodEnabled]);

  useEffect(() => {
    setAccountPage(1);
  }, [accountPageSize, accountSearch, accountRoleFilter, accountStatusFilter]);

  const auditPageCount = Math.max(1, Math.ceil(filteredLogs.length / auditPageSize));
  const pagedLogs = useMemo(
    () => filteredLogs.slice((auditPage - 1) * auditPageSize, auditPage * auditPageSize),
    [auditPage, auditPageSize, filteredLogs]
  );

  const accountRoleOptions = useMemo(
    () => Array.from(new Set<string>(accounts.map((account): string => displayAccessIdentity(account).role))).sort((left, right) => left.localeCompare(right)),
    [accounts]
  );
  const hasAccountFilters = Boolean(accountSearch.trim()) || accountRoleFilter !== 'all' || accountStatusFilter !== 'all';
  const filteredAccounts = useMemo(() => {
    const query = accountSearch.trim().toLowerCase();
    return accounts.filter((account) => {
      const matchesQuery = !query || [account.name, account.username, account.email].some((value) => String(value || '').toLowerCase().includes(query));
      const matchesRole = accountRoleFilter === 'all' || displayAccessIdentity(account).role === accountRoleFilter;
      const matchesStatus = accountStatusFilter === 'all' || account.status === accountStatusFilter;
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [accountRoleFilter, accountSearch, accountStatusFilter, accounts]);

  const accountPageCount = Math.max(1, Math.ceil(filteredAccounts.length / accountPageSize));
  const pagedAccounts = useMemo(
    () => filteredAccounts.slice((accountPage - 1) * accountPageSize, accountPage * accountPageSize),
    [accountPage, accountPageSize, filteredAccounts]
  );

  useEffect(() => { setAuditPage((page) => Math.min(page, auditPageCount)); }, [auditPageCount]);
  useEffect(() => { setAccountPage((page) => Math.min(page, accountPageCount)); }, [accountPageCount]);

  const handleOpenAddAccount = () => {
    if (!canManageAdminAccounts || isCreatingAccount) return;
    setAccountFormMessage(null);
    setEditingAccount(null);setProfileReviewed(false);
    setNewAccName('');
    setNewAccUsername('');
    setNewAccEmail('');
    setNewAccPassword('Kapi_' + crypto.randomUUID().replace(/-/g, ''));
    setAssignedSales(false);setNewAccStatus('active');setNewAccLevel('Staff');
    setNewAccRole('Creative Staff');
    setAccountMessage(null);
    setIsAddAccountModalOpen(true);
  };

  const handleEditAccount=(account:AdminAccount)=>{
    if(!canManageAdminAccounts||account.stakeholderType==='Master'||account.username==='admin')return;
    setEditingAccount(account);setAccountFormMessage(null);setProfileReviewed(false);setNewAccStatus(account.status);setAssignedSales(account.permissions?.canAccessAssignedSales===true);
    setNewAccName(account.name);setNewAccUsername(account.username);setNewAccEmail(account.email);setNewAccPassword('');
    setNewAccLevel(account.accessLevel&&account.accessLevel!=='Super Admin'?account.accessLevel:'Staff');
    setNewAccRole(account.businessRole&&account.accessLevel&&account.accessLevel!=='Super Admin'?account.businessRole:'Creative Staff');
    setIsAddAccountModalOpen(true);
  };

  const handleLevelChangeForNewAccount = (level:AccessLevel) => {
    setNewAccLevel(level);
    setNewAccRole(businessRolesForLevel(level)[0]);
  };

  const submitNewAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageAdminAccounts || isCreatingAccount) return;
    setAccountFormMessage(null);
    if (!editingAccount&&(newAccPassword.length < 12 || newAccPassword.length > 128)) {
      setAccountFormMessage({ success: false, text: 'Temporary password must be 12 to 128 characters.' });
      return;
    }
    if(editingAccount&&!profileReviewed){setAccountFormMessage({success:false,text:'Review and explicitly confirm the access profile before saving.'});return;}
    setIsCreatingAccount(true);
    try {
      if(editingAccount){
        const response=await api.auth.updateUser(editingAccount.id,{name:newAccName,accessLevel:newAccLevel,businessRole:newAccRole,status:newAccStatus,...(session?.user?.financeApprovalOwner===true&&editingAccount.businessRole==='Head of Finance'&&newAccRole==='Head of Finance'?{canAccessAssignedSales:assignedSales}:{}),expected:{canAccessAssignedSales:editingAccount.permissions?.canAccessAssignedSales===true,name:editingAccount.name,role:editingAccount.role,status:editingAccount.status,accessLevel:editingAccount.accessLevel??null,businessRole:editingAccount.businessRole??null}});
        if(!response.success||!response.data?.success){setAccountFormMessage({success:false,text:response.error||'Account update failed.'});return;}
        setIsAddAccountModalOpen(false);setAccountMessage({success:true,text:'Access profile updated. Existing sessions were revoked.'});await loadAccounts();return;
      }
      const res = await createAdminAccount({
        name: newAccName,
        username: newAccUsername,
        email: newAccEmail,
        passwordPlain: newAccPassword,
        role: newAccRole, accessLevel:newAccLevel,businessRole:newAccRole,
        division: newAccDivision
      });
      if (res.success) {
        setIsAddAccountModalOpen(false);
        setAccountFormMessage(null);
        setAccountMessage({ success: true, text: 'Account created successfully.' });
        await loadAccounts();
      } else {
        setAccountFormMessage({ success: false, text: res.error || 'Account creation failed. Check the form and try again.' });
      }
    } catch (error) {
      setAccountFormMessage({ success: false, text: error instanceof Error ? error.message : 'Account creation failed. Check the form and try again.' });
    } finally {
      setIsCreatingAccount(false);
    }
  };

  const confirmDeleteAccount = async () => {
    if (!canManageAdminAccounts || !confirmDelete || isDeletingAccount) return;
    setDeleteAccountMessage(null);
    setIsDeletingAccount(true);
    try {
      const res = await deleteAdminAccount(confirmDelete.id);
      if (res.success) {
        setConfirmDelete(null);
        setAccountMessage({ success: true, text: 'Account deleted successfully.' });
        await loadAccounts();
      } else {
        setDeleteAccountMessage(res.error || 'Account deletion failed. Try again.');
      }
    } catch (error) {
      setDeleteAccountMessage(error instanceof Error ? error.message : 'Account deletion failed. Try again.');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleUpdateSecurity = async (event: React.FormEvent) => {
    event.preventDefault();
    if (securitySaving) return;
    setSecurityStatusMessage(null);

    if (!currentPassword) {
      setSecurityStatusMessage({ success: false, text: 'Current password is required for security verification.' });
      return;
    }
    if (!newPassword) {
      setSecurityStatusMessage({ success: false, text: 'Enter a new password before saving.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityStatusMessage({ success: false, text: 'New password confirmation does not match.' });
      return;
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      setSecurityStatusMessage({ success: false, text: 'New password must be 12 to 128 characters.' });
      return;
    }
    if (newPassword === currentPassword) {
      setSecurityStatusMessage({ success: false, text: 'New password must be different from the current password.' });
      return;
    }

    setSecuritySaving(true);
    let res: { success: boolean; error?: string };
    try {
      res = await updateAdminCredentials(currentPassword, { newPassword });
    } catch (error) {
      setSecurityStatusMessage({
        success: false,
        text: error instanceof Error ? error.message : 'Password update failed. Check the current password and try again.'
      });
      return;
    } finally {
      setSecuritySaving(false);
    }
    if (!res.success) {
      setSecurityStatusMessage({ success: false, text: res.error || 'Password update failed. Check the current password and try again.' });
      return;
    }
    setSecurityStatusMessage({ success: true, text: 'Account password updated successfully.' });
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleSaveMeta = async (event: React.FormEvent) => {
    event.preventDefault();
    if (metaSaving) return;
    setMetaSaving(true);
    setMetaMessage(null);
    try {
      const res = await api.cms.updateSettings(metaSettings);
      if (!res.success) {
        setMetaMessage({ success: false, text: res.error || 'Settings could not be saved. Check the fields and try again.' });
        return;
      }
      setMetaMessage({ success: true, text: 'Brand and metadata settings saved.' });
    } catch (error) {
      setMetaMessage({ success: false, text: error instanceof Error ? error.message : 'Settings could not be saved. Check the fields and try again.' });
    } finally {
      setMetaSaving(false);
    }
  };

  const latestBackup = backups[0] ?? null;
  const backupChecksUnavailable = !securityStatus || !backupIntegrity;
  const backupHealthy = backupIntegrity?.valid === true
    && securityStatus?.backupFresh === true
    && securityStatus?.restoreVerified === true;
  const backupIntegrityLabel = backupIntegrity?.valid === true
    ? 'verified'
    : backupIntegrity?.valid === false ? 'needs review' : 'unavailable';
  const backupFreshnessLabel = securityStatus?.backupFresh === true
    ? 'fresh'
    : securityStatus?.backupFresh === false ? 'stale' : 'unavailable';
  const backupRestoreLabel = securityStatus?.restoreVerified === true
    ? 'verified' + (securityStatus.restoreVerifiedAt ? ' at ' + formatUtc(securityStatus.restoreVerifiedAt) : '')
    : securityStatus?.restoreVerified === false ? 'not verified' : 'evidence unavailable';
  const backupValue = backupLoadError
    ? backups.length > 0 ? 'Last known' : 'Unavailable'
    : latestBackup
      ? backupChecksUnavailable ? 'Checks unavailable' : backupHealthy ? 'Recovery checks verified' : 'Review required'
      : 'No snapshot';
  const backupContext = backupLoadError
    ? backups.length > 0
      ? 'Current backup status could not be refreshed. The last known snapshot is shown below.'
      : 'Backup status could not be verified. Retry to refresh the server data.'
    : latestBackup
      ? 'Latest snapshot ' + formatUtc(latestBackup.createdAt) + ' · Integrity ' + backupIntegrityLabel + ' · Backup freshness ' + backupFreshnessLabel + ' · Restore verification ' + backupRestoreLabel
      : 'No production backup returned by the server';
  const backupVerificationFor = (backup: BackupRecord) => {
    if (backup.createdAt !== latestBackup?.createdAt) {
      return { tone: 'neutral' as const, label: 'Per-snapshot verification not provided' };
    }
    if (backupLoadError || backupChecksUnavailable) {
      return { tone: 'warning' as const, label: 'Latest checks unavailable' };
    }
    return backupHealthy
      ? { tone: 'success' as const, label: 'Integrity, freshness & restore verified' }
      : { tone: 'warning' as const, label: 'Review required' };
  };
  const mfaEnrolled = securityStatus
    ? securityStatus.mfaEnabledCount + ' / ' + securityStatus.activeUserCount
    : overviewLoading ? 'Checking…' : 'Unavailable';
  const notificationContext =
    notificationStatus === 'available'
      ? 'Settings request succeeded; delivery readiness is reported separately below'
      : notificationStatus === 'unavailable'
        ? 'Notification settings could not be loaded'
        : 'Checking notification settings';
  const notificationLabel =
    notificationStatus === 'available'
      ? 'Settings available'
      : notificationStatus === 'unavailable'
        ? 'Unavailable'
        : 'Checking';
  const readinessTone: keyof typeof statusClasses = !productionReadiness
    ? 'neutral'
    : productionReadiness.productionReady
      ? 'success'
      : 'warning';
  const readinessLabel = !productionReadiness
    ? overviewLoading ? 'Checking…' : 'Not reported'
    : productionReadiness.productionReady ? 'Production ready' : 'Review gates';

  const renderSkeleton = () => (
    <div className="animate-pulse space-y-3" aria-hidden="true">
      <div className="h-4 w-32 rounded bg-line" />
      <div className="h-8 w-48 rounded bg-line" />
      <div className="h-3 w-64 rounded bg-line" />
    </div>
  );

  return (
    <AdminPageShell featureSlug="settings-module" className="ams-settings-workspace">
      <AdminWorkspaceNavigationContext.Provider value={null}>
      <AdminModuleHeader slug="settings-header"
        className="mb-0"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Settings', ...(activeGroup ? [activeGroup.label] : []), ...(activeWorksheet ? [activeWorksheet.label] : [])]} />}
        title={activeWorksheet?.label ?? 'Settings'}
        description={activeWorksheet?.description ?? 'Manage authorized agency configuration.'}
        actions={canAccessServer && isExisting && activeTab === 'overview' && systemView !== 'migrations' ? (
          <>
            <Button type="button" variant="secondary" onClick={() => void triggerIntegrityCheck()} loading={integrityLoading} icon={<FileCheck2 size={15}/>}>Verify integrity</Button>
            <Button type="button" variant="primary" onClick={() => void createSnapshot()} loading={snapshotLoading} icon={<Database size={15}/>}>Create snapshot</Button>
          </>
        ) : undefined}
      />
      </AdminWorkspaceNavigationContext.Provider>
      <AdminWorkspaceTabs ariaLabel="Settings categories" activeKey={activeGroup?.key ?? ''} items={categoryItems} />
      <div className="ams-settings-workspace-layout">
        <div className="ams-settings-workspace-content" data-ams-slug="settings-workspace-content">
          {worksheetItems.length > 1 && <AdminSectionTabs ariaLabel={(activeGroup?.label ?? 'Settings')+' worksheets'} activeKey={activeWorksheet?.key ?? ''} items={worksheetItems} overflow="scroll"/>}
          {settingsGroups.length > 1 && <SettingsSearch groups={settingsGroups} query={settingsQuery} onQueryChange={setSettingsQuery}/>}
          <div className={settingsQuery.trim()?'hidden':'ams-settings-selected-workspace'}>
          {isOwnSessions&&!mfaSetupRequired&&<OwnSessionsWorkspace/>}
          {isAccountLifecycle&&canManageAdminAccounts&&!mfaSetupRequired&&<AdminPanel title="Account lifecycle" description="Manage the canonical account register rather than duplicate lifecycle records." bodyClassName="p-4 space-y-4" actions={<DashboardControl to="/admin/settings?tab=security" variant="action" showArrow>Open User Accounts</DashboardControl>}>
            <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-card border border-line p-3"><p className="text-sm font-semibold">Create account</p><p className="text-xs text-muted mt-1">Use an approved access profile; initial MFA enrollment is required.</p></div><div className="rounded-card border border-line p-3"><p className="text-sm font-semibold">Suspend or reactivate</p><p className="text-xs text-muted mt-1">Edit access, review account status and save. Existing sessions are revoked.</p></div></div>
            <AdminModuleNotice tone="info">Super Admin provisioning is separately reviewed. Scheduled invitations or automatic deprovisioning are not enabled.</AdminModuleNotice>
            {canViewAuditLogs&&<DashboardControl to="/admin/settings?tab=audit" variant="action" showArrow>View security audit</DashboardControl>}
          </AdminPanel>}

          {isReferenceSettings&&canAccessServer&&!mfaSetupRequired&&<WorkspaceReferenceSettings/>}
          {isPreview && !isReferenceSettings && activeGroup && activeWorksheet && <SettingsConfigurationWorkspace key={activeGroup.key+activeWorksheet.key} group={activeGroup} worksheet={activeWorksheet}/>}
          {isNotifications && <NotificationChannelsWorkspace authorized={canAccessServer&&!mfaSetupRequired}/>}
          {isDeliveryHistory&&<NotificationDeliveryHistoryWorkspace authorized={canAccessServer&&!mfaSetupRequired}/>}
      {isExisting && <>
      {overviewLoadError && canAccessServer && (activeTab === 'overview' || (activeTab === 'integrations' && integrationView === 'overview')) && (
        <AdminModuleNotice tone="warning" slug="settings-overview-unavailable">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{overviewLoadError}</span>
            <Button type="button" variant="secondary" onClick={() => void loadOverview()} disabled={overviewLoading} loading={overviewLoading}>Retry</Button>
          </div>
        </AdminModuleNotice>
      )}

      {overviewMessage && (
        <div className={
          'rounded-card border px-4 py-3 text-xs ' +
          (overviewMessage.tone === 'success'
            ? 'border-success/20 bg-success/10 text-success'
            : overviewMessage.tone === 'warning'
              ? 'border-warning/20 bg-warning/10 text-warning'
              : 'border-danger/20 bg-danger/10 text-danger')
        } role="status">
          {overviewMessage.text}
        </div>
      )}

      {activeTab === 'overview' && !canAccessServer && (
        <section className="rounded-card border border-line bg-panel p-4" role="status">
          <h2 className="text-sm font-semibold text-fg">System settings access is restricted</h2>
          <p className="mt-2 text-xs leading-5 text-muted">This account does not have permission to view backup, server, or integration settings. Contact an administrator if you need access.</p>
        </section>
      )}

      {activeTab === 'overview' && canAccessServer && (
        <section data-ams-feature-slug="settings-overview" data-ams-slug="settings-overview" aria-label="System Status Summary" className="ams-v2-settings-overview space-y-4">
          {systemView === 'migrations' ? (
            <MigrationWorkspace readiness={productionReadiness} loading={overviewLoading} stale={Boolean(overviewLoadError)} onRefresh={() => void loadOverview()} />
          ) : <>
          {systemView === 'status' && (
          <div data-ams-feature-slug="settings-overview-status-summary" data-ams-slug="settings-overview-status-summary" className="ams-settings-glance-grid grid gap-3">
            <SummaryCard label="Live workspace" icon={<Activity size={15}/>} value={liveStatus==='connected'?'Connected':liveStatus==='offline'?'Offline':'Connecting'} context={liveStatus==='connected'?'Real-time workspace connection established. Module data remains subject to authorized source availability.':'The workspace attempts to reconnect and synchronize automatically; some data may be stale.'} status={liveStatus==='connected'?'Live':liveStatus==='offline'?'Offline':'Reconnecting'} tone={liveStatus==='connected'?'success':'warning'} />
            <SummaryCard
              label="Backup & Recovery" icon={<Database size={15}/>}
              value={overviewLoading ? 'Checking…' : backupValue}
              context={overviewLoading ? 'Loading backup health and retention status' : backupContext}
              status={overviewLoading ? 'Checking' : backupLoadError || backupChecksUnavailable ? 'Unavailable' : backupHealthy ? 'Recovery verified' : 'Needs review'}
              tone={overviewLoading ? 'neutral' : backupLoadError || backupChecksUnavailable ? 'warning' : backupHealthy ? 'success' : 'warning'}
            />
            <SummaryCard
              label="Security & MFA" icon={<ShieldCheck size={15}/>}
              value={overviewLoading ? 'Checking…' : mfaEnrolled}
              context={overviewLoading
                ? 'Loading identity protection status'
                : securityStatus
                  ? 'MFA enrollment across ' + securityStatus.activeUserCount + (securityStatus.activeUserCount === 1 ? ' active user' : ' active users')
                  : 'Security status could not be verified'}
              status={overviewLoading ? 'Checking' : !securityStatus ? 'Unavailable' : securityStatus.mfaCoveragePercent === 100 ? 'All enrolled' : 'Review'}
              tone={overviewLoading ? 'neutral' : !securityStatus ? 'warning' : securityStatus.mfaCoveragePercent === 100 ? 'success' : 'warning'}
            />
            <SummaryCard
              label="Notifications" icon={<Layers size={15}/>}
              value={notificationStatus === 'available' ? 'Available' : notificationStatus === 'unavailable' ? 'Unavailable' : 'Checking…'}
              context={notificationContext}
              status={notificationLabel}
              tone={notificationStatus === 'unavailable' ? 'warning' : 'neutral'}
            />
            <SummaryCard label="Production readiness" icon={<Activity size={15}/>} value={readinessLabel} status={productionReadiness ? 'Server reported' : overviewLoading ? 'Checking' : 'Unavailable'} tone={readinessTone} context={productionReadiness ? 'Server-side environment gates; review the integrity details.' : 'The latest readiness result is not available.'} />
          </div>

          )}
          <div className={'ams-v2-settings-evidence-grid' + (systemView === 'status' && backups.length === 0 ? ' ams-v2-settings-evidence-grid--empty' : '')}>
          {systemView === 'status' && (
          <section data-ams-feature-slug="settings-system-integrity" data-ams-slug="settings-system-integrity" className="rounded-card border border-line bg-panel p-4">
            <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Activity size={18} className="text-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-fg">System Integrity</h2>
                  <p className="mt-1 text-xs text-muted">Server-side checks across backup, audit, and production readiness controls.</p>
                </div>
              </div>
              <StatusBadge
                tone={readinessTone}
                label={readinessLabel}
              />
            </div>

            <div className="ams-v2-settings-gate-grid mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { label: 'Runtime', ready: productionReadiness?.gates?.runtime },
                { label: 'PostgreSQL', ready: productionReadiness?.gates?.postgres },
                { label: 'MFA', ready: productionReadiness?.gates?.mfa },
                { label: 'Documents', ready: productionReadiness?.gates?.documentStorage },
                { label: 'Encryption', ready: productionReadiness?.gates?.encryption },
                { label: 'Database migrations', ready: productionReadiness?.gates?.migrations },
                { label: 'Relational reconciliation', ready: productionReadiness?.gates?.relationalReconciliation },
                { label: 'Backup & recovery', ready: productionReadiness?.gates?.backupDr },
                { label: 'Audit log integrity', ready: productionReadiness?.gates?.auditLog },
                { label: 'Database isolation', ready: productionReadiness?.gates?.schemaIsolation },
                { label: 'Internal notifications', ready: productionReadiness?.gates?.notifications }
              ].map(({ label, ready }) => {
                const gateLabel = ready === true
                  ? 'Ready'
                  : ready === false
                    ? 'Review'
                    : overviewLoading
                      ? 'Checking…'
                      : 'Not reported';
                return (
                  <div key={label} className="flex items-center justify-between gap-2 border-b border-line px-2 py-2.5" aria-label={label + ': ' + gateLabel}>
                    <div className="min-w-0">
                      <span className="block text-xs text-muted">{label}</span>
                      <span className="mt-1 block text-xs font-medium text-fg">{gateLabel}</span>
                    </div>
                    {ready === true
                      ? <Check size={14} className="shrink-0 text-success" aria-label="Ready" />
                      : ready === false
                        ? <AlertCircle size={14} className="shrink-0 text-warning" aria-label="Review required" />
                        : <span className="shrink-0 text-xs text-muted" aria-label={gateLabel}>—</span>}
                  </div>
                );
              })}
            </div>

            {productionReadiness?.status?.reason && (
              <div className="mt-3 rounded-control border border-warning/20 bg-warning/5 px-3 py-2.5 text-xs leading-5 text-warning">
                {productionReadiness.status.reason}
              </div>
            )}
          </section>

          )}
          {systemView === 'backups' && (
            <AdminMetricStrip className="ams-settings-metric-strip ams-settings-metric-strip--three" metrics={[
              {label:'Latest backup',value:formatUtc(securityStatus?.latestBackupAt),context:'Server-reported snapshot time',icon:<Database size={15}/>},
              {label:'Backup integrity',value:backupIntegrity ? (backupIntegrity.valid ? 'Verified' : 'Review required') : 'Not reported',context:backupIntegrity?.checkedAt ? formatUtc(backupIntegrity.checkedAt) : 'No verification timestamp',icon:<FileCheck2 size={15}/>},
              {label:'Restore rehearsal',value:securityStatus?.restoreVerified === true ? 'Verified' : securityStatus?.restoreVerified === false ? 'Not verified' : 'Not reported',context:formatUtc(securityStatus?.restoreVerifiedAt),icon:<ShieldCheck size={15}/>},
            ]} />
          )}
          <section data-ams-feature-slug="settings-backup-history" data-ams-slug="settings-backup-history" className="overflow-hidden rounded-card border border-line bg-panel">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Clock3 size={17} className="text-muted" />
                <h2 className="text-sm font-semibold text-fg">Recent Production Backups</h2>
              </div>
              <span className="text-xs text-muted">
                Retention: {backupRetentionDays ? backupRetentionDays + ' days' : 'Provider-managed backup'}
              </span>
            </div>

            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable production backup history">
              {overviewLoading && backups.length === 0 ? (
                <div className="px-5 py-8">{renderSkeleton()}</div>
              ) : backupLoadError && backups.length === 0 ? (
                <div className="p-4">
                  <AdminModuleNotice tone="danger" slug="settings-backup-unavailable">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><p className="font-semibold">Backup status unavailable</p><p className="mt-1 text-muted">{backupLoadError}</p></div>
                      <Button type="button" variant="secondary" onClick={() => void loadOverview()} disabled={overviewLoading} loading={overviewLoading}>Retry status</Button>
                    </div>
                  </AdminModuleNotice>
                </div>
              ) : backups.length === 0 ? (
                <DashboardEmptyState inset eyebrow="Backup history" icon={<FileCheck2 size={17} />} title="No production backups found" description="The server returned no backup records. Create a snapshot when required." />
              ) : (
                <>
                  {overviewLoading && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg px-5 py-2 text-xs text-muted" role="status">
                      <span>Refreshing backup status. Previously loaded entries remain visible.</span>
                    </div>
                  )}
                  {backupLoadError && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/20 bg-warning/5 px-5 py-3 text-xs text-warning" role="alert">
                      <span>{backupLoadError} Showing the last successfully loaded backup entries.</span>
                      <Button type="button" variant="secondary" onClick={() => void loadOverview()} disabled={overviewLoading} loading={overviewLoading}>Retry</Button>
                    </div>
                  )}
                  <div className="ams-settings-responsive-cards ams-settings-backup-cards grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="settings-backup-cards" role="list" aria-label="Production backup snapshots">
                    {backups.length === 0 ? (
                      <div className="rounded-control border border-line bg-bg p-5 text-center text-xs text-muted">'No production backup snapshots are available.'</div>
                    ) : backups.slice(0, 8).map((backup, index) => (
                      <article key={backup.createdAt + String(index)} role="listitem" data-ams-slug={'settings-backup-card-' + index} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-all font-mono text-xs font-medium text-fg">{archiveIdentifier(backup.createdAt, index)}</p>
                            <p className="mt-1 text-xs text-muted">Production snapshot</p>
                          </div>
                          <StatusBadge {...backupVerificationFor(backup)} />
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-3">
                          <div className="min-w-0"><p className="text-xs text-muted">Size</p><p className="mt-1 text-xs tabular-nums text-fg">{formatSize(backup.sizeBytes)}</p></div>
                          <div className="min-w-0"><p className="text-xs text-muted">Created (UTC)</p><p className="mt-1 break-words text-xs tabular-nums text-fg">{formatUtc(backup.createdAt)}</p></div>
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="ams-settings-responsive-table ams-settings-backup-table hidden min-[1280px]:block overflow-x-auto">
                  <table className="settings-system-table min-w-[760px]">
                  <thead>
                    <tr>
                      <th>Archive Identifier</th>
                      <th>Type</th>
                      <th>Size</th>
                      <th>Created</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backups.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-xs text-muted">
                          'No production backup snapshots are available.'
                        </td>
                      </tr>
                    ) : backups.slice(0, 8).map((backup, index) => (
                      <tr key={backup.createdAt + String(index)}>
                        <td className="font-mono text-xs text-fg">{archiveIdentifier(backup.createdAt, index)}</td>
                        <td>
                          <span className="inline-flex rounded-badge border border-line bg-bg px-1.5 py-0.5 text-xs text-muted">Snapshot</span>
                        </td>
                        <td className="font-mono text-xs tabular-nums text-muted">{formatSize(backup.sizeBytes)}</td>
                        <td className="text-xs text-muted tabular-nums">{formatUtc(backup.createdAt)}</td>
                        <td>
                          <StatusBadge {...backupVerificationFor(backup)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  </table>
                  </div>
                </>
              )}
            </div>
          </section>
          </div>
          </>}
        </section>
      )}

      {activeTab === 'audit' && canViewAuditLogs && (
        <section data-ams-feature-slug="settings-audit-register" data-ams-slug="settings-audit-register" className="rounded-card border border-line bg-panel">
          <div className="border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <Clock3 size={18} className="text-muted" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-fg">Immutable System Audit Log</h2>
                  <span className="rounded-badge border border-line bg-bg px-2 py-0.5 text-xs font-mono text-muted">Write-Once Ledger</span>
                </div>
                <p className="mt-1 text-xs leading-4 text-muted">Authentication, RBAC, and security operations reported by the server.</p>
              </div>
            </div>
          </div>

          <div className="px-4 pt-3 pb-2">
              <AdminFilterToolbar slug="settings-audit-filter-bar" searchValue={auditQuery} onSearchChange={setAuditQuery} searchLabel="Search audit actor, event, details or origin/IP" searchPlaceholder="Search actor, event, details, or IP..."
                activeFilterCount={Number(auditActorFilter !== 'all') + Number(auditEventFilter !== 'all') + Number(auditOutcome !== 'all') + Number(reportPeriodEnabled)} onReset={() => { clearAuditPeriod(); setAuditQuery(''); setAuditActorFilter('all'); setAuditEventFilter('all'); setAuditOutcome('all'); setAuditPage(1); }}
              actions={<><AdminComponentPeriodControl scopeLabel="Event dates" /><Button type="button" variant="secondary" onClick={handleExportLogs} disabled={filteredLogs.length === 0} icon={<Download size={15}/>}>Export CSV</Button></>}>
                <AdminFilterField label="Actor"><CustomSelect stable
              value={auditActorFilter}
              onChange={setAuditActorFilter}
              options={[
                { value: 'all', label: 'All actors' },
                ...auditActorOptions.map((actor) => ({ value: actor, label: actor }))
              ]}
              triggerClassName="h-9 min-h-9 w-full"
              aria-label="Filter audit actor"
              slug="settings-audit-actor-filter"
            /></AdminFilterField>
                <AdminFilterField label="Event"><CustomSelect stable
              value={auditEventFilter}
              onChange={setAuditEventFilter}
              options={[
                { value: 'all', label: 'All events' },
                ...auditEventOptions.map((event) => ({ value: event, label: event }))
              ]}
              triggerClassName="h-9 min-h-9 w-full"
              aria-label="Filter audit event"
              slug="settings-audit-event-filter"
            /></AdminFilterField>
                <AdminFilterField label="Outcome"><CustomSelect stable
              value={auditOutcome}
              onChange={(value) => setAuditOutcome(value as AuditOutcome)}
              options={[
                { value: 'all', label: 'All outcomes' },
                { value: 'success', label: 'Success only' },
                { value: 'attention', label: 'Warnings & critical' }
              ]}
              triggerClassName="h-9 min-h-9 w-full"
              aria-label="Filter audit outcomes"
              slug="settings-audit-outcome-filter"
            /></AdminFilterField>
              </AdminFilterToolbar>
              <p className="mt-2 text-xs leading-4 text-muted" >Event dates apply only to this audit log. Search covers recorded actor, event, details and origin/IP fields.</p>
            </div>

          {auditLoading && logs.length > 0 && (
            <div className="flex items-start gap-2.5 border-b border-line bg-bg px-5 py-3 text-xs text-muted" role="status" aria-live="polite">
              <Activity size={14} className="mt-0.5 shrink-0" />
              <span>Refreshing audit log. Previously loaded entries remain visible while the latest events are being checked.</span>
            </div>
          )}

          {auditError && filteredLogs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-danger/20 bg-danger/5 px-5 py-3 text-xs text-danger" role="alert">
              <span>{auditError} Showing the last successfully loaded entries.</span>
              <Button type="button" variant="secondary" onClick={() => void loadAuditLogs()} disabled={auditLoading} loading={auditLoading}>Retry</Button>
            </div>
          )}

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable system audit log">
            {auditLoading && logs.length === 0 ? (
              <div className="px-5 py-10">{renderSkeleton()}</div>
            ) : auditError && filteredLogs.length === 0 ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center px-5 py-10 text-center" role="alert">
                <AlertCircle size={24} className="text-danger" />
                <p className="mt-3 text-sm font-medium text-fg">Audit logs could not be loaded</p>
                <p className="mt-1 max-w-md text-xs leading-5 text-muted">{auditError}</p>
                <Button type="button" variant="secondary" onClick={() => void loadAuditLogs()} disabled={auditLoading} loading={auditLoading} className="mt-4">Retry</Button>
              </div>
            ) : filteredLogs.length === 0 ? (
              <DashboardEmptyState inset eyebrow="Audit log" icon={<Clock3 size={17} />} title="No audit entries found" description="Adjust the filters or wait for new server-side audit activity." />
            ) : (
              <>
              <div className="ams-settings-responsive-cards ams-settings-audit-cards grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="settings-audit-cards" role="list" aria-label="System audit entries">
                {pagedLogs.map((log) => {
                  const isCritical = log.severity === 'critical';
                  const isWarning = log.severity === 'warning';
                  return (
                    <article key={log.id} role="listitem" data-ams-slug={'settings-audit-card-' + log.id} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs tabular-nums text-muted">{formatUtc(log.timestamp)}</p>
                          <p className="mt-1 break-words text-xs font-semibold text-fg">{log.actor || 'System'}</p>
                        </div>
                        <StatusBadge tone={isCritical ? 'danger' : isWarning ? 'warning' : 'success'} label={isCritical ? 'Critical' : isWarning ? 'Warning' : 'Success'} />
                      </div>
                      <div className="mt-3 border-y border-line py-3">
                        <span className="inline-flex max-w-full break-all rounded-badge border border-line bg-panel px-2 py-1 font-mono text-xs font-medium text-fg">{log.action}</span>
                        <p className="mt-2 break-words text-xs leading-5 text-muted">{log.details || 'No additional details'}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-muted">Origin / IP</span>
                        <span className="break-all font-mono text-xs text-fg">{log.ip || 'Internal cluster'}</span>
                      </div>
                      <div className="mt-3 flex justify-end border-t border-line pt-3">
                        <Button variant="secondary" type="button" onClick={() => setSelectedAuditLog(log)} aria-label={'View details for ' + log.action}>View details
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="ams-settings-responsive-table ams-settings-audit-table hidden min-[1280px]:block">
              <table className="settings-system-table w-full min-w-[960px] table-fixed">
                <thead>
                  <tr>
                    <th className="w-[14%]">Timestamp (UTC)</th>
                    <th className="w-[15%]">Actor</th>
                    <th className="w-[18%]">Event</th>
                    <th className="w-[25%]">Details</th>
                    <th className="w-[12%]">Origin / IP</th>
                    <th className="w-[10%] text-right">Status</th>
                    <th className="w-[6%] text-right">View</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedLogs.map((log) => {
                    const isCritical = log.severity === 'critical';
                    const isWarning = log.severity === 'warning';
                    return (
                      <tr key={log.id}>
                        <td className="break-words font-mono text-xs tabular-nums text-muted">{formatUtc(log.timestamp)}</td>
                        <td>
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-xs font-mono font-semibold text-fg">
                              {String(log.actor || 'SYS').slice(0, 2).toUpperCase()}
                            </span>
                            <span className="min-w-0 break-words text-xs font-medium text-fg">{log.actor || 'System'}</span>
                          </div>
                        </td>
                        <td>
                          <span className="inline-flex max-w-full break-all rounded-badge border border-line bg-bg px-2 py-0.5 font-mono text-xs font-medium text-fg">
                            {log.action}
                          </span>
                        </td>
                        <td className="break-words text-xs text-muted">{log.details}</td>
                        <td className="break-all font-mono text-xs text-muted">{log.ip || 'Internal cluster'}</td>
                        <td className="text-right">
                          <StatusBadge
                            tone={isCritical ? 'danger' : isWarning ? 'warning' : 'success'}
                            label={isCritical ? 'Critical' : isWarning ? 'Warning' : 'Success'}
                          />
                        </td>
                        <td className="text-right">
                          <Button variant="secondary" type="button" onClick={() => setSelectedAuditLog(log)} aria-label={'View details for ' + log.action}>View
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
              </>
            )}
          </div>

          {!auditLoading && (
            <AdminTablePagination
              total={filteredLogs.length}
              page={auditPage}
              pageSize={auditPageSize}
              onPageChange={setAuditPage}
              onPageSizeChange={setAuditPageSize}
              itemLabel="ledger entries"
              slug="settings-audit-pagination"
              secondaryLabel="Retention is server-managed."
            />
          )}
        </section>
      )}

      {activeTab === 'security' && (
        <section className="ams-v2-settings-security space-y-4">
          {accessView === 'security' && (
          <div className="ams-settings-account-summary-grid grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-card border border-line bg-panel p-4">
              <div className="flex items-center gap-2 border-b border-line pb-4">
                <UserCheck size={18} className="text-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-fg">Account profile & identity</h2>
                  <p className="mt-1 text-xs leading-4 text-muted">Identity and login state are sourced from the server session.</p>
                </div>
              </div>

              <dl className="ams-v2-settings-identity mt-4 grid gap-3 sm:grid-cols-2" aria-label="Read-only account identity">
                <div className="min-w-0">
                  <dt>Username</dt>
                  <dd>{username || 'Not reported'}</dd>
                </div>
                <div className="min-w-0">
                  <dt>Notification email</dt>
                  <dd>{email || 'Not reported'}</dd>
                </div>
              </dl>

              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="min-w-0 border-t border-line px-1 py-3">
                  <p className="text-xs text-muted">Role</p>
                  <p className="mt-1 text-xs font-semibold text-fg">{displayAccessIdentity(session?.user || storedCreds).role}</p>
                </div>
                <div className="min-w-0 border-t border-line px-1 py-3">
                  <p className="text-xs text-muted">Division</p>
                  <p className="mt-1 text-xs font-semibold text-fg">{storedCreds.division || 'Not reported'}</p>
                </div>
                <div className="min-w-0 border-t border-line px-1 py-3">
                  <p className="text-xs text-muted">Last login</p>
                  <p className="mt-1 text-xs font-semibold text-fg">{formatUtc(session?.user?.lastLogin)}</p>
                </div>
              </div>
            </section>

            <section className="ams-settings-mfa-card rounded-card border border-line bg-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex min-w-0 items-center gap-2">
                  <Lock size={18} className="text-muted" />
                  <div>
                    <h2 className="text-sm font-semibold text-fg">Security & MFA policy</h2>
                    <p className="mt-1 text-xs leading-4 text-muted">Manage your authenticator enrollment for secure sign-in.</p>
                  </div>
                </div>
                <StatusBadge
                  tone={mfaEnabled ? 'success' : 'warning'}
                  label={mfaEnabled ? 'Enabled' : 'Not configured'}
                  icon={mfaEnabled ? <ShieldCheck size={12} /> : <AlertCircle size={12} />}
                />
              </div>

              <div className="mt-4 min-w-0">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <Smartphone size={18} className={mfaEnabled ? 'text-success' : 'text-warning'} />
                    <div>
                      <p className="text-xs font-semibold text-fg">Multi-factor authentication</p>
                      <p className="mt-1 text-xs leading-5 text-muted">
                        {mfaEnabled
                          ? 'Your account requires an authenticator code during sign-in. Keep your recovery codes somewhere secure.'
                          : 'Protect this account with a TOTP authenticator app. The setup secret is shown once during enrollment.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {!mfaEnabled && (
                      <Button
                        type="button"
                        variant="primary"
                        onClick={() => void handleStartMfaSetup()}
                        loading={mfaLoading}
                        icon={<ShieldCheck size={14} />}
                      >
                        Enable MFA
                      </Button>
                    )}
                    {mfaEnabled && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setMfaMessage(null);
                          if (mfaMode === 'disable') {
                            setMfaDisablePassword('');
                            setMfaDisableCode('');
                            setMfaMode('idle');
                          } else {
                            setMfaMode('disable');
                          }
                        }}
                        disabled={mfaLoading}
                      >
                        {mfaMode === 'disable' ? 'Cancel' : 'Disable MFA'}
                      </Button>
                    )}
                  </div>
                </div>

                {mfaMode === 'setup' && mfaSetupData && (
                  <div className="mt-4 space-y-4 border-t border-line pt-4">
                    <div className="rounded-control border border-info/20 bg-info/10 px-3 py-3">
                      <p className="text-xs font-semibold text-fg">1. Add the account to your authenticator</p>
                      <p className="mt-1 text-xs leading-5 text-muted">Use the manual setup key below in Google Authenticator, Microsoft Authenticator, 1Password, or another compatible TOTP app.</p>
                    </div>

                    <div className="ams-settings-mfa-setup-grid grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
                      <div className="rounded-control border border-line bg-panel p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-medium text-muted">Scan with your phone</span>
                            <p className="mt-1 text-xs leading-4 text-muted">Open your authenticator app and scan this QR code.</p>
                          </div>
                          <Smartphone size={14} className="text-accent-text" />
                        </div>
                        <div className="mt-3 flex justify-center rounded-control bg-white p-3 text-black">
                          {mfaQrCode ? (
                            <svg
                              viewBox={`0 0 ${mfaQrCode.size + 8} ${mfaQrCode.size + 8}`}
                              className="h-[180px] w-[180px] max-w-full"
                              role="img"
                              aria-label="MFA authenticator QR code"
                              shapeRendering="crispEdges"
                            >
                              <path d={qrCodeToPath(mfaQrCode, 4)} fill="currentColor" />
                            </svg>
                          ) : (
                            <div className="flex h-[180px] w-[180px] items-center justify-center text-center text-xs text-muted">
                              QR code unavailable
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="rounded-control border border-line bg-panel p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-muted">Setup key</span>
                            <button type="button" onClick={() => void copyMfaValue(mfaSetupData.secret)} className="inline-flex min-h-8 items-center gap-1 rounded-control border border-line bg-bg px-2.5 text-xs text-muted hover:text-fg">
                              <Copy size={11} />Copy
                            </button>
                          </div>
                          <p className="mt-2 break-all rounded-control border border-line bg-bg px-3 py-2 font-mono text-xs font-semibold tracking-[0.08em] text-fg">{mfaSetupData.secret}</p>
                        </div>

                        <div className="rounded-control border border-line bg-panel p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-muted">Authenticator URI</span>
                            <button type="button" onClick={() => void copyMfaValue(mfaSetupData.otpAuthUri)} className="inline-flex min-h-8 items-center gap-1 rounded-control border border-line bg-bg px-2.5 text-xs text-muted hover:text-fg">
                              <Copy size={11} />Copy
                            </button>
                          </div>
                          <p className="mt-2 max-h-24 overflow-y-auto break-all rounded-control border border-line bg-bg px-3 py-2 font-mono text-xs leading-4 text-muted">{mfaSetupData.otpAuthUri}</p>
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleVerifyMfaSetup} className="rounded-control border border-line bg-panel p-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <label className="min-w-0 flex-1">
                          <span className="mb-1 block text-xs font-medium text-muted">2. Verify the 6-digit TOTP code</span>
                          <input
                            value={mfaSetupCode}
                            onChange={(event) => setMfaSetupCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            className="ams-control w-full bg-bg text-center font-mono tracking-[0.35em]"
                            placeholder="000000"
                          />
                        </label>
                        <Button type="submit" variant="primary" loading={mfaLoading} icon={<Check size={14} />}>
                          Verify & enable
                        </Button>
                      </div>
                    </form>
                  </div>
                )}

                {mfaMode === 'disable' && mfaEnabled && (
                  <form onSubmit={handleDisableMfa} className="mt-4 space-y-3 border-t border-line pt-4">
                    <div className="rounded-control border border-danger/20 bg-danger/10 px-3 py-3">
                      <p className="text-xs font-semibold text-fg">Disable MFA</p>
                      <p className="mt-1 text-xs leading-5 text-muted">This removes the extra sign-in factor for this account. Confirm with the current password and a valid authenticator code.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className="mb-1 block text-xs font-medium text-muted">Current password</span>
                        <input
                          type="password"
                          value={mfaDisablePassword}
                          onChange={(event) => setMfaDisablePassword(event.target.value)}
                          className="ams-control w-full bg-bg"
                          autoComplete="current-password"
                        />
                      </label>
                      <label>
                        <span className="mb-1 block text-xs font-medium text-muted">Current MFA code</span>
                        <input
                          value={mfaDisableCode}
                          onChange={(event) => setMfaDisableCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          className="ams-control w-full bg-bg font-mono tracking-[0.2em]"
                          placeholder="000000"
                        />
                      </label>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" variant="secondary" loading={mfaLoading} icon={<ShieldCheck size={14} />}>
                        Confirm disable
                      </Button>
                    </div>
                  </form>
                )}

                {mfaMessage && (
                  <div className={'mt-4 rounded-control border px-3 py-2.5 text-xs ' + (mfaMessage.success ? 'border-success/20 bg-success/10 text-success' : 'border-danger/20 bg-danger/10 text-danger')} role="status">
                    {mfaMessage.text}
                  </div>
                )}

                {mfaRecoveryCodes && mfaRecoveryCodes.length > 0 && (
                  <div className="mt-4 rounded-control border border-warning/30 bg-warning/10 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-xs font-semibold text-fg">Recovery codes</p>
                        <p className="mt-1 text-xs leading-5 text-muted">These codes are shown after enrollment. Save them now. Each code can be used once.</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button type="button" onClick={() => void copyMfaValue(mfaRecoveryCodes.join('\n'))} className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-line bg-panel px-3 text-xs font-medium text-fg hover:bg-bg">
                          <Copy size={12} />Copy codes
                        </button>
                        <button type="button" onClick={downloadRecoveryCodes} className="inline-flex min-h-9 items-center gap-1.5 rounded-control bg-accent px-3 text-xs font-medium text-white hover:bg-accent/90">
                          <Download size={12} />Download
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {mfaRecoveryCodes.map((code) => (
                        <code key={code} className="rounded-control border border-line bg-bg px-3 py-2 text-center font-mono text-xs text-fg">{code}</code>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-col gap-3 border-t border-warning/20 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex items-start gap-2 text-xs text-muted">
                        <input
                          type="checkbox"
                          checked={mfaRecoverySaved}
                          onChange={(event) => setMfaRecoverySaved(event.target.checked)}
                          className="mt-0.5 accent-accent"
                        />
                        <span>I saved these recovery codes somewhere secure.</span>
                      </label>
                      <button
                        type="button"
                        disabled={!mfaRecoverySaved}
                        onClick={() => setMfaRecoveryCodes(null)}
                        className="inline-flex min-h-9 items-center justify-center rounded-control border border-line bg-panel px-3 text-xs font-medium text-muted hover:bg-bg hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-control border border-line bg-bg p-3">
                    <p className="text-xs text-muted">Session expiry</p>
                    <p className="mt-1 text-xs font-semibold text-fg">Server enforced</p>
                  </div>
                  <div className="rounded-control border border-line bg-bg p-3">
                    <p className="text-xs text-muted">Active users with MFA</p>
                    <p className="mt-1 text-xs font-semibold tabular-nums text-fg">
                      {securityStatus ? securityStatus.mfaEnabledCount + ' / ' + securityStatus.activeUserCount : overviewLoading ? 'Checking…' : 'Not reported'}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>



          )}
          {canManageAdminAccounts && accessView === 'accounts' && (
            <>
              <section data-ams-feature-slug="settings-account-directory" data-ams-slug="settings-account-directory" className="overflow-hidden rounded-card border border-line bg-panel">
                <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2">
                    <Users size={18} className="text-muted" />
                    <div>
                      <h2 className="text-sm font-semibold text-fg">Admin access accounts</h2>
                      <p className="mt-1 text-xs leading-4 text-muted">Roles and permissions remain server-managed.</p>
                    </div>
                  </div>
                  <Button type="button" variant="primary" onClick={handleOpenAddAccount} icon={<UserPlus size={14} />}>
                    Add Account
                  </Button>
                </div>

                <div className="px-4 pt-3 pb-2">
              <AdminFilterToolbar slug="settings-account-filter-bar" searchValue={accountSearch} onSearchChange={setAccountSearch} searchLabel="Search account name, username or email" searchPlaceholder="Search name, username, or email..."
                activeFilterCount={Number(accountRoleFilter !== 'all') + Number(accountStatusFilter !== 'all')} onReset={() => { setAccountSearch(''); setAccountRoleFilter('all'); setAccountStatusFilter('all'); setAccountPage(1); }} resetDisabled={!hasAccountFilters}>
                <AdminFilterField label="Role"><CustomSelect stable
                    value={accountRoleFilter}
                    onChange={setAccountRoleFilter}
                    options={[
                      { value: 'all', label: 'All roles' },
                      ...accountRoleOptions.map((role) => ({ value: role, label: role }))
                    ]}
                    triggerClassName="h-9 min-h-9 w-full"
                    aria-label="Filter accounts by role"
                    slug="settings-account-role-filter"
                  /></AdminFilterField>
                <AdminFilterField label="Status"><CustomSelect stable
                    value={accountStatusFilter}
                    onChange={(value) => setAccountStatusFilter(value as AdminAccount['status'] | 'all')}
                    options={[
                      { value: 'all', label: 'All statuses' },
                      { value: 'active', label: 'Active' },
                      { value: 'suspended', label: 'Suspended' }
                    ]}
                    triggerClassName="h-9 min-h-9 w-full"
                    aria-label="Filter accounts by status"
                    slug="settings-account-status-filter"
                  /></AdminFilterField>
              </AdminFilterToolbar>
              <p className="mt-2 text-xs leading-4 text-muted" role="status">Showing {filteredAccounts.length} of {accounts.length} accounts. Search uses the existing name, username, and email fields.</p>
            </div>

                {accountsLoading && accounts.length > 0 && (
                  <div className="flex items-start gap-2.5 border-b border-line bg-bg px-5 py-3 text-xs text-muted" role="status" aria-live="polite">
                    <Activity size={14} className="mt-0.5 shrink-0" />
                    <span>Refreshing admin accounts. Previously loaded account rows remain visible while the latest list is being checked.</span>
                  </div>
                )}
                {accountsError && accounts.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-danger/20 bg-danger/5 px-5 py-3 text-xs text-danger" role="alert">
                    <span>{accountsError} Showing the last successfully loaded accounts.</span>
                    <Button type="button" variant="secondary" onClick={() => void loadAccounts()} disabled={accountsLoading} loading={accountsLoading}>Retry</Button>
                  </div>
                )}
                {accountMessage && (
                  <div className={'border-b px-5 py-3 text-xs ' + (accountMessage.success ? 'border-success/20 bg-success/10 text-success' : 'border-danger/20 bg-danger/10 text-danger')}>
                    {accountMessage.text}
                  </div>
                )}

                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable administrator accounts table">
                  {accountsLoading && accounts.length === 0 ? (
                    <div className="px-5 py-10">{renderSkeleton()}</div>
                  ) : accounts.length === 0 && accountsError ? (
                    <div className="flex min-h-[180px] flex-col items-center justify-center px-5 py-10 text-center" role="alert">
                      <AlertCircle size={22} className="text-danger" />
                      <p className="mt-3 text-sm font-medium text-fg">Admin accounts could not be loaded</p>
                      <p className="mt-1 max-w-md text-xs leading-5 text-muted">{accountsError}</p>
                      <Button type="button" variant="secondary" onClick={() => void loadAccounts()} disabled={accountsLoading} loading={accountsLoading} className="mt-4">Retry</Button>
                    </div>
                  ) : filteredAccounts.length === 0 && accounts.length > 0 ? (
                    <div className="flex min-h-[180px] flex-col items-center justify-center px-5 py-10 text-center">
                      <Users size={22} className="text-muted" />
                      <p className="mt-3 text-sm font-medium text-fg">No accounts match these filters</p>
                      <p className="mt-1 max-w-md text-xs leading-5 text-muted">Change the search or filters to see other server-managed accounts.</p>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setAccountSearch('');
                          setAccountRoleFilter('all');
                          setAccountStatusFilter('all');
                          setAccountPage(1);
                        }}
                        className="mt-4"
                      >
                        Reset filters
                      </Button>
                    </div>
                  ) : accounts.length === 0 ? (
                    <div className="flex min-h-[180px] flex-col items-center justify-center px-5 py-10 text-center">
                      <Users size={22} className="text-muted" />
                      <p className="mt-3 text-sm font-medium text-fg">No admin accounts found</p>
                      <p className="mt-1 text-xs leading-5 text-muted">Create the first server-managed account from this section.</p>
                    </div>
                  ) : pagedAccounts.length === 0 ? (
                    <div className="px-5 py-10">{renderSkeleton()}</div>
                  ) : (
                    <>
                    <div className="ams-settings-responsive-cards ams-settings-account-cards grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="settings-account-cards" role="list" aria-label="Administrator account cards">
                      {pagedAccounts.map((account) => {
                        const masterAccount = account.username === 'admin' || account.stakeholderType === 'Master';
                        return (
                          <article key={account.id} role="listitem" data-ams-slug={'settings-account-card-' + account.id} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="break-words text-sm font-semibold text-fg">{account.name}</p>
                                <p className="mt-1 break-words font-mono text-xs text-muted">{account.username}</p>
                                <p className="mt-1 break-all text-xs text-muted">{account.email}</p>
                              </div>
                              <StatusBadge tone={account.status === 'active' ? 'success' : 'warning'} label={account.status === 'active' ? 'Active' : 'Suspended'} />
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-3">
                              <div className="min-w-0"><p className="text-xs text-muted">Role</p><p className="mt-1 break-words text-xs text-fg">{displayAccessIdentity(account).role}<span className="block text-muted">{displayAccessIdentity(account).level}{displayAccessIdentity(account).reviewRequired?" · Review required":""}</span></p></div>
                              <div className="min-w-0"><p className="text-xs text-muted">Division</p><p className="mt-1 break-words text-xs text-fg">{account.division}</p></div>
                              <div className="min-w-0"><p className="text-xs text-muted">MFA</p><div className="mt-1"><StatusBadge tone={accountMfaTone(account.mfaEnabled)} label={accountMfaLabel(account.mfaEnabled)} /></div></div>
                              <div className="min-w-0"><p className="text-xs text-muted">Last login (UTC)</p><p className="mt-1 break-words text-xs tabular-nums text-fg">{formatUtc(account.lastLogin)}</p></div>
                            </div>
                            <div className="mt-3 flex justify-end">
                              {isCurrentMaster && !masterAccount ? (
                                <div className="flex flex-nowrap justify-end gap-2"><Button type="button" variant="secondary" onClick={()=>handleEditAccount(account)}>Edit access</Button><Button type="button" variant="destructive" onClick={() => { setDeleteAccountMessage(null); setConfirmDelete({ id: account.id, name: account.name }); }} icon={<Trash2 size={14}/>}>Delete</Button></div>
                              ) : (
                                <span className="text-xs text-muted">{masterAccount ? 'Root account' : 'Master access required'}</span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    <div className="ams-settings-responsive-table ams-settings-account-table hidden min-[1280px]:block overflow-x-auto">
                    <table className="settings-system-table min-w-[940px]">
                      <thead>
                        <tr>
                          <th>Account</th>
                          <th>Role</th>
                          <th>Division</th>
                          <th>Status</th>
                          <th>MFA</th>
                          <th>Last login</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedAccounts.map((account) => {
                          const masterAccount = account.username === 'admin' || account.stakeholderType === 'Master';
                          return (
                            <tr key={account.id}>
                              <td>
                                <div className="min-w-0">
                                  <p className="text-xs font-medium text-fg">{account.name}</p>
                                  <p className="mt-1 font-mono text-xs text-muted">{account.username} · {account.email}</p>
                                </div>
                              </td>
                              <td className="text-xs text-fg">{displayAccessIdentity(account).role}<span className="block text-muted">{displayAccessIdentity(account).level}{displayAccessIdentity(account).reviewRequired?" · Review required":""}</span></td>
                              <td className="text-xs text-muted">{account.division}</td>
                              <td><StatusBadge tone={account.status === 'active' ? 'success' : 'warning'} label={account.status === 'active' ? 'Active' : 'Suspended'} /></td>
                              <td><StatusBadge tone={accountMfaTone(account.mfaEnabled)} label={accountMfaLabel(account.mfaEnabled)} /></td>
                              <td className="text-xs tabular-nums text-muted">{formatUtc(account.lastLogin)}</td>
                              <td className="text-right">
                                {isCurrentMaster && !masterAccount ? (
                                  <div className="flex flex-nowrap justify-end gap-2"><Button type="button" variant="secondary" onClick={()=>handleEditAccount(account)}>Edit access</Button><Button type="button" variant="destructive" onClick={() => { setDeleteAccountMessage(null); setConfirmDelete({ id: account.id, name: account.name }); }} icon={<Trash2 size={14}/>}>Delete</Button></div>
                                ) : (
                                  <span className="text-xs text-muted">{masterAccount ? 'Root account' : 'Master access required'}</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                    </>
                  )}
                </div>

                {!accountsLoading && (
                  <AdminTablePagination
                    total={filteredAccounts.length}
                    page={accountPage}
                    pageSize={accountPageSize}
                    onPageChange={setAccountPage}
                    onPageSizeChange={setAccountPageSize}
                    itemLabel="accounts"
                    slug="settings-account-pagination"
                  />
                )}
              </section>

            </>
          )}
          {canManageAdminAccounts && accessView === 'roles' && (
            <AdminPanel title="Account permissions" description="Inspect permissions reported for each saved account. Changes remain server-managed." slug="settings-role-permissions" className="ams-overview-panel" bodyClassName="p-4 space-y-4">
              {accountsLoading && !roleAccount ? <p role="status" className="text-xs text-muted">Loading accounts…</p> : accountsError ? (
                <AdminModuleNotice tone="warning"><div className="flex items-center justify-between gap-3"><span>Account permissions could not be refreshed.</span><Button variant="secondary" onClick={() => void loadAccounts()}>Retry</Button></div></AdminModuleNotice>
              ) : !roleAccount ? (
                <DashboardEmptyState eyebrow="Account permissions" icon={<ShieldCheck size={17}/>} title="No accounts available" description="Create an authorized account before reviewing its permissions." />
              ) : <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <label className="min-w-0 flex-1 max-w-md"><span className="mb-1 block text-xs text-muted">Account</span><CustomSelect stable aria-label="Account for permission review" value={roleAccount.id} options={accounts.map(account => ({value: account.id, label: account.name || account.username}))} onChange={setRoleAccountId} className="w-full" triggerClassName="w-full" /></label>
                  <AdminStatusBadge tone="neutral">{displayAccessIdentity(roleAccount).role} · {displayAccessIdentity(roleAccount).level}</AdminStatusBadge>
                </div>
                <div className="grid gap-3 lg:grid-cols-3">
                  {permissionGroups.map(group => <section key={group.title} className="min-w-0 rounded-card border border-line p-3">
                    <h3 className="text-sm font-semibold text-fg">{group.title}</h3>
                    <dl className="mt-2 divide-y divide-line">
                      {group.items.map(([key, label]) => { const value = key==='canManageInvoices'?roleAccount.financeRecorder===true:key==='canApproveBudgets'?roleAccount.financeApprovalOwner===true:roleAccount.permissions?.[key]; return <div key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><dt className="text-xs text-muted">{label}</dt><dd><AdminStatusBadge tone={value === true ? 'success' : 'neutral'}>{value === true ? 'Granted' : value === false ? 'Not granted' : 'Not reported'}</AdminStatusBadge></dd></div>; })}
                    </dl>
                  </section>)}
                </div>
              </>}
            </AdminPanel>
          )}
          {accessView === 'security' && (
          <details className="ams-settings-password-disclosure rounded-card border border-line bg-panel p-4">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound size={18} className="text-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-fg">Change account password</h2>
                  <p className="mt-1 text-xs leading-4 text-muted">Current password verification is required before the server saves a new password.</p>
                </div>
              </div>
              {securityStatusMessage && (
                <StatusBadge
                  tone={securityStatusMessage.success ? 'success' : 'danger'}
                  label={securityStatusMessage.text}
                  icon={securityStatusMessage.success ? <Check size={13} /> : <AlertCircle size={13} />}
                />
              )}
            </summary>

            <form onSubmit={handleUpdateSecurity} data-ams-feature-slug="settings-password-form" data-ams-slug="settings-password-form" className="mt-4 space-y-4 border-t border-line pt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  <span className="mb-1 block text-xs font-medium text-muted">New password</span>
                  <input
                    type="password" autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="At least 12 characters"
                    className="ams-control w-full bg-bg"
                  />
                </label>
                <label>
                  <span className="mb-1 block text-xs font-medium text-muted">Confirm new password</span>
                  <input
                    type="password" autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repeat the new password"
                    className="ams-control w-full bg-bg"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted">Current password</span>
                <input
                  type="password" autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder="Enter your current account password"
                  className="ams-control w-full bg-bg"
                />
              </label>
              <div className="flex justify-end">
                <Button type="submit" variant="primary" loading={securitySaving} icon={<Save size={14} />}>
                  Update Password
                </Button>
              </div>
            </form>
          </details>
          )}
        </section>
      )}

      {activeTab === 'integrations' && canAccessServer && (
        <section className="ams-v2-settings-integrations space-y-4">
          {integrationView === 'overview' ? (
            <>
              {overviewLoading && productionReadiness && (
                <div data-ams-feature-slug="settings-integration-refresh-status" className="flex items-start gap-2.5 rounded-card border border-line bg-panel px-4 py-3 text-xs text-muted" role="status" aria-live="polite">
                  <Activity size={14} className="mt-0.5 shrink-0" />
                  <span>Refreshing server readiness. Previously loaded server readiness results remain visible while the latest checks run.</span>
                </div>
              )}
              <section data-ams-feature-slug="settings-integration-overview" data-ams-slug="settings-integration-overview" className="min-w-0">
              <div className="flex items-center gap-2">
                <Database size={18} className="text-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-fg">Server-managed connections</h2>
                  <p className="mt-1 text-xs leading-4 text-muted">Production credentials and endpoints stay outside the browser.</p>
                </div>
              </div>

              <AdminMetricStrip className="mt-4" metrics={[
                {label:'Database',value:integrationDatasourceLabel,context:'Server-reported data source.',icon:<Database size={15}/>},
                {label:'Document vault',value:documentVaultLabel,context:'Server-side storage readiness.',icon:<FileCheck2 size={15}/>},
                {label:'Notification settings',value:notificationStatus === 'available' ? 'Available' : notificationStatus === 'unavailable' ? 'Unavailable' : 'Checking…',context:'Settings only; provider delivery not verified.',icon:<Layers size={15}/>},
                {label:'Backup / DR',value:backupRecoveryLabel,context:'Freshness, integrity and restore evidence.',icon:<ShieldCheck size={15}/>}
              ]} />
              </section>
              <div className="grid gap-3 lg:grid-cols-2 items-stretch">
                <AdminPanel title="Website & CMS" description="Public identity, metadata and visitor preferences." className="ams-overview-panel" bodyClassName="p-4 flex flex-col gap-3" actions={<AdminStatusBadge tone="neutral">Settings</AdminStatusBadge>}>
                  <p className="text-xs text-muted">Provider connectivity and synchronization are not reported.</p>
                  <DashboardControl className="ams-dashboard-card-action" to="/admin/settings?tab=integrations&integration=website-cms">Open settings</DashboardControl>
                </AdminPanel>
                <AdminPanel title="Bank Mandiri Kopra H2H" description="Company bank connection and configuration." className="ams-overview-panel" bodyClassName="p-4 flex flex-col gap-3" actions={<AdminStatusBadge tone="neutral">Not connected</AdminStatusBadge>}>
                  <p className="text-xs text-muted">Provider enrollment and API activation pending.</p>
                  <DashboardControl className="ams-dashboard-card-action" to={kopraUrl}>View integration</DashboardControl>
                </AdminPanel>
              </div>
            </>
          ) : integrationView === 'website-cms' ? (
            <section data-ams-feature-slug="settings-website-cms-settings" data-ams-slug="settings-website-cms-settings" className="rounded-card border border-line bg-panel p-4">
              <div className="flex items-center gap-2 border-b border-line pb-4">
                <Palette size={18} className="text-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-fg">Brand identity & metadata</h2>
                  <p className="mt-1 text-xs leading-4 text-muted">Manage public metadata through the existing CMS API. This view does not report provider connection or content-sync health.</p>
                </div>
              </div>

              {metaLoadState === 'loading' ? (
                <div className="py-5" role="status" aria-label="Loading public metadata">{renderSkeleton()}<p className="mt-2 text-xs text-muted">Loading public metadata…</p></div>
              ) : metaLoadState === 'unavailable' ? (
                <AdminModuleNotice tone="warning" slug="settings-meta-unavailable">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>{metaMessage?.text || 'Public metadata could not be loaded.'}</span>
                    <Button type="button" variant="secondary" onClick={() => void loadMeta()}>Retry</Button>
                  </div>
                </AdminModuleNotice>
              ) : (
              <form onSubmit={handleSaveMeta} data-ams-feature-slug="settings-meta-form" data-ams-slug="settings-meta-form" className="ams-v2-settings-meta-form mt-4">
                <div className="ams-v2-settings-form-section">
                  <h3>Public identity</h3>
                  <p className="text-xs text-muted">Website title, description and default content language.</p>
                <label>
                  <span className="mb-1 block text-xs font-medium text-muted">Site title</span>
                  <input
                    value={metaSettings.siteTitle}
                    onChange={(event) => setMetaSettings({ ...metaSettings, siteTitle: event.target.value })}
                    className="ams-control w-full bg-bg"
                  />
                </label>
                <label>
                  <span className="mb-1 block text-xs font-medium text-muted">Site description</span>
                  <textarea
                    rows={3}
                    value={metaSettings.siteDescription}
                    onChange={(event) => setMetaSettings({ ...metaSettings, siteDescription: event.target.value })}
                    className="ams-control w-full bg-bg"
                  />
                </label>
                  <label>
                    <span className="mb-1 block text-xs font-medium text-muted">Default language</span>
                    <CustomSelect stable
                      value={metaSettings.defaultLanguage}
                      onChange={(value) => setMetaSettings({ ...metaSettings, defaultLanguage: value as 'en' | 'id' })}
                      options={[
                        { value: 'en', label: 'English' },
                        { value: 'id', label: 'Bahasa Indonesia' }
                      ]}
                      aria-label="Default language"
                      size="md"
                      className="w-full"
                      triggerClassName="w-full"
                    />
                  </label>
                </div>
                <div className="ams-v2-settings-form-section">
                  <h3>Contact & visitor experience</h3>
                  <p className="text-xs text-muted">Receiving email and website notification preferences.</p>
                  <label>
                    <span className="mb-1 block text-xs font-medium text-muted">Notification email</span>
                    <input
                      type="email"
                      value={metaSettings.contactReceiverEmail}
                      onChange={(event) => setMetaSettings({ ...metaSettings, contactReceiverEmail: event.target.value })}
                      className="ams-control w-full bg-bg"
                    />
                  </label>
                <div className="grid gap-2">
                  <label className="flex min-h-9 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs text-fg">
                    <input
                      type="checkbox"
                      checked={metaSettings.enableSoundAlerts}
                      onChange={(event) => setMetaSettings({ ...metaSettings, enableSoundAlerts: event.target.checked })}
                      className="accent-accent"
                    />
                    Enable sound alerts
                  </label>
                  <label className="flex min-h-9 items-center gap-2 rounded-control border border-line bg-bg px-3 text-xs text-fg">
                    <input
                      type="checkbox"
                      checked={metaSettings.enableLiveChat}
                      onChange={(event) => setMetaSettings({ ...metaSettings, enableLiveChat: event.target.checked })}
                      className="accent-accent"
                    />
                    Enable live chat
                  </label>
                </div>
                </div>
                {metaMessage && <div className={'rounded-control border px-3 py-2.5 text-xs ' + (metaMessage.success ? 'border-success/20 bg-success/10 text-success' : 'border-danger/20 bg-danger/10 text-danger')} role={metaMessage.success ? 'status' : 'alert'}>{metaMessage.text}</div>}
                <div className="ams-v2-settings-meta-actions flex justify-end pt-1">
                  <Button type="submit" variant="primary" loading={metaSaving} icon={<Save size={14} />}>
                    Save changes
                  </Button>
                </div>
              </form>
              )}
            </section>
          ) : integrationView==='diagnostics' ? (
            <AdminPanel title="Integration Diagnostics" description="Server-reported configuration and local evidence. No external test messages, network provider probes or bank requests." actions={diagnosticsError?<DashboardControl onClick={()=>void loadDiagnostics()} disabled={diagnosticsLoading} className="ams-dashboard-card-action">Retry diagnostics</DashboardControl>:undefined}>
              <div className="p-4 space-y-3">{diagnosticsError&&<AdminModuleNotice tone="warning">Diagnostics unavailable. Previously loaded results may be stale.</AdminModuleNotice>}{diagnosticsLoading&&!integrationDiagnostics?<p className="text-xs text-muted" role="status">Checking local evidence…</p>:integrationDiagnostics?<><p className="text-xs text-muted">Checked {new Date(integrationDiagnostics.checkedAt).toLocaleString()} · No external requests</p><div className="overflow-auto rounded-control border border-line"><table className="w-full text-left text-xs"><thead className="border-b border-line"><tr><th className="p-3">Integration</th><th className="p-3">Status</th><th className="p-3">Evidence</th></tr></thead><tbody>{integrationDiagnostics.integrations.map(r=><tr key={r.key} className="border-b border-line last:border-0"><td className="p-3 font-medium">{r.label}</td><td className="p-3"><AdminStatusBadge tone={r.state==='verified'?'success':r.state==='disabled'?'neutral':'warning'}>{r.state.replaceAll('_',' ')}</AdminStatusBadge><div className="mt-1 text-muted">{r.configured?'Configuration present':'Not configured'}</div></td><td className="p-3 text-muted">{r.detail}</td></tr>)}</tbody></table></div></>:<p className="text-xs text-muted">No diagnostics yet.</p>}</div>
            </AdminPanel>
          ) : <KopraSettingsPreview activeSection={kopraSection} />}
          {integrationView === 'overview' && (
            <section data-ams-feature-slug="settings-integration-health" data-ams-slug="settings-integration-health" className="rounded-card border border-line bg-panel p-4">
              <div className="flex items-center gap-2 border-b border-line pb-4">
                <ShieldCheck size={18} className="text-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-fg">Production readiness signals</h2>
                  <p className="mt-1 text-xs leading-4 text-muted">Server-side environment checks. These states do not confirm a third-party provider connection or a successful delivery/sync.</p>
                </div>
              </div>
              <div className="ams-v2-settings-gate-grid mt-4 grid gap-2 sm:grid-cols-2">
                {[
                  { label: 'Runtime', key: 'runtime' },
                  { label: 'Encryption', key: 'encryption' },
                  { label: 'MFA', key: 'mfa' },
                  { label: 'Notifications', key: 'notifications' }
                ].map(({ label, key }) => {
                  const gate = productionReadiness?.gates?.[key];
                  const stateLabel = gate === true ? 'Ready' : gate === false ? 'Review required' : overviewLoading ? 'Checking…' : 'Not reported';
                  const tone = gate === true ? 'success' : gate === false ? 'warning' : 'neutral';
                  return (
                    <div key={key} className="flex items-center justify-between gap-3 border-b border-line px-2 py-3">
                      <span className="text-xs text-muted">{label}</span>
                      <StatusBadge
                        tone={tone}
                        label={stateLabel}
                        icon={gate === true ? <Check size={12} /> : gate === false ? <AlertCircle size={12} /> : undefined}
                      />
                    </div>
                  );
                })}
              </div>
              <details data-ams-feature-slug="settings-integration-evidence-boundary" className="ams-settings-password-disclosure mt-4 rounded-control border border-line bg-bg px-3 py-3">
                <InfoDisclosureSummary compact>What these checks confirm</InfoDisclosureSummary>
                <p className="mt-2 text-xs leading-5 text-muted">This overview exposes server readiness checks and notification-settings availability. The current contract does not report provider connectivity, delivery confirmation, or content/data sync status. Treat those states as not reported, not connected or synced.</p>
              </details>
            </section>
          )}
        </section>
      )}

      </>}
          </div>
        </div>
      </div>

      <Drawer
        open={isAddAccountModalOpen}
        onClose={() => !isCreatingAccount && setIsAddAccountModalOpen(false)}
        size="xl"
        slug="settings-add-account-drawer"
        title={editingAccount?"Edit access profile":"Add admin access account"}
        description={editingAccount?"Review the selected profile. Saving revokes existing sessions.":"Create an account using server-managed AMS permissions."}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setIsAddAccountModalOpen(false)} disabled={isCreatingAccount}>
              Cancel
            </Button>
            <Button type="submit" form="add-admin-account-form" variant="primary" loading={isCreatingAccount} disabled={!canManageAdminAccounts||Boolean(editingAccount&&!profileReviewed)}>
              {editingAccount?"Save access":"Create account"}
            </Button>
          </>
        }
      >
        <form id="add-admin-account-form" data-ams-feature-slug="settings-add-account-form" data-ams-slug="settings-add-account-form" onSubmit={submitNewAccount} className="ams-settings-editor ams-drawer-sections">
          {accountFormMessage && <AdminModuleNotice tone={accountFormMessage.success?'success':'danger'}><span role={accountFormMessage.success?'status':'alert'}>{accountFormMessage.text}</span></AdminModuleNotice>}
          <SettingsEditorSection title="Account identity" description="Enter the person's account details. All three fields are required.">
            <div className="ams-drawer-field-grid">
              <SettingsField label="Full name *" full><input required value={newAccName} onChange={event=>setNewAccName(event.target.value)} className="ams-control w-full" placeholder="Enter full name"/></SettingsField>
              <SettingsField label="Username *"><input required disabled={Boolean(editingAccount)} value={newAccUsername} onChange={event=>setNewAccUsername(event.target.value)} className="ams-control w-full" placeholder="Enter username"/></SettingsField>
              <SettingsField label="Email address *"><input required disabled={Boolean(editingAccount)} type="email" value={newAccEmail} onChange={event=>setNewAccEmail(event.target.value)} className="ams-control w-full" placeholder="name@company.com"/></SettingsField>
            </div>
          </SettingsEditorSection>
          <SettingsEditorSection title="Role & permissions" description="Select an access level and business role. Permissions are derived and enforced by the server." divider>
            <div className="ams-drawer-field-grid">
              <SettingsField label="Access level" full>
                <CustomSelect stable withinDrawer aria-label="Access level" value={newAccLevel} onChange={value=>handleLevelChangeForNewAccount(value as AccessLevel)} options={ACCESS_LEVELS.filter(level=>level!=='Super Admin').map(level=>({value:level,label:level}))} className="w-full" triggerClassName="w-full h-10 min-h-10"/>
              </SettingsField>
              <SettingsField label="Business role" full>
                <CustomSelect stable withinDrawer aria-label="Business role" value={newAccRole} onChange={value=>setNewAccRole(value as BusinessRole)} options={businessRolesForLevel(newAccLevel).map(role=>({value:role,label:role}))} className="w-full" triggerClassName="w-full h-10 min-h-10"/>
              </SettingsField>
              <SettingsField label="Permissions" full>
                <div className="flex flex-wrap gap-2">{Object.entries(ACCESS_PROFILES[newAccRole].permissions).filter(([,allowed])=>allowed).map(([permission])=><AdminStatusBadge key={permission} tone="neutral">{permission.replace(/^can/,'').replace(/([a-z])([A-Z])/g,'$1 $2')}</AdminStatusBadge>)}</div>
                <p className="text-xs text-muted mt-2">Scoped actions are enforced by the server. Super Admin accounts require separately reviewed provisioning.</p>
              </SettingsField>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-bg p-3">
              <div className="flex items-start gap-2"><ShieldAlert size={16} className="shrink-0 text-muted mt-0.5"/><div><p className="text-xs font-semibold text-fg">Assigned division</p><p className="mt-1 text-xs text-muted">Derived from the existing role workflow.</p></div></div>
              <AdminStatusBadge tone="neutral">{newAccDivision}</AdminStatusBadge>
            </div>
          </SettingsEditorSection>
          {editingAccount?.businessRole==='Head of Finance'&&newAccRole==='Head of Finance'&&<SettingsEditorSection title="Additional access" description="Assigned Sales does not change Finance, Projects, Clients or approval rights." divider><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assignedSales} disabled={session?.user?.financeApprovalOwner!==true} onChange={event=>setAssignedSales(event.target.checked)}/>Assigned Sales access</label><p className="text-xs text-muted mt-2">Manage only own assigned prospects, follow-ups and quotations; CEO authorization required.</p></SettingsEditorSection>}
          {editingAccount&&<SettingsEditorSection title="Account status" description="Suspending prevents sign-in and revokes sessions. Reactivating permits sign-in under the saved access profile." divider><SettingsField label="Account status"><CustomSelect stable withinDrawer aria-label="Account status" value={newAccStatus} onChange={value=>setNewAccStatus(value as 'active'|'suspended')} options={[{value:'active',label:'Active'},{value:'suspended',label:'Suspended'}]} className="w-full" triggerClassName="w-full h-10 min-h-10"/></SettingsField></SettingsEditorSection>}
          {editingAccount?<SettingsEditorSection title="Confirm access profile" description="This will revoke the existing account sessions." divider><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={profileReviewed} onChange={event=>setProfileReviewed(event.target.checked)}/>I reviewed the selected access level, business role and account status.</label></SettingsEditorSection>:<SettingsEditorSection title="Account security" description="Set a temporary password for the new account." divider>
            <div className="ams-drawer-field-grid">
              <SettingsField label="Temporary password *" full help="Use 12–128 characters."><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={newAccPassword} onChange={event=>setNewAccPassword(event.target.value)} className="ams-control w-full"/></SettingsField>
            </div>
          </SettingsEditorSection>}
        </form>
      </Drawer>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => { if (!isDeletingAccount) setConfirmDelete(null); }}
        busy={isDeletingAccount}
        size="sm"
        title="Delete admin account?"
        description={confirmDelete ? 'Remove ' + confirmDelete.name + ' from the server-managed account list.' : 'Remove this admin account.'}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setConfirmDelete(null)} disabled={isDeletingAccount}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDeleteAccount()} loading={isDeletingAccount}>
              Delete
            </Button>
          </>
        }
      >
        {deleteAccountMessage && <div className="mb-3 rounded-control border border-danger/20 bg-danger/10 px-3 py-2.5 text-xs text-danger" role="alert">{deleteAccountMessage}</div>}
        <div className="rounded-card border border-danger/20 bg-danger/5 p-4 text-xs text-muted">
          This action removes the account. Confirm the account name before continuing.
        </div>
      </Modal>

      <Drawer
        open={Boolean(selectedAuditLog)}
        onClose={() => setSelectedAuditLog(null)}
        size="xl"
        title={selectedAuditLog?.action || 'Audit event details'}
        description={selectedAuditLog ? formatUtc(selectedAuditLog.timestamp) : undefined}
        slug="settings-audit-event-details"
        footer={<Button type="button" variant="secondary" onClick={() => setSelectedAuditLog(null)}>Close</Button>}
      >
        {selectedAuditLog && (
          <div data-ams-feature-slug="settings-audit-event-details" className="ams-settings-editor ams-drawer-sections">
            <SettingsEditorSection title="Event summary" description="Read-only security and administration event.">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-bg p-3">
                <span className="text-xs font-medium text-muted">Recorded outcome</span>
                <StatusBadge tone={selectedAuditLog.severity === 'critical' ? 'danger' : selectedAuditLog.severity === 'warning' ? 'warning' : 'success'} label={selectedAuditLog.severity === 'critical' ? 'Critical' : selectedAuditLog.severity === 'warning' ? 'Warning' : 'Success'}/>
              </div>
              <dl className="ams-drawer-field-grid">
                <div><dt className="text-xs text-muted">Event reference</dt><dd className="mt-1 break-all font-mono text-xs text-fg">{selectedAuditLog.id}</dd></div>
                <div><dt className="text-xs text-muted">Timestamp (UTC)</dt><dd className="mt-1 text-sm text-fg">{formatUtc(selectedAuditLog.timestamp)}</dd></div>
              </dl>
            </SettingsEditorSection>
            <SettingsEditorSection title="Actor & origin" description="Metadata recorded by the server." divider>
              <dl className="ams-drawer-field-grid">
                <div><dt className="text-xs text-muted">Actor</dt><dd className="mt-1 break-words text-sm text-fg">{selectedAuditLog.actor || 'System'}</dd></div>
                <div><dt className="text-xs text-muted">Actor role</dt><dd className="mt-1 break-words text-sm text-fg">{selectedAuditLog.actorRole || 'Not recorded'}</dd></div>
                <div className="ams-accounting-field-full"><dt className="text-xs text-muted">Origin / IP</dt><dd className="mt-1 break-all font-mono text-xs text-fg">{selectedAuditLog.ip || 'Internal cluster'}</dd></div>
                <div className="ams-accounting-field-full"><dt className="text-xs text-muted">User agent</dt><dd className="mt-1 break-all text-xs leading-5 text-fg">{selectedAuditLog.userAgent || 'Not recorded'}</dd></div>
              </dl>
            </SettingsEditorSection>
            <SettingsEditorSection title="Recorded details" description="Additional information attached to this audit entry." divider>
              <p className="whitespace-pre-wrap break-words rounded-control border border-line bg-bg p-3 text-xs leading-5 text-fg">{selectedAuditLog.details || 'No additional details recorded.'}</p>
              <AdminModuleNotice tone="info">This view does not change the recorded event.</AdminModuleNotice>
            </SettingsEditorSection>
          </div>
        )}
      </Drawer>

      <span className="sr-only" aria-live="polite">
        {overviewMessage?.text || overviewLoadError || accountMessage?.text || accountFormMessage?.text || deleteAccountMessage || metaMessage?.text || securityStatusMessage?.text || auditError || accountsError || ''}
      </span>
    </AdminPageShell>
  );
};

export default AdminSettings;
