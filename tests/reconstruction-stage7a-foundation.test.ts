import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {getPostgresBackupHealth} from '../server/postgres-backup-health.ts';
import {getDocumentStorage} from '../server/document-storage.ts';

test('backup restore must follow creation and bind the same SHA-256',()=>{
 const now=Date.now(),sha='a'.repeat(64),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ams-restore-evidence-'));
 const filename=path.join(dir,'review.json');
 const created=new Date(now-60000).toISOString(),restored=new Date(now-30000).toISOString();
 const evidence=Buffer.from(JSON.stringify({version:1,environment:'test',provider:'fixture',backupSha256:sha,backupCreatedAt:created,restoreStartedAt:created,restoreCompletedAt:restored,retentionDays:35,tableCount:1,schemaMigrationCount:1,rowCount:0,tablesMatch:true,rowsMatch:true,migrationsMatch:true,documentObjectsVerified:true,auditChainVerified:true,schemaIsolationVerified:true,oldSessionsRevoked:true}));fs.writeFileSync(filename,evidence);
 const env={KAPITECH_DATA_SOURCE:'postgres',KAPITECH_POSTGRES_BACKUP_PROVIDER:'fixture',
  KAPITECH_POSTGRES_BACKUP_LATEST_AT:new Date(now-60000).toISOString(),KAPITECH_POSTGRES_BACKUP_LATEST_SHA256:sha,
  KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT:new Date(now-120000).toISOString(),KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256:sha,KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE:filename,KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256:crypto.createHash('sha256').update(evidence).digest('hex')};
 const saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 try{
  let status=getPostgresBackupHealth();assert.equal(status.backupFresh,true);assert.equal(status.integrity.restoreMatchesLatestBackup,true);assert.equal(status.integrity.restoreVerified,false);assert.equal(status.integrity.valid,false);
  process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT=new Date(now-30000).toISOString();
  status=getPostgresBackupHealth();assert.equal(status.integrity.valid,true);
  process.env.KAPITECH_POSTGRES_BACKUP_RPO_MINUTES='60';assert.equal(getPostgresBackupHealth().integrity.valid,false);delete process.env.KAPITECH_POSTGRES_BACKUP_RPO_MINUTES;
  fs.writeFileSync(filename,'tampered');assert.equal(getPostgresBackupHealth().integrity.valid,false);fs.writeFileSync(filename,evidence);
  process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256='b'.repeat(64);assert.equal(getPostgresBackupHealth().integrity.valid,false);
  process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256=sha;process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT=new Date(now+60000).toISOString();assert.equal(getPostgresBackupHealth().integrity.valid,false);
 }finally{for(const [key,val] of Object.entries(saved)){if(val===undefined)delete process.env[key];else process.env[key]=val;}fs.rmSync(dir,{recursive:true,force:true});}
});

test('S3 vault verifies actual object bytes and rejects incorrect or oversized data even when metadata claims success',async t=>{
 const env={KAPITECH_DOCUMENT_STORAGE_PROVIDER:'s3-compatible',KAPITECH_DOCUMENT_STORAGE_ENDPOINT:'https://storage.example.test',KAPITECH_DOCUMENT_STORAGE_ACCESS_KEY_ID:'synthetic',KAPITECH_DOCUMENT_STORAGE_SECRET_ACCESS_KEY:'synthetic-only',KAPITECH_DOCUMENT_STORAGE_BUCKET:'synthetic-vault'};
 const saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 const correct=Buffer.from('synthetic encrypted payload'),checksum=crypto.createHash('sha256').update(correct).digest('hex'),key='c'.repeat(64);
 let actual=Buffer.from('wrong body'),headers:Record<string,string>={'x-amz-meta-storage-sha256':checksum},calls=0;
 const mock=t.mock.method(globalThis,'fetch',async (_url:unknown,init:RequestInit)=>{calls++;assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.ok(init.signal);return new Response(actual,{status:200,headers});});
 try{
  const storage=getDocumentStorage();
  assert.equal(await storage.verify(key,checksum),false);
  actual=correct;assert.equal(await storage.verify(key,checksum),true);
  headers={...headers,'content-length':String(40*1024*1024)};assert.equal(await storage.verify(key,checksum),false);
  assert.equal(await storage.verify(key,'invalid'),false);assert.equal(calls,3);
 }finally{mock.mock.restore();for(const [key,val] of Object.entries(saved)){if(val===undefined)delete process.env[key];else process.env[key]=val;}}
});
