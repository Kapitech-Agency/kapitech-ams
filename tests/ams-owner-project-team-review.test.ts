import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
const read=(file:string)=>fs.readFile(new URL('../'+file,import.meta.url),'utf8');
test('Project board drops on entire lane without insertion reflow and preserves guarded status mutation',async()=>{
 const source=await read('src/pages/admin/AdminProjects.tsx');
 const board=source.slice(source.indexOf('data-ams-slug="projects-board-scroll"'),source.indexOf(") : projectLayout === 'timeline'"));
 assert.match(board,/<section[\s\S]*?onDrop=\{event =>/);
 assert.match(board,/event.dataTransfer.types.includes\('text\/project-id'\)/);
 assert.doesNotMatch(board,/dragOverProjectId|rotate-\[1deg\]|border-accent\/50/);
 assert.match(board,/updateProjectStatus\(project, column.id\)/);
 assert.match(board,/updateProjectStatus\(project, nextColumn.id\)/);
 assert.match(source,/if\(\(project.executionPlanVersion\|\|project.sourceContractId\)/);
});
test('Project summary maps only authorized canonical assigned identities and records unavailable identities honestly',async()=>{
 const source=await read('src/components/admin/projects/ProjectRegistryRecords.tsx');
 assert.match(source,/project.teamMemberUserIds/);
 assert.match(source,/directory.find\(person=>person.id===id\)/);
 assert.match(source,/Assigned identity unavailable from authorized directory/);
 assert.match(source,/AvatarGroup people=\{people\}/);
 assert.match(source,/task.priority==='urgent'/);
 assert.match(source,/task.priority==='high'/);
});
test('Live record surfaces gate changed date or project scopes and avoid blanking an already authorized matching register',async()=>{
 for(const [file,scope] of [
 ['src/components/admin/team/PeopleOperationsContent.tsx','loadedScope!==scopeKey'],
 ['src/components/admin/team/TimesheetContent.tsx','loadedScope!==scopeKey'],
 ['src/components/admin/team/VendorWorkflowContent.tsx','loadedScope!==endpoint'],
 ['src/components/admin/projects/ProjectDeliveryReview.tsx','loadedProject!==project.id']
 ]) {
  const source=await read(file);
  assert.ok(source.includes(scope),file);
  assert.match(source,/setFetching\(true\)/);
  assert.match(source,/setFetching\(false\)/);
  assert.doesNotMatch(source,/setFetching\(true\);set(?:Records\(\[\]\)|Source\(null\)|Detail\(null\))/);
 }
});
