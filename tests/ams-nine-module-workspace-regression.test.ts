import { readInboxPresentation } from './helpers/inboxPresentation';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');


test('Dashboard Overview keeps finance and portfolio as distinct decision cards before detailed actions', async () => {
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  assert.match(dashboard, /featureSlug="dashboard-module"/);
  const start = dashboard.indexOf("\n      {view === 'overview' ? (");
  const end = dashboard.indexOf(") : (\n        <AnalyticsView", start);
  assert.ok(start >= 0 && end > start);
  const overview = dashboard.slice(start, end);
  const finance = overview.indexOf('data-ams-feature-slug="dashboard-finance-overview"');
  const projects = overview.indexOf('data-ams-feature-slug="dashboard-project-portfolio"');
  const progress = overview.indexOf('data-ams-feature-slug="dashboard-project-progress"');
  assert.ok(progress >= 0 && projects > progress && finance > projects);
  const glance = overview.indexOf('dashboard-operational-glance');
  const primary = overview.indexOf('aria-label="Daily delivery and actions"');
  const context = overview.indexOf('aria-label="Delivery and operational context"');
  assert.ok(glance>=0 && primary>glance && context>primary);
  assert.ok(overview.slice(primary,context).includes('dashboard-inbox-triage'));
  assert.ok(overview.slice(context,finance).includes('dashboard-attention-center'));
  assert.ok(overview.slice(context,finance).includes('dashboard-project-progress'));
  assert.ok(overview.slice(context,finance).includes('</aside>'));
  assert.ok(overview.slice(context,projects).includes('dashboard-portfolio-disclosure'));
  assert.match(overview, /min-\[1100px\]:col-span-7/);
  assert.match(overview, /min-\[1100px\]:col-span-5/);
  assert.ok(overview.includes('Financial movement'));
  assert.ok(overview.includes('primaryLabel="Issued invoices"'));
  assert.ok(overview.includes('secondaryLabel="Recorded expenses"'));
  assert.ok(overview.includes('<DonutChart'));
  assert.ok(overview.includes('Creative & IT workload'));
  assert.equal(overview.includes('Priority 01'), false);
  assert.equal(overview.includes('data-ams-feature-slug="dashboard-agency-operating-indicators"'), false);
  assert.equal(dashboard.includes('DashboardTrendRangePicker'), false);
  assert.ok(dashboard.includes('buildFinancialTrendForReportingPeriod(overviewFinancePeriodMode, overviewFinancePeriodValue'));
  assert.ok(dashboard.includes('Recent 30-day default window'));
  assert.equal(overview.includes('title="Invoices vs expenses"'), false);
  assert.equal(overview.includes('title="Active projects"'), false);
  assert.equal(overview.includes('title="Team capacity"'), false);
});

test('Time Tracking scopes precede the canonical register and supporting summaries follow it', async () => {
  const timeLogs = await read('src/pages/admin/AdminTimeLogs.tsx');
  const header = timeLogs.indexOf('<AdminModuleHeader slug="time-tracking-header"');
  const tabs = timeLogs.indexOf('<AdminSectionTabs', header);
  const filters = timeLogs.indexOf('slug="time-tracking-filters"');
  const ledger = timeLogs.indexOf('data-ams-feature-slug="time-tracking-ledger"');
  const ledgerEnd = timeLogs.indexOf('</section>', ledger);
  const billingSummary = timeLogs.indexOf('data-ams-feature-slug="time-billing-classification-summary"');
  const projectSummary = timeLogs.indexOf('data-ams-feature-slug="time-by-project-summary"');
  const metrics = timeLogs.indexOf('slug="time-tracking-kpis"');
  assert.ok(header >= 0 && tabs > header && filters > tabs && ledger > filters && ledgerEnd > ledger);
  assert.ok(billingSummary > ledgerEnd && projectSummary > ledgerEnd && metrics > ledgerEnd,
    'The canonical register must precede the billable/project breakdowns and the default overview summary.');
  assert.match(timeLogs, /slug="time-tracking-person-filter"/);
  assert.match(timeLogs, /slug="time-tracking-project-filter"/);
  assert.doesNotMatch(timeLogs, /timeView === 'my-timesheet'|timeView === 'timesheet-control'/);
});

test('Client Directory makes the register primary and includes recorded service context instead of a KPI strip', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const header = clients.indexOf('<AdminModuleHeader slug="clients-header"');
  const metrics = clients.indexOf('data-ams-feature-slug="clients-metrics"');
  const filters = clients.indexOf('<AdminFilterToolbar slug="client-directory-filters" compactFields');
  const directory = clients.indexOf('<ClientDirectoryRegister records=');
  const directoryEnd = clients.indexOf('slug="client-directory-pagination"', directory);
  assert.ok(header >= 0 && directory > header && filters > directory && directoryEnd > filters);
  assert.equal(metrics, -1, 'Directory should not render a default KPI strip.');
  assert.match(clients, /const getClientServiceContext = \(client: AgencyClient, language: string\) =>/);
  assert.match(clients, /getClientServiceContext\(client, language\)/);
  assert.match(clients, /No retainer service context recorded/);
  const filterBar = clients.slice(filters, directoryEnd);
  assert.match(filterBar, /Filter client status/);
  assert.match(filterBar, /value=\{statusFilter\}/);
  assert.match(filterBar, /Filter industry/);
  assert.match(filterBar, /value=\{industryFilter\}/);
  assert.match(filterBar, /Filter location/);
  assert.match(filterBar, /value=\{locationFilter\}/);
  assert.match(filterBar, /statusScope !== 'lead' && <AdminFilterField/);
  assert.match(filterBar, /AdminFilterField label="Advertising spend cap"/);
});


test('Client exports use one scope-aware CSV handler and preserve missing billed values', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const handlerStart = clients.indexOf('const handleExport = () => {');
  const handlerEnd = clients.indexOf('const openInteractionDrawer = () => {', handlerStart);
  assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'The canonical client export handler must be identifiable.');
  const exportHandler = clients.slice(handlerStart, handlerEnd);

  assert.match(clients, /onClick=\{handleExport\}[\s\S]{0,220}Export accounts/);
  assert.match(exportHandler, /const headers = statusScope === 'lead'/);
  assert.ok(exportHandler.includes("['Client ID', 'Slug', 'Contact', 'Company', 'Email', 'Phone', 'Industry', 'Status', 'Location', 'Website']"));
  assert.ok(exportHandler.includes("'kapitech-client-onboarding-accounts.csv'"));
  assert.ok(exportHandler.includes("'kapitech-client-directory.csv'"));

  const valuesStart = exportHandler.indexOf('const values = statusScope ===');
  const rowsEnd = exportHandler.indexOf('const csv =', valuesStart);
  assert.ok(valuesStart >= 0 && rowsEnd > valuesStart);
  const valuesBlock = exportHandler.slice(valuesStart, rowsEnd);
  const onboardingValuesEnd = valuesBlock.indexOf(': [');
  assert.ok(onboardingValuesEnd > 0, 'Onboarding and Directory columns should be separate.');
  const onboardingValues = valuesBlock.slice(0, onboardingValuesEnd);
  assert.match(onboardingValues, /client\.email, client\.phone, client\.industry, client\.status, client\.location, client\.website/);
  assert.doesNotMatch(onboardingValues, /totalSpend|slaDailyAdSpendBudget|currentDailyAdSpend/);
  assert.match(valuesBlock, /typeof client\.totalSpend === 'number' && Number\.isFinite\(client\.totalSpend\) \? client\.totalSpend : ''/);
  assert.ok(exportHandler.includes('Cumulative billed value (IDR)'));
  assert.ok(exportHandler.includes("'SLA budget', 'Current daily spend'"));
  assert.ok(exportHandler.includes("client.slaDailyAdSpendBudget ?? ''"));
  assert.ok(exportHandler.includes("client.currentDailyAdSpend ?? ''"));
  assert.doesNotMatch(exportHandler, /client\.totalSpend \|\| 0/);
  assert.match(exportHandler, /\.join\('\\n'\)/);
  assert.match(exportHandler, /new Blob\(\['\\ufeff' \+ csv\]/);
  assert.match(exportHandler, /showToast\(statusScope === 'lead'/);
});

test('Dashboard Overview prioritizes Finance and Projects as distinct cards', async () => {
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const start = dashboard.indexOf("\n      {view === 'overview' ? (");
  const end = dashboard.indexOf(") : (\n        <AnalyticsView", start);
  const overview = dashboard.slice(start, end);
  const finance = overview.indexOf('data-ams-feature-slug="dashboard-finance-overview"');
  const projects = overview.indexOf('data-ams-feature-slug="dashboard-project-portfolio"');
  const progress = overview.indexOf('data-ams-feature-slug="dashboard-project-progress"');
  const attention = overview.indexOf('data-ams-feature-slug="dashboard-attention-center"');
  const taskQueue = overview.indexOf('data-ams-feature-slug="dashboard-delivery-desk"');
  const commitments = overview.indexOf('data-ams-feature-slug="dashboard-delivery-commitments"');
  const team = overview.indexOf('data-ams-feature-slug="dashboard-team-workload"');
  const clientFocus = overview.indexOf('data-ams-feature-slug="dashboard-client-delivery-focus"');
  const activity = overview.indexOf('data-ams-feature-slug="dashboard-recent-activity"');
  const shortcuts = dashboard.indexOf('data-ams-feature-slug="dashboard-workspace-shortcuts"');
  const financeMovement = overview.indexOf('data-ams-feature-slug="dashboard-finance-movement"');
  assert.ok(projects >= 0 && finance > projects && financeMovement > finance);
  assert.equal(overview.includes('dashboard-overview-reporting-scope'), false);
  assert.equal(overview.includes('data-ams-feature-slug="dashboard-money-movement"'), false);
  assert.ok(progress > attention && projects > progress && finance > projects);
  assert.ok(taskQueue >= 0 && commitments > taskQueue && attention > commitments);
  assert.ok(team > commitments && clientFocus > team && activity > clientFocus);
  assert.ok(shortcuts >= 0 && shortcuts < start, 'Shortcuts belong in the header, not in the lower content rows.');
  assert.equal(overview.includes('dashboard-workspace-shortcuts'), false);
  assert.equal(overview.includes('Priority 01'), false);
  assert.equal(overview.includes('data-ams-feature-slug="dashboard-agency-operating-indicators"'), false);
  assert.ok(overview.includes('<TrendChart') && overview.includes('<DonutChart'));
  assert.ok(overview.includes('Cash received'));
  assert.ok(overview.includes('Expenses recorded'));
  assert.ok(overview.includes('Outstanding receivables'));
});

test('Inbox toast feedback follows the stable page header instead of shifting it', async () => {
  const inbox = readInboxPresentation();
  const header = inbox.indexOf('<AdminModuleHeader slug="inbox-header"');
  const toast = inbox.indexOf('{/* Toast Notification */}');
  assert.ok(header >= 0 && toast > header, 'toast feedback should render after the module header');
});

test('Inbox heading identifies the active topbar workspace', async () => {
const inbox = readInboxPresentation();
  assert.match(inbox, /<AdminModuleHeader slug="inbox-header"[^>]*title="Inbox"/);
  assert.match(inbox, /<InboxMessageNavigation category=\{categoryView\} saved=\{savedView\}/);
  assert.match(inbox, /activeKey=\{category\}/);
  assert.match(inbox, /activeKey=\{saved\}/);
});


test('Inbox table scan columns and complete inquiry detail reflect the approved workflow', async () => {
  const inbox = readInboxPresentation();
  const table = await read('src/components/admin/inbox/MessageWorkspace.tsx');
  const scan = table.slice(table.indexOf('<table data-ams-feature-slug="inbox-leads-directory"'), table.indexOf('</table>'));
  assert.doesNotMatch(scan, /Requested services|Budget/);
  assert.ok(table.includes("t('Requested services', 'Layanan yang diminta')"));
  assert.ok(table.includes("t('Stated budget / rate', 'Anggaran / tarif disampaikan')"));
  assert.doesNotMatch(table, /Services \/ Specialty|Layanan \/ Spesialisasi|Budget \/ Experience|Anggaran \/ Pengalaman|Value \/ Experience/);
  assert.ok(inbox.includes('No matching messages'));
  assert.equal(inbox.includes("'New inquiries and applications will appear here as they arrive.'"), false);

  // Applicant records remain excluded at the source boundary and managed in CMS Careers.
  assert.match(inbox, /\.filter\(\(item\) => item\.type !== 'career'\)/);
});

test('Inbox keeps Careers applicant presentation in the canonical CMS workspace', async () => {
  const inbox = readInboxPresentation();
  const app = await read('src/App.tsx');
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');

  assert.equal((inbox.match(/\.filter\(\(item\) => item\.type !== 'career'\)/g) || []).length, 1);
  assert.doesNotMatch(inbox, /(?:item|selectedSubmission)\.type\s*===\s*'career'|case 'career':|Job Application|resumeUrl|portfolioUrl|linkedinUrl|experienceYears|case 'screening':|case 'shortlisted':|case 'interview':|case 'hired':|case 'rejected':|case 'withdrawn':|value: 'screening'|People & Operations/);
  assert.match(inbox, /to="\/admin\/cms\/careers\?tab=applicants"/);
  assert.match(app, /pathname: '\/admin\/cms\/careers', search: '\?tab=applicants'/);
  assert.match(careers, /pagedApplicants\.map\(applicant/);
  assert.ok(inbox.includes("{ value: 'in-review', label: 'Status: In Review' }"));
  assert.ok(inbox.includes("{ value: 'contacted', label: 'Status: Contacted' }"));
});

test('Inbox remains an inquiry workspace and star state remains accessible', async () => {
const inbox = readInboxPresentation();
  assert.match(inbox, /featureSlug="inbox-module"/);
  assert.match(inbox, /aria-pressed=\{Boolean\(item.starred\)\}/);
  assert.match(inbox, /Inbox data unavailable/);
  assert.match(inbox, /The last successfully loaded records remain visible/);
  assert.match(inbox, /case 'client':[\s\S]*?return submissions.filter\(\(item\) => !item.type \|\| item.type === 'inquiry'\)/);
  assert.match(inbox, /case 'messages': return submissions;/);
  assert.match(inbox, /case 'starred': return submissions.filter\(\(item\) => !!item.starred\)/);
  assert.match(inbox, /if \(isUnavailableCategory\) return;/);
  assert.doesNotMatch(inbox, /Candidate pipeline|Starred candidate work|inbox-jobs-board/);
});


test('Projects prioritize the portfolio register before supporting KPIs while Tasks remain task-led', async () => {
  const projects = await read('src/pages/admin/AdminProjects.tsx');
  const tasks = await read('src/components/admin/TasksWorkspace.tsx');
  const header = projects.indexOf('<AdminModuleHeader');
  const kpis = projects.indexOf('data-ams-feature-slug="projects-kpis"');
  const portfolio = projects.indexOf('title="Project portfolio"');
  const archiveKpis = projects.indexOf('data-ams-feature-slug="projects-archived-kpis"');
  const archive = projects.indexOf('title="Archived projects"');
  assert.match(projects, /featureSlug="projects-module"/);
  assert.ok(header >= 0 && portfolio > header && kpis > portfolio);
  assert.ok(archive >= 0 && archiveKpis > archive);
  assert.ok(tasks.indexOf('data-ams-feature-slug="tasks-filters"') < tasks.indexOf('<TaskExecutionList rows={pagedRecords}'));
  assert.ok(tasks.indexOf('<TaskExecutionList rows={pagedRecords}') < tasks.indexOf('data-ams-feature-slug="tasks-kpis"'));
  assert.ok(tasks.indexOf('data-ams-feature-slug="tasks-kpis"') < tasks.indexOf('slug="tasks-team-workload"'));
  assert.match(tasks, /data-ams-feature-slug="tasks-board-view"/);
});

test('Clients surface account health after the directory and keep data gaps explicit', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  assert.match(clients, /featureSlug="clients-module"/);
  const header = clients.indexOf('<AdminModuleHeader slug="clients-header"');
  const metrics = clients.indexOf('data-ams-feature-slug="clients-metrics"');
  const filters = clients.indexOf('<AdminFilterToolbar slug="client-directory-filters" compactFields');
  const directory = clients.indexOf('<ClientDirectoryRegister records=');
  const directoryEnd = clients.indexOf('slug="client-directory-pagination"', directory);
  assert.ok(header >= 0 && directory > header && filters > directory && directoryEnd > filters);
  assert.equal(metrics, -1, 'Directory health context should come from canonical account rows, not a default KPI strip.');
  assert.match(clients, /Client directory unavailable/);
  assert.match(clients, /Cumulative billed value/);
  assert.match(clients, /visible to users with client-management access/);
  assert.doesNotMatch(clients, /Client or CRM access/);
  assert.match(clients, /ClientOnboardingWorkspace worksheet=\{onboardingWorksheet\}/);
  assert.match(clients, /statusScope !== 'lead' && <DashboardFilterGroup/);
  assert.match(clients, /label:'Spend cap exceptions'/);
  assert.doesNotMatch(clients, /id: 'lead', label: 'Onboarding'/);

});

test('Client Retainers keeps the source-backed register primary and distinguishes missing usage data from zero', async () => {
  const retainers = await read('src/pages/admin/AdminClientRetainers.tsx');
  const header = retainers.indexOf('<AdminModuleHeader');
  const sourceBoundary = retainers.indexOf('data-ams-slug="retainer-time-log-reconciliation-state"');
  const filters = retainers.indexOf('slug="client-retainers-filters"');
  const directory = retainers.indexOf('slug="retainers-directory"');
  const directoryEnd = retainers.indexOf('</AdminPanel>', directory);
  const metrics = retainers.indexOf('data-ams-feature-slug="retainers-kpis"');
  const secondarySummary = retainers.indexOf('data-ams-feature-slug="retainers-summary"');
  assert.ok(header >= 0 && sourceBoundary > header && directory > sourceBoundary && filters > directory && directoryEnd > filters && metrics > directoryEnd);
  assert.equal(secondarySummary, -1, 'Do not duplicate burn/health summary cards below the source-backed register.');
  assert.match(retainers, /monthlyValueRecorded: boolean/);
  assert.match(retainers, /committedHoursRecorded: boolean/);
  assert.match(retainers, /usedHoursRecorded: boolean/);
  assert.match(retainers, /const getRetainerUsage = \(item: Retainer\): number \| null =>/);
  assert.match(retainers, /usage === null/);
  assert.match(retainers, /Usage unavailable/);
  assert.match(retainers, /Remaining .* hrs/);
  assert.match(retainers, /Not recorded/);
  assert.match(retainers, /At least one active retainer has no recorded monthly value/);
  assert.match(retainers, /of .*active retainers have valid renewal dates/);
  assert.match(retainers, /Hours used currently reflect the saved Client Directory field/);
  assert.match(retainers, /api\.clients\.update\(targetClient\.id/);
});

test('Finance exposes one current worksheet and explicit unavailable source context', async () => {
  const finance = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const allocationStart = finance.indexOf("case 'project-allocation': {");
  const allocationEnd = finance.indexOf("case 'team-fee':", allocationStart);
  const allocationView = finance.slice(allocationStart, allocationEnd);
  assert.ok(allocationView.indexOf('title="Project Allocation"') < allocationView.indexOf('<AdminMetricStrip'), 'The allocation register must precede its default-policy summary.');
  const invoicing = await read('src/pages/admin/AdminInvoicing.tsx');
  assert.doesNotMatch(invoicing, /replaces the retired standalone tab/i);
  assert.match(invoicing, /Tax and retainer totals cover all recorded periods; issue dates filter the retainer register/);
  assert.ok(
    invoicing.indexOf('<FinanceMetricCard label="Total quotations"') > invoicing.indexOf('data-ams-feature-slug="finance-records-section"'),
    'quotation register should be the primary workspace before supporting pipeline metrics'
  );
  assert.ok(
    invoicing.indexOf('data-ams-feature-slug="finance-income-expenses-ledger"') < invoicing.indexOf('<FinanceMetricCard label="Expenses YTD"'),
    'income and expense ledger should precede its supporting metrics'
  );
  assert.ok(
    invoicing.indexOf('data-ams-feature-slug="finance-vendor-payments-ledger"') < invoicing.indexOf('<FinanceMetricCard label="Scheduled"'),
    'vendor payment ledger should precede its supporting metrics'
  );
  assert.match(finance, /data-ams-slug="finance-workspace-navigation"/);
  assert.match(finance, /data-ams-slug="finance-active-worksheet"/);
  assert.match(finance, /className="ams-finance-table w-full min-w-\[760px\] border-collapse text-left text-xs"/);
  assert.match(finance, /Core source errors/);
  assert.match(finance, /Values from unavailable records are not inferred/);
  assert.match(finance, /Previously loaded records remain visible where available/);
});

test('Time tracking uses the shared drawer for multi-field entry while keeping the ledger as the primary workspace', async () => {
  const timeLogs = await read('src/pages/admin/AdminTimeLogs.tsx');
  const header = timeLogs.indexOf('<AdminModuleHeader slug="time-tracking-header"');
  const drawer = timeLogs.indexOf('<Drawer', header);
  const form = timeLogs.indexOf('data-ams-feature-slug="time-tracking-create-form"', drawer);
  const ledger = timeLogs.indexOf('data-ams-feature-slug="time-tracking-ledger"');
  assert.ok(header >= 0 && drawer > header && form > drawer);
  assert.ok(ledger > form, 'ledger remains after the header and the form uses the shared drawer');
  assert.match(timeLogs, /onClick=\{\(\) => setFormOpen\(true\)\}/);
  assert.match(timeLogs, /closeOnEscape=\{!saving\}/);
  assert.match(timeLogs, /setFormOpen\(false\);\s*showStatus\('Time entry saved\.'/);
});

test('Team and Resources distinguish unavailable source data from a true zero', async () => {
  const teams = await read('src/pages/admin/AdminTeams.tsx');
  const vendors = await read('src/pages/admin/AdminVendors.tsx');
  const timeLogs = await read('src/pages/admin/AdminTimeLogs.tsx');
  assert.match(teams, /slug="team-directory-filters"/);
  assert.match(teams, /Team data unavailable/);
  assert.match(teams, /Vendor data unavailable/);
  assert.match(teams, /Vendor source unavailable\. Previously loaded records remain visible/);
  assert.match(teams, /Time log source unavailable\. Previously loaded entries remain visible/);
  assert.match(vendors, /Failed to load vendors/);
  assert.doesNotMatch(vendors, /vendors-mobile-tabs/);
  assert.match(vendors, /ariaLabel="Vendors and freelancers worksheets"/);
  assert.match(timeLogs, /Previously loaded records are kept/);
});

test('Documents keeps search and metadata filters before the private register and resets all active scopes', async () => {
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  const header = documents.indexOf('<AdminModuleHeader');
  const filters = documents.indexOf('slug="documents-filters"');
  const directory = documents.indexOf('data-ams-slug="documents-directory"');
  const uploadDropzone = documents.indexOf('slug="documents-upload-dropzone"');

  assert.match(documents, /featureSlug="documents-module"/);
  assert.ok(header >= 0 && filters > header && directory > filters && uploadDropzone > directory,
    'Search/category/metadata filters must lead the canonical register; upload support follows it.');
  assert.match(documents, /slug="documents-status-filter"/);
  assert.match(documents, /slug="documents-related-filter"/);
  assert.match(documents, /statusFilter === 'all' \|\| \(statusFilter === 'ready' \? readyOf\(doc\) : !readyOf\(doc\)\)/);
  assert.match(documents, /relatedRecordFilter === 'all' \|\| \(relatedRecordFilter === 'linked' \? hasLinkedRecord : !hasLinkedRecord\)/);
  assert.match(documents, /const activeFilterCount = \[/);
  assert.match(documents, /next\.delete\('documents'\)/);
  assert.match(documents, /Documents unavailable/);
  assert.match(documents, /No documents match the current filters/);
  assert.doesNotMatch(documents, /useReportingPeriod\(\)/, 'The canonical library must not inherit an invisible global date filter.');
  assert.doesNotMatch(documents, /matchesDate\(doc\.updatedAt/, 'Document dates are shown as metadata, not an unlabelled filter.');
  assert.match(documents, /matchesTab\(doc, activeTab\)\s*&&\s*\(!q \|\| searchableText\.includes\(q\)\)/);
});

test('Document Library links open the canonical selected Client or Project only when the target record is loaded', async () => {
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const projects = await read('src/pages/admin/AdminProjects.tsx');
  const app = await read('src/App.tsx');

  const hrefStart = documents.indexOf('const relatedHref = (doc: DocumentItem) =>');
  const hrefEnd = documents.indexOf('const relatedLabel = (doc: DocumentItem) =>', hrefStart);
  assert.ok(hrefStart >= 0 && hrefEnd > hrefStart, 'Document relationship navigation must remain a bounded helper.');
  const href = documents.slice(hrefStart, hrefEnd);

  assert.match(href, /relatedClients\.find\(\(record\) => record\.id === relatedId\)/);
  assert.match(href, /'\/admin\/clients\/all-clients\?client='/);
  assert.doesNotMatch(href, /'\/admin\/clients\?client='/,
    'The legacy clients alias redirects without retaining query parameters.');
  assert.match(href, /relatedProjects\.find\(\(record\) => record\.id === relatedId\)/);
  assert.match(href, /'\/admin\/projects\?project='/);
  assert.match(href, /return linkedClient[\s\S]*?: null/);
  assert.match(href, /return linkedProject[\s\S]*?: null/);

  assert.match(clients, /const requestedClientId = searchParams\.get\('client'\)/);
  assert.match(clients, /clients\.find\(\(client\) => String\(client\.id\) === requestedClientId\)/);
  assert.match(clients, /setSelectedClient\(linkedClient\)/);
  assert.match(app, /<Route path="clients\/all-clients" element=\{<ModuleRoute moduleKey="clients" moduleLabel="clients"><ClientsWorkspace \/><\/ModuleRoute>\} \/>/);

  assert.match(projects, /project\.id === selectedProjectSlug \|\| project\.slug === selectedProjectSlug/);
  assert.match(projects, /open=\{Boolean\(selectedProjectDetail\)\}/,
    'The canonical project workspace opens the selected record drawer for an ID or slug.');
});

test('Project detail exposes Document Library only when the current route policy allows Documents', async () => {
  const projects = await read('src/pages/admin/AdminProjects.tsx');
  const access = await read('src/lib/amsNavigationAccess.ts');
  const documents = await read('src/pages/admin/AdminDocuments.tsx');

  assert.match(projects, /const currentAmsRole = getAmsRole\(getAdminSession\(\)\?\.user\)/);
  assert.match(projects, /const canAccessDocuments = canAccessAmsRoute\(currentAmsRole, '\/admin\/documents'\)/);
  assert.match(projects, /canAccessDocuments && selectedProjectDetail\.id/);
  assert.match(projects, /data-ams-slug="projects-linked-documents-context"/);
  assert.match(projects, /documents=project-client&relatedEntity=Project&relatedId=' \+ encodeURIComponent\(selectedProjectDetail\.id\)/);
  assert.match(documents, /normalizeDocumentRelatedContext\([\s\S]*?searchParams\.get\('relatedId'\)/);

  assert.match(access, /if \(role === 'Admin'\) return true/);
  assert.match(access, /if \(path === '\/admin\/documents' \|\| path\.startsWith\('\/admin\/documents\/'\)\) return false/);
});

test('Project detail links to Client Directory only through a loaded canonical client ID and existing access policy', async () => {
  const projects = await read('src/pages/admin/AdminProjects.tsx');
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const access = await read('src/lib/amsNavigationAccess.ts');
  const app = await read('src/App.tsx');

  assert.match(projects, /const canReadClients = hasAdminPermission\('canManageClients'\) \|\| hasAdminPermission\('canManageCrm'\)/);
  assert.match(projects, /const selectedProjectClientRecord = canReadClients && selectedProjectDetail\?\.clientId[\s\S]*?client\.id\) === String\(selectedProjectDetail\.clientId\)/);
  assert.match(projects, /data-ams-slug="projects-linked-client-context"/);
  assert.match(projects, /selectedProjectClientRecord \? \([\s\S]*?\/admin\/clients\/all-clients\?client='/);
  assert.match(projects, /encodeURIComponent\(selectedProjectClientRecord\.id\)/);
  assert.match(projects, /clientOptionsLoaded/);
  assert.match(projects, /No matching client record was found\./);
  assert.match(clients, /const requestedClientId = searchParams\.get\('client'\)/);
  assert.match(clients, /clients\.find\(\(client\) => String\(client\.id\) === requestedClientId\)/);
  assert.match(app, /<Route path="clients\/all-clients" element=\{<ModuleRoute moduleKey="clients" moduleLabel="clients"><ClientsWorkspace \/><\/ModuleRoute>\} \/>/);
  assert.match(access, /if \(path === '\/admin\/clients' \|\| path === '\/admin\/clients\/all-clients'[\s\S]*?return \['Finance', 'PM'\]\.includes\(role\)/);
  assert.match(access, /if \(role === 'Admin'\) return true/);
});

test('Client 360 opens Document Library filtered to the canonical selected client ID', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  const helper = await read('src/lib/documentLibrarySearch.ts');

  assert.match(clients, /documents\?documents=project-client&relatedEntity=Client&relatedId=' \+ encodeURIComponent\(selectedClient\.id\)/);
  assert.match(documents, /normalizeDocumentRelatedContext\(\s*searchParams\.get\('relatedEntity'\),\s*searchParams\.get\('relatedId'\),\s*\)/);
  assert.match(documents, /matchesDocumentRelatedContext\(doc, relatedContext\)/);
  assert.match(documents, /relatedContextCaption/);
  assert.match(documents, /next\.delete\('relatedEntity'\);\s*next\.delete\('relatedId'\);/);
  assert.match(documents, /value=\{relatedContext \? 'linked' : relatedRecordFilter\}/);
  assert.match(documents, /disabled=\{Boolean\(relatedContext\)\}/);
  assert.match(helper, /normalizedEntity = entity === 'Client' \|\| entity === 'Project' \? entity : null/);
  assert.match(helper, /doc\.relatedEntity === context\.entity/);
  assert.match(helper, /String\(doc\.relatedId \|\| ''\)\.trim\(\) === context\.id/);
});

test('Careers jobs/applicants tabs follow compact AMS geometry and retain tab semantics', async () => {
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');
  assert.match(careers, /ams-careers-worksheet-tabs ams-section-tabs/);
  assert.match(careers, /className="ams-worksheet-tab"/);
  assert.match(careers, /role="tablist"/);
  assert.match(careers, /aria-selected=\{activeTab === tab\.key\}/);
  assert.match(careers, /aria-controls=/);
});

test('Case Study publish feedback confirms saved CMS state, not unverified live visibility', async () => {
  const projects = await read('src/pages/admin/AdminCmsProjects.tsx');
  assert.match(projects, /CMS status saved as Published\. Verify the public \/work page to confirm visibility\./);
  assert.match(projects, /CMS status saved as Draft\. Verify the public \/work page to confirm visibility changes\./);
  assert.doesNotMatch(projects, /Case study published successfully to live site!|Case study published successfully\.|Case study unpublished from the public site\./,
    'A successful CMS write is not an independent check that public output is visible or hidden.');
  assert.match(projects, /api\.cms\.updateProject\(project\.id, \{ isPublished: nextPublished \}\)/);
  assert.match(projects, /payload\.isPublished/);
});

test('Testimonial publish feedback confirms saved CMS state, not unverified public visibility', async () => {
  const testimonials = await read('src/pages/admin/AdminCmsTestimonials.tsx');
  assert.match(testimonials, /CMS status saved as Published\. Verify the public Testimonials page to confirm visibility\./);
  assert.match(testimonials, /CMS status saved as Draft\. Verify the public Testimonials page to confirm visibility changes\./);
  assert.doesNotMatch(testimonials, /Testimonial published successfully to the website|Testimonial published successfully\.|Testimonial unpublished from the public site\./,
    'A successful CMS write is not an independent check that public output is visible or hidden.');
  assert.match(testimonials, /api\.cms\.updateTestimonial\(item\.id, \{ isPublished: nextPublished \}\)/);
  assert.match(testimonials, /await loadData\(\)/);
});

test('Testimonials directory filters publication state before the canonical register and resets all scope', async () => {
  const testimonials = await read('src/pages/admin/AdminCmsTestimonials.tsx');
  const header = testimonials.indexOf('<AdminModuleHeader slug="cms-testimonials-header"');
  const filters = testimonials.indexOf('slug="cms-testimonials-filters"');
  const publicationFilter = testimonials.indexOf('slug="cms-testimonials-publication-filter"');
  const notice = testimonials.indexOf('{statusMessage && (', header);
  const register = testimonials.indexOf('slug="cms-testimonials-directory"');

  assert.ok(header >= 0 && publicationFilter > header && filters > publicationFilter && notice > filters && register > notice,
    'Publication-state scope must sit with search filters before the canonical testimonial register.');
  assert.match(testimonials, /publicationFilter === 'all'\s*\|\|\s*\(publicationFilter === 'published' \? item\.isPublished === true : item\.isPublished !== true\)/);
  assert.match(testimonials, /isPublished: item\?\.isPublished !== false/);
  assert.match(testimonials, /setPublicationFilter\('all'\)/);
  assert.match(testimonials, /activeFilterCount=\{0\}/);
  assert.match(testimonials, /cmsPublicationOptions\(testimonials.length,testimonials.filter\(item=>item.isPublished === true\).length,!isLoading&&!loadError/);
  assert.match(testimonials, /onChange=\{value=>\{setPublicationFilter\(value as 'all'\|'published'\|'draft'\);setPage\(1\);/);
  assert.match(testimonials, /\}, \[searchQuery, publicationFilter, pageSize\]\);/);
  assert.match(testimonials, /published:'Dipublikasikan'/);
  assert.match(testimonials, /draft:'Draf'/);
});

test('Careers publish feedback confirms saved CMS state, not unverified public visibility', async () => {
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');
  assert.match(careers, /CMS status saved as Published\. Verify the public Careers page to confirm visibility\./);
  assert.match(careers, /CMS status saved as Draft\. Verify the public Careers page to confirm visibility changes\./);
  assert.match(careers, /This job record will be deleted from the CMS\. Existing applications will be retained\. Verify the public Careers page after deletion to confirm visibility changes\./);
  assert.doesNotMatch(careers, /Job is now live on the public site\.|This opening will be removed from the public site\.|Lowongan sekarang tampil di public site\.|Lowongan akan dihapus dari public site\./,
    'A saved CMS flag or deleted CMS record is not independent verification of deployed public output.');
  assert.match(careers, /api\.cms\.updateCareer\(position\.id, \{ isPublished: !position\.isPublished \}\)/);
  assert.match(careers, /api\.cms\.deleteCareer\(target\.id\)/);
  assert.match(careers, /Existing applications will be retained/);
});

test('Insights save feedback confirms CMS publication state and keeps public visibility unverified', async () => {
  const insights = await read('src/pages/admin/AdminCmsInsights.tsx');
  assert.match(insights, /const wasPreviouslyPublished = Boolean\(editing\.id && items\.some\(item => item\.id === editing\.id && item\.status === 'published'\)\)/);
  assert.match(insights, /CMS status saved as Published\. Verify the public Insights page to confirm visibility\./);
  assert.match(insights, /CMS status saved as Draft\. Verify the public Insights page to confirm visibility changes\./);
  assert.match(insights, /Insight updated in the CMS as a draft\./);
  assert.match(insights, /Insight created as a draft in the CMS\./);
  assert.doesNotMatch(insights, /Insight published successfully to the public site|Insight is now live on the public site/,
    'A saved status is not independent verification that a public page/cache has updated.');
  assert.match(insights, /api\.cms\.updateInsight\(editing\.id, body\)/);
  assert.match(insights, /await load\(\)/);
  assert.match(insights, /https:\/\/kapitech\.id\/insights\//);
});

test('Website CMS editorial controls use accessible actions and the canonical Careers applicant workspace', async () => {
  const cmsProjects = await read('src/pages/admin/AdminCmsProjects.tsx');
  const insights = await read('src/pages/admin/AdminCmsInsights.tsx');
  const testimonials = await read('src/pages/admin/AdminCmsTestimonials.tsx');
  const services = await read('src/pages/admin/AdminCmsServices.tsx');
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');
  assert.match(cmsProjects, /featureSlug="cms-projects-module"/);
  assert.match(insights, /ArrowUp/);
  assert.match(insights, /ArrowDown/);
  assert.match(insights, /Move block up/);
  assert.match(insights, /focus-visible:ring-2/);
  assert.match(testimonials, /<ConfirmDialog/);
  assert.doesNotMatch(testimonials, /<Modal slug="cms-testimonial-delete-modal"/);
  assert.doesNotMatch(services, /\{servicesList\.length\} offerings/);
  assert.ok(services.indexOf('<AdminPanel title="Service directory"') < services.indexOf('{filtered.length} of {servicesList.length} services') && services.indexOf('{filtered.length} of {servicesList.length} services') < services.indexOf('slug="cms-services-filters"'), 'Service count stays with the filtered register instead of duplicating the header action.');
  assert.match(careers, /cms-careers-applicants/);
  assert.match(careers, /Check applicant-management access/);
  assert.doesNotMatch(careers, /CRM \/ Inbox|Applicant inbox is not available/);
  assert.match(careers, /pagedApplicants\.map\(applicant/);
});

test('Settings keeps backup and audit failure states distinct from empty history', async () => {
  const settings = await read('src/pages/admin/AdminSettings.tsx');
  assert.match(settings, /featureSlug="settings-module"/);
  assert.match(settings, /Backup status unavailable/);
  assert.match(settings, /const backupValue = backupLoadError/);
  assert.match(settings, /Security status could not be verified/);
  assert.match(settings, /Previously loaded entries remain visible/);
  assert.match(settings, /Inspect permissions reported for each saved account/);
  assert.match(settings, /roleAccount\.permissions\?\.\[key\]/);
  assert.doesNotMatch(settings, /CRM & client leads|financial, CRM, delivery/);
  assert.match(settings, /Retry/);
});

test('shared module headers wrap actions without forcing a full-width mobile action stack', async () => {
  const primitives = await read('src/components/admin/AdminModulePrimitives.tsx');
  assert.match(primitives, /className="ams-page-module-actions flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end"/);
  assert.doesNotMatch(primitives, /className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end"/);
});

test('shared compact actions retain adequate touch targets and visible keyboard focus', async () => {
  const css = await read('src/index.css');
  assert.match(css, /\.ams-shell :is\(\.ams-data-table,\.ams-finance-table,\.ams-teams-table,\.ams-projects-table,\.settings-system-table,\.ams-table\) td :is\(button,a\)\[class~="h-8"\]\[class~="w-8"\]/);
  assert.match(css, /min-width:40px;\s*min-height:40px/s);
  assert.match(css, /outline:2px solid var\(--ams-focus-color\) !important; outline-offset:-2px !important; box-shadow:none !important/);
});


test('Finance worksheet header explains the active view and its owning workspace', async () => {
  const finance = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  assert.match(finance, /eyebrow=\{<AdminWorkspaceBreadcrumb items=\{\['Kapitech Agency','Finance',activeGroup\.label,worksheetLabel\]\}\/>\}/);
  assert.match(finance, /description=\{activeGroup\.key === 'overview'[^\n]*FINANCE_WORKSHEET_START\[activeTab\.key\] \?\? activeTab\.description\}/);
  assert.match(finance, /data-ams-slug="finance-workspace-navigation"/);
  assert.match(finance, /ariaLabel="Finance worksheets" activeKey=\{worksheetKey\} items=\{sheetItems\} className="ams-operational-tabs" variant="primary"/);
});


test('Careers action feedback does not shift the workspace tab row', async () => {
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');
  const header = careers.indexOf('<AdminModuleHeader');
  const tabs = careers.indexOf('<div role="tablist" aria-label={isId ? "Workspace Careers"');
  const notice = careers.indexOf('{statusMessage && (', header);
  const jobsPanel = careers.indexOf("{activeTab === 'jobs' ? (", tabs);
  assert.ok(header >= 0 && tabs > header && notice > tabs && jobsPanel > notice);
});


test('CMS feedback notices follow the stable register filter controls', async () => {
  const cases = [
    ['src/pages/admin/AdminCmsProjects.tsx', 'cms-projects-filters', 'cms-projects-directory'],
    ['src/pages/admin/AdminCmsInsights.tsx', 'cms-insights-filters', 'cms-insights-directory'],
    ['src/pages/admin/AdminCmsServices.tsx', 'cms-services-filters', 'cms-services-directory'],
    ['src/pages/admin/AdminCmsTestimonials.tsx', 'cms-testimonials-filters', 'cms-testimonials-directory'],
  ] as const;
  for (const [file, filterSlug, registerSlug] of cases) {
    const source = await read(file);
    const header = source.indexOf('<AdminModuleHeader');
    const filter = source.indexOf('slug="' + filterSlug + '"');
    const notice = source.indexOf('{statusMessage && (', header);
    const register = source.indexOf('slug="' + registerSlug + '"');
    assert.ok(header >= 0 && filter > header && notice > filter && register > notice, file + ' should keep header and filters stable before transient feedback and the register');
  }
});


test('Team Directory prioritizes the roster and separates department, project, and tracked-time context', async () => {
  const team = await read('src/pages/admin/AdminTeams.tsx');
  assert.match(team, /title=\{currentView === 'team-directory' \? 'Team Directory' : pageCopy\[currentView\]\.title\}/);
  assert.doesNotMatch(team, /Team Directory <span className="inline-flex items-center rounded-badge border border-line bg-bg px-2 py-0\.5 text-\[10px\] font-medium text-muted">\{members\.length\} Internal Members<\/span>/);

  const directoryStart = team.indexOf('data-ams-feature-slug="team-directory"');
  const directoryEnd = team.indexOf(") : currentView === 'roles-departments' ?", directoryStart);
  assert.ok(directoryStart >= 0 && directoryEnd > directoryStart, 'Team Directory should have a bounded primary workspace');
  const directory = team.slice(directoryStart, directoryEnd);
  const filters = directory.indexOf('slug="team-directory-filters"');
  const register = directory.indexOf('Scrollable team directory table');
  assert.ok(filters >= 0 && register > filters, 'Directory filters should precede the primary roster');
  assert.match(directory, /Department \/ role/);
  assert.match(directory, /Time logged this week/);
  assert.match(directory, /Role focus \/ project technologies/);
  assert.match(directory, /Project: All/);
  assert.match(directory, /of 40h baseline/);
  assert.doesNotMatch(directory, /team-directory-kpi-headcount|Engineering & tech|Product & design|Operations & delivery/,
    'Team Directory should not append heuristic category KPIs below its primary roster.');
  assert.doesNotMatch(directory, /Allocation status|Pod \/ Focus|Time tracking status/,
    'Recorded time, actual project links, and department/role must not share ambiguous labels.');
});


test('CMS editor headers share the same spacing ownership', async () => {
  for (const file of [
    'src/pages/admin/AdminCmsProjects.tsx',
    'src/pages/admin/AdminCmsInsights.tsx',
    'src/pages/admin/AdminCmsServices.tsx',
    'src/pages/admin/AdminCmsTestimonials.tsx',
    'src/pages/admin/AdminCmsCareers.tsx',
  ]) {
    const source = await read(file);
    const header = source.slice(source.indexOf('<AdminModuleHeader'), source.indexOf('/>', source.indexOf('<AdminModuleHeader')) + 2);
    assert.match(header, /className="mb-0"/, file + ' should delegate vertical spacing to the page shell');
  }
});


test('Dashboard header stays consistent with the Overview shell across workspaces', async () => {
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  assert.doesNotMatch(dashboard, /eyebrow=\{view === 'overview' \? undefined : 'Agency operations'\}/);
  assert.match(dashboard, /description=\{view === \'analytics\' \? "Financial activity, delivery status and sales demand\." : overviewContext\}/);
  assert.doesNotMatch(dashboard, /Compare delivery progress, bottlenecks, and recorded team effort over the selected period/);
  assert.doesNotMatch(dashboard, /Explore supported trends across financial movement, inquiry demand, and portfolio status/);
  assert.match(dashboard, /ariaLabel="Dashboard views"/);
  assert.match(dashboard, /<AdminWorkspaceTabs[\s\S]*?activeKey=\{view\}/);
  assert.doesNotMatch(dashboard, /aria-label="Reporting date range"/);
  assert.ok(dashboard.includes('ariaLabel="Finance reporting period"'));
  assert.ok(dashboard.includes('ariaLabel="Recorded time reporting period"'));
  const headerStart = dashboard.indexOf('<AdminModuleHeader slug="dashboard-header"');
  const headerEnd = dashboard.indexOf('<section className="ams-dashboard-toolbar', headerStart);
  assert.ok(headerStart >= 0 && headerEnd > headerStart);
  const header = dashboard.slice(headerStart, headerEnd);
  assert.ok(dashboard.indexOf('data-ams-feature-slug="dashboard-workspace-shortcuts"')>headerEnd);
  assert.ok(header.includes("view === 'overview' ?") && header.includes("Financial reports"));
  assert.ok(dashboard.includes("dashboard-workspace-shortcuts"));
  const adminLayout = await read('src/pages/admin/AdminLayout.tsx');
  assert.ok(adminLayout.includes('getReportingComponentScope(location.pathname, location.search)'));
  assert.doesNotMatch(adminLayout, /AdminComponentPeriodControl|AdminReportingPeriodBar/);
  assert.doesNotMatch(dashboard, /aria-label="Reporting period type"/);
});

test('Dashboard invalid workspace query values normalize to Overview', async () => {
  const dashboard = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  assert.ok(dashboard.includes("const DASHBOARD_WORKSPACE_VIEWS = ['overview', 'analytics'] as const"));
  assert.ok(dashboard.includes("navigate('/admin/dashboard?view=analytics', { replace: true })"));
  assert.ok(dashboard.includes("DASHBOARD_WORKSPACE_VIEWS.includes(requestedView as DashboardWorkspaceView)"));
  assert.ok(dashboard.includes("const hasViewParameter = searchParams.has('view')"));
  assert.ok(dashboard.includes("navigate('/admin/dashboard', { replace: true })"));
});

test('Client Agreements Renewal Schedule uses canonical active contract and retainer dates', async () => {
  const contracts = await read('src/pages/admin/AdminContracts.tsx');
  const retainers = await read('src/pages/admin/AdminClientRetainers.tsx');
  assert.ok(contracts.includes("const isRenewalSchedule = searchParams.get('view') === 'renewals'"));
  assert.ok(contracts.includes("activeKey={isContractHistory ? 'history' : isRenewalSchedule ? 'renewals' : 'contracts'}"));
  assert.ok((await read('src/components/admin/clients/ClientWorkspace.tsx')).includes("to: '/admin/contracts?view=renewals'"));
  assert.ok(contracts.includes("contract.status === 'active'"));
  assert.ok(contracts.includes("client.activeRetainer === true"));
  assert.ok(contracts.includes('data-ams-feature-slug="client-renewal-schedule"'));
  assert.ok(contracts.includes('Renewal data is incomplete'));
  assert.ok(contracts.includes('does not mark contracts as expired automatically'));
  assert.ok(retainers.includes('<ClientAgreementTabs activeKey="retainers"'));
  assert.doesNotMatch(retainers, /label: 'Renewal Schedule'.*available: false/);
});

test('Client Renewal Schedule prioritizes a searchable deadline register and reports source gaps', async () => {
  const contracts = await read('src/pages/admin/AdminContracts.tsx');
  const start = contracts.indexOf('data-ams-feature-slug="client-renewal-schedule"');
  const end = contracts.indexOf(') : (', start);
  assert.ok(start >= 0 && end > start, 'renewal schedule branch must be identifiable');
  const renewal = contracts.slice(start, end);
  const search = renewal.indexOf('searchLabel="Search renewal agreements"');
  const timingFilter = renewal.indexOf('slug="renewal-timing-filter"');
  const register = renewal.indexOf('<AdminPanel title="Renewal and end-date schedule"');
  assert.ok(register >= 0 && search > register && timingFilter > search && timingFilter < renewal.length, 'search and timing filters belong to the primary register before its records');
  assert.doesNotMatch(renewal, /client-renewal-schedule-kpis/, 'remove KPI cards that duplicate queue timing filters');
  assert.match(renewal, /No matching renewal records/);
  assert.match(renewal, /Refresh sources/);
  assert.match(contracts, /The current contract and retainer sources do not expose an accountable owner or next-action field/);
  assert.match(contracts, /getRenewalTimingKey/);
});

test('Client Onboarding has a distinct header when the onboarding scope is selected', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  assert.match(clients, /eyebrow=\{<AdminWorkspaceBreadcrumb items=\{\['Kapitech Agency','Clients',statusScope==='lead'\?'Onboarding':'Directory'/);
  assert.match(clients, /title=\{statusScope === 'lead' \? 'Client Onboarding' : 'Client Directory'\}/);
  assert.match(clients, /Review prospective client accounts and recorded profile details/);
  assert.match(clients, /ClientOnboardingWorkspace worksheet=\{onboardingWorksheet\}/);
  assert.match(clients, /scope === 'onboarding'/);
});


test('Contracts action feedback follows the primary register and avoids duplicate status KPIs', async () => {
  const contracts = await read('src/pages/admin/AdminContracts.tsx');
  const header = contracts.indexOf('title="Client Agreements"');
  const pagination = contracts.indexOf('slug="contracts-pagination"');
  const notice = contracts.indexOf('{notice && <div role="status"');
  assert.ok(header >= 0 && pagination > header && notice > pagination);
  assert.equal(contracts.includes('contracts-overview-kpis'), false,
    'The register already exposes agreement status; a duplicate KPI strip is not required.');
});


test('Projects keep the page title clean and expose data availability in the eyebrow', async () => {
  const projects = await read('src/pages/admin/AdminProjects.tsx');
  assert.match(projects, /AdminWorkspaceBreadcrumb items=\{projectBreadcrumb\}/);
  assert.match(projects, /Retry projects/);
  assert.match(projects, /setInterval\(refreshVisibleProjects, 30000\)/);
  assert.match(projects, /title=\{view === 'overview' \? 'Project Overview' : view === 'planning-delivery' \? 'Planning & Delivery' : view === 'resources' \? 'Project Resources' : view === 'all'/);
  assert.match(projects, /\? 'Project Registry'/);
  assert.ok(projects.includes("activeKey={view === 'archived' ? 'archived' : registryStatusView || 'all'}"));
  assert.match(projects, /data-ams-feature-slug="projects-kpis"/);
});


test('Documents header explains the active document category', async () => {
  const documents = await read('src/pages/admin/AdminDocuments.tsx');
  assert.match(documents, /title=\{activeTab === 'all' \? 'Document Library' : tabLabel\}/);
  assert.match(documents, /sops: \{description:'Operating procedures, process guides, and internal reference documents/);
  assert.match(documents, /'project-client': \{description:'Client briefs, project files, creative deliverables and technical handover records/);
  assert.match(documents, /description=\{scopeInfo.description\}/);
  assert.match(documents, /legal: \{description:'Corporate records, signed agreements, and legal documentation/);
  assert.match(documents, /finance: \{description:'Finance, invoice, accounting, and tax documents/);
  assert.match(documents, /hr: \{description:'HR policies, personnel records, and people-operations documents/);
  assert.match(documents, /Security, infrastructure, and access-control documentation/);
});

test('Time Tracking billing and project views keep summaries tied to reporting and person/project scope', async () => {
  const source = await read('src/pages/admin/AdminTimeLogs.tsx');
  assert.match(source, /periodLogs = useMemo/);
  assert.match(source, /personScopedLogs = useMemo/);
  assert.match(source, /projectTimeSummary = useMemo\(\(\) => \{/);
  assert.match(source, /scopedLogs = useMemo\(\(\) => personScopedLogs\.filter/);
  assert.match(source, /filteredLogs = useMemo\(\(\) => scopedLogs\.filter/);
  assert.match(source, /const totalPages = Math\.max\(1, Math\.ceil\(filteredLogs\.length \/ pageSize\)\)/);
  assert.match(source, /total=\{filteredLogs\.length\}/);
  assert.match(source, /value: String\(scopedLogs\.length\)/);
  assert.match(source, /No entries match this billing filter in the selected period/);
  assert.match(source, /No entries match the selected project in this period/);
  assert.match(source, /billable === true \? 'Billable' : billable === false \? 'Non-billable' : 'Unclassified'/);
});

test('Vendor Skills & Service Matrix link reuses the existing Admin-only route policy', async () => {
  const vendors = await read('src/pages/admin/AdminVendors.tsx');
  const teams = await read('src/pages/admin/AdminTeams.tsx');
  const access = await read('src/lib/amsNavigationAccess.ts');

  assert.ok(vendors.includes("canViewSkillMatrix = canAccessAmsRoute(navigationRole, '/admin/vendors', '?view=skill-matrix')"));
  assert.equal(vendors.split("to: '/admin/vendors?view=skill-matrix'").length - 1, 2);
  assert.equal(vendors.split("...(canViewSkillMatrix ? [{").length - 1, 2);
  assert.match(teams, /canAccessAmsRoute\(navigationRole, '\/admin\/vendors', '\?view=skill-matrix'\)/);
  assert.match(access, /if \(path === '\/admin\/vendors' && params\.get\('view'\) === 'skill-matrix'\) return role === 'Admin'/);
});


test('Inbox uses the message reader as the primary workspace without a redundant inquiry KPI card', async () => {
  const inbox = readInboxPresentation();
  assert.ok(inbox.includes('data-ams-feature-slug="inbox-message-list"'));
  assert.ok(inbox.includes('id="message-workspace-reader"'));
  assert.ok(inbox.includes('ams-message-row'));
  assert.equal(inbox.includes('inbox-client-pipeline'), false,
    'Sales inquiry status context stays in the selected record and filterable list, not a duplicate summary strip.');
  assert.ok(inbox.includes('grid-column:1/-1; display:flex') && inbox.includes('<Drawer slug="inbox-message-detail-drawer" open={Boolean(selected)}'));
});


test('Projects Overview summary follows canonical responsive breakpoints', async () => {
  const projects = await read('src/pages/admin/AdminProjects.tsx');
  const overviewStart = projects.indexOf('data-ams-feature-slug="projects-overview-workspace"');
  const overviewEnd = projects.indexOf('<ProjectDeliveryWorkspaces', overviewStart);
  assert.ok(overviewStart >= 0 && overviewEnd > overviewStart, 'The Project Overview workspace should be identifiable');
  const overview = projects.slice(overviewStart, overviewEnd);
  assert.ok(overview.includes('data-ams-feature-slug="projects-overview-supporting-metrics" aria-label="Project delivery summary"'));
  assert.ok(overview.includes('<AdminMetricStrip metrics={['), 'Taskly Overview uses the shared responsive four-card strip.');
  for(const label of ['Open projects','Open tasks','Tasks in review','Overdue milestones']) assert.ok(overview.includes("label:'"+label+"'"));
  assert.doesNotMatch(overview,/label:'Delivery exceptions'/);
  assert.ok(overview.indexOf('projects-overview-supporting-metrics') < overview.indexOf('projects-overview-primary'));

});


test('Shared metric strips use canonical breakpoints and match their metric count', async () => {
  const primitives = await read('src/components/admin/AdminModulePrimitives.tsx');
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const retainers = await read('src/pages/admin/AdminClientRetainers.tsx');
  assert.ok(primitives.includes("if (metricCount <= 1) return 'grid-cols-1';"));
  assert.ok(primitives.includes("if (metricCount === 2) return 'grid-cols-1 min-[600px]:grid-cols-2';"));
  assert.ok(primitives.includes("if (metricCount === 3) return 'grid-cols-1 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3';"));
  assert.ok(primitives.includes("return 'grid-cols-1 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3 min-[1100px]:grid-cols-4';"));
  assert.ok(primitives.includes("getAdminMetricStripGridClassName(metrics.length)"));
  assert.doesNotMatch(primitives, /sm:grid-cols-2 lg:grid-cols-4/);

  assert.equal(clients.indexOf('<AdminMetricStrip slug="clients-kpis"'), -1,
    'Clients Directory must remain a register-first workspace rather than a default metric dashboard.');
  assert.match(clients, /getClientServiceContext\(client, language\)/);

  const retainerMetricStart = retainers.indexOf('<AdminMetricStrip');
  const retainerMetricEnd = retainers.indexOf('metrics={[', retainerMetricStart);
  assert.ok(retainerMetricStart >= 0 && retainerMetricEnd > retainerMetricStart);
  assert.equal(retainers.slice(retainerMetricStart, retainerMetricEnd).includes('md:grid-cols-3 lg:grid-cols-3'), false);
  const retainerMetricPropsEnd = retainers.indexOf('\n        />', retainerMetricStart);
  assert.ok(retainerMetricPropsEnd > retainerMetricEnd);
  const retainerMetrics = retainers.slice(retainerMetricStart, retainerMetricPropsEnd);
  assert.equal((retainerMetrics.match(/\{ id: '/g) || []).length, 3,
    'Retainers should expose its three meaningful metrics through the shared metric strip.');
  assert.doesNotMatch(retainers, /className="grid grid-cols-1 gap-3 text-\[11px\] text-muted min-\[600px\]:grid-cols-2 min-\[1100px\]:grid-cols-4"/,
    'Retainers must not reintroduce the removed duplicate lower summary grid.');

});

test('Vendor & Freelancers keeps the canonical directory primary and independent of the global reporting period', async () => {
  const vendors = await read('src/pages/admin/AdminVendors.tsx');
  const filters = vendors.indexOf('{!embedded && directoryFilters}');
  const registerHeader = vendors.indexOf('<VendorDirectorySurface embedded=');
  const register = vendors.indexOf('data-ams-feature-slug="vendor-directory-list"');
  const pagination = vendors.indexOf('slug="vendor-directory-pagination"');

  assert.ok(filters >= 0 && registerHeader > filters && register > registerHeader && pagination > register,
    'Vendor directory should flow from filters to a named primary register and its pagination.');
  assert.match(vendors, /aria-label='Vendor directory records'/);
  assert.match(vendors, /aria-live="polite"/);
  assert.doesNotMatch(vendors, /vendor-kpis|vendor-snapshot|AdminMetricStrip/,
    'The supplier master directory must not put a KPI snapshot ahead of its primary work surface.');
  assert.doesNotMatch(vendors, /useReportingPeriod|matchesDate|reportPeriodValue|reportPeriodEnabled/,
    'A global reporting-period selection must not silently remove canonical vendor records.');
});


test('Inbox defaults directly to Messages and uses a compact master-detail hierarchy', async () => {
  const inbox = readInboxPresentation();
  assert.doesNotMatch(inbox, /Inbox Overview|activeInboxTab === 'overview'|viewMode === 'overview'|inbox-overview-workspace|inbox-overview-controls/);
  assert.match(inbox, /supportedInboxViews: readonly string\[\] = \['messages', 'client', 'unread', 'starred', 'client-requests', 'project-support', 'vendor-intake'\]/);
  assert.ok(inbox.includes(": 'messages';"));
  assert.ok(inbox.includes("canonicalParams.delete('view')"));
  assert.ok(inbox.includes('data-ams-feature-slug="inbox-message-list"'));
  assert.ok(inbox.includes('pageItems.map((item) =>'));
  assert.ok(inbox.includes('aria-pressed={selected?.id === item.id}'));
  assert.ok(inbox.includes('grid-column:1/-1; display:flex') && inbox.includes('<Drawer slug="inbox-message-detail-drawer" open={Boolean(selected)}'));
  assert.ok(inbox.includes('data-ams-feature-slug="inbox-leads-directory"'));
  assert.ok(inbox.includes('Inbox unavailable'));
  assert.ok(inbox.includes('No matching messages'));
  assert.doesNotMatch(inbox, /Follow-ups due/i);
});


test('Inbox All Messages exposes source-backed status and priority filters before the register', async () => {
const inbox = readInboxPresentation();
  assert.ok(inbox.indexOf('<InboxMessageToolbar') < inbox.indexOf('<MessageWorkspace'));
  for (const slug of ['status', 'priority', 'owner', 'channel']) assert.ok(inbox.includes('slug="inbox-message-' + slug + '-filter"'));
  assert.match(inbox, /status=\{filterStatus\} onStatus=\{setFilterStatus\}/);
  assert.match(inbox, /priority=\{filterPriority\} onPriority=\{setFilterPriority\}/);
  assert.match(inbox, /owner=\{filterOwner\} onOwner=\{setFilterOwner\}/);
  assert.match(inbox, /channel=\{filterChannel\} onChannel=\{setFilterChannel\}/);
  assert.match(inbox, /matchesStatus && matchesPriority && matchesOwner && matchesChannel && matchesStarred && matchesUnread && matchesTriage && matchesSearch/);
});


test('Inbox does not invent unsupported follow-up timing or actions', async () => {
  const inbox = readInboxPresentation();
  assert.doesNotMatch(inbox, /Follow-ups due|Next follow-up|dueDate:.*ContactSubmission/);
  assert.ok(inbox.includes('data-ams-feature-slug="inbox-message-list"'));
  assert.match(inbox, /setInterval\(\(\) => void refreshInbox\(true\), 30000\)/);
});


test('Client Onboarding keeps account scope controls separate from spend-cap filters', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  assert.ok(clients.indexOf('<ClientOnboardingWorkspace worksheet={onboardingWorksheet}') < clients.indexOf('<AdminFilterToolbar'));
  assert.ok(clients.indexOf('<ClientOnboardingChecklistBoundary') > clients.indexOf('<ClientDirectoryRegister records='));
  assert.match(clients, /statusScope !== 'lead' && <AdminFilterField/);
  const reset = clients.slice(clients.indexOf('const resetFilters'), clients.indexOf('const changeStatusScope'));
  assert.doesNotMatch(reset, /setStatusScope|setSearchParams/, 'Reset must not navigate out of Onboarding.');
  assert.match(clients, /if \(previousScope.current === statusScope\) return;[\s\S]{0,160}setSlaFilter\('all'\)/);

});


test('Client Directory exposes canonical status, industry and location filters', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const filters = clients.indexOf('<AdminFilterToolbar slug="client-directory-filters" compactFields');
  const directory = clients.indexOf('<ClientDirectoryRegister records=');
  const directoryEnd = clients.indexOf('slug="client-directory-pagination"', directory);
  assert.ok(directory >= 0 && filters > directory && directoryEnd > filters);
  const toolbar = clients.slice(filters, directoryEnd);
  for (const state of ['statusFilter','industryFilter','locationFilter','slaFilter']) assert.ok(toolbar.includes('value={' + state + '}'));
  assert.match(toolbar, /industryOptions\.map/); assert.match(toolbar, /locationOptions\.map/);
  assert.match(toolbar, /activeFilterCount=\{/);
  assert.match(clients, /\[searchQuery, statusFilter, industryFilter, locationFilter, slaFilter, statusScope, sortKey, sortDirection, pageSize\]/);

});


test('Client Onboarding actions and new-record defaults follow the Lead scope', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  assert.match(clients, /setClientStatus\(statusScope === 'lead' \? 'lead' : 'active'\)/);
  assert.match(clients, /anchor\.download = statusScope === 'lead' \? 'kapitech-client-onboarding-accounts\.csv' : 'kapitech-client-directory\.csv'/);
  assert.match(clients, /statusScope === 'lead' \? 'Export accounts' : 'Export directory'/);
  assert.match(clients, /statusScope === 'lead' \? 'New lead' : 'New client'/);
  assert.match(clients, /title=\{editingClient \? 'Edit client' : statusScope === 'lead' \? 'Add lead' : 'Add client'\}/);
  assert.match(clients, /statusScope === 'lead'[\s\S]{0,120}'Add a prospective client to the Lead queue for onboarding review\.'/);
  assert.match(clients, /\{editingClient \? 'Save changes' : statusScope === 'lead' \? 'Create lead' : 'Create client'\}/);
});

test('Client profile relationship action is not duplicated inside the timeline header', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const timelineStart = clients.indexOf('slug="client-interaction-timeline"');
  const timelineEnd = clients.indexOf("{detailView === 'profile' && selectedClient.status === 'lead' && (", timelineStart);
  assert.ok(timelineStart >= 0 && timelineEnd > timelineStart);
  const timeline = clients.slice(timelineStart, timelineEnd);
  assert.doesNotMatch(timeline, /Log interaction<\/Button>/);
  assert.ok(clients.includes('onClick={openInteractionDrawer} icon={<Plus size={13} aria-hidden="true" />}>Log interaction</Button>'),
    'The persistent drawer footer remains the single main relationship action.');
});



test('Clients Service & Health keeps unsupported telemetry metrics and worksheets unavailable', async () => {
  const page = await read('src/pages/admin/AdminClientSlaMonitoring.tsx');
  const source = await read('src/components/admin/clients/ClientWorkspace.tsx');
  assert.match(page, /title="Service & Health"/);
  assert.match(page, /ClientSourceWorkspace worksheet=\{active as ClientSourceWorksheet\}/);
  assert.match(source, /No verified SLA telemetry source/);
  assert.match(source, /No validated client-health model is configured/);
  assert.match(source, /No verified service outcome timeline/);
  assert.doesNotMatch(source, /available: false|99\.9|MTTR:\s*\d/);
  assert.match(source, /working calendars and timestamped service events/);

});

test('Client 360 exposes only canonically linked records behind existing permissions', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const linked = clients.indexOf('data-ams-slug="client-360-linked-records"');
  const details = clients.indexOf('<p className="text-xs text-muted">Email</p>', linked);
  assert.ok(linked >= 0 && details > linked, 'Client 360 linked records should sit before contact details.');
  const section = clients.slice(linked, details);
  assert.match(section, /data-ams-slug="client-360-projects"/);
  assert.match(section, /data-ams-slug="client-360-inbox"/);
  assert.match(section, /data-ams-slug="client-360-finance"/);
  assert.match(section, /data-ams-slug="client-360-documents"/);
  const contractLinkPolicy = clients.indexOf('when linked by client ID or exact company name');
  assert.ok(contractLinkPolicy >= 0 && contractLinkPolicy < linked,
    'The legacy exact-name contract matching policy remains separately disclosed before the ID-linked panels.');
  assert.match(section, /The Projects, Inbox, Finance and Documents panels below use only explicit client ID relationships/);
  assert.match(section, /\/admin\/projects\?projects=all&project=/);
  assert.match(section,/projectContext=/);
  assert.match(section, /\/admin\/inbox\?view=client/);
  assert.match(section, /\/admin\/finance\?tab=accounts-receivable/);
  assert.match(section, /\/admin\/documents\?documents=project-client/);
  assert.match(clients, /String\(project\.clientId \|\| ''\)\.trim\(\) === clientId/);
  assert.match(clients, /String\(invoice\.clientId \|\| ''\)\.trim\(\) === clientId/);
  assert.match(clients, /String\(document\.relatedEntity \|\| ''\)\.toLowerCase\(\) === 'client'/);
  assert.match(clients, /String\(document\.relatedId \|\| ''\)\.trim\(\) === clientId/);
  assert.match(clients, /String\(lead\.convertedClientId \|\| ''\)\.trim\(\) === clientId/);
  assert.match(clients, /if \(canViewClientProjects\)/);
  assert.match(clients, /if \(canViewClientFinance\)/);
  assert.match(clients, /const canViewClientProjects = hasAdminPermission\('canManageProjects'\) \|\| hasAdminPermission\('canManageKanbanTasks'\)/);
  assert.match(clients, /const canViewClientInbox = hasAdminPermission\('canManageCrm'\)/);
  assert.match(clients, /const canViewClientDocuments = hasAdminPermission\('canManageProjects'\) \|\| hasAdminPermission\('canManageCrm'\) \|\| hasAdminPermission\('canAccessServerAndApi'\)/);
  assert.match(clients, /if \(canViewClientInbox\)/);
  assert.match(clients, /if \(canViewClientDocuments\)/);
  assert.match(clients, /state\.status === 'restricted'/);
  assert.match(clients, /state\.status === 'error'/);
  assert.match(clients, /No invoice is explicitly linked to this client\./);
  assert.doesNotMatch(section, /internalNotes|userAgent|password|sessionToken/,
    'Client 360 must not disclose Inbox internal notes or browser/session data.');
});


test('Client Onboarding uses an onboarding-specific primary register', async () => {
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const records = await read('src/components/admin/clients/ClientDirectoryRegister.tsx');
  const workspaces = await read('src/components/admin/clients/ClientWorkspace.tsx');
  assert.ok(clients.indexOf('<AdminFilterToolbar') > clients.indexOf('<ClientDirectoryRegister records='));
  assert.match(records, /ams-client-register-controls[\s\S]*?p.controls[\s\S]*?<AdminDataTableShell/);
  assert.match(clients, /onboarding=\{statusScope === 'lead'\}/);
  assert.match(records, /p.onboarding \? 'Lead accounts'/);
  assert.match(records, /Contact channels/);
  assert.match(records, /p.profileContext/);
  assert.match(workspaces, /required-documents/); assert.match(workspaces, /kickoff-readiness/);
  assert.match(await read('src/components/admin/clients/ClientOnboardingWorkspace.tsx'), /Profile completeness and contract status alone cannot authorize a kickoff/);
  assert.match(records, /p.onboarding \?[\s\S]*: p.serviceContext/);

});


test('Contracts & SOWs exposes saved agreement details without simulating Contract History', async () => {
  const contracts = await read('src/pages/admin/AdminContracts.tsx');
  const register = contracts.indexOf('data-ams-feature-slug="contracts-compact-cards"');
  const desktopRegister = contracts.indexOf('<table className="w-full min-w-[980px] border-collapse text-left">');
  const detailDrawer = contracts.indexOf('slug="client-contract-detail-drawer"');
  assert.ok(register >= 0 && desktopRegister > register && detailDrawer > desktopRegister,
    'Selected agreement details should follow the canonical card and desktop registers.');
  assert.match(contracts, /onClick=\{\(\) => setSelectedContract\(contract\)\}>View details<\/Button>/);
  assert.match(contracts, /data-ams-slug="contract-current-detail"/);
  assert.equal(contracts.includes('contracts-overview-kpis'), false, 'The canonical agreement register must not be followed by duplicated status KPIs.');
  assert.match(contracts, /size="3xl"/);
  assert.match(contracts, /canManage \? \([\s\S]*Agreement scope and obligations/);
  assert.match(contracts, /Detailed scope, deliverables and payment terms are restricted to the existing contract-management permission scope/);
  assert.match(contracts, /Current agreement summary/);
  for (const field of [
    'selectedContract.clientName',
    'selectedContract.projectName',
    'selectedContract.contractValue',
    'selectedContract.startDate',
    'selectedContract.endDate',
    'selectedContract.renewalDate',
    'selectedContract.scope',
    'selectedContract.deliverables',
    'selectedContract.paymentTerms',
  ]) assert.ok(contracts.includes(field), 'Missing source-backed agreement detail field: ' + field);
  assert.match(contracts, /Open saved agreement file/);
  assert.match(contracts, /No scope text is recorded on this agreement/);
  assert.match(contracts, /No deliverable list is recorded on this agreement/);
  assert.match(contracts, /No payment terms are recorded on this agreement/);
  assert.match(contracts, /Contract History worksheet remains unavailable/);
  assert.match(contracts, /prior terms are not reconstructed from the update timestamp/);
  assert.match(contracts, /setSelectedContract\(null\)/);
  assert.doesNotMatch(contracts.slice(detailDrawer), /api\.contracts\.(create|update|transition|delete)\(/,
    'The detail drawer must not introduce a new agreement mutation path.');
});

test('Case Studies filters saved publication state without hiding legacy published records', async () => {
  const projects = await read('src/pages/admin/AdminCmsProjects.tsx');
  const header = projects.indexOf('<AdminModuleHeader slug="cms-projects-header"');
  const filters = projects.indexOf('slug="cms-projects-filters"');
  const publicationFilter = projects.indexOf('slug="cms-projects-publication-filter"');
  const notice = projects.indexOf('{statusMessage && (', header);
  const directory = projects.indexOf('data-ams-slug="cms-projects-directory"');

  assert.ok(header >= 0 && publicationFilter > header && filters > publicationFilter && notice > filters && directory > notice,
    'Publication filtering must follow the main content filter bar and precede the case-study register.');
  assert.match(projects, /isPublished: project\.isPublished !== false/);
  assert.match(projects, /publicationFilter === 'all' \|\|\s*\(publicationFilter === 'published' \? project\.isPublished !== false : project\.isPublished === false\)/);
  assert.match(projects, /setPublicationFilter\('all'\)/);
  assert.match(projects, /activeFilterCount=\{Number\(filterPillar !== 'All'\)\}/);
  assert.match(projects, /cmsPublicationOptions\(projects.length,projects.filter\(project=>project.isPublished !== false\).length,!isLoading&&!loadError/);
  assert.match(projects, /Adjust the search, pillar, or publication filter/);
});

test('Insights exposes a full editorial-filter reset before the canonical register', async () => {
  const insights = await read('src/pages/admin/AdminCmsInsights.tsx');
  const header = insights.indexOf('<AdminModuleHeader');
  const filters = insights.indexOf('slug="cms-insights-filters"');
  const notice = insights.indexOf('{statusMessage && (', header);
  const register = insights.indexOf('slug="cms-insights-directory"');
  const reset = insights.indexOf('onReset=', filters);

  assert.ok(header >= 0 && filters > header && reset > filters && notice > filters && register > notice,
    'Editorial filters and reset must remain above transient notices and the primary register.');
  assert.match(insights, /setSearch\(''\);\s*setLanguageFilter\(''\);\s*setStatusFilter\(''\);\s*setCategoryFilter\(''\);\s*setAuthorFilter\(''\);\s*setFeaturedFilter\(''\);\s*setPage\(1\);/);
  assert.match(insights, /activeFilterCount=\{\[languageFilter,categoryFilter,authorFilter,featuredFilter\]\.filter\(Boolean\)\.length\}/);
  assert.match(insights, /CmsRegisterScope slug="cms-insights-publication-filter"/);
  assert.match(insights, /statusOptions = useMemo\(\(\) => \[\s*\{ value: '', label: 'All statuses' \}/);
  assert.match(insights, /api\.cms\.getInsights\(\{/);
});

test('Careers job list identifies title-text matches without implying a stable applicant-to-job link', async () => {
  const careers = await read('src/pages/admin/AdminCmsCareers.tsx');
  assert.match(careers, /positionTitle\?: string;/);
  assert.doesNotMatch(careers.slice(careers.indexOf('type Applicant ='), careers.indexOf('type WorkspaceTab')), /jobId|positionId/);
  assert.match(careers, /String\(item\.positionTitle \|\| ''\)\.toLowerCase\(\) === position\.title\.toLowerCase\(\)/);
  assert.match(careers, /String\(item\.positionTitle \|\| ''\)\.toLowerCase\(\) === position\.titleId\.toLowerCase\(\)/);

  const jobs = careers.slice(careers.indexOf('data-ams-feature-slug="cms-careers-list"'), careers.indexOf('data-ams-feature-slug="cms-careers-applicants"'));
  const basis = jobs.indexOf('data-ams-slug="careers-applicant-count-basis"');
  const filters = jobs.indexOf('searchLabel="Search job openings"');
  const cards = jobs.indexOf('data-ams-feature-slug="cms-careers-jobs-cards"');
  const table = jobs.indexOf('Scrollable job openings register');
  assert.ok(filters >= 0 && basis > filters && cards > basis && table > basis,
    'The explanation of title-text matches should appear after filters and before job rows.');
  assert.match(jobs, /Position text matches/);
  assert.match(jobs, /Kecocokan teks posisi/);
  assert.match(jobs, /Current applicant records do not expose a stable job ID/);
  assert.match(jobs, /Record pelamar saat ini tidak menyediakan ID lowongan yang stabil/);
});


test('Team neutral recorded time and missing vendor skill denominator do not imply exceptions or coverage', async () => {
  const s = await read('src/pages/admin/AdminTeams.tsx');
  assert.match(s, /label: 'No time logged', tone: 'neutral', percent: 0/);
  assert.match(s, /slug="team-directory-filters"[\s\S]*?title="Team roster"/);
  assert.match(s, /label: 'Vetted coverage'[\s\S]*?skillRows.length[\s\S]*?: '—'/);
  assert.match(s, /label: 'Active skill coverage'[\s\S]*?skillRows.length[\s\S]*?: '—'/);
  assert.match(s, /No vendor skills have been recorded/);
  assert.match(s, /Planned allocations[\s\S]*?No dated resource allocations overlap the next four weeks/);
});


test('Document category scope is visible and upload readiness preserves the canonical source validation', async () => {
  const docs = await read('src/pages/admin/AdminDocuments.tsx');
  assert.match(docs, /DashboardFilterGroup ariaLabel="Document category"[\s\S]*?DOCUMENT_TABS.map[\s\S]*?onChange=\{selectDocumentCategory\}/);
  assert.match(docs, /CustomSelect stable aria-label="Document category"[\s\S]*?DOCUMENT_TABS.map[\s\S]*?onChange=\{selectDocumentCategory\}/);
  assert.match(docs, /setSearchParams\(next\);\s*setPage\(1\)/);
  assert.match(docs, /disabled=\{!canManageDocuments \|\| !uploadTitle.trim\(\) \|\| !DOCUMENT_UPLOAD_CATEGORIES.includes\(uploadCategory\) \|\| !uploadFile/);
  assert.match(docs, /relatedRecords.some\(record=>record.id===uploadRelatedId\)/);
  assert.match(docs, /<Drawer slug="documents-detail-drawer"/);
  assert.match(docs, /handleDownload\(selectedDocument\)/);
});


test('CMS uses shared titled register panels with embedded actual record controls', async () => {
  for(const [file,title,filter] of [
    ['Projects','Case study directory','cms-projects-filters'],['Services','Service directory','cms-services-filters'],
    ['Insights','Editorial directory','cms-insights-filters'],['Testimonials','Testimonial directory','cms-testimonials-filters'],
    ['Careers','Job opening register','cms-careers-job-filters'],['Careers','Applicant register','cms-careers-applicant-filters']
  ]) {
    const page = await read('src/pages/admin/AdminCms'+file+'.tsx');
    const panel=page.indexOf('<AdminPanel title="'+title+'"');
    const toolbar=page.indexOf('slug="'+filter+'"',panel);
    const records=page.indexOf('<AdminDataTableShell embedded',toolbar);
    assert.ok(panel>=0 && toolbar>panel && records>toolbar, file+title);
  }
});

test('V2 Document Library keeps verified empty scope actionable and requires real category metadata', async()=>{
  const docs=await read('src/pages/admin/AdminDocuments.tsx');
  const nav=docs.indexOf('ams-v2-document-category-bar');
  const primary=docs.indexOf('data-ams-slug="documents-directory"');
  assert.ok(nav>=0&&primary>nav);
  assert.match(docs,/!isLoading && !loadError && documents.length===0/);
  assert.match(docs,/<AdminFilterToolbar\s+slug="documents-filters" compactFields/);
  assert.match(docs,/description=\{documents.length \? 'Change the search or filters to widen the current document list.' : canManageDocuments \? scopeInfo.empty/);
  assert.match(docs,/const \[uploadCategory, setUploadCategory\] = useState\(''\)/);
  assert.match(docs,/if \(!DOCUMENT_UPLOAD_CATEGORIES.includes\(uploadCategory\)\)/);
  assert.match(docs,/if \(!hasUploadDraft\) setUploadCategory\(scopeInfo.category\)/);
  assert.match(docs,/else if \(!uploadCategory && scopeInfo.category\) setUploadCategory\(scopeInfo.category\)/);
  assert.match(docs,/slug="documents-drawer-dropzone"/);
  assert.match(await read('src/components/admin/DocumentFileDropzone.tsx'),/inputRef.current\?\.click\(\)/);
  assert.match(docs,/some\(record=>record.id===relatedContext.id\)/);
  assert.doesNotMatch(docs,/Auto-indexed/);
  assert.match(docs,/canManageDocuments \? <AdminPanel slug="documents-upload-dropzone"/);
  assert.match(docs,/The document source returned an incomplete response/);
  assert.match(docs,/CustomSelect stable withinDrawer aria-label="Category"/);
  assert.match(docs,/Version history and retention controls are not connected/);
});

test('V2 CMS register scopes show saved source state before search with valid counts, not inferred live status',async()=>{
  const scope=await read('src/components/admin/cms/CmsRegisterScope.tsx');
  assert.match(scope,/count:verified\?total:undefined/);
  assert.match(scope,/count:verified\?published:undefined/);
  assert.match(scope,/count:verified\?Math.max\(0,total-published\):undefined/);
  assert.match(scope,/DashboardFilterGroup ariaLabel=\{ariaLabel\}/);
  const projects=await read('src/pages/admin/AdminCmsProjects.tsx');
  const services=await read('src/pages/admin/AdminCmsServices.tsx');
  const insights=await read('src/pages/admin/AdminCmsInsights.tsx');
  const testimonials=await read('src/pages/admin/AdminCmsTestimonials.tsx');
  const careers=await read('src/pages/admin/AdminCmsCareers.tsx');
  assert.match(projects,/cmsPublicationOptions\(projects.length,projects.filter\(project=>project.isPublished !== false\).length,!isLoading&&!loadError/);
  assert.match(services,/cmsPublicationOptions\(servicesList.length,servicesList.filter\(service=>service.isPublished === true\).length,!isLoading&&!loadError/);
  assert.match(testimonials,/cmsPublicationOptions\(testimonials.length,testimonials.filter\(item=>item.isPublished === true\).length,!isLoading&&!loadError/);
  assert.match(insights,/CmsRegisterScope slug="cms-insights-publication-filter"[\s\S]*options=\{statusOptions.map/);
  assert.doesNotMatch(insights,/cmsPublicationOptions\(items.length/);
  assert.match(careers,/countsNote=\{applicantsLoaded&&!applicantsLoading&&!applicantsError\}/);
  assert.match(projects,/className="ams-v2-cms-record-title"[\s\S]*onClick=\{\(\)=>handleOpenEdit\(project\)\}/);
  assert.match(services,/className="ams-v2-cms-record-title"[\s\S]*onClick=\{\(\)=>setSelectedServiceForDetail\(item\)\}/);
});
