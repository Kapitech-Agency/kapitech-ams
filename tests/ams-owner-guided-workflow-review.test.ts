import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const read=(file:string)=>fs.readFile(new URL('../'+file,import.meta.url),'utf8');
test('Canonical project drafts resume at first incomplete step and retain explicit review outcomes',async()=>{
 const source=await read('src/components/admin/projects/GuidedProjectCreation.tsx');
 assert.match(source,/reasonFor\(d.payload,index\)/);
 assert.match(source,/S\(missing<0\?steps.length-1:missing\)/);
 assert.match(source,/FinanceGuideHeader steps=\{steps\}/);
 assert.match(source,/Save draft & close/);
 assert.match(source,/Creates one planning project. No invoice, payment, active assignment or automatic ledger posting/);
});
test('Normal time entry is integrated with requested task stage and the recap has no new-entry action',async()=>{
 const time=await read('src/pages/admin/AdminTimeLogs.tsx');
 const task=await read('src/pages/admin/AdminProjects.tsx');
 const inline=await read('src/components/admin/tasks/InlineTaskTime.tsx');
 assert.match(time,/Open Tasks & Execution/);
 assert.doesNotMatch(time,/>Add time entry<|onClick=\{\(\) => setFormOpen\(true\)\}/);
 assert.match(task,/status: timeHandoffStatus&&editingTask\?editingTask.status:taskDraft.status/);
 assert.match(task,/setInlineTimePrompt\(\{id:persistedTask.id/);
 assert.match(inline,/inlineTime:time/);
 assert.match(inline,/Defer & continue/);
});
test('Client and prospect editors walk through required fields and review using actual existing submit APIs',async()=>{
 const clients=await read('src/pages/admin/AdminClients.tsx');
 const sales=await read('src/pages/admin/AdminSales.tsx');
 assert.match(clients,/clientGuideSteps=\['Contact & company','Account context','Review & save'\]/);
 assert.match(clients,/FinanceStep index=\{2\}/);
 assert.match(clients,/onSubmit=\{handleSaveClient\}/);
 assert.match(sales,/steps=\{\['Contact','Inquiry & owner','Review prospect'\]\}/);
 assert.match(sales,/prospectStep<2/);
 assert.match(sales,/useCommercialCreationDraft\('\/api\/sales\/prospect-drafts'/);
 assert.match(sales,/prospectDraft\.submit/);assert.match(clients,/clientDraft\.submit/);
 const draft=await read('src/components/admin/CommercialCreationDraft.tsx');assert.match(draft,/method:'PUT'/);assert.match(draft,/method:'POST'/);
});
