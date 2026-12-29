import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Render the actual UI component with the same icon alias as Vite, without requiring a CSS loader in Node.
const bundle = buildSync({ entryPoints: [path.join(root, 'src/components/admin/inbox/MessageWorkspace.tsx')], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', alias: { 'lucide-react': path.join(root, 'src/lib/untitled-ui-icon-bridge.tsx') }, loader: { '.css': 'empty' } });
const compiled = { exports: {} as any };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), compiled, compiled.exports);
const Workspace = compiled.exports.MessageWorkspace;
const { MemoryRouter } = createRequire(import.meta.url)('react-router-dom');
const noop = () => {};
const record = { id: 'qa-record', fullName: 'QA sender', email: 'qa@example.invalid', company: 'QA organization', message: 'Creative brief and API integration requirements.', services: ['Brand identity', 'Web development'], budget: 'Budget discussed at discovery', status: 'new', createdAt: '2026-10-31T09:00:00Z', priority: 'high' };
const defaults = { items: [record], selected: null, loading: false, unavailable: false, sourceEmpty: false, language: 'en', table: false, page: 1, pageSize: 10, onPage: noop, onPageSize: noop, onSelect: noop, onBack: noop, onReset: noop, onRetry: noop, onStar: noop, canManage: false, canConvert: false, converting: false, onConvert: noop, onDelete: noop, onTemplates: noop, note: '', onNote: noop, savingNote: false, onSaveNote: noop, statusControl: React.createElement('span', null, 'New'), priorityControl: React.createElement('span', null, 'High'), ownerControl: React.createElement('span', null, 'Unassigned') };
const render = (overrides = {}) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Workspace, { ...defaults, ...overrides })));

test('V2 Message reader places creative/IT brief and scope before triage ownership and notes', () => {
  const html = render({ selected: record });
  const order = ['message-brief-heading', 'Requested services', 'message-handling-heading', 'message-notes-heading'];
  for (let index = 1; index < order.length; index++) assert.ok(html.indexOf(order[index - 1]) < html.indexOf(order[index]));
  assert.match(html, /Brand identity/);
  assert.match(html, /Web development/);
  assert.match(html, /Budget discussed at discovery/);
  assert.match(html, /aria-label="Close drawer"/);
  assert.match(html, /role="dialog"/);
  assert.doesNotMatch(html, /Convert to client|aria-label="Delete message"|View linked client/);
});

test('source-empty, filtered-empty, unavailable and loading communicate different outcomes', () => {
  assert.match(render({ items: [], sourceEmpty: true }), /No messages yet/);
  assert.match(render({ items: [] }), /No matching messages/);
  const unavailable = render({ items: [], sourceEmpty: true, unavailable: true });
  assert.match(unavailable, /Inbox unavailable/);
  assert.doesNotMatch(unavailable, /No messages yet/);
  const loading = render({ items: [], loading: true });
  assert.match(loading, /Loading messages/);
  assert.doesNotMatch(loading, /No messages yet|No matching messages/);
});

test('selection and star controls are separate and the canonical message text is safely escaped', () => {
  const html = render({ items: [{ ...record, message: '<script>alert(1)</script>', starred: true }] });
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.doesNotMatch(html, /role="dialog"/);
  assert.match(html, /aria-label="Unstar QA sender"/);
  let buttonDepth = 0;
  for (const token of html.matchAll(/<\/?button\b[^>]*>/g)) {
    buttonDepth += token[0].startsWith('</') ? -1 : 1;
    assert.ok(buttonDepth >= 0 && buttonDepth <= 1, 'Selection and star buttons must never nest.');
  }
});

test('table and list show the same source record and pagination limits rendered rows', () => {
  const html = render({ table: true });
  assert.match(html, /Scrollable message table/);
  assert.match(html, /scope="col"/);
  assert.match(html, /QA sender/);
  const paged = render({ items: [record, { ...record, id: 'second', fullName: 'Second QA sender' }], pageSize: 1, page: 2 });
  assert.match(paged, /Second QA sender/);
  assert.doesNotMatch(paged, /<strong>QA sender<\/strong>/);
});

test('existing client navigation remains permission aware and pending notes cannot be submitted twice', () => {
  const selected = { ...record, convertedClientId: 'client/one' };
  assert.doesNotMatch(render({ selected }), /View linked client/);
  assert.match(render({ selected, canConvert: true }), /\/admin\/clients\?client=client%2Fone/);
  const html = render({ selected: record, canManage: true, savingNote: true, note: 'Discovery notes' });
  assert.match(html, /Saving…/);
  assert.match(html, /<textarea[^>]*disabled/);
  assert.doesNotMatch(html, /message-workspace-notes[^>]*>\s*<script>/);
});

test('Taskly Messages preserves register geometry, with split desktop review and a Drawer for table and narrow views', () => {
  const css = readFileSync(path.join(root, 'src/components/admin/inbox/MessageWorkspace.css'), 'utf8');
  assert.match(css, /@media\(min-width:1100px\)/);
  assert.match(css, /ams-message-workspace.is-review-split \{[\s\S]*?grid-template-columns:minmax\(300px,.95fr\) minmax\(0,1.45fr\)/);
  assert.match(css, /ams-message-workspace > \.ams-message-register \{ grid-column:1 \/ -1|ams-message-workspace > \.ams-message-register \{ grid-column:1\/-1/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1.55fr\) minmax\(0,.72fr\)/);
  assert.doesNotMatch(css, /has-selection > \.ams-message-register \{ display: none/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.doesNotMatch(css, /!important|#[\da-f]{3,8}\b/i);
  assert.match(render({selected:record}), /data-ams-feature-slug="inbox-message-detail-drawer"/);
  assert.match(render({selected:record,table:true}), /data-ams-feature-slug="inbox-message-detail-drawer"/);
  assert.doesNotMatch(render(),/role="dialog"|Select a conversation/);
});

test('Inbox empty and unselected states reuse the approved Overview component and compact anatomy', () => {
  const dashboard = readFileSync(path.join(root, 'src/components/admin/GlobalExecutiveDashboard.tsx'), 'utf8');
  const inbox = readFileSync(path.join(root, 'src/components/admin/inbox/MessageWorkspace.tsx'), 'utf8');
  assert.match(dashboard, /import \{ DashboardEmptyState \} from '.\/DashboardEmptyState'/);
  assert.match(inbox, /import \{ DashboardEmptyState \} from '..\/DashboardEmptyState'/);
  for (const overrides of [{ items: [], sourceEmpty: true }, { items: [], sourceEmpty: false }, { items: [], unavailable: true }, { items: [], sourceUnavailable: true }]) {
    const html = render(overrides);
    assert.match(html, /ams-dashboard-empty ams-dashboard-empty--compact/);
    assert.match(html, /ams-dashboard-empty__icon/);
    assert.match(html, /ams-dashboard-empty__eyebrow/);
    assert.match(html, /ams-dashboard-empty__title/);
    assert.match(html, /ams-dashboard-empty__description/);
    assert.match(html, /role="status"/);
    assert.doesNotMatch(html, /ams-message-state-icon|ams-message-reading-guide|Design preview/);
  }
  const noMatch = render({ items: [], sourceEmpty: false });
  assert.match(noMatch, /ams-dashboard-empty__action/);
  assert.match(noMatch, /Reset filters/);
});

test('approved commercial scan table omits long details but the existing drawer retains all data', () => {
  const scan = render({ table: true, category: 'client', commercial: true });
  assert.match(scan, /Sender[\s\S]*?Message[\s\S]*?Status[\s\S]*?Owner[\s\S]*?Source[\s\S]*?Received[\s\S]*?Saved/);
  assert.doesNotMatch(scan, /scope="col">Requested services|scope="col">Budget/);
  const detail = render({ table: true, commercial: true, category: 'client', selected: record });
  assert.match(detail, /Brand identity/);
  assert.match(detail, /Web development/);
  assert.match(detail, /Budget discussed at discovery/);
});

 test('desktop Review shows a bounded batch and Load more instead of Table pagination', () => {
  const savedWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable:true, value:{ matchMedia: () => ({matches:true}) } });
  try {
    const items = Array.from({length:45}, (_,i) => ({...record,id:'test-'+i,fullName:'QA sender '+i}));
    const review = render({items, pageSize:50});
    assert.equal((review.match(/data-message-id=/g)||[]).length, 20);
    assert.match(review,/Showing 20 of 45 messages/);
    assert.match(review,/Load more/);
    assert.doesNotMatch(review,/Rows per page|Table pagination/);
    const linked = render({items,selected:items[44],page:5});
    assert.equal((linked.match(/data-message-id=/g)||[]).length,45);
    assert.match(linked,/Showing 45 of 45 messages/);
    assert.doesNotMatch(linked,/Load more|Rows per page/);
    const table = render({items,table:true,pageSize:10});
    assert.equal((table.match(/data-message-id=/g)||[]).length,10);
    assert.match(table,/Rows per page|Table pagination/);
    assert.match(table,/ams-stable-page-size-select/);
  } finally {
    if (savedWindow) Object.defineProperty(globalThis,'window',savedWindow);
    else Reflect.deleteProperty(globalThis,'window');
  }
 });
