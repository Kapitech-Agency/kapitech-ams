import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');

test('System Center remains a single Admin-only direct link and Settings owns its vertical local navigation', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const sidebar = await read('src/components/admin/DynamicAdminSidebar.tsx');
  const navigation = await read('src/lib/amsNavigationAccess.ts');
  const workspace = await read('src/lib/amsModuleSubnavigation.ts');
  const settings = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(sidebar.includes('aria-label="Primary navigation"'));
  assert.ok(sidebar.includes('data-ams-navigation-layout="flat"'));
  assert.ok(workspace.includes("if (path === '/admin/settings') return 'settings';"));
  assert.equal(workspace.includes("path === '/admin/navigation/release-readiness') return 'settings'"), false);
  assert.ok(layout.includes('getAmsWorkspaceNavigationModule(location.pathname, location.search, amsRole)'));
  assert.ok(layout.includes('getAmsModuleSubnavigation(workspaceNavigationModule, amsRole, mfaSetupRequired)'));
  assert.ok(workspace.includes("{ key: 'overview', label: 'System Overview', to: '/admin/settings?tab=overview', slug: 'settings-workspace-overview' }"));
  assert.ok(workspace.includes("{ key: 'access', label: 'Users & Access', to: '/admin/settings?tab=security', slug: 'settings-workspace-access' }"));
  assert.ok(workspace.includes("{ key: 'audit', label: 'Audit Log', to: '/admin/settings?tab=audit', slug: 'settings-workspace-audit' }"));
  assert.ok(workspace.includes("{ key: 'integrations', label: 'Integrations', to: '/admin/settings?tab=integrations', slug: 'settings-workspace-integrations' }"));
  assert.ok(settings.includes("title={activeTab === 'overview'"));
  assert.ok(settings.includes("? 'System overview'"));
  assert.ok(settings.includes("? 'Access & security'"));
  assert.ok(settings.includes("? 'Audit log'"));
  assert.ok(settings.includes(": 'Integrations'}"));
  assert.ok(settings.includes("description={activeTab === 'overview'"));
  assert.ok(settings.includes('Review system health, backup history, and production readiness.'));
  assert.ok(settings.includes('Search and review server-recorded security and administrative events.'));
  assert.equal(workspace.includes("key: 'readiness'"), false);
  assert.ok(sidebar.includes('data-ams-navigation-layout="flat"'));
  assert.equal(sidebar.includes('aria-expanded='), false);
  assert.equal(sidebar.includes('ChevronDown'), false);
  assert.ok(sidebar.includes('AMS_PRIMARY_SETTINGS_ITEM'));
  assert.ok(navigation.includes("label: 'Settings'"));
  assert.ok(navigation.includes("allowedRoles: ['Admin']"));
  assert.equal(navigation.includes("key: 'release-readiness'"), false);
});
test('Settings reuses canonical destinations without a second page header or shared horizontal navigation', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const start = source.indexOf('<AdminWorkspaceNavigationContext.Provider value={null}>');
  const close = source.indexOf('</AdminWorkspaceNavigationContext.Provider>', start);
  assert.ok(start >= 0 && close > start);
  assert.equal((source.match(/<AdminModuleHeader /g) || []).length, 1);
  assert.ok(source.slice(start, close).includes('<AdminModuleHeader slug="settings-header"'));
  assert.ok(source.indexOf('ams-settings-navigation-rail', close) > close);
  assert.ok(source.includes("workspaceNavigation?.items ?? getAmsModuleSubnavigation('settings', getAmsRole(session?.user), mfaSetupRequired)"));
  assert.ok(source.includes("item.key === 'overview' || item.key === 'integrations' ? canAccessServer"));
  assert.ok(source.includes("item.key === 'audit' ? canViewAuditLogs"));
  assert.ok(source.includes("item.key === 'access' && (mfaSetupRequired || canManageAdminAccounts || canAccessServer)"));
  assert.ok(source.includes("const hasSettingsNavigation = settingsNavigation.length > 1;"));
  assert.ok(source.includes("const activeSettingsKey = activeTab === 'security' ? 'access' : activeTab;"));
  assert.ok(source.includes('to={item.to} className="ams-settings-navigation-link"'));
  assert.ok(source.includes("aria-current={activeSettingsKey === item.key ? 'page' : undefined}"));
  assert.ok(source.includes('aria-label="Settings category" slug="settings-compact-navigation"'));
  assert.ok(source.includes('options={settingsNavigation.map(item =>'));
  assert.ok(source.includes("!settingsNavigation.some(item => item.key === key)"));
  assert.ok(source.includes("if (key === 'access') selectTab('security');"));
  assert.ok(source.includes('ariaLabel="Integration worksheets"'));
  assert.ok(source.includes("/admin/settings?tab=integrations&integration=website-cms"));
  assert.ok(source.includes("label: 'Bank Mandiri Kopra H2H', to: kopraUrl"));
});

test('Settings rail and compact selector are mutually exclusive and content reflows from actual available width', async () => {
  const css = await read('src/pages/admin/AdminSettingsWorkspace.css');
  assert.match(css, /\.ams-settings-navigation-rail\s*\{\s*display: none;/);
  assert.match(css, /\.ams-settings-navigation-compact\s*\{\s*display: block;/);
  const desktop = css.slice(css.indexOf('@media (min-width: 900px)'), css.indexOf('@media (min-width: 1180px)'));
  assert.match(desktop, /grid-template-columns: 150px minmax\(0, 1fr\)/);
  assert.match(desktop, /\.ams-settings-navigation-rail\s*\{\s*display: flex;\s*flex-direction: column;/);
  assert.match(desktop, /\.ams-settings-navigation-compact\s*\{\s*display: none;/);
  assert.ok(css.includes('container: ams-settings-content / inline-size;'));
  assert.ok(css.includes('@container ams-settings-content (min-width: 820px)'));
  assert.ok(css.includes('@container ams-settings-content (min-width: 1000px)'));
  assert.ok(css.includes('container: ams-settings-mfa / inline-size;'));
  assert.ok(css.includes('min-height: 44px;'));
  assert.ok(css.includes(':focus-visible'));
});

test('MFA setup stays reachable without admin rights while routine security access remains permission-gated', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes("const mfaSetupRequired = searchParams.get('mfaRequired') === '1' || session?.user?.mfaEnabled !== true;"));
  assert.ok(source.includes("(requestedTab === 'security' && !mfaSetupRequired && !canManageAdminAccounts && !canAccessServer)"));
  assert.ok(source.includes("if (tab === 'security' && !mfaSetupRequired && !canManageAdminAccounts && !canAccessServer) return;"));
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const navigation = await read('src/lib/amsModuleSubnavigation.ts');
  assert.ok(layout.includes('mfaSetupRequired'));
  assert.ok(layout.includes('getAmsModuleSubnavigation(workspaceNavigationModule, amsRole, mfaSetupRequired)'));
  assert.ok(navigation.includes('const mfaAccessOnly = moduleKey === \'settings\' && allowMfaSetup && role !== \'Admin\';'));
  assert.ok(navigation.includes("key: 'access',"));
  assert.ok(navigation.includes("to: '/admin/settings?tab=security'"));
  assert.ok(source.includes("const fallbackTab: SettingsTab = canAccessServer ? 'overview' : canViewAuditLogs ? 'audit' : (mfaSetupRequired || canManageAdminAccounts) ? 'security' : 'overview';"));
});
test('System integrity and snapshot controls are hidden without server permissions', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes("actions={canAccessServer && activeTab === 'overview' && systemView !== 'migrations' ? ("));
  assert.ok(source.includes('if (!canAccessServer || integrityLoading) return;'));
  assert.ok(source.includes('if (!canAccessServer || snapshotLoading) return;'));
});

test('Overview loads each server status independently and reports partial failures', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.equal((source.match(/\.catch\(\(\) => null\)/g) || []).length, 4);
  assert.ok(source.includes('const failures: string[] = [];'));
  assert.ok(source.includes('setOverviewLoadError('));
  assert.ok(source.includes('onClick={() => void loadOverview()}'));
});

test('Backup health requires freshness, integrity and restore verification and keeps historical checks distinct', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  assert.match(source, /restoreVerified: boolean \| null/);
  assert.match(source, /const backupHealthy = backupIntegrity\?\.valid === true\s*&& securityStatus\?\.backupFresh === true\s*&& securityStatus\?\.restoreVerified === true/);
  assert.match(source, /Recovery checks verified/);
  assert.match(source, /Backup freshness ' \+ backupFreshnessLabel \+ ' · Restore verification ' \+ backupRestoreLabel/);
  assert.match(source, /const backupVerificationFor = \(backup: BackupRecord\)/);
  assert.match(source, /backup\.createdAt !== latestBackup\?\.createdAt/);
  assert.match(source, /Per-snapshot verification not provided/);
  assert.match(source, /Integrity, freshness & restore verified/);
  assert.match(source, /Restore verification/);
  assert.doesNotMatch(source, /const backupHealthy = Boolean\(backupIntegrity\?\.valid\)/,
    'Integrity alone cannot mark recovery healthy.');
  assert.doesNotMatch(source, /label=\{backupHealthy \? 'Verified' : 'Needs check'\}/,
    'The newest snapshot check must not be applied to every historical snapshot.');
});

test('Backup source failures do not masquerade as an empty production backup history', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes('const [backupLoadError, setBackupLoadError] = useState<string | null>(null);'));
  assert.ok(source.includes('setBackupLoadError(null);'));
  assert.ok(source.includes("setBackupLoadError(backupError || 'Backup status could not be loaded. Retry to refresh the latest server data.');"));
  assert.ok(source.includes('overviewLoading && backups.length === 0'));
  assert.ok(source.includes('backupLoadError && backups.length === 0'));
  assert.ok(source.includes('Backup status unavailable'));
  assert.ok(source.includes('No production backups found'));
  assert.ok(source.includes('overviewLoading && ('));
  assert.ok(source.includes('Previously loaded entries remain visible.'));
  assert.ok(source.includes('Showing the last successfully loaded backup entries.'));
});

test('Audit log load failures do not erase cached entries or masquerade as an empty ledger', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const start = source.indexOf('const loadAuditLogs = useCallback');
  const end = source.indexOf('const loadAccounts = useCallback', start);
  const loader = source.slice(start, end);

  assert.ok(loader.includes('api.auditLogs.getAll()'));
  assert.ok(loader.includes('setAuditError('));
  assert.ok(!loader.includes('setLogs([])'));
  assert.ok(source.includes('Audit logs could not be loaded'));
  assert.ok(source.includes('Showing the last successfully loaded entries.'));
});

test('Admin account loading failures remain distinct from a genuinely empty account list', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const start = source.indexOf('const loadAccounts = useCallback');
  const end = source.indexOf('const loadMeta = useCallback', start);
  const loader = source.slice(start, end);

  assert.ok(loader.includes('api.auth.getUsers()'));
  assert.ok(loader.includes('setAccountsError('));
  assert.ok(!loader.includes('setAccounts([])'));
  assert.ok(source.includes('Admin accounts could not be loaded'));
});



test('Users & Access preserves the last loaded account register during refresh', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const accountStart = source.indexOf('data-ams-feature-slug="settings-account-directory"');
  const viewportStart = source.indexOf('aria-label="Scrollable administrator accounts table"', accountStart);
  const paginationEnd = source.indexOf('slug="settings-account-pagination"', viewportStart);
  assert.ok(accountStart >= 0 && viewportStart > accountStart && paginationEnd > viewportStart,
    'Account directory, register and pagination should remain identifiable.');

  const accountSection = source.slice(accountStart, paginationEnd);
  assert.ok(accountSection.includes('accountsLoading && accounts.length > 0'),
    'A refresh of an existing account list should show a non-blocking status.');
  assert.ok(accountSection.includes('Previously loaded account rows remain visible while the latest list is being checked.'));
  assert.ok(accountSection.includes('accountsLoading && accounts.length === 0 ?'),
    'Only an initial load without any last-known rows should replace the register with skeletons.');
  assert.ok(accountSection.includes('accountsError && accounts.length > 0'));
  assert.ok(accountSection.includes('Showing the last successfully loaded accounts.'));
  assert.ok(accountSection.includes('accounts.length === 0 && accountsError ?'),
    'A failed initial load remains distinct from a valid empty result.');
  assert.ok(accountSection.includes('No accounts match these filters'));
  assert.ok(accountSection.includes("onClick={() => void loadAccounts()}"), 'Existing refresh/retry stays available.');
});

test('Account create and delete failures stay visible inside their active dialogs', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const drawerStart = source.indexOf('open={isAddAccountModalOpen}');
  const drawerEnd = source.indexOf('</Drawer>', drawerStart);
  const drawer = source.slice(drawerStart, drawerEnd);
  const modalStart = source.indexOf('open={Boolean(confirmDelete)}');
  const modalEnd = source.indexOf('</Modal>', modalStart);
  const modal = source.slice(modalStart, modalEnd);

  assert.ok(drawer.includes('accountFormMessage.text'));
  assert.ok(modal.includes('deleteAccountMessage'));
  assert.ok(source.includes('if (!canManageAdminAccounts || isCreatingAccount) return;'));
  assert.ok(source.includes('if (!canManageAdminAccounts || !confirmDelete || isDeletingAccount) return;'));
});

test('Notification settings availability stays separate from provider delivery readiness', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  assert.match(source, /useState<'available' \| 'unavailable' \| 'checking'>\('checking'\)/);
  assert.match(source, /setNotificationStatus\('available'\)/);
  assert.match(source, /Settings request succeeded; delivery readiness is reported separately below/);
  assert.match(source, /status=\{notificationLabel\}/);
  assert.match(source, /\{ label: 'Notifications', key: 'notifications' \}/);
  assert.match(source, /const gate = productionReadiness\?\.gates\?\.\[key\]/);
  assert.match(source, /\{label:'Notification settings',value:notificationStatus === 'available' \? 'Available'/);
  assert.doesNotMatch(source, /notificationStatus === 'connected'|Provider credentials remain server-side/,
    'A successful settings read does not prove provider delivery is connected.');
});

test('Integration settings distinguish load, save success, and save failure states', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes("useState<{ success: boolean; text: string } | null>(null);"));
  assert.ok(source.includes("metaMessage.success ? 'border-success/20 bg-success/10 text-success' : 'border-danger/20 bg-danger/10 text-danger'"));
  assert.ok(source.includes("setMetaMessage({ success: false, text: res.error || 'Brand and metadata settings could not be loaded. Try again.' })"));
  assert.ok(source.includes("setMetaMessage({ success: true, text: 'Brand and metadata settings saved.' })"));
});

test('Account password validation copy and saving state match the 12-character policy', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes('newPassword.length < 12 || newPassword.length > 128'));
  assert.ok(source.includes('placeholder="At least 12 characters"'));
  assert.ok(source.includes('finally {\n      setSecuritySaving(false);'));
  assert.ok(source.includes("Account password updated successfully."));
  assert.ok(!source.includes('Master password updated successfully.'));
});

test('MFA setup, verification, and disable cannot submit duplicate requests', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes('if (mfaLoading || mfaEnabled) return;'));
  assert.ok(source.includes('if (mfaLoading) return;'));
  assert.ok(source.includes('if (mfaLoading || !mfaEnabled) return;'));
  assert.ok(source.includes("setMfaDisablePassword('')"));
  assert.ok(source.includes("setMfaDisableCode('')"));
});



test('Audit Log preserves loaded events while refreshing the canonical read-only ledger', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const start = source.indexOf('data-ams-feature-slug="settings-audit-register"');
  const viewport = source.indexOf('aria-label="Scrollable system audit log"', start);
  const pagination = source.indexOf('slug="settings-audit-pagination"', viewport);
  assert.ok(start >= 0 && viewport > start && pagination > viewport, 'Audit register and pagination should remain identifiable.');

  const auditSection = source.slice(start, pagination);
  assert.ok(auditSection.includes('auditLoading && logs.length > 0'),
    'Refresh should present a non-blocking state while retaining loaded events.');
  assert.ok(auditSection.includes('Previously loaded entries remain visible while the latest events are being checked.'));
  assert.ok(auditSection.includes('auditLoading && logs.length === 0 ?'),
    'Skeleton should replace the ledger only when no events have been loaded yet.');
  assert.ok(auditSection.includes('auditError && filteredLogs.length > 0'));
  assert.ok(auditSection.includes('Showing the last successfully loaded entries.'));
  assert.ok(auditSection.includes('auditError && filteredLogs.length === 0'),
    'A failed refresh with no matching cached rows must stay an unavailable state, not a confirmed empty ledger.');
  assert.ok(auditSection.includes('No audit entries found'));
  assert.ok(auditSection.includes('Event dates apply only to this audit log.'));
  assert.ok(auditSection.includes('setSelectedAuditLog(log)'));
});
test('Audit and account pagination clamp after refreshed data is reduced', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes('const auditPageCount = Math.max(1, Math.ceil(filteredLogs.length / auditPageSize));'));
  assert.ok(source.includes('const accountPageCount = Math.max(1, Math.ceil(filteredAccounts.length / accountPageSize));'));
  assert.ok(source.includes('[auditPageCount]'));
  assert.ok(source.includes('[accountPageCount]'));
});

test('Settings keeps loading and mutation feedback accessible to assistive technology', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes('role="alert"'));
  assert.ok(source.includes('aria-live="polite"'));
  assert.ok(source.includes('overviewLoadError || accountMessage?.text || accountFormMessage?.text'));
});

test('Backup archive identifiers strip milliseconds and keep a consistent filename suffix', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes("String(index + 1).padStart(2, '0') + '.tar.zst'"));
  assert.ok(source.includes(String.raw`replace(/\.\d{3}Z$/, '')`));
});

test('Audit CSV uses real row separators and neutralizes spreadsheet formulas', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');

  assert.ok(source.includes('const safeAuditCsvCell = (cell: unknown) =>'));
  assert.ok(source.includes('[=+\\-@]/.test(raw) ?'));
  assert.ok(source.includes(".join('\\r\\n')"));
  assert.ok(source.includes('safeValue.replace('));
});


test('workspace context navigation is scoped to its owning pages and cannot follow users across unrelated modules', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');

  const navigation = await read('src/lib/amsModuleSubnavigation.ts');
  assert.ok(layout.includes('getAmsWorkspaceNavigationModule(location.pathname, location.search, amsRole)'));
  assert.ok(navigation.includes("if (path === '/admin/dashboard') return 'dashboard';"));
  assert.ok(navigation.includes("if (path === '/admin/projects') return 'projects';"));
  assert.ok(navigation.includes("if (path === '/admin/clients' || path.startsWith('/admin/clients/') || path === '/admin/contracts') return 'clients';"));
  assert.ok(navigation.includes("if (path.startsWith('/admin/cms/')) return 'cms';"));
  assert.ok(navigation.includes("if (path === '/admin/settings') return 'settings';"));
  assert.equal(navigation.includes("path === '/admin/navigation/release-readiness') return 'settings'"), false);
  assert.ok(navigation.replace(/\r\n/g, "\n").includes("if (path === '/admin/tasks') {\n    const params"));
  assert.equal(layout.includes("'/admin/documents', '/admin/team', '/admin/time-logs'"), false);
  assert.equal(layout.includes("'/admin/crm', '/admin/clients/all-clients'"), false);
});

test('CMS pages do not duplicate their direct sidebar destinations as shared section tabs', async () => {
  const cmsPages = [
    'src/pages/admin/AdminCmsProjects.tsx',
    'src/pages/admin/AdminCmsServices.tsx',
    'src/pages/admin/AdminCmsInsights.tsx',
    'src/pages/admin/AdminCmsTestimonials.tsx',
    'src/pages/admin/AdminCmsCareers.tsx',
  ];

  for (const file of cmsPages) {
    const source = await read(file);
    assert.equal(source.includes('AdminCmsSectionTabs'), false, file + ' should use the global sidebar for CMS destinations');
  }
});

test('Client Onboarding deep-links to a URL-controlled lead scope, not a hidden client-profile section', async () => {
  const subnavigation = await read('src/lib/amsModuleSubnavigation.ts');
  const clients = await read('src/pages/admin/AdminClients.tsx');

  assert.ok(subnavigation.includes("to: '/admin/clients/all-clients?scope=onboarding'"));
  assert.ok(clients.includes('useSearchParams'));
  assert.ok(clients.includes("if (scope === 'onboarding') return 'lead';"));
  assert.ok(clients.includes("nextParams.set('scope', queryValue)"));
});


test('Settings Integrations exposes its documented nested navigation without enabling Kopra H2H', async () => {
  const settings = await read('src/pages/admin/AdminSettings.tsx');
  assert.ok(settings.includes("type IntegrationView = 'overview' | 'website-cms' | 'kopra-h2h';"));
  assert.ok(settings.includes("const integrationView: IntegrationView = requestedIntegration === 'website-cms' || requestedIntegration === 'kopra-h2h' ? requestedIntegration : 'overview'"));
  assert.ok(settings.includes('ariaLabel="Integration worksheets"'));
  assert.ok(settings.includes("{ key: 'overview', label: 'Integration Overview', to: '/admin/settings?tab=integrations' }"));
  assert.ok(settings.includes("{ key: 'website-cms', label: 'Website & CMS Integrations', to: '/admin/settings?tab=integrations&integration=website-cms' }"));
  assert.ok(settings.includes("{ key: 'kopra-h2h', label: 'Bank Mandiri Kopra H2H', to: kopraUrl }"));
  assert.ok(settings.includes("next.delete('integration')"));
  assert.ok(settings.includes("setSearchParams((current) => {"));
  assert.ok(settings.includes("}, { replace: true });"));
});

test('Settings overview orders source-backed status before the backup evidence register', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const overview = source.indexOf('data-ams-slug="settings-overview"');
  const statusSummary = source.indexOf('data-ams-feature-slug="settings-overview-status-summary"');
  const integrity = source.indexOf('data-ams-feature-slug="settings-system-integrity"');
  const backups = source.indexOf('data-ams-feature-slug="settings-backup-history"');

  assert.ok(overview >= 0 && statusSummary > overview && integrity > statusSummary && backups > integrity,
    'System Overview must present current status and integrity/readiness context before the backup evidence register.');
  const overviewBody = source.slice(overview, source.indexOf("{activeTab === 'audit'", overview));
  assert.ok(overviewBody.indexOf('Recent Production Backups') > overviewBody.indexOf('System Integrity'));
  assert.match(overviewBody, /backupVerificationFor/);
  assert.match(overviewBody, /productionReadiness\?\.status\?\.reason/);
});

test('System Overview does not convert unreported readiness gates into confirmed failures', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const overview = source.indexOf('data-ams-feature-slug="settings-overview"');
  const integrity = source.indexOf('data-ams-feature-slug="settings-system-integrity"', overview);
  const backups = source.indexOf('data-ams-feature-slug="settings-backup-history"', integrity);
  assert.ok(overview >= 0 && integrity > overview && backups > integrity);
  const overviewBody = source.slice(overview, backups);
  const gateList = overviewBody.slice(overviewBody.indexOf('data-ams-feature-slug="settings-system-integrity"'));
  assert.match(source, /const readinessTone:[\s\S]*?!productionReadiness[\s\S]*?'neutral'/);
  assert.match(source, /const readinessLabel = !productionReadiness[\s\S]*?'Not reported'/);
  assert.match(gateList, /ready: productionReadiness\?\.gates\?\.runtime/);
  assert.match(gateList, /ready: productionReadiness\?\.gates\?\.postgres/);
  assert.match(gateList, /ready: productionReadiness\?\.gates\?\.mfa/);
  assert.match(gateList, /ready: productionReadiness\?\.gates\?\.documentStorage/);
  assert.doesNotMatch(gateList, /Boolean\(productionReadiness\?\.gates/);
  assert.match(gateList, /ready === true[\s\S]*?'Ready'[\s\S]*?ready === false[\s\S]*?'Review'[\s\S]*?'Not reported'/);
  assert.match(gateList, /aria-label=\{label \+ ': ' \+ gateLabel\}/);
});

test('Audit register separates actor and event scopes and opens read-only event details', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const auditStart = source.indexOf("{activeTab === 'audit' && canViewAuditLogs && (");
  const filterBar = source.indexOf('slug="settings-audit-filter-bar"', auditStart);
  const register = source.indexOf('data-ams-feature-slug="settings-audit-register"', auditStart);
  const mobileRecords = source.indexOf('data-ams-feature-slug="settings-audit-cards"', auditStart);
  const table = source.indexOf('settings-system-table w-full min-w-[960px] table-fixed', auditStart);
  const detailDrawer = source.indexOf('data-ams-feature-slug="settings-audit-event-details"');

  assert.ok(auditStart >= 0 && register > auditStart && filterBar > register && mobileRecords > filterBar && table > mobileRecords);
  assert.match(source, /auditActorOptions = useMemo/);
  assert.match(source, /auditEventOptions = useMemo/);
  assert.match(source, /const matchesActor = auditActorFilter === 'all'/);
  assert.match(source, /const matchesEvent = auditEventFilter === 'all'/);
  assert.match(source, /if \(!matchesDate\(log\.timestamp\)\) return false;/);
  assert.match(source, /setAuditActorFilter\('all'\)/);
  assert.match(source, /setAuditEventFilter\('all'\)/);
  assert.match(source, /setSelectedAuditLog\(log\)/);
  assert.ok(source.includes("aria-label=\"Filter audit actor\""));
  assert.ok(source.includes("aria-label=\"Filter audit event\""));
  assert.ok(detailDrawer > table);
  assert.match(source, /selectedAuditLog\.actorRole/);
  assert.match(source, /selectedAuditLog\.userAgent/);
  assert.doesNotMatch(source.slice(detailDrawer, source.indexOf('</Drawer>', detailDrawer)), /selectedAuditLog\.(?:hash|prevHash|metadata)/,
    'The detail view must not expose chain hashes or arbitrary metadata payloads.');
});


test('Users & Access account directory searches and scopes the canonical register', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const accountSection = source.indexOf('data-ams-feature-slug="settings-account-directory"');
  const filterBar = source.indexOf('slug="settings-account-filter-bar"', accountSection);
  const register = source.indexOf('data-ams-feature-slug="settings-account-cards"', filterBar);
  const pagination = source.indexOf('slug="settings-account-pagination"', register);
  const accessGuard = source.indexOf("{canManageAdminAccounts && accessView === 'accounts' && (", source.indexOf("{activeTab === 'security' && ("));

  assert.ok(accountSection >= 0 && filterBar > accountSection && register > filterBar && pagination > register);
  assert.ok(accessGuard >= 0 && accessGuard < accountSection, 'Account directory remains inside the existing account-management permission guard.');
  assert.match(source, /const matchesQuery = !query \|\| \[account\.name, account\.username, account\.email\]/);
  assert.match(source, /const matchesRole = accountRoleFilter === 'all' \|\| account\.role === accountRoleFilter/);
  assert.match(source, /const matchesStatus = accountStatusFilter === 'all' \|\| account\.status === accountStatusFilter/);
  assert.match(source, /const accountPageCount = Math\.max\(1, Math\.ceil\(filteredAccounts\.length \/ accountPageSize\)\)/);
  assert.match(source, /total=\{filteredAccounts\.length\}/);
  assert.match(source, /setAccountPage\(1\);[\s\S]*?resetDisabled=\{!hasAccountFilters\}/);
  assert.match(source, /resetDisabled=\{!hasAccountFilters\}/);
  assert.match(source, /No accounts match these filters/);
  assert.match(source, /Admin accounts could not be loaded/);
  assert.match(source, /setAccountRoleFilter\('all'\)/);
  assert.match(source, /setAccountStatusFilter\('all'\)/);
});




test('Integrations identifies prior readiness values while a fresh server check is running', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const routeStart = source.indexOf("{activeTab === 'integrations' && canAccessServer && (");
  const overviewStart = source.indexOf("{integrationView === 'overview' ? (", routeStart);
  const refreshStart = source.indexOf('data-ams-feature-slug="settings-integration-refresh-status"', overviewStart);
  const summaryStart = source.indexOf('data-ams-feature-slug="settings-integration-overview"', overviewStart);
  assert.ok(routeStart >= 0 && overviewStart > routeStart && refreshStart > overviewStart && summaryStart > refreshStart,
    'Refresh status should be inside the authorized integration overview and precede its status cards.');
  const refreshStatus = source.slice(refreshStart, summaryStart);
  assert.ok(source.includes('{overviewLoading && productionReadiness && ('));
  assert.ok(refreshStatus.includes('settings-integration-refresh-status'));
  assert.ok(refreshStatus.includes('Previously loaded server readiness results remain visible while the latest checks run.'));
  assert.ok(refreshStatus.includes('role="status" aria-live="polite"'));
  assert.doesNotMatch(refreshStatus, /connected|synced|delivery confirmed/i,
    'A refresh indicator must not imply third-party connectivity or successful delivery.');
});
test('Integration overview keeps unknown gates and provider connectivity distinct from verified readiness', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const overviewStart = source.indexOf('data-ams-feature-slug="settings-integration-overview"');
  const healthStart = source.indexOf('data-ams-feature-slug="settings-integration-health"', overviewStart);
  const evidenceBoundary = source.indexOf('data-ams-feature-slug="settings-integration-evidence-boundary"', healthStart);
  const websiteSettings = source.indexOf('data-ams-feature-slug="settings-website-cms-settings"');

  assert.ok(overviewStart >= 0 && healthStart > overviewStart && evidenceBoundary > healthStart && websiteSettings > overviewStart);
  assert.match(source, /const integrationDatasourceLabel = reportedDatasource \|\| \(overviewLoading && !productionReadiness \? 'Checking…' : 'Not reported'\)/);
  assert.match(source, /documentStorageGate === true[\s\S]*documentStorageGate === false[\s\S]*'Not reported'/);
  assert.match(source, /backupRecoveryState: 'verified' \| 'review' \| 'unknown'/);
  assert.match(source, /gate === true \? 'Ready' : gate === false \? 'Review required' : overviewLoading \? 'Checking…' : 'Not reported'/);
  assert.match(source, /The current contract does not report provider connectivity, delivery confirmation, or content\/data sync status/);
  assert.match(source, /Manage public metadata through the existing CMS API\. This view does not report provider connection or content-sync health\./);
  assert.doesNotMatch(source.slice(overviewStart, healthStart), /productionReadiness\?\.status\?\.datasource \|\| 'PostgreSQL'/);
});

test('Users & Access distinguishes missing MFA data from explicitly disabled MFA', async () => {
  const settings = await read('src/pages/admin/AdminSettings.tsx');
  const auth = await read('src/lib/adminAuth.ts');
  const routes = await read('server/routes.ts');

  assert.match(auth, /mfaEnabled\?: boolean/);
  assert.match(routes, /mfaEnabled: u\.mfaEnabled/);
  assert.match(settings, /const accountMfaLabel = \(value: boolean \| undefined\) =>/);
  assert.match(settings, /value === true \? 'Enabled' : value === false \? 'Not configured' : 'Not reported'/);
  assert.match(settings, /const accountMfaTone = \(value: boolean \| undefined\): keyof typeof statusClasses =>/);
  assert.match(settings, /value === true \? 'success' : value === false \? 'warning' : 'neutral'/);

  const accountStart = settings.indexOf('data-ams-feature-slug="settings-account-directory"');
  assert.ok(accountStart >= 0);
  const accountView = settings.slice(accountStart);
  assert.equal((accountView.match(/accountMfaLabel\(account\.mfaEnabled\)/g) || []).length, 2,
    'Compact cards and desktop table must use the same truthful MFA state label.');
  assert.equal((accountView.match(/accountMfaTone\(account\.mfaEnabled\)/g) || []).length, 2,
    'Compact cards and desktop table must use the same MFA tone.');
  assert.doesNotMatch(accountView, /account\.mfaEnabled \? 'Enabled' : 'Not configured'/);
});

test('System settings status cards and security-maintenance affordances retain actual source and form boundaries', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  assert.match(source, /<AdminMetricCard label=\{label\} value=\{value\}/);
  assert.match(source, /SummaryCard label="Production readiness"[\s\S]*?value=\{readinessLabel\}/);
  assert.match(source, /<details className="ams-settings-password-disclosure[\s\S]*?<form onSubmit=\{handleUpdateSecurity\}/);
  assert.match(source, /type="password" autoComplete="new-password" required minLength=\{12\} maxLength=\{128\} value=\{newAccPassword\}/);
  assert.match(source, /<AdminMetricStrip className="mt-4" metrics=\{\[/);
});

test('Taskly Settings uses concise source-bound summary and form sections', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(source, /ams-v2-settings-evidence-grid--empty/);
  assert.match(css, /ams-v2-settings-evidence-grid--empty\{grid-template-columns:minmax\(0,1\.65fr\) minmax\(0,1fr\)/);
  assert.match(source, /className="ams-v2-settings-identity[\s\S]*?<dt>Username<\/dt>[\s\S]*?\{username \|\| 'Not reported'\}/);
  assert.match(source, /metaLoadState === 'loading'[\s\S]*?metaLoadState === 'unavailable'[\s\S]*?settings-meta-unavailable[\s\S]*?onClick=\{\(\) => void loadMeta\(\)\}[\s\S]*?<form onSubmit=\{handleSaveMeta\}/);
  assert.match(source, /setMetaLoadState\('ready'\)/);
  assert.match(source, /setMetaLoadState\('unavailable'\)/);
  assert.match(source, /Public identity[\s\S]*?Default language[\s\S]*?triggerClassName="w-full"[\s\S]*?Contact & visitor experience/);
  assert.match(source, /tone="warning" slug="settings-overview-unavailable"/);
  assert.match(source, /<DashboardEmptyState inset eyebrow="Audit log"/);
  assert.ok(source.indexOf('settings-account-directory') < source.indexOf('ams-settings-password-disclosure'));
});

test('Settings exposes separate source-bound system and access worksheets without expanding authorization', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  assert.match(source, /ariaLabel="System worksheets"[\s\S]*?Database Migrations[\s\S]*?Backup Management/);
  assert.match(source, /readinessRes\?\.status === 409/);
  assert.match(source, /migration\.required[\s\S]*?migration\.applied/);
  assert.match(source, /mfaSetupRequired \|\| !canManageAdminAccounts[\s\S]*?\? 'security'/);
  assert.match(source, /canManageAdminAccounts && accessView === 'roles'/);
  assert.match(source, /roleAccount\.permissions\?\.\[key\]/);
  assert.doesNotMatch(source, /Stakeholder access standards/);
});
test('Kopra preview has five deep-linkable sections and never performs a provider operation', async () => {
  const source = await read('src/pages/admin/AdminSettings.tsx');
  const preview = source.slice(source.indexOf('const KopraSettingsPreview:'), source.indexOf('export const AdminSettings:'));
  for (const label of ['Overview & Status','Connection & Environment','Accounts & Mapping','Synchronization & Diagnostics','Audit Trail']) assert.ok(source.includes(label));
  for (const section of ['status','connection','accounts','sync','audit']) assert.ok(preview.includes("activeSection === '" + section + "'"));
  assert.match(preview, /Frontend design preview/);
  assert.match(preview, /Not connected/);
  assert.match(preview, /disabled icon=.*Test connection/);
  assert.doesNotMatch(preview, /api\.|fetch\(|onSubmit|type="password"/);
  assert.match(source, /activeTab === 'integrations' && canAccessServer/);
});
