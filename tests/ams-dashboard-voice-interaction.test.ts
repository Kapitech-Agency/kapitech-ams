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
