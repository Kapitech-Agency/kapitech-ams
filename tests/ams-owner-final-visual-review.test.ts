import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const read=(file:string)=>fs.readFile(new URL('../'+file,import.meta.url),'utf8');
test('Shared pagination retains longest page-size value at narrower content widths',async()=>{
 const source=await read('src/components/admin/AdminModulePrimitives.tsx');
 const css=await read('src/index.css');
 assert.match(source,/fitPageSizeMenuWidth = true/);
 assert.match(source,/stablePageSizeMenu = true/);
 assert.match(css,/ams-pagination-page-size>\.relative\.inline-block\{flex:0 0 auto;min-inline-size:72px/);
 assert.match(css,/ams-pagination-layout,\.ams-shell \.ams-table-pagination \.ams-pagination-controls\{flex-wrap:wrap/);
});
test('Careers and Insights keep authorized matching records on automatically triggered revalidation',async()=>{
 const careers=await read('src/pages/admin/AdminCmsCareers.tsx');
 const insights=await read('src/pages/admin/AdminCmsInsights.tsx');
 assert.match(careers,/useLiveRefresh\(\['cms','inbox'\]/);
 assert.doesNotMatch(careers,/\{isId \? 'Refresh' : 'Refresh'\}/);
 assert.match(careers,/if\(!applicantsLoaded\|\|applicantsError\)setApplicantsLoading\(true\)/);
 assert.match(insights,/load\(true\),loadTaxonomy\(\)/);
 assert.match(insights,/loadedScope!==scopeKey/);
 assert.match(insights,/setItems\(\[\]\);setTotal\(0\);setLoadedScope\(null\)/);
});
test('Settings diagnostics use real-time updates with explicit retry only for unavailable evidence',async()=>{
 const source=await read('src/pages/admin/AdminSettings.tsx');
 assert.match(source,/integrationView==='diagnostics'\)await loadDiagnostics/);
 assert.match(source,/actions=\{diagnosticsError\?<DashboardControl/);
 assert.doesNotMatch(source,/>Refresh diagnostics</);
 assert.doesNotMatch(source,/>Refresh status</);
});

test('More workspace overflow keeps its measured width and the label untruncated',async()=>{
 const css=await read('src/components/admin/OperationalWorkspace.css');
 const navigation=await read('src/components/admin/AdminModulePrimitives.tsx');
 assert.match(css,/\.ams-workspace-overflow \{ flex:0 0 88px; width:88px/);
 assert.match(css,/\.ams-workspace-overflow:not\(\.ams-workspace-overflow--current\) \.ams-workspace-more-trigger > div\.min-w-0 \{ padding-right:var\(--ams-space-4,4px\)/);
 assert.match(navigation,/fitWorkspaceTabs\(widths, container\.clientWidth - 4, allowed\.findIndex\(item => item\.key === activeKey\), 88,/);
});