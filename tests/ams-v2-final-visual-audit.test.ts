import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = (path: string) => fs.readFile(path, 'utf8');

test('Global command palette distinguishes search availability and keeps compact keyboard-first controls', async () => {
  const palette = await read('src/components/admin/CommandPalette.tsx');
  const styles = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(palette, /size="xl"[\s\S]*?dialogClassName="ams-v2-command-palette"/);
  assert.match(palette, /api\.search\.query\(query\)/);
  assert.match(palette, /setSearchUnavailable\(true\)/);
  assert.match(palette, /Record search is unavailable\. Navigation commands are still available\./);
  assert.match(styles, /\.ams-v2-command-search-field:focus-within\{outline:2px solid var\(--muted\)/);
  assert.match(palette, /initialFocusRef=\{inputRef\}/);
});

test('Notifications show unavailable sources, never sample operational records', async () => {
  const notifications = await read('src/components/admin/AdminNotificationCenter.tsx');
  assert.doesNotMatch(notifications, /sampleNotifications|usingSampleData|sample-1/);
  assert.match(notifications, /api\.notifications\.getAll\(\)/);
  assert.match(notifications, /Notifications could not be loaded\./);
  assert.match(notifications, /\{!error && unread > 0 && \(/);
  assert.match(notifications, /api\.notifications\.markRead\(id\)/);
  assert.match(notifications, /api\.notifications\.markAllRead\(\)/);
  assert.match(notifications, /No notifications\./);
});

test('Final visual fixes retain scope semantics and source-bound form controls', async () => {
  const period = await read('src/components/admin/AdminReportingPeriodBar.tsx');
  const clients = await read('src/pages/admin/AdminClients.tsx');
  const inbox = await read('src/components/admin/inbox/MessageWorkspace.tsx');
  const cases = await read('src/pages/admin/AdminCmsProjects.tsx');
  const insights = await read('src/pages/admin/AdminCmsInsights.tsx');
  const finance = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const settings = await read('src/pages/admin/AdminSettings.tsx');
  assert.match(period, /<span>\{report \|\| enabled \? selectedLabel : \(isId \? 'Semua tanggal' : 'All dates'\)\}<\/span><small>\{scopeLabel\}/);
  assert.match(period, /This period applies only to this register or report/);
  assert.match(period, /clearFilter\(\)/);
  assert.match(clients, /onClick=\{handleExport\} disabled=\{isLoading \|\| Boolean\(errorMessage\) \|\| filteredClients\.length === 0\}/);
  assert.match(inbox, /metric\.count > 0 \? ' is-'\+metric\.tone : ''/);
  assert.match(cases, /No cover uploaded/);
  assert.match(cases, /src \? 'No preview' : 'No cover'/);
  assert.equal((insights.slice(insights.indexOf('<Field label="Language">'), insights.indexOf('<Field label="Reviewed by">')).match(/triggerClassName="w-full"/g) || []).length, 4);
  assert.match(finance, /ams-v2-disclosure[\s\S]*?finance-executive-summary-definitions/);
  assert.match(settings, /mfaCoveragePercent === 100 \? 'All enrolled'/);
  assert.match(settings, /aria-label="Default language"\s+size="md"/);
});
