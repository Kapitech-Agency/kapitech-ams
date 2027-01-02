import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import test from 'node:test';
import {approvedRehearsalTarget,inspectRehearsalArtifact,snapshotRehearsalArtifact} from '../server/restore-rehearsal-guard.ts';

test('restore requires dedicated loopback database, non-default port and separate production target',()=>{
 const safe='postgresql://postgres@127.0.0.1:45613/ams_stage13_rehearsal_test';
 assert.equal(approvedRehearsalTarget(safe).port,'45613');
 for(const unsafe of ['postgresql://postgres@production.example.test:45613/ams_stage13_rehearsal_test','postgresql://postgres@localhost:45613/ams_stage13_rehearsal_test','postgresql://postgres@127.0.0.1:5432/ams_stage13_rehearsal_test','postgresql://postgres@127.0.0.1:45613/postgres','postgresql://postgres@127.0.0.1:45613/ams_stage13_rehearsal_test?host=production.example.test'])
  assert.throws(()=>approvedRehearsalTarget(unsafe));
 assert.throws(()=>approvedRehearsalTarget(safe,'postgresql://production.example.test/ams_stage13_rehearsal_test'));
 assert.throws(()=>approvedRehearsalTarget(safe,'postgresql://localhost:45613/production'));
});

test('restore artifact requires exact independently verified hash, custom format and immutable snapshot',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ams-rehearsal-test-'));
 try{
  const file=path.join(dir,'backup.dump'),bytes=Buffer.from('PGDMP-synthetic-header-fixture'),hash=crypto.createHash('sha256').update(bytes).digest('hex');
  await fs.writeFile(file,bytes);
  assert.deepEqual(await inspectRehearsalArtifact(file,hash),{backupSha256:hash,backupBytes:bytes.length});
  await assert.rejects(()=>inspectRehearsalArtifact(file,''));
  await assert.rejects(()=>inspectRehearsalArtifact(file,'a'.repeat(64)),/SHA-256/);
  const stable=await snapshotRehearsalArtifact(file,hash);
  try{await fs.writeFile(file,'SELECT 1;');assert.deepEqual(await fs.readFile(stable.snapshotPath),bytes);await assert.rejects(()=>inspectRehearsalArtifact(file,hash),/custom-format/);}finally{await stable.cleanup();}
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('CLI requires confirmed isolated cluster, checks empty scope and migration checksums',async()=>{
 const s=await fs.readFile('scripts/postgres-restore-rehearsal.ts','utf8');
 for(const token of ['KAPITECH_POSTGRES_REHEARSAL_ISOLATED_CLUSTER','KAPITECH_POSTGRES_REHEARSAL_EXPECTED_SHA256','Restore rehearsal target must be an empty PostgreSQL database','migrationChecksumsVerified','loadPostgresMigrations','--single-transaction','pg_restore'])assert.ok(s.includes(token));
});

test('restore rejects symbolic links during both inspection and snapshot',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ams-rehearsal-link-test-'));
 try{
  const file=path.join(dir,'backup.dump'),link=path.join(dir,'link.dump'),bytes=Buffer.from('PGDMP-synthetic-link-fixture'),hash=crypto.createHash('sha256').update(bytes).digest('hex');
  await fs.writeFile(file,bytes);
  try{await fs.symlink(file,link);}catch(error){if(process.platform==='win32'&&(error as NodeJS.ErrnoException).code==='EPERM'){t.skip('Windows lacks permission to create file symlinks; run this case on a symlink-capable platform.');return;}throw error;}
  await assert.rejects(()=>inspectRehearsalArtifact(link,hash),/symbolic link/);
  await assert.rejects(()=>snapshotRehearsalArtifact(link,hash),/symbolic link/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
