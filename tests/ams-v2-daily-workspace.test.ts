import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getDashboardDailySignals } from '../src/lib/dashboardPresentation';

test('daily glance distinguishes unavailable versus true empty and does not count closed tasks as completed', () => {
  const today = '2026-12-29';
  assert.deepEqual(getDashboardDailySignals(null,today),{dueToday:null,completed:null,total:null,otherClosed:null});
  assert.deepEqual(getDashboardDailySignals([],today),{dueToday:0,completed:0,total:0,otherClosed:0});
  const records=[{status:'open',dueDate:today},{status:'in_review',dueDate:today},{status:'open',dueDate:'2026-12-28'},{status:'open',dueDate:''},{status:'done',dueDate:today},{status:'archived',dueDate:today},{status:'closed',dueDate:'2026-12-27'}];
  assert.deepEqual(getDashboardDailySignals(records,today),{dueToday:2,completed:1,total:7,otherClosed:2});
});
test('V2 default theme is light, preserves explicit V2 selection and does not read the legacy forced dark setting', async()=>{
 const layout=await readFile('src/pages/admin/AdminLayout.tsx','utf8');
 const start=layout.indexOf("const [theme, setTheme]"),end=layout.indexOf("useEffect(() => {\n    setMobileMenuOpen",start);
 const theme=layout.slice(start,end);
 assert.match(theme,/getItem\('kapitech_ams_theme_v2'\)/);
 assert.match(theme,/if \(saved === 'light' \|\| saved === 'dark'\) return saved;/);
 assert.match(theme,/return 'light';/);
 assert.match(theme,/setItem\('kapitech_ams_theme_v2', theme\)/);
 assert.doesNotMatch(theme,/getItem\('kapitech_ams_theme'\)/);
});
test('V2 Today exposes priority inbox work before the task filter, then source-backed work progress',async()=>{
 const overview=await readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
 const focus=overview.indexOf('data-ams-feature-slug="dashboard-delivery-desk"');
 const inbox=overview.indexOf('aria-label="Priority inbox work"',focus);
 const taskFilters=overview.indexOf('ariaLabel="Task queue filters"',inbox);
 const progress=overview.indexOf('data-ams-feature-slug="dashboard-v2-work-progress"',taskFilters);
 const projects=overview.indexOf('data-ams-feature-slug="dashboard-project-progress"',progress);
 assert.ok(focus>=0&&inbox>focus&&taskFilters>inbox&&progress>taskFilters&&projects>progress);
 assert.match(overview.slice(focus,inbox),/canOpenInbox && inboxTriageSummary.state === 'ready'/);
 assert.match(overview.slice(inbox,taskFilters),/saved=unassigned/);
 assert.match(overview.slice(inbox,taskFilters),/saved=unread/);
 assert.match(overview.slice(inbox,taskFilters),/hidden=\{operationalSnapshot.tasks !== null && dashboardWorkTasks.length === 0\}/);
});
