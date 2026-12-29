import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveTaskExecutionLayout,buildTaskExecutionLayoutHref} from '../src/lib/taskExecutionNavigation';

test('V2 project onboarding appears only for a confirmed empty canonical source and never creates simulated records',async()=>{
 const source=await readFile('src/pages/admin/AdminProjects.tsx','utf8');
 const start=await readFile('src/components/admin/projects/ProjectStartWorkspace.tsx','utf8');
 assert.match(source,/serverMode && !loading && projects.length === 0 \? <ProjectStartWorkspace/);
 assert.match(start,/No projects recorded yet/);
 assert.match(start,/canCreate&&<DashboardControl/);
 assert.match(start,/canAccess\(step.href\)&&<DashboardControl/);
 assert.match(start,/not recorded completion statuses/);
 assert.match(source,/activeProjects.slice\(\).sort\(\(left,right\)/);
 assert.match(source,/Number.isFinite\(project.progressPercent\)/);
 assert.match(source,/serverMode && projects.length > 0 \? \(\s*<details className="ams-v2-project-portfolio-context"/);
});
test('V2 task execution defaults to List, preserves explicit Board and uses role-gated visible queue tabs',async()=>{
 assert.equal(resolveTaskExecutionLayout(null),'list');
 assert.equal(resolveTaskExecutionLayout('board'),'board');
 assert.equal(resolveTaskExecutionLayout('dependencies'),'blockers');
 const path=buildTaskExecutionLayoutHref(new URLSearchParams('taskscope=my&projectContext=record-id'),'board');
 assert.match(path,/taskscope=my/);assert.match(path,/projectContext=record-id/);assert.match(path,/layout=board/);
 const s=await readFile('src/components/admin/TasksWorkspace.tsx','utf8');
 assert.match(s,/AdminSectionTabs ariaLabel="Task queue" activeKey=\{taskScope\} variant="secondary" items=\{visibleTaskTabs.map/);
 assert.match(s,/taskSourceEverLoaded && records.length > 0 \? \(\s*<details className="ams-v2-task-context"/);
});
test('V2 planning supports actual worksheet navigation with instructional guidance on demand',async()=>{
 const source=await readFile('src/components/admin/projects/ProjectDeliveryWorkspaces.tsx','utf8');
 assert.match(source,/className="ams-delivery-scope ams-v2-delivery-context"/);
 assert.match(source,/AdminSectionTabs ariaLabel="Project workspace worksheets"/);
 assert.match(source,/<details className="ams-v2-delivery-guidance"><summary>Workflow guidance/);
 assert.match(source,/guidance &&/);
});
