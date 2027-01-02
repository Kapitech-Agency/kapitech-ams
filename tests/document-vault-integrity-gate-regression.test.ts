import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('Production readiness verifies private document objects, not only database metadata', () => {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'server/routes.ts'), 'utf8');
  const storage = fs.readFileSync(path.resolve(process.cwd(), 'server/document-storage.ts'), 'utf8');

  const health=fs.readFileSync(path.resolve(process.cwd(),'server/document-vault-health.ts'),'utf8');
  assert.ok(health.includes('documentObjectsVerified'));
  assert.ok(health.includes('await storage.get('));
  assert.ok(health.includes('decryptPrivateDocument(stored.body)'));
  assert.ok(storage.includes('verify(storageKey: string, expectedSha256: string)'));
  assert.ok(storage.includes('x-amz-meta-storage-sha256'));
});


test('PostgreSQL document removal archives metadata and retains immutable objects',()=>{
 const route=fs.readFileSync('server/routes.ts','utf8');
 const repo=fs.readFileSync('server/postgres-document-repository.ts','utf8');
 const start=route.indexOf("apiRouter.delete('/documents/:id'");
 const block=route.slice(start,route.indexOf("  const storageKey",start));
 assert.match(block,/postgresDocumentRepository\.delete\(/);
 assert.doesNotMatch(block,/getDocumentStorage\(\)\.delete/);
 assert.match(repo,/UPDATE documents SET status='archived'/);
 assert.match(repo,/UPDATE document_file_objects SET state='retired'/);
});
