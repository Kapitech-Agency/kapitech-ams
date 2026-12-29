import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {TEAM_PREVIEW_GROUPS,TEAM_PREVIEW_LABELS,teamPreviewUrl,getTeamPreviewWorksheet} from '../src/lib/teamPreviewNavigation';
import {canAccessAmsRoute} from '../src/lib/amsNavigationAccess';
import {getAmsModuleSubnavigation,isAmsModuleSubnavigationItemActive} from '../src/lib/amsModuleSubnavigation';
const read=(p:string)=>readFile(new URL('../'+p,import.meta.url),'utf8');

test('all 13 previously unavailable worksheets have distinct frontend preview routes without broadening existing module access',()=>{
 const keys=Object.values(TEAM_PREVIEW_GROUPS).flatMap(group=>group.keys);
 assert.equal(keys.length,13);
 assert.equal(new Set(keys.map(teamPreviewUrl)).size,13);
 for(const key of keys){
  const url=new URL(teamPreviewUrl(key),'https://ams.kapitech.local');
  assert.equal(getTeamPreviewWorksheet(url.pathname,url.search)?.key,key);
  assert.ok(TEAM_PREVIEW_LABELS[key]);
  for(const role of ['Admin','Finance','PM','Creative','Freelancer'] as const){
   assert.equal(canAccessAmsRoute(role,url.pathname,url.search),canAccessAmsRoute(role,url.pathname),'preview retains parent role policy');
  }
 }
 assert.equal(getTeamPreviewWorksheet('/admin/vendors','?preview=people-profiles'),null);
 assert.equal(getTeamPreviewWorksheet('/admin/team','?preview=my-timesheet'),null);
 const people=getAmsModuleSubnavigation('team','Admin').find(item=>item.key==='people-ops')!;
 assert.equal(people.to,teamPreviewUrl('people-profiles'));
 assert.equal(isAmsModuleSubnavigationItemActive(people,'/admin/team','?preview=employee-offboarding'),true);
});
test('preview routes stay inside the existing ModuleRoute guards and preview design does not call live APIs',async()=>{
 const app=await read('src/App.tsx'),preview=await read('src/components/admin/team/TeamPreviewWorkspace.tsx');
 assert.match(app,/<ModuleRoute moduleKey="timelogs" moduleLabel="Team">\s*\{getTeamPreviewWorksheet/);
 assert.match(app,/if\(getTeamPreviewWorksheet\(location.pathname,location.search\)\)return <ModuleRoute moduleKey="vendors"/);
 assert.match(app,/<ModuleRoute moduleKey="timelogs" moduleLabel="Time">\{getTeamPreviewWorksheet/);
 assert.doesNotMatch(preview,/api\.|fetch\(|localStorage|sessionStorage/);
 assert.match(preview,/Data source not connected/);
 assert.match(preview,/type="button" disabled>Save record/);
 assert.match(preview,/onSubmit=\{event=>event.preventDefault\(\)\}/);
 assert.match(preview,/ams-drawer-field-grid/);
 assert.match(preview,/CalendarPreview/);
 assert.match(preview,/AdminMetricStrip/);
 assert.match(preview,/value:'—'/);
});
test('Team worksheet content wrapper uses one shared spacing and cards align with toolbar',async()=>{
 const css=await read('src/pages/admin/AmsV2Shell.css');
 for(const file of ['AdminTeams','AdminVendors','AdminTimeLogs']){
  const s=await read('src/pages/admin/'+file+'.tsx');
  assert.match(s,/ams-team-body/);
 }
 assert.match(css,/ams-team-body,.ams-team-view\)\{display:flex;flex-direction:column;gap:var\(--ams-v2-grid-gap\)/);
 assert.match(css,/ams-team-body,.ams-team-view\)>:not\(\[hidden\]\)\{margin-block:0/);
 assert.match(css,/ams-team-body,.ams-team-view\) .ams-filter-toolbar\{padding:0;margin:0;gap:var\(--ams-v2-content-gap\)/);
});
