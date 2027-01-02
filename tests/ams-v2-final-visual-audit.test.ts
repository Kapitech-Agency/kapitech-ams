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
  assert.match(palette, /ams-v2-command-search-field" data-ams-focus-owner="compound"/);
  assert.match(await read('src/index.css'), /\[data-ams-focus-owner="compound"\]:has\(:is\(input,textarea\):focus\)[\s\S]*?border-color:var\(--ams-focus-color\) !important/);
  assert.match(palette, /initialFocusRef=\{inputRef\}/);
});

test('Notifications show unavailable sources, never sample operational records', async () => {
  const notifications = await read('src/components/admin/AdminNotificationCenter.tsx');
  assert.doesNotMatch(notifications, /sampleNotifications|usingSampleData|sample-1/);
  assert.match(notifications, /api\.notifications\.getAll\(\)/);
  assert.match(notifications, /Notifications could not be loaded\./);
  assert.match(notifications, /\{!error && unread > 0 && \(/);
  assert.match(notifications, /api\.notifications\.markRead\(encodeURIComponent\(id\)\)/);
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
  for(const label of ['Language','Category','Author','Status']){
    const field=insights.slice(insights.indexOf('<Field label="'+label+'">'),insights.indexOf('</Field>',insights.indexOf('<Field label="'+label+'">')));
    assert.match(field,/CustomSelect stable withinDrawer/);
    assert.match(field,/triggerClassName="w-full h-10 min-h-10"/);
  }
  assert.match(finance, /ams-v2-disclosure[\s\S]*?finance-executive-summary-definitions/);
  assert.match(settings, /mfaCoveragePercent === 100 \? 'All enrolled'/);
  assert.match(settings, /aria-label="Default language"\s+size="md"/);
});

test('Search AMS is one compact combobox with canonical labels, real shortcuts and one result scroller', async () => {
  const palette = await read('src/components/admin/CommandPalette.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(css,/\.ams-v2-command-palette\{\s*width:100%;max-width:36rem/);
  assert.match(css,/ams-modal-backdrop\[data-ams-feature-slug="ams-global-command-palette"\]\{[^}]*align-items:flex-start;[^}]*padding-top:var\(--ams-command-top\)/);
  assert.match(css,/\.ams-command-list\{[^}]*max-height:min\(42dvh,21rem\);overflow:auto/);
  assert.match(css,/\.ams-command-option\{[^}]*min-height:var\(--ams-space-48\)/);
  assert.match(palette,/role="combobox"[\s\S]*?aria-autocomplete="list"[\s\S]*?aria-activedescendant/);
  assert.match(palette,/event.target !== inputRef\.current/);
  assert.match(palette,/list\.scrollTop/);
  assert.doesNotMatch(palette,/shortcut:|KAPITECH AMS<\/span>/);
  assert.match(palette,/event\.key\.toLowerCase\(\) === 'k'/);
  assert.match(palette,/item\.title\.toLowerCase\(\)\.includes\(query\.toLowerCase\(\)\)/);
  assert.match(palette,/item\.moduleKey && !isAllowed\(item\.moduleKey\)/);
  const actions = [...palette.matchAll(/id: '(nav_[^']+)'/g)].map(match => match[1]);
  assert.deepEqual(actions,['nav_dash','nav_inbox','nav_projects','nav_clients','nav_invoicing','nav_team','nav_documents','nav_cms_projects','nav_cms_services','nav_cms_testimonials','nav_settings']);
});

test('Account menu is compact, keeps a single separator and repeats identity only on an icon-only trigger', async () => {
  const profile = await read('src/components/admin/ProfileIdentity.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  const menu = profile.slice(profile.indexOf('{actionMenu && menuOpen && ('),profile.indexOf('<Modal\n        open={quickOpen}'));
  assert.match(menu,/\{compact && \([\s\S]*?ams-account-menu-identity/);
  assert.equal((menu.match(/role="separator"/g)||[]).length,1);
  assert.equal((menu.match(/role="menuitem"/g)||[]).length,5);
  assert.match(menu,/\{onSessions && <button[^>]*role="menuitem"/);
  for (const label of ['My profile','Edit profile','Active sessions','Switch to dark mode','Sign out']) assert.ok(menu.includes(label));
  assert.match(css,/\.ams-account-menu-item\{[^}]*min-height:var\(--ams-space-40\)/);
  assert.match(css,/\.ams-account-menu-mobile \.ams-account-menu-item\{min-height:var\(--ams-space-48\)/);
  assert.match(profile,/closeActionMenu\(\); onLogout\(\)/);
  assert.match(profile,/item\.focus\(\{ preventScroll: true \}\)/);
  assert.match(profile,/menu\.scrollTop/);
});
