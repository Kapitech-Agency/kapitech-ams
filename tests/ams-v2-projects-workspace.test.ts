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
 assert.match(source,/<details className="ams-v2-delivery-guidance"><InfoDisclosureSummary>Workflow guidance/);
 assert.match(source,/guidance &&/);
});

 test('Projects uses the approved contextual breadcrumb, local date scope and compact registry toolbar',async()=>{
 const s=await readFile('src/pages/admin/AdminProjects.tsx','utf8');
 assert.match(s,/AdminWorkspaceBreadcrumb items=\{projectBreadcrumb\}/);
 assert.match(s,/useLiveRefresh\(\['projects','tasks','people'\]/);
 assert.match(s,/background && \(projectBusy.current/);
 assert.match(s,/scopeLabel="Portfolio dates" matchDesktopWidth/);
 assert.match(s,/ariaLabel="Project controls" compactFields/);
 assert.match(s,/scopeLabel="Project dates" matchDesktopWidth/);
 assert.match(s,/ams-projects-register-desktop/);
 assert.doesNotMatch(s,/Refresh project overview|Refresh project registry/);
 });

test('Projects task worksheets distinguish blocked scope, show contextual navigation and safely refresh reads',async()=>{
 const s=await readFile('src/components/admin/TasksWorkspace.tsx','utf8');
 assert.match(s,/AdminWorkspaceBreadcrumb items=\{\['Kapitech Agency','Projects','Tasks & Execution',taskWorkspaceLabel/);
 assert.match(s,/All blocked tasks/);
 assert.match(s,/viewRecords.length \+ ' blocked tasks'/);
 assert.match(s,/useLiveRefresh\(\['tasks','projects','people','profile'\]/);
 assert.match(s,/sequence === taskReadSequence.current/);
 assert.match(s,/background && \(taskBusy.current/);
 assert.match(s,/compactFields=\{projectsTaskWorkspace\}/);
 assert.match(s,/matchDesktopWidth=\{projectsTaskWorkspace\}/);
 assert.match(s,/stablePageSizeMenu=\{projectsTaskWorkspace\}/);
});
test('Contextual delivery worksheets have accurate first-use information and shared filter controls',async()=>{
 const s=await readFile('src/components/admin/projects/ProjectDeliveryWorkspaces.tsx','utf8');
 assert.match(s,/boundary\(worksheetLabel,requestedProject\?'Selected project unavailable':'No project records yet'/);
 assert.match(s,/nextStep\[worksheet\]/);
 assert.match(s,/slug="project-delivery-filters" compactFields/);
 assert.match(s,/stablePageSizeMenu fitPageSizeMenuWidth/);
});

test('Projects sibling routes share one lazy boundary without mounting two source consumers',async()=>{
 const app=await readFile('src/App.tsx','utf8');
 const route=await readFile('src/pages/admin/ProjectsWorkspaceRoute.tsx','utf8');
 assert.match(app,/const ProjectsWorkspace = lazyWithRetry\(/);
 assert.match(app,/<Route path="tasks" element=\{<ModuleRoute moduleKey="projects" moduleLabel="tasks"><ProjectsWorkspace \/>/);
 assert.match(app,/<Route path="projects" element=\{<ModuleRoute moduleKey="projects" moduleLabel="projects"><ProjectsWorkspace \/>/);
 assert.match(route,/useMatch\('\/admin\/tasks'\)/);
 assert.match(route,/return tasksRoute \? <TasksWorkspace \/> : <AdminProjects \/>/);
 assert.match(app,/RequireModuleAccess moduleKey=\{moduleKey\}/);
});
test('Projects loading and notification slot use stable workspace geometry',async()=>{
 const task=await readFile('src/components/admin/TasksWorkspace.tsx','utf8');
 const delivery=await readFile('src/components/admin/projects/ProjectDeliveryWorkspaces.tsx','utf8');
 const css=await readFile('src/components/admin/projects/ProjectRegistry.css','utf8');
 assert.match(task,/projectsTaskWorkspace \? \(\s*<div className="ams-task-empty" data-ams-slug="tasks-loading" aria-busy="true"/);
 assert.match(delivery,/\{\(p.projects.length>0\) && <section/);
 assert.match(delivery,/p.loading&&!p.available \? <AdminPanel className=\{panelClass\} title=\{worksheetLabel\} headerDivider=\{false\}/);
 assert.match(css,/ams-page-header-utilities:empty\{display:flex;\}/);
 assert.match(css,/min-width:40px;min-height:40px/);
});

test('Projects final polish keeps required labels inline and Resources header concise',async()=>{
 const s=await readFile('src/pages/admin/AdminProjects.tsx','utf8');
 assert.match(s,/<span>Project name <span aria-hidden="true" className="text-fg">\*<\/span><\/span><input required/);
 assert.match(s,/<span>Client company <span aria-hidden="true" className="text-fg">\*<\/span><\/span><input required/);
 assert.match(s,/Review team allocations, task ownership, and project resources\./);
});

test('Project drawer aligns all fields and uses themed suggestions without removing manual values',async()=>{
 const s=await readFile('src/pages/admin/AdminProjects.tsx','utf8');
 const css=await readFile('src/components/admin/projects/ProjectRegistry.css','utf8');
 const editable=await readFile('src/components/ui/CustomCombobox.tsx','utf8');
 assert.doesNotMatch(s,/<datalist/);
 assert.match(s,/<CustomCombobox id="project-service-category" label="Service category" value=\{projectForm.serviceCategory\}/);
 assert.match(s,/onChange=\{value=>setProjectForm\(current=>\(\{\.\.\.current,serviceCategory:value\}\)\)\}/);
 assert.match(s,/<CustomCombobox id="project-owner" label="Owner" value=\{projectForm.teamLead\}/);
 assert.match(s,/onChange=\{value=>setProjectForm\(current=>\(\{\.\.\.current,teamLead:value\}\)\)\}/);
 assert.match(s,/project-team-hint/);
 assert.match(css,/\.ams-project-editor \.ams-drawer-field-grid\{align-items:start;\}/);
 assert.match(css,/\.ams-project-form-field>:is\(input,textarea,select,\.ams-stable-select,\.ams-editable-select\)\{margin:0/);
 assert.match(editable,/role="combobox"/);
 assert.match(editable,/role="listbox"/);
 assert.match(editable,/onChange\(event.target.value\)/);
 assert.match(editable,/matchAnchorWidth stableGeometry/);
 assert.match(editable,/event.key==='ArrowDown'\|\|event.key==='ArrowUp'/);
 assert.match(editable,/event.key==='Escape'&&open/);
});

test('Projects text inputs use a single contained focus border, including editable dropdowns',async()=>{
 const css=await readFile('src/components/admin/projects/ProjectRegistry.css','utf8');
 const combo=await readFile('src/components/ui/CustomCombobox.css','utf8');
 assert.match(await readFile('src/index.css','utf8'), /border-color:var\(--ams-focus-color\) !important;\s*outline:none !important; outline-offset:0 !important; box-shadow:none !important/);
 assert.match(await readFile('src/index.css','utf8'), /\[data-ams-focus-owner="compound"\]:has\(:is\(input,textarea\):focus\)[\s\S]*?border-color:var\(--ams-focus-color\) !important/);
 assert.match(await readFile("src/components/ui/CustomCombobox.tsx","utf8"), /ams-editable-select-control" data-ams-focus-owner="compound"/);
});

test('New and Edit project dates use a shared bounded calendar inside the actual drawer',async()=>{
 const s=await readFile('src/pages/admin/AdminProjects.tsx','utf8');
 const form=s.slice(s.indexOf('<form id="projects-form"'),s.indexOf('</form>',s.indexOf('<form id="projects-form"')));
 assert.doesNotMatch(form,/type="date"/);
 assert.match(form,/<CustomDatePicker stableDrawer id="project-start-date" aria-label="Start date" value=\{projectForm.startDate\}/);
 assert.match(form,/<CustomDatePicker stableDrawer id="project-deadline" aria-label="Deadline" value=\{projectForm.targetEndDate\}/);
 assert.match(form,/startDate:value/);
 assert.match(form,/targetEndDate:value/);
 const picker=await readFile('src/components/ui/CustomDatePicker.tsx','utf8');
 assert.match(picker,/matchAnchorWidth=\{matchAnchorWidth && !stableDrawer\}/);
 assert.match(picker,/stableGeometry=\{stableDrawer \|\| stable\}/);
 assert.match(picker,/withinDrawer=\{stableDrawer\}/);
 const portal=await readFile('src/components/ui/DropdownPortal.tsx','utf8');
 assert.match(portal,/anchorRef.current\?\.closest\('\.ams-drawer, \.ams-modal'\)/);
 assert.match(portal,/position: drawer \? 'absolute' : 'fixed'/);
 assert.match(portal,/left - drawerRect.left - drawer.clientLeft/);
});
