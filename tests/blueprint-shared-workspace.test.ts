import assert from 'node:assert/strict';
import test from 'node:test';
import { fitWorkspaceTabs } from '../src/lib/workspaceTabLayout';

test('workspace tabs fit available content without hiding the active destination', () => {
  assert.deepEqual(fitWorkspaceTabs([100,100,100],312,1),[0,1,2]);
  assert.deepEqual(fitWorkspaceTabs([100,100,100,100],312,3),[0,3]);
  assert.deepEqual(fitWorkspaceTabs([100,100,100,100],200,3),[3]);
  assert.deepEqual(fitWorkspaceTabs([100,100,100,100],160,3),[]);
  assert.deepEqual(fitWorkspaceTabs([100,100,100,100],0,3),[0,1,2,3]);
  assert.deepEqual(fitWorkspaceTabs([],100,0),[]);
});

import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const req = createRequire(import.meta.url);
const compiled = {exports:{} as any};
const result = buildSync({stdin:{contents:`export { AdminModuleHeader, AdminPageShell, AdminWorkspaceNavigationContext, AdminSectionTabs, AdminTablePagination } from './src/components/admin/AdminModulePrimitives';`,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,packages:'external',platform:'node',format:'cjs',loader:{'.css':'empty'},define:{'import.meta.env.PROD':'true'}});
new Function('require','module','exports',result.outputFiles[0].text)(req,compiled,compiled.exports);
const {AdminModuleHeader,AdminPageShell,AdminWorkspaceNavigationContext,AdminSectionTabs,AdminTablePagination}=compiled.exports;
const {MemoryRouter}=req('react-router-dom');
const h=React.createElement;
const items=[{key:'one',label:'Workspace one',to:'/admin/inbox?view=messages'},{key:'two',label:'Workspace two',to:'/admin/inbox?view=follow-ups'},{key:'planned',label:'Planned',to:'/admin/inbox?view=routing-templates',available:false}];
test('shared module header renders one query-aware workspace nav directly after the title, including nested detail',()=>{
  const storage = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  try {
    const html=renderToStaticMarkup(h(MemoryRouter,{initialEntries:['/admin/inbox?view=follow-ups']},h(AdminWorkspaceNavigationContext.Provider,{value:{items,activeKey:'two',moduleLabel:'Inbox'}},h(AdminPageShell,null,h('section',null,h(AdminModuleHeader,{title:'Nested detail'}),h(AdminSectionTabs,{items:items.slice(0,2),activeKey:'one',ariaLabel:'Worksheets'}))))));
    assert.equal((html.match(/aria-label="Module navigation"/g)||[]).length,1);
    assert.match(html,/Inbox <span aria-hidden="true">›<\/span> Nested detail/);
    assert.ok(html.indexOf('Nested detail')<html.indexOf('aria-label="Module navigation"'));
    assert.ok(html.indexOf('aria-label="Module navigation"')<html.indexOf('aria-label="Worksheets"'));
    const nav=html.match(/<nav[^>]*aria-label="Module navigation"[\s\S]*?<\/nav>/)?.[0]||'';
    assert.equal((nav.match(/aria-current="page"/g)||[]).length,1);
    assert.match(nav,/aria-current="page"[^>]*href="\/admin\/inbox\?view=follow-ups"|href="\/admin\/inbox\?view=follow-ups"[^>]*aria-current="page"/);
    assert.match(nav,/aria-disabled="true"/);
    assert.doesNotMatch(nav,/href="\/admin\/inbox\?view=routing-templates"/);
    const single=renderToStaticMarkup(h(MemoryRouter,null,h(AdminWorkspaceNavigationContext.Provider,{value:{items:items.slice(0,1),activeKey:'one'}},h(AdminModuleHeader,{title:'One workspace'}))));
    assert.doesNotMatch(single,/aria-label="Module navigation"/);
  } finally {if(storage)Object.defineProperty(globalThis,'localStorage',storage);else Reflect.deleteProperty(globalThis,'localStorage');}
});
test('empty registers do not render fake page 1 controls',()=>{
  const html=renderToStaticMarkup(h(AdminTablePagination,{total:0,page:1,pageSize:10,onPageChange:()=>{},onPageSizeChange:()=>{}}));
  assert.equal(html,'');
});

test('client editor form uses the container-width field grid rather than viewport split headings',async()=>{
  const {readFile}=await import('node:fs/promises');
  const client=await readFile('src/pages/admin/AdminClients.tsx','utf8');
  const css=await readFile('src/index.css','utf8');
  const form=client.slice(client.indexOf('<form id="client-form"'),client.indexOf('</form>',client.indexOf('<form id="client-form"')));
  assert.match(form,/ams-drawer-form-section/);
  assert.match(form,/ams-drawer-field-grid/);
  assert.doesNotMatch(form,/sm:grid-cols-\[|sm:grid-cols-2/);
  assert.match(css,/@container ams-drawer \(min-width:520px\)/);
  assert.match(css,/\.ams-drawer-body \.ams-drawer-field-grid > \*\{min-width:0\}/);
  for(const label of ['client-name','client-company','client-email','client-phone','client-status','client-projects','client-spend','client-sla','client-daily-spend','client-notes']) {
    assert.ok(form.includes(label), label+' preserved');
  }
});

test('workspace fitting stays within representative responsive content widths', () => {
  const widths = [83, 145, 138, 164, 159, 117, 122];
  for (const viewport of [1280,1100,900,600,390]) {
    const available = viewport >= 900 ? viewport - 284 : viewport - 32;
    for(let active = 0; active < widths.length; active++) {
      const chosen = fitWorkspaceTabs(widths, available, active);
      assert.equal(new Set(chosen).size, chosen.length);
      assert.deepEqual(chosen, [...chosen].sort((a,b)=>a-b));
      const total = chosen.reduce((sum,i)=>sum+widths[i],0) + Math.max(0,chosen.length-1)*6;
      const needsMore = chosen.length < widths.length;
      assert.ok(total + (needsMore ? 88 + (chosen.length ? 6 : 0) : 0) <= available);
      if (needsMore && widths[active] + 6 <= available-88) assert.ok(chosen.includes(active));
    }
  }
});

test('mid-width drawer constrains multi-column form rows and preserves previews', async()=>{
  const {readFile}=await import('node:fs/promises');
  const css=await readFile('src/index.css','utf8');
  assert.match(css, /@container ams-drawer \(min-width:520px\) and \(max-width:719px\)/);
  assert.match(css, /grid-cols-3[\s\S]*?not\(\[data-ams-drawer-preview\] \*\)\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /ams-table-pagination button \{min-height:36px; font-size:12px\}/);
});

test('Single-page register keeps count without inert pagination controls',()=>{
  const props={total:2,page:1,pageSize:10,onPageChange:()=>{},onPageSizeChange:()=>{},itemLabel:'records'};
  const small=renderToStaticMarkup(h(AdminTablePagination,props));
  assert.match(small,/Showing/);
  assert.doesNotMatch(small,/Page navigation|Previous page|Next page|Rows per page/);
  const adjustable=renderToStaticMarkup(h(AdminTablePagination,{...props,total:12,pageSize:25}));
  assert.match(adjustable,/Rows per page/);
  assert.doesNotMatch(adjustable,/Page navigation/);
  const large=renderToStaticMarkup(h(AdminTablePagination,{...props,total:25}));
  assert.match(large,/Previous page/);
  assert.match(large,/Next page/);
});

test('final visual audit keeps filter field counts, action alignment and Settings glance responsive', async () => {
  const {readFile} = await import('node:fs/promises');
  const toolbar = await readFile('src/components/admin/AdminFilterToolbar.tsx','utf8');
  const filters = await readFile('src/components/admin/AdminFilterToolbar.css','utf8');
  const workspace = await readFile('src/components/admin/OperationalWorkspace.css','utf8');
  assert.match(toolbar,/filterCount === 1 && 'ams-filter-toolbar-fields--one'/);
  assert.match(toolbar,/filterCount === 2 && 'ams-filter-toolbar-fields--two'/);
  assert.match(filters,/\.ams-filter-toolbar-fields--one \{ grid-template-columns:minmax\(0,1fr\)/);
  assert.match(filters,/\.ams-filter-toolbar-fields--two \{ grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(filters,/@media\(max-width:599px\).*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(workspace,/\.ams-admin-panel-header > div:first-child \{ flex:1 1 220px; min-width:0;/);
  assert.match(workspace,/@media \(min-width:1180px\).*ams-settings-glance-grid \{ grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(workspace,/ams-finance-taskly-lanes \{ grid-template-columns:minmax\(0,1\.8fr\) minmax\(0,1fr\); align-items:stretch;/);
});
