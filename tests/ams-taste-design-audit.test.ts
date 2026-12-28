import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Taste audit: shared workspace uses one unboxed, readable empty-state contract', async () => {
  const css = await readFile('src/components/admin/DashboardEmptyState.css','utf8');
  assert.match(css,/container:ams-workspace-empty \/ inline-size/);
  assert.match(css,/min-height:92px;[\s\S]*?border:0;[\s\S]*?background:transparent/);
  assert.match(css,/ams-dashboard-empty__eyebrow[\s\S]*?clip:rect\(0,0,0,0\)/);
  assert.match(css,/ams-dashboard-empty__title[\s\S]*?font-size:14px/);
  assert.match(css,/ams-dashboard-empty__description[\s\S]*?font-size:13px/);
  assert.match(css,/@container ams-workspace-empty \(min-width:450px\)/);
  assert.match(css,/ams-dashboard-empty--success[\s\S]*?var\(--success\)/);
});

test('Taste audit: utility controls have readable labels, flat icons and non-red keyboard focus', async () => {
  const css = await readFile('src/components/admin/DashboardControls.css','utf8');
  assert.match(css,/--ams-dashboard-instance-padding:0 10px/);
  assert.match(css,/width: 16px;\n  height: 16px;[\s\S]*?background: transparent/);
  assert.match(css,/focus-visible[^}]*outline: 2px solid var\(--muted\)/);
  assert.match(css,/Dashboard card-action baseline[\s\S]*?height: 36px;[\s\S]*?font-size: 12px/);
});

test('Taste audit: compact empty Finance chart, unselected Inbox inspector, and CMS pillar labels remain semantic', async () => {
  const [finance, chart, inbox, cms] = await Promise.all([
    readFile('src/components/admin/OperationalWorkspace.css','utf8'),
    readFile('src/components/charts/DashboardCharts.tsx','utf8'),
    readFile('src/components/admin/inbox/MessageWorkspace.css','utf8'),
    readFile('src/pages/admin/AdminCmsProjects.tsx','utf8'),
  ]);
  assert.match(finance,/ams-finance-trend-empty[^}]*min-height:116px/);
  assert.match(chart,/ams-trend-chart__empty-overlay/);
  assert.match(inbox,/ams-message-reader-placeholder \{ display:flex; align-items:flex-start; justify-content:flex-start/);
  assert.doesNotMatch(cms,/border-accent\/25[^"]*">\{project\.pillar/);
  assert.match(cms,/handleTogglePublished\(project\)/);
  assert.match(cms,/handleDelete\(project\.id, project\.title\)/);
});
