import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundle=buildSync({entryPoints:[path.join(root,'src/components/admin/AdminModulePrimitives.tsx')],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const compiled={exports:{} as any};const req=createRequire(import.meta.url);
new Function('require','module','exports',bundle.outputFiles[0].text)(req,compiled,compiled.exports);
const {AdminMetricCard,AdminTablePagination}=compiled.exports;
const {MemoryRouter}=req('react-router-dom');
const render=(C:any,p:any)=>renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(C,p)));
test('every KPI has exactly one colored indicator and a real chart only when evidence exists',()=>{
 const actual=render(AdminMetricCard,{label:'Inquiries',value:2,sparkline:[0,2],comparison:{direction:'up',tone:'success',text:'+2',label:'vs prior 30d'}});
 assert.match(actual,/data-ams-kpi-variant="chart-01"/);assert.match(actual,/data-ams-kpi-indicator="comparison"/);assert.match(actual,/data-tone="success"/);assert.match(actual,/\+2/);
 const recorded=render(AdminMetricCard,{label:'Active projects',value:3,sparkline:[0,3],context:'Actual records'});
 assert.match(recorded,/data-ams-kpi-indicator="recorded"/);assert.match(recorded,/Recorded trend/);assert.match(recorded,/Actual records/);assert.doesNotMatch(recorded.replace(/<[^>]+>/g,''),/\d+%|↑|↓/);
 const snapshot=render(AdminMetricCard,{label:'Current balance',value:'IDR 100'});
 assert.match(snapshot,/data-ams-kpi-variant="icon-01"/);assert.match(snapshot,/data-ams-kpi-indicator="snapshot"/);assert.doesNotMatch(snapshot,/class="ams-kpi-sparkline"/);
 const unavailable=render(AdminMetricCard,{label:'Unconfirmed source',value:'-'});
 assert.match(unavailable,/data-ams-kpi-indicator="unavailable"/);assert.match(unavailable,/data-tone="warning"/);assert.doesNotMatch(unavailable.replace(/<[^>]+>/g,''),/\d+%|↑|↓/);
 for(const html of [actual,recorded,snapshot,unavailable])assert.equal((html.match(/data-ams-kpi-indicator=/g)||[]).length,1);
});
test('pagination retains native current page, disabled boundaries, and a mobile page count',()=>{
 const html=render(AdminTablePagination,{total:25,page:1,pageSize:10,onPageChange:()=>{},onPageSizeChange:()=>{}});
 assert.match(html,/aria-current="page"/);assert.match(html,/data-ams-page-number="1"/);assert.match(html,/Page 1 of 3/);
 assert.match(html,/disabled=""[^>]*aria-label="Previous page"/);assert.match(html,/aria-label="Next page"/);
});
test('compact comparison uses a trend icon and a neutral zero without extra wording',()=>{
 const cases=[
 {direction:'up',tone:'neutral',text:'+2',expected:'info'},
 {direction:'down',tone:'neutral',text:'-2',expected:'info'},
 {direction:'flat',tone:'neutral',text:'0',expected:'muted'}
 ];
 for(const {expected,...comparison} of cases){
  const html=render(AdminMetricCard,{label:'Inquiries',value:2,sparkline:[0,2],comparison:{...comparison,label:'vs prior 30d'}});
  assert.match(html,/ams-kpi-trend-icon/);
  assert.match(html,new RegExp('data-tone="'+expected+'"'));
  assert.doesNotMatch(html,/zero baseline|0 change/);
 }
});
test('two-page pagination uses the same unrounded connected segments as larger registers',()=>{
 const html=render(AdminTablePagination,{total:8,page:1,pageSize:5,onPageChange:()=>{},onPageSizeChange:()=>{}});
 assert.match(html,/ams-page-button-group/);
 assert.equal((html.match(/ams-page-button--number/g)||[]).length,2);
 assert.equal((html.match(/ams-page-button--direction/g)||[]).length,2);
 const group=html.slice(html.indexOf('ams-page-button-group'));
 assert.doesNotMatch(group,/rounded-control/);
});
test('personal priorities use the canonical shared empty state',async()=>{
 const source=await import('node:fs/promises').then(fs=>fs.readFile('src/components/admin/PersonalOverview.tsx','utf8'));
 assert.match(source,/rows.length===0\?<DashboardEmptyState/);
 assert.doesNotMatch(source,/className="ams-priority-empty/);
});
test('pagination ellipsis shares the numeric segment geometry on first, middle and last pages',async()=>{
 const css=await import('node:fs/promises').then(fs=>fs.readFile('src/index.css','utf8'));
 assert.match(css,/>:is\(button\.ams-page-button--number,span\.ams-page-ellipsis\)\{[^}]*flex:0 0 36px;width:36px;min-width:36px;height:36px;min-height:36px;padding:0/);
 assert.doesNotMatch(css,/\.ams-page-ellipsis\{[^}]*width:20px/);
 for(const page of [1,5,9]){
  const html=render(AdminTablePagination,{total:100,page,pageSize:10,onPageChange:()=>{},onPageSizeChange:()=>{}});
  assert.match(html,/class="ams-page-ellipsis" aria-hidden="true"/);
  assert.match(html,/aria-current="page"/);
 }
});
