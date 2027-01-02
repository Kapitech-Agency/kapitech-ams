import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

const read=(file:string)=>fs.readFile(file,'utf8');
test('Clients sibling routes share a lazy presentation without changing module gates',async()=>{
  const app=await read('src/App.tsx');
  const workspace=await read('src/pages/admin/ClientsWorkspaceRoute.tsx');
  for(const route of ['contracts','clients/all-clients','clients/retainers','clients/sla-monitoring']){
    assert.ok(app.includes('path="'+route+'" element={<ModuleRoute moduleKey="clients"'));
  }
  for(const component of ['AdminContracts','AdminClients','AdminClientRetainers','AdminClientSlaMonitoring'])assert.ok(workspace.includes('<'+component+' />'));
  assert.match(app,/import\('\.\/pages\/admin\/ClientsWorkspaceRoute'\)/);
});
test('Clients use stable shared controls, contextual breadcrumbs, and guarded read refresh',async()=>{
  for(const page of ['AdminClients','AdminContracts','AdminClientRetainers']){
    const source=await read('src/pages/admin/'+page+'.tsx');
    assert.ok(source.includes('AdminWorkspaceBreadcrumb'));
    assert.ok(source.includes('compactFields'));
    assert.ok(source.includes('stablePageSizeMenu fitPageSizeMenuWidth'));
    assert.ok(source.includes('stableDrawer')||page==='AdminClientRetainers'&&(await read('src/components/admin/clients/ClientServiceControls.tsx')).includes('stableDrawer'));
    assert.doesNotMatch(source,/type="date(?:time-local)?"/);
    assert.match(source,/document\.visibilityState\s*!==\s*'visible'/);
    assert.match(source,/useLiveRefresh\(/);
    assert.match(source,/epoch/);
    assert.match(await read('src/lib/liveWorkspace.ts'),/removeEventListener\('visibilitychange',awake\)/);
  }
  const retainer=await read('src/pages/admin/AdminClientRetainers.tsx');
  assert.match(retainer,/RetainerCycleRegister canManage/);const controls=await read('src/components/admin/clients/ClientServiceControls.tsx');assert.match(controls,/!form.startDate\|\|!form.endDate/);
  const css=await read('src/components/admin/clients/ClientsWorkspace.css');
  assert.match(await read('src/index.css'), /border-color:var\(--ams-focus-color\) !important;\s*outline:none !important; outline-offset:0 !important; box-shadow:none !important/);
});

test('Client account status shares the form grid; agreement CTAs use sentence case',async()=>{
  const clients=await read('src/pages/admin/AdminClients.tsx');
  const section=clients.slice(clients.indexOf('<section aria-labelledby="client-account-section"'),clients.indexOf('<section aria-labelledby="client-notes-section"'));
  assert.match(section,/className="ams-drawer-field-grid">\s*<div>\s*<label htmlFor="client-status"/);
  assert.doesNotMatch(section,/max-w-sm/);
  for(const [file,label] of [['AdminContracts','contract'],['AdminClientRetainers','retainer']]){
    const source=await read('src/pages/admin/'+file+'.tsx');
    if(file==='AdminClientRetainers')assert.match(await read('src/components/admin/clients/ClientServiceControls.tsx'),/>New retainer cycle</);else assert.equal(source.split('>New '+label+'<').length-1,2);
    assert.doesNotMatch(source,/>New (Contract|Retainer)</);
  }
});

test('Directory first-use cards stretch equally and anchor the CTA independently of copy length',async()=>{
  const register=await read('src/components/admin/clients/ClientDirectoryRegister.tsx');
  const css=await read('src/components/admin/clients/ClientsWorkspace.css');
  assert.match(register,/!p.onboarding \? ' ams-v2-client-start--directory'/);
  assert.match(register,/bodyClassName="ams-v2-client-start-body"/);
  assert.match(css,/\.ams-v2-client-start--directory\{align-items:stretch;/);
  assert.match(css,/\.ams-v2-client-start-body\{display:flex;flex:1 1 auto;flex-direction:column/);
  assert.match(css,/\.ams-v2-client-start--directory \.ams-dashboard-empty__action\{grid-area:action;align-self:start;margin:0;/);
});

test('Optional client form disclosure reveals itself only inside the drawer on expansion',async()=>{
  const source=await read('src/pages/admin/AdminClients.tsx');
  assert.match(source,/data-ams-slug="client-advanced-recorded-values" onToggle=\{revealClientOptionalValues\}/);
  const helper=source.slice(source.indexOf('const revealClientOptionalValues'),source.indexOf('export const AdminClients'));
  assert.match(helper,/if \(!details.open\) return/);
  assert.match(helper,/if \(!details.isConnected \|\| !details.open\) return/);
  assert.match(helper,/details.closest<HTMLElement>\('\.ams-drawer-body'\)/);
  assert.match(helper,/drawerBody.scrollTo\(/);
  assert.match(helper,/prefers-reduced-motion/);
  assert.doesNotMatch(helper,/scrollIntoView|window.scrollTo/);
});
