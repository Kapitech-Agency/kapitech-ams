import { readInboxPresentation } from './helpers/inboxPresentation';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');

test('essential AMS tab and Kanban scrollers keep a visible scrollbar affordance', async () => {
  const css = await read('src/index.css');

  assert.match(css, /\.ams-shell \.ams-topnav-scroll\{[^}]*scrollbar-width:thin/s);
  assert.match(css, /\.ams-shell \.ams-kanban-scroll\{[^}]*scrollbar-width:thin/s);
  assert.match(css, /\.ams-shell \.ams-project-kanban-board,[\s\S]*?scrollbar-width:thin/);
  assert.doesNotMatch(css, /\.ams-shell \.ams-topnav-scroll\{[^}]*scrollbar-width:\s*none/s);
  assert.doesNotMatch(css, /\.ams-shell \.ams-kanban-scroll\{[^}]*scrollbar-width:\s*none/s);
  assert.doesNotMatch(css, /\.ams-shell \.ams-project-kanban-(?:board|task-board)[^{]*\{[^}]*scrollbar-width:\s*none/s);
  assert.match(css, /\.ams-shell \.ams-topnav-scroll::-webkit-scrollbar\{width:6px;height:4px\}/);
  assert.match(css, /\.ams-shell \.ams-kanban-scroll::-webkit-scrollbar\{width:6px;height:4px\}/);
});

test('document and workspace do not reserve duplicate vertical scrollbar gutters', async () => {
  const css = await read('src/index.css');
  assert.match(css, /html\s*\{[^}]*scrollbar-gutter:\s*auto;/s);
  assert.match(css, /\.ams-shell>main\{[^}]*scrollbar-gutter:stable/s);
});

test('scrollbar thumb policy is consistent for global and local horizontal scrollers', async () => {
  const css = await read('src/index.css');

  assert.match(css, /scrollbar-color:\s*color-mix\(in srgb,\s*var\(--muted\) 35%,\s*transparent\) transparent/);
  assert.match(css, /\.ams-shell \.overflow-x-auto\{[^}]*scrollbar-color:color-mix\(in srgb,var\(--muted\) 35%,transparent\) transparent/s);
  assert.match(css, /\.ams-shell \.custom-scrollbar::-webkit-scrollbar-thumb\{background:color-mix\(in srgb,var\(--muted\) 35%,transparent\);border-radius:999px\}/);
  assert.match(css, /\.ams-shell \.custom-scrollbar::-webkit-scrollbar-thumb:hover\{background:var\(--text\)\}/);
});

test('reduced-motion preference disables smooth document scrolling', async () => {
  const css = await read('src/index.css');

  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*html\s*\{\s*scroll-behavior:\s*auto;/);
});

test('table geometry variants use scoped selectors rather than important overrides', async () => {
  const css = await read('src/index.css');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const collectRules = (selector: string) =>
    rules.filter((match) => match[1].includes(selector)).map((match) => match[0]).join('\n');

  const sharedActions = collectRules('.ams-table-actions>button') + collectRules('.ams-table-action');
  const projects = collectRules('.ams-projects-table');
  const teams = collectRules('.ams-teams-table');
  const settings = collectRules('.settings-system-table');

  for (const [name, source] of [
    ['shared table actions', sharedActions],
    ['Projects table variant', projects],
    ['Team table variant', teams],
    ['Settings table variant', settings]
  ]) {
    assert.ok(source.length > 0, 'missing scoped CSS rules for ' + name);
    assert.doesNotMatch(source, /!important/, name + ' must not rely on !important');
  }

  assert.match(projects, /height:\s*42px/);
  assert.match(teams, /height:\s*44px/);
  assert.match(teams, /height:\s*48px/);
  assert.match(settings, /height:\s*44px/);
  assert.match(settings, /height:\s*48px/);
});


test('Inbox star action is keyboard-accessible and announces its current state', async () => {
  const inbox = await read('src/components/admin/inbox/MessageWorkspace.tsx');
  const parent = await read('src/pages/admin/AdminInbox.tsx');
  const css = await read('src/components/admin/inbox/MessageWorkspace.css');
  assert.match(inbox, /p.onStar\(event, item.id, item.starred\)/);
  assert.match(inbox, /aria-pressed=\{Boolean\(item\.starred\)\}/);
  assert.match(inbox, /aria-label=\{.*item\.starred.*Unstar/);
  assert.match(inbox, /disabled=\{!p\.canManage\}/);
  assert.match(parent, /canManage=\{canManageCrm && !isUnavailableCategory\}/);
  assert.match(await read('src/index.css'), /outline:2px solid var\(--ams-focus-color\) !important; outline-offset:-2px !important; box-shadow:none !important/);
});

test('Inbox leaves Careers applicant review in the canonical CMS workspace', async () => {
  const inbox = readInboxPresentation();
  const app = await read('src/App.tsx');
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');

  assert.doesNotMatch(inbox, /inbox-jobs-board|Candidate pipeline|Starred candidate work/);
  assert.doesNotMatch(inbox, /type InboxTab =[^;]*\bjobs\b/);
  assert.doesNotMatch(inbox, /activeInboxTab === 'jobs'|case 'jobs':/);
  assert.match(inbox, /\.filter\(\(item\) => item\.type !== 'career'\)/);
  assert.match(inbox, /to="\/admin\/cms\/careers\?tab=applicants"/);
  assert.match(app, /if \(query\.get\('view'\) === 'jobs'\)/);
  assert.match(app, /pathname: '\/admin\/cms\/careers', search: '\?tab=applicants'/);
  assert.match(careers, /pagedApplicants\.map\(applicant/);
  const workspace = await read('src/components/admin/inbox/MessageWorkspace.tsx');
  assert.match(workspace, /role="region" tabIndex=\{0\} aria-label=\{t\('Scrollable message table'/);
  assert.match(workspace, /<table data-ams-feature-slug="inbox-leads-directory"/);
});


test('login uses a static branded visual with light-first theme, accessible fields and natural page scrolling', async () => {
  const login = await read('src/pages/admin/AdminLogin.tsx');
  const css = await read('src/pages/admin/AdminLogin.css');
  assert.match(login, /localStorage\.getItem\('kapitech_ams_theme_v2'\) === 'dark' \? 'dark' : 'light'/);
  assert.match(login, /className="ams-shell ams-login-page"/);
  assert.match(login, /<AmsBrandLogo/);
  assert.match(login, /className="ams-login-motif" aria-hidden="true"/);
  assert.doesNotMatch(login, /loginSlides|setInterval\(|raw\.githubusercontent|images\.unsplash|root\.style\.overflow|body\.style\.overflow/);
  assert.match(css, /\.ams-shell\.ams-login-page\{\s*height:auto;min-height:100dvh;overflow:visible/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(login, /authenticateAdmin\(identifier, password, rememberMe\)/);
  assert.match(login, /api\.auth\.mfaVerify\(normalizedCode, trustDevice\)/);
  assert.match(login, /autoComplete="username"/);
  assert.match(login, /autoComplete="current-password"/);
  assert.match(login, /autoComplete=\{index === 0 \? 'one-time-code' : 'off'\}/);
  assert.match(login, /onPaste=\{\(e\) =>/);
  assert.match(login, /onClick=\{handleBackToPassword\}/);
});


test('shared workspace and worksheet tabs use consistent geometry and distinct selected states', async () => {
  const primitives = await read('src/components/admin/AdminModulePrimitives.tsx');
  const styles = await read('src/components/admin/OperationalWorkspace.css');
  assert.match(primitives, /className="ams-workspace-tab"/);
  assert.match(primitives, /className="ams-worksheet-tab"/);
  assert.match(styles, /\.ams-workspace-tab\[aria-current="page"\].*background:var\(--panel-hover\)/);
  assert.match(styles, /\.ams-worksheet-tab:is\(\[aria-current="page"\],\[aria-selected="true"\]\).*background:var\(--panel-hover\)/);
  assert.doesNotMatch(primitives, /items-center gap-1 overflow-x-auto border-b border-line ams-topnav-scroll/);
});

test('header navigation uses a measured More selector instead of clipped tabs', async () => {
  const primitives = await read('src/components/admin/AdminModulePrimitives.tsx');
  const styles = await read('src/components/admin/OperationalWorkspace.css');
  assert.match(primitives, /fitWorkspaceTabs\(widths, container.clientWidth - 4/);
  assert.match(primitives, /ResizeObserver/);
  assert.match(primitives, /aria-hidden="true" inert/);
  assert.match(primitives, /overflow.find\(item => item.key === key && item.available !== false\)/);
  assert.match(primitives, /navigate\(destination.to\)/);
  assert.match(primitives, /slug="compact-workspace-navigation"/);
  assert.match(styles, /nav\.ams-section-tabs > :is\(a,span\)/);
  assert.match(styles, /ams-workspace-tab-measure[^}]*width:0; height:0; overflow:hidden/);
});

test('Documents mobile row actions use usable touch targets and visible focus', async () => {
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  const start = documents.indexOf('data-ams-feature-slug="documents-mobile-list"');
  const end = documents.indexOf('data-ams-feature-slug="documents-table"', start);
  assert.ok(start >= 0 && end > start, 'missing mobile document list or desktop table boundary');
  const mobileList = documents.slice(start, end);

  assert.equal((mobileList.match(/inline-flex h-10 w-10 items-center justify-center/g) || []).length, 3);
  assert.equal((mobileList.match(/focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent/g) || []).length, 3);
  assert.match(mobileList, /aria-label=\{'View details ' \+ titleOf\(doc\)\}/);
  assert.match(mobileList, /aria-label=\{'Download ' \+ titleOf\(doc\)\}[\s\S]{0,220}disabled=\{!canDownload\}/);
  assert.match(mobileList, /canManageDocuments && <button[^>]*aria-label=\{'Delete ' \+ titleOf\(doc\)\}/);
});

test('Documents keeps the card workspace across compact laptop widths', async () => {
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  assert.ok(documents.includes('className="min-[1280px]:hidden divide-y divide-line"'));
  assert.ok(documents.includes('className="hidden min-[1280px]:block overflow-x-auto custom-scrollbar"'));
  assert.ok(documents.includes('ams-data-table ams-document-table min-w-[920px]'));
});

test('Documents distinguishes an unavailable vault from a genuinely empty vault and retains last good rows', async () => {
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  const loadStart = documents.indexOf('const loadDocuments = async (quiet=false) =>');
  const loadEnd = documents.indexOf('  useEffect(() => {\n    void loadDocuments();', loadStart);
  assert.ok(loadStart >= 0 && loadEnd > loadStart, 'missing document loader boundary');
  const loader = documents.slice(loadStart, loadEnd);

  assert.match(loader, /let hadAccessFailure = firstError\?\.status === 401 \|\| firstError\?\.status === 403/);
  assert.match(loader, /hadAccessFailure = hadAccessFailure \|\| retryError\?\.status === 401 \|\| retryError\?\.status === 403/);
  assert.match(loader, /if \(hadAccessFailure\) \{[\s\S]{0,160}setDocuments\(\[\]\);[\s\S]{0,160}setSelectedDocument\(null\);[\s\S]{0,120}setDeleteTarget\(null\);/);
  assert.match(loader, /Retain last-known-good rows for transient service failures/);
  assert.match(documents, /isLoading && documents\.length === 0/);
  assert.match(documents, /isLoading && documents\.length > 0/);
  assert.match(documents, /loadError && documents\.length === 0/);
  assert.match(documents, /data-ams-slug="documents-unavailable"/);
  assert.match(documents, /Documents unavailable/);
  assert.match(documents, /loadError && documents\.length > 0/);
  assert.match(documents, /Showing the last successfully loaded document list\./);
  assert.match(documents, /documents\.length \? 'No documents match the current filters' : 'No documents in the vault yet'/);
});

// Print-specific !important rules remain outside these screen-layout variants by design.


test('Taskly mobile shell has direct access to page utilities, role-aware bottom navigation and quick actions without a scrolling topbar', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.doesNotMatch(layout, /ams-mobile-topbar|AMS top bar/);
  assert.match(layout, /aria-label="Mobile primary navigation"/);
  assert.match(layout, /getAmsHomePath\(amsRole\)/);
  assert.match(layout, /getNavigationGroupsForRole\(amsRole\)/);
  assert.match(layout, /action\.allowed && routeAllowed\(action\.to\)/);
  assert.match(layout, /headerHost && createPortal/);
  assert.match(layout, /AdminNotificationCenter/);
  assert.doesNotMatch(layout, /AdminReportingPeriodBar|AdminComponentPeriodControl/);
  assert.doesNotMatch(layout, /GlobalTimerControl|ams-mobile-timer/);
  assert.match(css, /ams-mobile-bottom-nav\{[\s\S]*?minmax\(0,1fr\)/);
  assert.match(css, /ams-mobile-nav-item\{[\s\S]*?min-height:56px/);
});

test('route navigation resets the actual AMS workspace scroller', async () => {
  const app = await read('src/App.tsx');
  assert.match(app, /document\.querySelector<HTMLElement>\('\.ams-shell > main'\)/);
  assert.match(app, /workspaceScroller\.scrollTo\(\{ top: 0, left: 0, behavior: 'auto' \}\)/);
  assert.match(app, /window\.scrollTo\(\{ top: 0, left: 0, behavior: 'auto' \}\)/);
});

test('workspace grids, feature regions, and module header actions cannot force page-level horizontal overflow', async () => {
  const css = await read('src/index.css');
  assert.match(css, /\.ams-shell \.ams-page-shell>:not\(\[hidden\]\):not\(\.fixed\)\{min-width:0;max-width:100%\}/);
  assert.match(css, /\.ams-shell \.ams-page-shell \.grid>:not\(\[hidden\]\)\{min-width:0\}/);
  assert.match(css, /\.ams-shell \.ams-page-shell \[data-ams-feature-slug\]\{min-width:0\}/);
  assert.match(css, /\.ams-shell \.ams-page-header>div:last-child\{flex:0 1 auto;max-width:100%\}/);
  assert.match(css, /\.ams-shell \.ams-workspace-navigation nav\{width:100%;min-width:0\}/);
});

test('AMS viewport has one intentional vertical scroll owner without body overflow side effects', async () => {
  const css = await read('src/index.css');
  assert.match(css, /body\s*\{[^}]*overflow-x:\s*clip;/s);
  assert.match(css, /\.ams-shell\s*\{[^}]*height:\s*100dvh;[^}]*min-height:\s*0;/s);
  assert.match(css, /\.ams-shell>main\{[^}]*min-height:0[^}]*scrollbar-gutter:stable/s);
});

test('main viewport scrollbar is stable and horizontal scroll regions show a visible focus ring', async () => {
  const css = await read('src/index.css');
  assert.match(css, /\.ams-shell>main\{[^}]*scrollbar-gutter:stable[^}]*scrollbar-width:thin/s);
  assert.match(css, /outline:2px solid var\(--ams-focus-color\) !important; outline-offset:-2px !important; box-shadow:none !important/);
  assert.match(css, /\*::-webkit-scrollbar-button\s*\{\s*display:\s*none/);
  assert.match(css, /\*::-webkit-scrollbar\s*\{\s*width:\s*6px;\s*height:\s*4px;/);
});

test('primary data surfaces remain named and keyboard-accessible across all nine AMS modules', async () => {
  const checks: Array<[string, RegExp, string]> = [
    ['src/components/admin/GlobalExecutiveDashboard.tsx', /data-ams-feature-slug="dashboard-delivery-desk"[\s\S]*ariaLabel="Task queue filters"[\s\S]*onChange=\{\(value\)=>setOverviewTaskFilter\(value as DashboardTaskFilter\)\}/, 'Dashboard'],
    ['src/components/admin/DashboardControls.tsx', /role="group" aria-label=\{ariaLabel\}/, 'Dashboard shared filter component'],
    ['src/components/admin/inbox/MessageWorkspace.tsx', /role="region" tabIndex=\{0\} aria-label=\{t\('Scrollable message table'/, 'Inbox'],
    ['src/components/admin/projects/ProjectRegistryRecords.tsx', /role="region" tabIndex=\{0\} aria-label=\{archived \? 'Scrollable archived project register' : 'Scrollable project register table'\}/, 'Projects'],
    ['src/components/admin/tasks/TaskExecutionViews.tsx', /tabIndex=\{0\} role="region" aria-label="Scrollable task register"/, 'Tasks'],
    ['src/components/admin/clients/ClientDirectoryRegister.tsx', /tabIndex=\{0\} role="region" aria-label=\{'Scrollable ' \+ title\.toLowerCase\(\)\}/, 'Clients'],
    ['src/components/admin/finance/FinanceRecordSurface.tsx', /role="region" tabIndex=\{0\} aria-label=\{'Scrollable ' \+ caption \+ ' table'\}/, 'Finance'],
    ['src/pages/admin/AdminTeams.tsx', /aria-label="Scrollable team directory table"/, 'Team & Resources'],
    ['src/pages/admin/AdminDocuments.tsx', /aria-label="Scrollable private document register"/, 'Documents'],
    ['src/pages/admin/AdminCmsProjects.tsx', /aria-label="Scrollable case study register"/, 'Website CMS'],
    ['src/pages/admin/AdminSettings.tsx', /aria-label="Scrollable system audit log"/, 'Settings']
  ];
  for (const [file, pattern, moduleName] of checks) {
    assert.match(await read(file), pattern, moduleName + ' needs a named keyboard-accessible data scroll region');
  }
});

test('CMS desktop actions are standardized, accessible, and distinct from saved publication status', async () => {
  const styles = await read('src/components/admin/OperationalWorkspace.css');
  assert.match(styles, /ams-register-action-group[^}]*gap:5px/);
  assert.match(styles, /ams-register-action-group > :is\(button,a\)[^}]*width:36px; height:36px/);
  assert.match(await read('src/index.css'), /outline:2px solid var\(--ams-focus-color\) !important; outline-offset:-2px !important; box-shadow:none !important/);
  for (const module of ['Projects','Services','Insights','Testimonials','Careers']) {
    const source = await read('src/pages/admin/AdminCms'+module+'.tsx');
    const groups = [...source.matchAll(/<div className="ams-register-action-group">([\s\S]*?)<\/div>/g)];
    assert.ok(groups.length >= 1);
    for (const [,group] of groups) {
      assert.match(group, /aria-label=/);
      assert.match(group, /title=/);
      assert.doesNotMatch(group, /<AdminStatusBadge\b/);
    }
    if (module !== 'Insights') assert.match(source, /Published/);
  }
});

test('Taskly Dashboard has four source-bound glance metrics and independent work/context lanes', async () => {
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const styles = await read('src/components/admin/DashboardTasklyWorkspace.css');
  const glance = dashboard.slice(dashboard.indexOf('data-ams-feature-slug="dashboard-operational-glance"'), dashboard.indexOf('data-ams-feature-slug="dashboard-taskly-workspace"'));
  assert.equal((glance.match(/<DashboardGlanceMetric/g)||[]).length,4);
  const inboxGlance = dashboard.slice(dashboard.indexOf('const inboxGlance ='), dashboard.indexOf('  return (\n    <AdminPageShell featureSlug="dashboard-module"'));
  assert.equal((inboxGlance.match(/<DashboardGlanceMetric/g)||[]).length,1);
  assert.match(glance, /\{mobileLeadSignal && inboxGlance\}/);
  assert.match(glance, /\{!mobileLeadSignal && inboxGlance\}/);
  assert.match(glance,/canOpenFinanceOverview && !canOpenTasks/);
  assert.equal((glance.match(/\{canOpenTasks \? <DashboardGlanceMetric/g)||[]).length,2);
  assert.match(glance,/tasksDueToday/);
  assert.match(glance,/completedTaskCount/);
  assert.match(glance,/outstandingValueAvailable/);
  assert.match(glance,/allTaskOverdueCount/);
  assert.match(glance,/openProjectCount/);
  assert.match(inboxGlance,/inboxTriageSummary.unassignedCount/);
  assert.match(styles,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,200px\),1fr\)\)/);
  assert.match(styles,/grid-template-columns:minmax\(0,1.9fr\) minmax\(0,1fr\)/);
  assert.match(dashboard,/aria-label="Daily delivery and actions"/);
  assert.match(dashboard,/aria-label="Delivery and operational context"/);
  assert.match(styles,/grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
});

test('active workspace retains accent on hover and CMS action labels are visible on keyboard focus', async () => {
  const styles = await read('src/components/admin/OperationalWorkspace.css');
  assert.match(styles, /:hover:not\(\[aria-disabled="true"\]\):not\(\[aria-current="page"\]\):not\(\[aria-selected="true"\]\)/);
  assert.match(styles, /\.ams-workspace-tab\[aria-current="page"\]:hover[^}]*background:var\(--panel-hover\); color:var\(--text\)/);
  assert.match(styles, /\[title\]:is\(:hover,:focus-visible\)::after\s*\{[^}]*content:attr\(title\)/);
});

test('Taskly-inspired Dashboard decision and report surfaces retain separate operational regions without duplicate frames', async () => {
  const styles = await read('src/components/admin/GlobalExecutiveDashboard.css');
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const workspace = styles.slice(styles.indexOf('/* One surface, independent operational regions.'));
  assert.match(workspace, /:is\(\.ams-dashboard-decision-grid,\.ams-dashboard-analytics-workspace\) \{[^}]*background:var\(--panel\);[^}]*border:1px solid var\(--line\);[^}]*gap:0;/);
  assert.match(workspace, /section > \.ams-overview-panel \{[^}]*background:transparent;[^}]*border:0;[^}]*box-shadow:none;/);
  assert.match(workspace, /border-inline-end:1px solid var\(--line\)/);
  assert.match(workspace, /::before \{[^}]*grid-area:1 \/ 2 \/ 5 \/ 3;[^}]*background:var\(--panel\);[^}]*pointer-events:none;[^}]*z-index:-1;/);
  assert.match(workspace, /column-gap:24px;[^}]*isolation:isolate;/);
  assert.match(workspace, /border-block-end:1px solid var\(--line\)/);
  const financeLinks = dashboard.slice(dashboard.indexOf('data-ams-feature-slug="dashboard-finance-control"'), dashboard.indexOf('ams-finance-trend-region', dashboard.indexOf('data-ams-feature-slug="dashboard-finance-control"')));
  for (const label of ['Receivables','Expenses']) {
    assert.ok(financeLinks.includes('showArrow={false}>'+label+'</DashboardControl>'));
  }
});

test('Analytics glance uses the same real metric card and keeps source evidence boundaries', async () => {
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const styles = await read('src/components/admin/DashboardTasklyWorkspace.css');
  const glance = dashboard.slice(dashboard.indexOf('data-ams-feature-slug="dashboard-analytics-glance"'),dashboard.indexOf('data-ams-feature-slug="dashboard-analytics-workspace"'));
  assert.equal((glance.match(/<DashboardGlanceMetric/g)||[]).length,4);
  for(const source of ['financialTrendHasRecords','inCurrencyIssuedInvoices.length > 0','inCurrencyExpenses.length > 0','snapshot.projects === null','snapshot.inboxLeads === null']) assert.ok(glance.includes(source));
  assert.match(styles,/ams-dashboard-analytics-workspace\[data-ams-feature-slug="dashboard-analytics-workspace"\] > \.ams-overview-card-row > section > \.ams-overview-panel \{[^}]*background:var\(--panel\);[^}]*border:1px solid var\(--line\);/);
});

test('Taskly shared shell exposes the actual command palette in the sidebar and uses neutral navigation', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const sidebar = await read('src/components/admin/DynamicAdminSidebar.tsx');
  const css = await read('src/components/admin/OperationalWorkspace.css');
  const global = await read('src/index.css');
  const start=layout.indexOf('ams-sidebar-workspace'), end=layout.indexOf('<DynamicAdminSidebarNavigation',start);
  const shell=layout.slice(start,end);
  assert.ok(shell.includes('Agency workspace'));
  assert.ok(layout.includes('secondaryLabel={profileAccessLevel}'));
  assert.ok(layout.includes('displayAccessIdentity(session.user).level'));
  assert.ok(!layout.includes('secondaryLabel={`Tier'));
  assert.ok(shell.includes('setCommandPaletteOpen(true)'));
  assert.ok(shell.includes('aria-keyshortcuts="Control+K Meta+K"'));
  assert.ok(sidebar.includes('ams-sidebar-link--current'));
  assert.match(global,/ams-sidebar-expanded a\[aria-current=page\][^}]*background:var\(--panel-hover\)/);
  assert.match(css,/ams-sidebar-link--current > span:first-child[^}]*color:var\(--accent-text\)/);
  assert.ok(!shell.includes('aria-haspopup'), 'Single-workspace context must not imply an unsupported switch.');
});
