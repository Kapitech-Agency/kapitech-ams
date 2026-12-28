import assert from 'node:assert/strict';
import test from 'node:test';
import { projectServiceGuidance } from '../src/lib/projectDeliveryPresentation';
import {sortInboxMessages} from '../src/components/admin/inbox/inboxPresentation';
import type {ContactSubmission} from '../src/lib/submissions';

test('service guidance recognizes recorded creative and IT categories and leaves unmapped records unclassified',()=>{
  assert.equal(projectServiceGuidance('Creative Design').kind,'creative');
  assert.equal(projectServiceGuidance('Website Development').kind,'it');
  assert.match(projectServiceGuidance('IT Development').note,/QA\/UAT outcomes/);
  assert.equal(projectServiceGuidance('Mixed scope unknown').kind,'unclassified');
  assert.equal(projectServiceGuidance('').kind,'unclassified');
});
test('priority/date sorting changes presentation only and keeps invalid dates last',()=>{
  const rows = [{id:'late',createdAt:'2026-12-02',priority:'normal'},{id:'urgent',createdAt:'2026-12-01',priority:'urgent'},{id:'unknown',createdAt:'invalid',priority:'normal'}] as ContactSubmission[];
  assert.deepEqual(sortInboxMessages(rows,'priority').map(x=>x.id),['urgent','late','unknown']);
  assert.deepEqual(sortInboxMessages(rows,'newest').map(x=>x.id),['late','urgent','unknown']);
  assert.deepEqual(sortInboxMessages(rows,'oldest').map(x=>x.id),['urgent','late','unknown']);
  assert.deepEqual(rows.map(x=>x.id),['late','urgent','unknown']);
});

test('linked client handoff is validated against authorized records and retains existing save path',async()=>{
 const {readFile}=await import('node:fs/promises');
 const clients=await readFile('src/pages/admin/AdminClients.tsx','utf8');
 const projects=await readFile('src/pages/admin/AdminProjects.tsx','utf8');
 const inbox=await readFile('src/pages/admin/AdminInbox.tsx','utf8');
 assert.match(clients,/hasAdminPermission\('canManageProjects'\).*New linked project/);
 assert.match(projects,/clientOptions.find\(client=>client.id===requestedCreateClientId\)/);
 assert.match(projects,/current.clientId \|\| current.clientCompany \|\| current.clientName \|\| current.clientEmail \? current/);
 assert.match(projects,/onSubmit=\{saveProject\}/);
 assert.match(inbox,/case 'vendor-intake': return submissions.filter\(item => item.type === 'vendor'\)/);
 assert.doesNotMatch(inbox,/Lead Full-Stack Tech.*Senior UI\/UX Designer/);
});
