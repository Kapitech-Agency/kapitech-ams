import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {canAccessAmsRoute} from '../src/lib/amsNavigationAccess';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundle=buildSync({stdin:{contents:"export {RecruitmentHistoryPreview} from './src/components/admin/cms/RecruitmentHistoryPreview'; export {CmsRegisterScope} from './src/components/admin/cms/CmsRegisterScope';",resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const compiled={exports:{} as any};const require=createRequire(import.meta.url);
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {RecruitmentHistoryPreview,CmsRegisterScope}=compiled.exports;
const {MemoryRouter}=require('react-router-dom');
const h=React.createElement;

test('Recruitment History design is available without inventing events, data or mutation controls',()=>{
 for(const isId of [false,true]){
  const html=renderToStaticMarkup(h(MemoryRouter,null,h(RecruitmentHistoryPreview,{isId,onOpenApplicants:()=>{}})));
  assert.match(html,/cms-careers-history-preview/);
  assert.ok(html.includes(isId?'Sumber riwayat belum terhubung':'History source not connected'));
  assert.match(html,/cms-careers-history-filters/);
  assert.match(html,/<table/);
  assert.doesNotMatch(html,/<tbody>|Save history|Export history/);
 }
 for(const role of ['Admin','Finance','PM','HR','Creative'] as const){
  assert.equal(canAccessAmsRoute(role as any,'/admin/cms/careers','?tab=applicants&preview=recruitment-history'),canAccessAmsRoute(role as any,'/admin/cms/careers','?tab=applicants'));
 }
});
test('All CMS pages retain the same header, register and editor primitives with saved-state scope',()=>{
 const scope=renderToStaticMarkup(h(CmsRegisterScope,{slug:'test-scope',ariaLabel:'Publication state',value:'draft',onChange:()=>{},options:[{value:'draft',label:'Drafts'}]}));
 assert.match(scope,/Saved CMS status/);assert.match(scope,/ams-cms-scope-scroll/);assert.match(scope,/aria-pressed="true"/);
 for(const file of ['Projects','Services','Insights','Testimonials','Careers']){
  const s=readFileSync(path.join(root,'src/pages/admin/AdminCms'+file+'.tsx'),'utf8');
  assert.match(s,/AdminWorkspaceBreadcrumb/);assert.match(s,/AdminFilterToolbar compactFields/);
  assert.match(s,/ams-drawer-sections ams-cms-editor/);assert.match(s,/ams-cms-register/);
 }
 const css=readFileSync(path.join(root,'src/pages/admin/AmsV2Shell.css'),'utf8');
 assert.match(css,/ams-cms-scope-scroll \.ams-dashboard-filter-group\{[^}]*flex-wrap:nowrap/);
 assert.match(css,/ams-cms-register \.ams-filter-toolbar\{[^}]*var\(--ams-v2-panel-inset\)/);
});
