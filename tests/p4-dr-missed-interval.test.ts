import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {getPostgresBackupHealth} from '../server/postgres-backup-health.ts';

/** Simulate an independent verifier while the backup worker is offline.
 * Test fixture only, no remote access, backup activation or notifications. */
test('Independent backup-health evaluation fails closed after a missed RPO interval', t => {
 const t0=Date.parse('2027-01-01T00:00:00.000Z');
 const sha='d'.repeat(64), next='e'.repeat(64);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ams-p4-dr-monitor-test-'));
 const filename=path.join(dir,'synthetic-review.json');
 const created=new Date(t0).toISOString(), restored=new Date(t0+30000).toISOString();
 const evidence=Buffer.from(JSON.stringify({version:1,environment:'test',provider:'synthetic-monitor',backupSha256:sha,backupCreatedAt:created,restoreStartedAt:created,restoreCompletedAt:restored,retentionDays:35,tableCount:74,schemaMigrationCount:97,rowCount:203,tablesMatch:true,rowsMatch:true,migrationsMatch:true,documentObjectsVerified:true,auditChainVerified:true,schemaIsolationVerified:true,oldSessionsRevoked:true}));
 fs.writeFileSync(filename,evidence,{mode:0o600});
 const env={NODE_ENV:'test',KAPITECH_DATA_SOURCE:'postgres',KAPITECH_POSTGRES_BACKUP_PROVIDER:'synthetic-monitor',KAPITECH_POSTGRES_BACKUP_LATEST_AT:created,KAPITECH_POSTGRES_BACKUP_LATEST_SHA256:sha,KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT:restored,KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256:sha,KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE:filename,KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256:crypto.createHash('sha256').update(evidence).digest('hex'),KAPITECH_POSTGRES_BACKUP_RPO_MINUTES:'15',KAPITECH_POSTGRES_BACKUP_RTO_MINUTES:'60',KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS:'35'};
 const saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let independentClock=t0+14*60000+59000;
 t.mock.method(Date,'now',()=>independentClock);
 try{
   const before=getPostgresBackupHealth();
   assert.equal(before.backupFresh,true);assert.equal(before.configured,true);assert.equal(before.integrity.valid,true);
   // The producer goes offline; no new receipt or metadata update occurs.
   independentClock=t0+15*60000+1000;
   const after=getPostgresBackupHealth();
   assert.equal(after.backupFresh,false);assert.equal(after.configured,false);assert.equal(after.integrity.valid,false);
   assert.match(after.integrity.reason||'',/outside the configured RPO/);
   // A newly reported receipt/hash does not make the previous restored artifact current.
   process.env.KAPITECH_POSTGRES_BACKUP_LATEST_AT=new Date(t0+15*60000).toISOString();
   process.env.KAPITECH_POSTGRES_BACKUP_LATEST_SHA256=next;
   const nextReceipt=getPostgresBackupHealth();assert.equal(nextReceipt.backupFresh,true);assert.equal(nextReceipt.integrity.restoreMatchesLatestBackup,false);assert.equal(nextReceipt.integrity.valid,false);
   delete process.env.KAPITECH_POSTGRES_BACKUP_LATEST_AT;
   const missingCutoff=getPostgresBackupHealth();assert.equal(missingCutoff.backupFresh,false);assert.equal(missingCutoff.configured,false);
   t.diagnostic(JSON.stringify({simulatedProducerOffline:true,passBeforeCutoff:true,failAfterCutoff:true,newReceiptUnrestoredRejected:true,missingTimestampRejected:true,productionReady:false}));
 }finally{t.mock.restoreAll();for(const [key,value] of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}fs.rmSync(dir,{recursive:true,force:true});}
});
