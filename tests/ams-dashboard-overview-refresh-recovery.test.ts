import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');

test('Dashboard Overview automatically refreshes visible data without a manual action and keeps last values visible', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  assert.ok(!source.includes('ariaLabel="Refresh dashboard data"'));
  assert.ok(source.includes('window.setInterval(requestVisibleRefresh, 30000)'));
  assert.ok(source.includes("document.visibilityState !== 'visible' || refreshBusy.current"));
  assert.ok(source.includes("window.addEventListener('focus', requestVisibleRefresh)"));
  assert.ok(source.includes("document.addEventListener('visibilitychange', requestVisibleRefresh)"));
  assert.ok(source.includes("window.clearInterval(interval)"));
  assert.match(source, /Refreshing dashboard sources\. Previously loaded values remain visible\./);
  assert.match(source, /data-ams-feature-slug="dashboard-refresh-warning"/);
  assert.match(source, /data-ams-feature-slug="dashboard-summary-stale"/);
  assert.ok(source.includes("(!attentionItemsDataReturned && previous.attentionItemsDataAvailable === true)"), 'Previously loaded exception data must be marked stale if omitted by a later successful response.');
  assert.ok(source.includes("(!activityDataReturned && previous.recentActivityDataAvailable === true)"));
  assert.match(source, /setRefreshNotice\(failedSources\.length/);
});

test('Dashboard refresh retains prior source data when an individual endpoint fails', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  assert.match(source, /projects: projects \?\? previous\.projects/);
  assert.match(source, /tasks: tasks \?\? previous\.tasks/);
  assert.match(source, /timeLogs: timeLogs \?\? previous\.timeLogs/);
  assert.match(source, /invoices: invoices \?\? previous\.invoices/);
  assert.match(source, /expenses: expenses \?\? previous\.expenses/);
  assert.match(source, /setDashboardOverview\(\(previous\) => \(\{ \.\.\.previous, loading: false \}\)\)/);
  assert.match(source, /recentActivity: activityDataReturned \? data\.recentActivity as DashboardRecentActivity\[\] : previous\.recentActivity \?\? \[\]/);
  assert.match(source, /recentActivityDataAvailable: activityDataReturned \? true : previous\.recentActivityDataAvailable/);
  assert.match(source, /attentionItems: attentionItemsDataReturned \? data\.attentionItems as DashboardAttentionItem\[\] : previous\.attentionItems \?\? \[\]/);
  assert.match(source, /attentionItemsDataAvailable: attentionItemsDataReturned \? true : previous\.attentionItemsDataAvailable/);
  assert.match(source, /unavailable sources are not treated as zero/);
  for (const sourceCall of [
    'api.dashboard.getOverview()',
    'api.projects.getAll()',
    'api.tasks.getAll()',
    'api.timeLogs.getAll()',
    'api.finance.getInvoices()',
    'api.finance.getExpenses()',
  ]) assert.ok(source.includes(sourceCall), 'Existing Dashboard source removed: ' + sourceCall);
});
