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
    assert.ok(source.includes('stableDrawer'));
    assert.doesNotMatch(source,/type="date(?:time-local)?"/);
    assert.match(source,/document\.visibilityState\s*!==\s*'visible'/);
    assert.match(source,/setInterval\(refresh,\s*30000\)/);
    assert.match(source,/epoch/);
    assert.match(source,/removeEventListener\('visibilitychange',\s*refresh\)/);
  }
  const retainer=await read('src/pages/admin/AdminClientRetainers.tsx');
  assert.match(retainer,/!retainerRenewal\)/);
  const css=await read('src/components/admin/clients/ClientsWorkspace.css');
  assert.match(css,/\.ams-client-editor :is\(input,textarea\):focus\{outline:none!important;box-shadow:none!important/);
});
