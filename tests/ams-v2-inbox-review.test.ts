import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveInboxMessageSelection} from '../src/components/admin/inbox/inboxPresentation';

test('explicit inbox handoff opens only the exact authorized filtered record with its correct page',()=>{
 const records=[{id:'first',status:'new'},{id:'second',status:'new'},{id:'third',status:'in-review'}];
 assert.deepEqual(resolveInboxMessageSelection(records,'third',2),{record:records[2],page:2});
 assert.equal(resolveInboxMessageSelection(records,'unknown',2),null);
 assert.equal(resolveInboxMessageSelection(records.slice(0,2),'third',2),null);
 assert.equal(records[2].status,'in-review');
 assert.equal(resolveInboxMessageSelection([], 'first',10),null);
});
test('desktop review provides a real inline region while table and narrow views retain Drawer',async()=>{
 const source=await readFile('src/components/admin/inbox/MessageWorkspace.tsx','utf8');
 const css=await readFile('src/components/admin/inbox/MessageWorkspace.css','utf8');
 assert.match(source,/window.matchMedia\('\(min-width: 1120px\)'\)/);
 assert.match(source,/const inlineReader = wideReview && !p.table && !p.loading && !p.unavailable && !p.sourceUnavailable && p.items.length > 0/);
 assert.match(source,/\{inlineReader \? \(\s*<aside ref=\{paneRef\} className="ams-v2-message-pane"/);
 assert.match(source,/\) : <Drawer slug="inbox-message-detail-drawer"/);
 assert.match(source,/aria-haspopup=\{inlineReader \? undefined : "dialog"\}/);
 assert.match(source,/reviewCounts.*unassigned/s);
 assert.match(css,/\.ams-message-workspace.is-review-split \{\s*display:grid;grid-template-columns:minmax\(300px,.95fr\) minmax\(0,1.45fr\)/);
});
test('Dashboard displays source-bound inbound records and Inbox resolves the read-only handoff',async()=>{
 const d=await readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
 const i=await readFile('src/pages/admin/AdminInbox.tsx','utf8');
 assert.match(d,/label="Unassigned messages"/);
 assert.match(d,/inboxTriageSummary.actionable.slice\(0, 2\).map/);
 assert.match(d,/isInboxUnassigned\(lead\)\?'&saved=unassigned'/);
 assert.match(d,/['"]&message=['"]\+encodeURIComponent\(lead.id\)/);
 assert.equal((d.match(/data-ams-feature-slug="dashboard-inbox-triage"/g)||[]).length,1);
 assert.match(i,/resolveInboxMessageSelection<ContactSubmission>\(inboxListItems, requestedMessageId, pageSize\)/);
 assert.match(i,/handleSelectSubmission\(selection.record\)/);
 assert.match(i,/next.delete\('message'\)/);
 const begin=i.indexOf('const handleSelectSubmission'),end=i.indexOf('const handleConvertToClient',begin);
 assert.doesNotMatch(i.slice(begin,end),/api\.|update\(|mark.*read/i);
});
test('V2 reader puts the actual brief and scope before authorized triage fields and sizes response footer to remaining viewport',async()=>{
 const s=await readFile('src/components/admin/inbox/MessageWorkspace.tsx','utf8');
 const css=await readFile('src/components/admin/inbox/MessageWorkspace.css','utf8');
 assert.ok(s.indexOf('className="ams-message-brief"') < s.indexOf('className="ams-message-scope"') && s.indexOf('className="ams-message-scope"') < s.indexOf('className="ams-message-handling"'));
 assert.match(s,/workspace\.getBoundingClientRect\(\)\.top - scrollOwner\.getBoundingClientRect\(\)\.top \+ scrollOwner\.scrollTop/);
 assert.match(s,/scrollOwner\.clientHeight - naturalTop - bottom/);
 assert.doesNotMatch(s,/scrollOwner\??\.addEventListener\([\x27\x22]scroll/);
 assert.match(s,/--ams-v2-reader-available/);
 assert.match(css,/max-height:min\(var\(--ams-v2-reader-available,calc\(100dvh - 385px\)\),calc\(100dvh - var\(--ams-v2-page-top\) - var\(--ams-v2-page-bottom\)\)\)/);
 assert.match(css,/overscroll-behavior-y:contain/);
 assert.match(css,/ams-v2-reader-sticky-bar[\s\S]*?position:sticky/);
 assert.match(s,/readerRef.current.scrollTop = 0/);
 assert.match(s,/view:'unassigned'/);
 assert.match(s,/view:'unread'/);
});

 test('Inbox opts into stable matched select geometry, including nested periods and page size', async () => {
 const select=await readFile('src/components/ui/CustomSelect.tsx','utf8');
 const portal=await readFile('src/components/ui/DropdownPortal.tsx','utf8');
 const toolbar=await readFile('src/components/admin/inbox/InboxMessageToolbar.tsx','utf8');
 const period=await readFile('src/components/admin/AdminReportingPeriodBar.tsx','utf8');
 const css=await readFile('src/index.css','utf8');
 assert.match(toolbar,/CustomSelect stable fitMenuWidth aria-label="Sort messages"/);
 assert.match(toolbar,/CustomSelect stable fitMenuWidth slug="inbox-message-owner-filter"/);
 assert.match(select,/matchAnchorWidth=\{fitMenuWidth \|\| stable\}/);
 assert.match(select,/maxMenuHeight=\{stable \? 320 : undefined\}/);
 assert.match(portal,/menu\.scrollHeight/);
 assert.match(portal,/focus\(\{ preventScroll: true \}\)/);
 assert.match(period,/stableGeometry=\{matchDesktopWidth\}/);
 assert.match(period,/stable=\{matchDesktopWidth\}/);
 assert.match(css,/ams-stable-select-popover[\s\S]*?overflow-y:auto/);
 });

 test('Inbox compact filters keep content-sized fields and reset on the same shared baseline', async () => {
 const toolbar=await readFile('src/components/admin/inbox/InboxMessageToolbar.tsx','utf8');
 const templates=await readFile('src/components/admin/inbox/InboxRoutingTemplates.tsx','utf8');
 const shared=await readFile('src/components/admin/AdminFilterToolbar.tsx','utf8');
 const css=await readFile('src/components/admin/AdminFilterToolbar.css','utf8');
 assert.match(toolbar,/ariaLabel="Message controls" columns=\{4\} compactFields/);
 assert.match(templates,/ariaLabel="Template controls" compactFields/);
 assert.match(shared,/p\.compactFields \? "action" : "quiet"/);
 assert.match(css,/ams-filter-toolbar-panel--compact\{[\s\S]*?align-items:flex-end/);
 assert.match(css,/ams-filter-toolbar-panel--compact>\.ams-filter-toolbar-fields\{[\s\S]*?display:flex/);
 });
