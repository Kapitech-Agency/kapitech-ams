import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {TEAM_PREVIEW_GROUPS,TEAM_PREVIEW_LABELS,teamPreviewUrl} from '../src/lib/teamPreviewNavigation';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundle=buildSync({stdin:{contents:"export {TeamPreviewWorkspace} from './src/components/admin/team/TeamPreviewWorkspace';",resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const compiled={exports:{} as any};const require=createRequire(import.meta.url);
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {TeamPreviewWorkspace}=compiled.exports;
const {MemoryRouter}=require('react-router-dom');
test('connected People Operations loads canonical data while remaining preview worksheets identify unavailable data',()=>{
 const connected=new Set(['people-profiles','employee-onboarding','employee-offboarding','employment-contracts','leave-absence','people-reports','training-development','performance-reviews']);
 for(const group of Object.values(TEAM_PREVIEW_GROUPS))for(const key of group.keys){
  const html=renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[teamPreviewUrl(key)]},React.createElement(TeamPreviewWorkspace)));
  assert.ok(html.includes('team-preview-'+key),key);
  assert.ok(html.includes('ams-team-body'),key);
  assert.ok(html.includes('ams-filter-toolbar'),key);
  if(connected.has(key)){
   assert.match(html,/Loading People Operations/);assert.doesNotMatch(html,/Frontend design preview/);
  }else if(key==='availability-workload'){
   assert.match(html,/Loading capacity register/);assert.doesNotMatch(html,/Frontend design preview/);
  }else if(key==='contracts-rates'||key==='engagement-status'){
   assert.match(html,/Loading vendor workflow/);assert.doesNotMatch(html,/Frontend design preview/);
  }else if(key==='my-timesheet'||key==='timesheet-control'){
   assert.match(html,/Loading timesheet/);assert.doesNotMatch(html,/Frontend design preview/);
  }else{
   assert.ok(html.includes('Frontend design preview'),key);assert.ok(html.includes('Data source not connected'),key);
   assert.ok(html.includes('Not connected'),key);assert.ok(html.includes('<table'),key);assert.ok(html.includes('Planned workflow'),key);assert.doesNotMatch(html,/<tbody>/,'preview must not render fabricated record rows');
  }
  if(group.label==='People Operations'){assert.ok(html.includes('ams-section-tabs--scroll'));assert.doesNotMatch(html,/ams-mobile-worksheet-select/);}
  else assert.doesNotMatch(html,/ams-section-tabs--scroll/);
  if(key==='availability-workload')assert.ok(html.includes('Only approved absence dates'));
  if(key==='my-timesheet')assert.ok(html.includes('Weekly time summary'));
 }
});
