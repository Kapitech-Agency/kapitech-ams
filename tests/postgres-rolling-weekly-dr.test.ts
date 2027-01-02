import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {getPostgresBackupHealth} from '../server/postgres-backup-health.ts';

const sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
const source='abcdefghijklmnopqrst', min=60000, day=86400000;
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ams-rolling-dr-test-'));const snapshots=path.join(root,'snapshots');fs.mkdirSync(snapshots);
 const now=Date.now(), provider='synthetic-rolling';
 function archive(t:number,id:string){
  const at=new Date(t).toISOString(), name='ams-dr-'+at.replace(/[:.]/g,'-')+'-'+id+'.kamsdr';
  const h=Buffer.from(JSON.stringify({version:1,format:'KAMS-DR1',createdAt:at,source,iv:'0'.repeat(24),wrappedKey:Buffer.alloc(256,1).toString('base64')}));
  const len=Buffer.alloc(4);len.writeUInt32BE(h.length);const b=Buffer.concat([Buffer.from('KAMS-DR1'),len,h,Buffer.alloc(50,2)]);fs.writeFileSync(path.join(snapshots,name),b);
  return {at,name,sha:sha(b),bytes:b.length,b};
 }
 const prior=archive(now-2*day,'00000001'),current=archive(now-2*min,'00000002');
 const receipt={version:1,status:'encrypted_native_backup_verified',source,latestBackupAt:current.at,finishedAt:new Date(now-min).toISOString(),archive:current.name,sha256:current.sha,bytes:current.bytes,tables:74,rows:500,migrations:97,vaultObjects:0,pgVersion:'170012',backupIntegrityVerified:true,retentionPolicyDays:35,retentionHistoryNotYetProven:true};
 const evidence={version:2,sourceEnvironment:'test',restoreEnvironment:'isolated',ownerReviewed:true,reviewedAt:new Date(now-day+1000).toISOString(),provider,source,status:'actual_cron_snapshot_restore_pass',archive:prior.name,encryptedSha256:prior.sha,backupCreatedAt:prior.at,restoreStartedAt:new Date(now-day-1000).toISOString(),restoreCompletedAt:new Date(now-day).toISOString(),elapsedMs:1000,tables:74,rows:490,migrationCount:97,rowDigestsMatch:74,rls:74,auditValid:true,auditChecked:350,schemaIsolationValid:true,globalDefaultAclReconstructedFromVerifiedMigration059:true,oldSessionsRevoked:true,applicationKeyAndMfaVerified:true,documentObjectsVerified:true,documentObjectCount:0,loopbackAppReady:true,protectedEndpoint401:true};
 const proof=path.join(root,'reviewed-restore.json'),receiptPath=path.join(root,'latest-backup.json');
 const saved={...process.env};Object.assign(process.env,{NODE_ENV:'test',KAPITECH_DATA_SOURCE:'postgres',KAPITECH_POSTGRES_BACKUP_POLICY:'weekly-restore',KAPITECH_POSTGRES_BACKUP_RUNTIME_DIR:root,KAPITECH_POSTGRES_BACKUP_SOURCE_ID:source,KAPITECH_POSTGRES_BACKUP_PROVIDER:provider,KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE:proof,KAPITECH_POSTGRES_BACKUP_RPO_MINUTES:'15',KAPITECH_POSTGRES_BACKUP_RTO_MINUTES:'60',KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS:'35'});
 const writeReceipt=(v:object=receipt)=>fs.writeFileSync(receiptPath,JSON.stringify(v));
 const writeProof=(v:object=evidence)=>{const b=Buffer.from(JSON.stringify(v));fs.writeFileSync(proof,b);process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256=sha(b)};
 writeReceipt();writeProof();
 return {root,snapshots,receipt,evidence,now,prior,current,receiptPath,proof,writeReceipt,writeProof,clean(){for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved);fs.rmSync(root,{recursive:true,force:true})}};
}
test('rolling mode validates exact fresh bytes and a different independently restored retained archive',()=>{const f=fixture();try{const health=getPostgresBackupHealth();assert.equal(health.integrity.valid,true,health.integrity.reason);assert.equal(health.integrity.restoreMatchesLatestBackup,false);assert.equal(health.integrity.latestArchiveVerified,true);assert.equal(health.integrity.restoreVerified,true);assert.equal(health.integrity.retentionPolicyVerified,true);assert.equal(health.integrity.retentionWindowObserved,false);assert.equal(health.integrity.retentionEvidenceDays,null);}finally{f.clean()}});
test('rolling mode fails closed for current hash tampering or missing retained restore archive',()=>{const f=fixture();try{fs.writeFileSync(path.join(f.snapshots,f.current.name),Buffer.alloc(f.current.bytes));assert.equal(getPostgresBackupHealth().integrity.valid,false);fs.writeFileSync(path.join(f.snapshots,f.current.name),f.current.b);fs.unlinkSync(path.join(f.snapshots,f.prior.name));assert.equal(getPostgresBackupHealth().integrity.valid,false);}finally{f.clean()}});
test('rolling mode fails closed when receipt stale, future, failed or wrong source',()=>{const f=fixture();try{for(const receipt of [{...f.receipt,latestBackupAt:new Date(f.now-16*min).toISOString()},{...f.receipt,finishedAt:new Date(f.now+min).toISOString()},{...f.receipt,source:'zzzzzzzzzzzzzzzzzzzz'},{...f.receipt,retentionPolicyDays:34},{...f.receipt,archive:'../outside.kamsdr'}]){f.writeReceipt(receipt);assert.equal(getPostgresBackupHealth().integrity.valid,false)}f.writeReceipt();fs.writeFileSync(path.join(f.root,'last-failure.json'),JSON.stringify({at:new Date(f.now).toISOString(),code:'FAILED'}));assert.equal(getPostgresBackupHealth().integrity.valid,false);fs.writeFileSync(path.join(f.root,'last-failure.json'),JSON.stringify({at:new Date(f.now-10*min).toISOString(),code:'FAILED'}));assert.equal(getPostgresBackupHealth().integrity.valid,true);}finally{f.clean()}});
test('rolling mode rejects altered proof, stale reenactment, missing checks, migration drift and RTO breach',()=>{const f=fixture();try{fs.writeFileSync(f.proof,'tampered');assert.equal(getPostgresBackupHealth().integrity.valid,false);for(const e of [{...f.evidence,restoreCompletedAt:new Date(f.now-8*day).toISOString()},{...f.evidence,rowDigestsMatch:73},{...f.evidence,loopbackAppReady:false},{...f.evidence,protectedEndpoint401:false},{...f.evidence,migrationCount:96},{...f.evidence,encryptedSha256:'b'.repeat(64)},{...f.evidence,elapsedMs:3600001,restoreStartedAt:new Date(f.now-day-3600001).toISOString()}]){f.writeProof(e);assert.equal(getPostgresBackupHealth().integrity.valid,false)}f.writeProof();process.env.KAPITECH_POSTGRES_BACKUP_RPO_MINUTES='16';assert.equal(getPostgresBackupHealth().integrity.valid,false);}finally{f.clean()}});
