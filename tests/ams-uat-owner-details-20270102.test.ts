import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const read=(p:string)=>readFileSync(p,'utf8');
test('Sales target month uses shared required picker rather than browser-native calendar',()=>{
 const s=read('src/pages/admin/AdminSales.tsx');
 assert.match(s,/<CustomDatePicker type="month" stable required aria-label="Target month"[^>]*value={month} onChange={SetMonth}/);
 assert.doesNotMatch(s,/<input type="month"/);
});
test('standalone project and finance summaries use one shared padded card and no generated chevron',()=>{
 for(const path of ['src/pages/admin/AdminProjects.tsx','src/components/admin/projects/ProjectDeliveryWorkspaces.tsx','src/pages/admin/AdminFinanceWorkspace.tsx']){
  const s=read(path);assert.match(s,/ams-info-disclosure-card/);
 }
 const css=read('src/index.css');
 assert.match(css,/details\.ams-info-disclosure-card>summary\.ams-info-disclosure-summary\s*\{[\s\S]*?padding:12px 16px/);
 assert.match(read('src/pages/admin/AmsV2Shell.css'),/\.ams-v2-disclosure>summary:not\(\.ams-info-disclosure-summary\)::after/);
 assert.doesNotMatch(read('src/components/admin/ProjectsOverview.css'),/\.ams-projects-overview-record:not\(:last-child\)::after/);
});
test('stage control and exception signal are separate without changing transition rules',()=>{
 const s=read('src/components/admin/tasks/TaskExecutionViews.tsx');
 assert.match(s,/TaskIdentity task=\{task\} onOpen=\{props.onOpen\} \/>\{task.blocked&&<div className="ams-task-exception-signal"/);
 assert.match(s,/className="ams-task-stage-cell"><div className="ams-task-stage-control"/);
 assert.match(s,/disabled:!taskStageAllowed\(task,value\)/);
 const css=read('src/components/admin/tasks/TaskExecution.css');
 assert.match(css,/\.ams-task-stage-picker\{width:144px/);
});
test('delivery state uses an intrinsic badge instead of generic full-width row description',()=>{
 const s=read('src/components/admin/projects/ProjectDeliveryWorkspaces.tsx');
 assert.match(s,/className="ams-delivery-state-badge"/);
 const css=read('src/components/admin/projects/ProjectDeliveryWorkspaces.css');
 assert.match(css,/td:first-child > :is\(strong,span,small\)/);
 assert.match(css,/\.ams-delivery-state-badge \{display:inline-flex;width:fit-content/);
});
