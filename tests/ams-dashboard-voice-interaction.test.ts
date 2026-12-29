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
  assert.match(select, /matchAnchorWidth=\{fitMenuWidth\}/);
  assert.match(dashboard, /fitPageSizeMenuWidth/);
});

test('Production audit keeps Inbox subject flexible and primary icon color inherited', async () => {
  const legacy = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.css','utf8');
  const styles = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
  assert.doesNotMatch(legacy,/ams-dashboard-inbox-item > span \{\s*max-width: 96px/);
  assert.match(styles,/ams-v2-priority-message>\.ams-v2-action-copy\{\s*flex:1 1 0;max-width:none;min-width:0;text-align:start/);
  assert.match(legacy,/ams-dashboard-control--primary \.ams-dashboard-control__icon svg \{\s*color:inherit; stroke:currentColor/);
});

test('Activity actor participates in table-cell geometry and dashboard filters fit their content', async () => {
  const legacy = await fs.readFile('src/components/admin/GlobalExecutiveDashboard.css','utf8');
  const styles = await fs.readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
  assert.match(legacy,/ams-dashboard-activity-table__actor \{\s*display: table-cell/);
  assert.match(styles,/ams-dashboard-activity-filter-group>\.ams-dashboard-activity-filter\{\s*width:auto/);
  assert.match(styles,/ams-dashboard-activity-filter-group>\.ams-dashboard-activity-filter \.ams-dashboard-fit-select\{\s*display:inline-grid;width:max-content/);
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
