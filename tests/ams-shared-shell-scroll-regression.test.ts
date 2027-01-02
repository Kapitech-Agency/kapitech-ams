import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');

test('authenticated shell defines viewport geometry and one primary workspace scroller', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const styles = await read('src/index.css');

  assert.match(
    layout,
    /<div className="flex flex-col min-\[900px\]:flex-row ams-shell ams-v2">/,
    'the shared CSS shell should own viewport sizing and overflow',
  );
  assert.doesNotMatch(
    layout,
    /<div className="[^"]*\bh-screen\b[^"]*\bams-shell\b/,
    'the root element should not repeat viewport-height sizing in utility classes',
  );
  assert.match(
    layout,
    /<main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto custom-scrollbar">/,
    'the main workspace should remain the primary vertical scroll region',
  );
  assert.doesNotMatch(
    layout,
    /<main className="[^"]*\bh-full\b[^"]*overflow-y-auto/,
    'the main scroller should size through flex rather than a second full-height constraint',
  );

  assert.match(
    styles,
    /\.ams-shell\s*\{[^}]*height:\s*100dvh;[^}]*overflow:\s*hidden;/,
    'the shell should bound the application to the dynamic viewport',
  );
  assert.match(
    styles,
    /\.ams-shell>main\s*\{[^}]*scrollbar-width:\s*thin;/,
    'the main scroller should retain its visible thin scrollbar for discoverability',
  );
  assert.match(
    styles,
    /body\s*\{[^}]*overflow-x:\s*clip;/,
    'global horizontal clipping must not create another scroll container',
  );
  assert.doesNotMatch(styles, /scrollbar-width:\s*none/, 'functional scrollbars must remain discoverable');

  assert.match(layout, /overflow-y-auto overscroll-contain px-3\.5 py-4 custom-scrollbar/, 'long sidebar navigation should remain independently scrollable');
  assert.match(layout, /flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-4 custom-scrollbar/, 'the mobile navigation drawer should retain its own scroll region');
});

test('mobile shell uses page safe-area padding and bottom navigation instead of a topbar', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.doesNotMatch(layout, /ams-mobile-topbar|Sticky desktop top bar/);
  assert.match(css, /\.ams-shell\.ams-v2 > main\{[^}]*padding-top:env\(safe-area-inset-top\)/);
  assert.match(css, /\.ams-shell\.ams-v2 \.ams-mobile-bottom-nav\{[\s\S]*?env\(safe-area-inset-bottom\)/);
  assert.match(css, /ams-mobile-sheet[^}]*max-width:100%/);
});

test('responsive page and dashboard geometry follows canonical design-system tokens', async () => {
  const css = await read('src/index.css');

  assert.match(css, /\.ams-shell \.ams-page-shell\{display:flex;flex-direction:column;gap:24px;padding:24px 24px 32px\}/);
  assert.match(css, /\.ams-shell \.ams-page-title\{[^}]*gap:8px[^}]*font-size:20px;line-height:28px/);
  assert.match(css, /\.ams-shell \.ams-dashboard section\[aria-label="Executive key performance indicators"\] article \{\s*min-height:\s*112px;\s*padding:\s*16px;\s*border-radius:\s*12px;\s*\}/s);
  assert.doesNotMatch(css, /border-radius:\s*(?:9|10)px/);
  assert.doesNotMatch(css, /\.ams-shell \.ams-dashboard\s*\{[^}]*max-width:\s*720px/s);
  assert.doesNotMatch(css, /\.ams-shell \.ams-page-title\{font-size:18px;line-height:24px\}/);
  assert.doesNotMatch(css, /\.ams-shell \.ams-page-title\s*\{[^}]*font-size:\s*18px;[^}]*line-height:\s*25px/s);
  assert.doesNotMatch(css, /\.ams-shell \.ams-page-shell\s*\{\s*padding:\s*20px 18px 28px;\s*gap:\s*20px;\s*\}/s);
  assert.doesNotMatch(css, /\.ams-shell \.ams-page-shell\s*\{\s*padding:\s*16px 14px 24px;\s*gap:\s*18px;\s*\}/s);
});

test('Taskly sidebar has a single account entry below Main menu with no global timer', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const profile = await read('src/components/admin/ProfileIdentity.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  const desktop = layout.slice(layout.indexOf('DESKTOP SIDEBAR'), layout.indexOf('</motion.aside>'));
  assert.match(desktop, /DynamicAdminSidebarNavigation[\s\S]*?ams-sidebar-profile[\s\S]*?profile=\{workspaceProfile\}[\s\S]*?menuPlacement="above"/);
  assert.match(layout, /ams-mobile-profile-identity min-\[900px\]:hidden/);
  assert.match(profile, /menuPlacement === 'above' \? 'bottom-full left-0 mb-2 w-full/);
  assert.match(css, /\.ams-shell\.ams-v2 \.ams-sidebar-profile-trigger\{[^}]*min-height:48px/);
  assert.match(css, /ams-sidebar-profile-trigger \.ams-profile-identity-label>span:first-child\{[^}]*-webkit-line-clamp:2[^}]*white-space:normal/);
  assert.match(css, /\.ams-shell\.ams-v2 \.ams-page-global-identity \.ams-mobile-profile-identity\{display:none;?\}/);
});

test('account menu consolidates account actions without fake identity or an extra global utility lane', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const profile = await read('src/components/admin/ProfileIdentity.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.doesNotMatch(layout, /GlobalTimerControl|ams-sidebar-tools|ams-page-global-scope|Fikri Nurlete/);
  assert.doesNotMatch(css, /global-time-tracker|ams-mobile-timer/);
  assert.match(layout, /session\?\.user\.name\?\.trim\(\) \|\| session\?\.user\.username/);
  assert.match(layout,/api\.auth\.profile\(/);
  assert.match(layout,/setProfileName\(p\.displayName\)/);
  assert.equal(layout.split('theme={theme} onToggleTheme={toggleTheme}').length - 1, 2);
  for (const label of ['My profile', 'Edit profile', 'Switch to light mode', 'Switch to dark mode', 'Sign out']) assert.ok(profile.includes(label));
  assert.match(profile, /closeActionMenu\(\); onEdit\(\)/);
  assert.match(profile, /closeActionMenu\(\); onLogout\(\)/);
  assert.match(profile, /triggerRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(profile, /'ArrowDown', 'ArrowUp', 'Home', 'End'/);
  assert.match(layout, /logoutConfirmOpen/);
});

test('sidebar preserves readable contrast independently of muted page metadata', async () => {
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(css, /--ams-v2-quiet:#535d6b/);
  assert.match(css, /--ams-v2-quiet:#c2c8d3/);
  assert.match(css, /a\[data-ams-nav-item\]:not\(\[aria-current="page"\]\):not\(:hover\)\{color:var\(--ams-v2-quiet\)/);
});

test('reference Main menu is one flat visual list with Settings last rather than four legacy headings', async () => {
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  const sidebar = await read('src/components/admin/DynamicAdminSidebar.tsx');
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(sidebar, /getNavigationGroupsForRole\(role\)\.flatMap\(group => group.items\)/);
  assert.match(sidebar, />Main menu<\/h2>/);
  assert.doesNotMatch(sidebar, /<NavigationGroup|data-ams-nav-group=/);
  assert.match(sidebar, /ams-sidebar-menu-items/);
  assert.ok(sidebar.indexOf('items.map(item =>') < sidebar.indexOf('<AdminSystemSettingsNavigation'));
  assert.doesNotMatch(layout, /<AdminSystemSettingsNavigation/);
  assert.match(layout, /ams-sidebar-workspace__meta">Agency workspace<\/p>[\s\S]*?ams-sidebar-workspace__name">Kapitech Agency/);
  assert.match(css, /ams-sidebar-menu-items\{display:flex;flex-direction:column;gap:var\(--ams-space-2\)/);
});

test('desktop collapse is a reversible layout preference, not a fake reference control', async () => {
  const layout=await read('src/pages/admin/AdminLayout.tsx');
  const sidebar=await read('src/components/admin/DynamicAdminSidebar.tsx');
  const css=await read('src/pages/admin/AmsV2Shell.css');
  assert.match(layout,/sidebarCollapsed \? 76 : 232/);
  assert.match(layout,/aria-expanded=\{!sidebarCollapsed\}/);
  assert.match(layout,/aria-controls="ams-desktop-sidebar-content"/);
  assert.match(layout,/kapitech_ams_sidebar_collapsed_v2/);
  assert.match(sidebar,/aria-label=\{item.label\}/);
  assert.match(css,/ams-sidebar--collapsed .ams-sidebar-profile-menu\{[\s\S]*?width:220px/);
});

test('new sidebar follows shared spacing tokens, accessible touch sizes and reduced-motion preference', async () => {
  const css=await read('src/pages/admin/AmsV2Shell.css');
  const global=await read('src/index.css');
  const layout=await read('src/pages/admin/AdminLayout.tsx');
  for(const token of [2,4,8,12,16,24,32,40,48,64,80,96,160]) assert.ok(global.includes('--ams-space-'+token+':'));
  assert.match(css,/ams-sidebar-nav-label\{white-space:normal;overflow-wrap:anywhere;line-height:1.5/);
  assert.match(css,/ams-sidebar-navigation a\[data-ams-nav-item\]\)\{min-height:48px/);
  assert.match(layout,/duration: reduceMotion \? 0 : 0\.22/);
});

test('collapsed sidebar separates logo and expand targets on a single axis without a redundant workspace tile', async () => {
  const css = await read('src/pages/admin/AmsV2Shell.css');
  const layout = await read('src/pages/admin/AdminLayout.tsx');
  assert.match(css,/aside\.ams-sidebar-expanded\.ams-sidebar--collapsed > \.ams-sidebar-brand-row\{[^}]*min-height:calc\(var\(--ams-space-48\) \+ var\(--ams-space-48\) \+ var\(--ams-space-4\) \+ var\(--ams-space-8\)\)[^}]*flex-direction:column;align-items:center/);
  assert.match(css,/ams-sidebar--collapsed \.ams-sidebar-brand-row>a\{[^}]*width:var\(--ams-space-48\)[^}]*height:var\(--ams-space-48\)/);
  assert.match(css,/ams-sidebar--collapsed \.ams-sidebar-collapse-control\{[^}]*min-width:var\(--ams-space-48\)[^}]*min-height:var\(--ams-space-48\)/);
  assert.match(css,/ams-sidebar--collapsed a\[data-ams-nav-item\]\{[^}]*width:var\(--ams-space-48\)[^}]*min-height:var\(--ams-space-48\)/);
  assert.match(css,/ams-sidebar--collapsed \.ams-sidebar-workspace\{display:none;\}/);
  assert.doesNotMatch(css,/ams-sidebar--collapsed \.ams-sidebar-brand-row>a\{display:none/);
  assert.match(layout,/aria-label="Kapitech AMS home"/);
  assert.match(layout,/sidebarCollapsed \? 'Expand sidebar' : 'Collapse sidebar'/);
});

test('shared overlay motion is functional and dark mode removes decorative glow', async () => {
  const css=await read('src/index.css');
  const dropdown=await read('src/components/ui/DropdownPortal.tsx');
  const modal=await read('src/components/ui/Modal.tsx');
  const drawer=await read('src/components/ui/Drawer.tsx');
  assert.match(css,/prefers-reduced-motion:no-preference[\s\S]*?ams-dialog-enter/);
  assert.match(css,/data-theme="dark"[\s\S]*?\.ams-notification-surface\)\s*\{\s*box-shadow:none;/);
  assert.match(dropdown,/data-ams-popover-ready=\{style.visibility === 'visible'/);
  assert.doesNotMatch(modal,/backdrop-blur/);
  assert.match(drawer,/initial=\{\{x:reduceMotion\?0:'100%'\}\}/);
});
