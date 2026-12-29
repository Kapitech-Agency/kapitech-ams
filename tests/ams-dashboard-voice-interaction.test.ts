import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

test('Dashboard local due date selection preserves global overdue and real task source', async () => {
  const source = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.tsx', 'utf8');
  assert.match(source, /\[overviewTaskDate, setOverviewTaskDate\] = useState\('today'\)/);
  assert.match(source, /selectedTaskDueDate === null \|\| task\.dueDate === selectedTaskDueDate/);
  assert.match(source, /const allTaskOverdueCount = activeDashboardTasks\.filter/);
  assert.match(source, /const taskQueueCounts = useMemo\(\(\) => \(\{\s*action: datedOverviewTasks\.filter/);
  for (const label of ['Today','Yesterday','Tomorrow','All dates','Choose date']) assert.ok(source.includes("label:'" + label + "'"));
  assert.match(source, /view === 'analytics' \? 'Analytics' : 'Overview'/);
  assert.match(source, /function DashboardCardAction[\s\S]*?variant="icon"[\s\S]*?ariaLabel=\{label\} title=\{label\}/);
});

test('Dashboard dropdown width is opt-in, including page-size control', async () => {
  const portal = await fs.readFile('src/components/ui/DropdownPortal.tsx','utf8');
  const select = await fs.readFile('src/components/ui/CustomSelect.tsx','utf8');
  const dashboard = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
  assert.match(portal, /matchAnchorWidth = false/);
  assert.match(portal, /matchAnchorWidth \? Math\.min\(rect\.width/);
  assert.match(select, /fitMenuWidth = false/);
  assert.match(select, /matchAnchorWidth=\{fitMenuWidth \|\| stable\}/);
  assert.match(dashboard, /fitPageSizeMenuWidth/);
});

test('Production audit keeps Inbox subject flexible and primary icon color inherited', async () => {
  const legacy = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.css','utf8');
  const styles = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
  assert.doesNotMatch(legacy,/ams-dashboard-inbox-item > span \{\s*max-width: 96px/);
  assert.match(styles,/ams-v2-priority-message>\.ams-v2-action-copy\{\s*flex:1 1 0;max-width:none;min-width:0;text-align:start/);
  assert.match(legacy,/ams-dashboard-control--primary \.ams-dashboard-control__icon svg \{\s*color:inherit; stroke:currentColor/);
});

test('Activity actor participates in table-cell geometry and dashboard filters fill their compact aligned slots', async () => {
  const legacy = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.css','utf8');
  const styles = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
  assert.match(legacy,/ams-dashboard-activity-table__actor \{\s*display: table-cell/);
  assert.match(styles,/ams-dashboard-activity-filter-group>\.ams-dashboard-activity-filter\{\s*width:100%/);
  assert.match(styles,/ams-dashboard-activity-filter-group>\.ams-dashboard-activity-filter \.ams-dashboard-fit-select\{\s*display:inline-grid;width:100%/);
});

test('Portfolio disclosure is adjacent to project delivery, with Finance and arrow actions retained', async () => {
  const source = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
  const start = source.indexOf('aria-label="Delivery and operational context"');
  const portfolio = source.indexOf('data-ams-feature-slug="dashboard-portfolio-disclosure"',start);
  const finance = source.indexOf('data-ams-feature-slug="dashboard-finance-overview"',start);
  assert.ok(start >= 0 && portfolio > start && finance > portfolio);
  assert.equal((source.match(/data-ams-feature-slug="dashboard-portfolio-disclosure"/g)||[]).length,1);
  assert.match(source,/DashboardCardAction to="\/admin\/time-logs" label="Open Time Logs"/);
  assert.match(source,/DashboardCardAction to="\/admin\/clients\/all-clients" label="Open Clients"/);
});

test('Overview rework groups finance measures and workload sections without changing scopes', async () => {
  const src = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.tsx', 'utf8');
  const css = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css', 'utf8');
  const finance = src.slice(src.indexOf('data-ams-feature-slug="dashboard-finance-overview"'), src.indexOf('data-ams-feature-slug="dashboard-team-workload"'));
  assert.match(finance, /ams-finance-summary__metrics[\s\S]*?outstandingValueAvailable[\s\S]*?cashValueAvailable[\s\S]*?ams-finance-control-links[\s\S]*?dashboard-finance-trend/);
  assert.match(finance, /Cash received · period[\s\S]*?'No issued invoice records'/);
  assert.match(finance, /operationalSnapshot\.invoices === null[\s\S]*?Invoice source unavailable/);
  assert.match(finance, /overviewFinanceTrendHasRecords \? <TrendChart/);
  const team = src.slice(src.indexOf('data-ams-feature-slug="dashboard-team-workload"'), src.indexOf('data-ams-feature-slug="dashboard-client-delivery-focus"'));
  assert.match(team, /ams-team-review-grid[\s\S]*?Open tasks by owner[\s\S]*?taskLoadByAssignee[\s\S]*?Recorded time[\s\S]*?ariaLabel="Recorded time reporting period"[\s\S]*?periodTimeRows/);
  assert.match(css, /@container finance-card \(min-width:880px\)/);
  assert.match(css, /@container ams-team-summary \(min-width:1000px\)/);
  assert.match(css, /ams-dashboard-team-tasks::after\{content:none;\}/);
});

test('Overview and Analytics inherit the global V2 layout scale and canonical workspace tabs', async () => {
  const src = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.tsx', 'utf8');
  const shared = await fs.readFile('src/pages/admin/AmsV2Shell.css', 'utf8');
  const css = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css', 'utf8');
  const controls = await fs.readFile('src/components/admin/AdminModulePrimitives.tsx', 'utf8');
  assert.match(src, /<AdminWorkspaceTabs[\s\S]*?ariaLabel="Dashboard views"[\s\S]*?activeKey=\{view\}/);
  assert.match(controls, /className="ams-workspace-tab" to=\{item.to\}[\s\S]*?aria-current=\{activeKey === item.key/);
  assert.match(shared, /--ams-v2-section-gap:var\(--ams-space-24\)/);
  assert.match(shared, /--ams-v2-panel-inset:var\(--ams-space-16\)/);
  assert.match(shared, /ams-workspace-tab:hover\{[^}]*border-bottom-color:var\(--ams-v2-tab-hover\)/);
  assert.match(css, /ams-dashboard-work-layout,\.ams-dashboard-work-lane,\.ams-v2-analytics-layout[\s\S]*?gap:var\(--ams-v2-grid-gap\)/);
  assert.match(css, /ams-dashboard-v2\{\s*gap:var\(--ams-v2-section-gap\)/);
  assert.match(css, /padding:var\(--ams-v2-panel-inset\) var\(--ams-v2-panel-inset\) var\(--ams-v2-panel-heading-gap\)/);
  assert.doesNotMatch(css, /ams-dashboard-view-tabs \.ams-dashboard-view-tab\.ams-dashboard-control\{[^}]*!important/);
});

test('Analytics presents one actionable inquiry summary and one source-backed compact drill-down', async () => {
  const source = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.tsx', 'utf8');
  const css = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css', 'utf8');
  const inquiry = source.slice(source.indexOf('data-ams-feature-slug="dashboard-v2-inquiry-summary"'), source.indexOf('type DashboardCalendarPeriodFilterProps'));
  assert.match(inquiry, /ams-v2-pipeline-indicators[\s\S]*?openInquiryCount[\s\S]*?linkedInquiryCount/);
  assert.match(inquiry, /<DashboardControl variant="quiet"[\s\S]*?ariaControls="dashboard-inquiry-details"/);
  assert.doesNotMatch(inquiry, /className="ams-dashboard-inquiry-metrics/);
  assert.match(inquiry, /inquiryVolumeTrend.data.every\(point => point.primary === 0\)/);
  assert.match(inquiry, /ariaLabel="Inquiry volume reporting period"/);
  assert.match(inquiry, /<DonutChart[\s\S]*?presentation="maven"/);
  assert.match(inquiry, /bg-info transition-\[width\]/);
  assert.match(css, /ams-v2-inquiry-section.is-zero-window .ams-trend-chart__plot\{\s*height:calc\(var\(--ams-space-160\) \+ var\(--ams-space-16\)\)/);
  assert.match(css, /ams-v2-inquiry-charts[\s\S]*?gap:var\(--ams-v2-grid-gap\)/);
  assert.match(css, /grid-template-areas:"volume volume" "status services" "source source"/);
  assert.match(css, /is-zero-window \[data-ams-chart-axis="html"\] span.bottom-2\{\s*bottom:var\(--ams-space-2\)/);
});

test('Dashboard calendars consume a single shared width, including the inquiry reset control', async () => {
  const css = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
  const shared = await fs.readFile('src/pages/admin/AmsV2Shell.css','utf8');
  assert.match(shared,/--ams-v2-calendar-width:22rem/);
  assert.doesNotMatch(css,/22rem/);
  assert.match(css,/ams-dashboard-inquiry-period-actions\{[\s\S]*?width:min\(var\(--ams-v2-calendar-width\),100%\)/);
  assert.match(css,/ams-dashboard-inquiry-period-actions:has\(>\.ams-dashboard-control\)\{[\s\S]*?width:min\(calc\(var\(--ams-v2-calendar-width\) \+ 7rem\),100%\)/);
});
