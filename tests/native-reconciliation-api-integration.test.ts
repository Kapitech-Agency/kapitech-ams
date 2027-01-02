import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {assertSyntheticDatabaseUrl} from '../server/synthetic-recovery-archive.ts';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {REQUIRED_RECONCILIATION_CHECKS} from '../server/reconciliation-evidence.ts';
import {NATIVE_RECONCILIATION_CHECKS} from '../server/native-reconciliation-evidence.ts';
import {migrationReleaseFingerprint,migrationReviewBinding} from '../server/migration-review-evidence.ts';
test('actual native PostgreSQL reconciliation API binds the reviewed run and fails closed on mismatch',async t=>{
 try{assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');}catch{t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {loadPostgresMigrations}=await import('../server/postgres-migrations.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default,db=getPostgresPool(),user='native-review-'+crypto.randomUUID(),id=crypto.randomUUID(),otherId=crypto.randomUUID();
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'native-review-fixture-'));
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');
 await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const saved={...process.env};
 try{
  const identity=(await db.query('SELECT datname,oid::text AS oid FROM pg_database WHERE datname=current_database()')).rows[0];
  const required=await loadPostgresMigrations(),rows=(await db.query('SELECT version,checksum FROM schema_migrations')).rows as {version:string;checksum:string}[];
  assert.equal(required.length,97);assert.equal(rows.length,97);
  const byVersion=new Map(rows.map(r=>[r.version,r.checksum.trim()])),actual=required.map(r=>({version:r.version,checksum:byVersion.get(r.version)!}));
  const databaseBinding=migrationReviewBinding(identity.datname,identity.oid),sourceSha='d'.repeat(64),checks=Object.fromEntries([...REQUIRED_RECONCILIATION_CHECKS,...NATIVE_RECONCILIATION_CHECKS].map(k=>[k,true]));
  const reference=Date.now()-1000,at=(n:number)=>new Date(reference+n*10).toISOString();
  const release=migrationReleaseFingerprint(required),applied=migrationReleaseFingerprint(actual);
  // Synthetic gate-contract fixture only. NOT an actual operator review or production attestation.
  const e={version:1,sourceKind:'postgres-native',sourceEnvironment:'test',rehearsalEnvironment:'isolated',sourceScope:'ams-database-and-required-vault-objects',sourceSha256:sourceSha,runId:id,databaseBinding,sourceMigrationCount:55,targetMigrationCount:97,sourceHistorySha256:migrationReleaseFingerprint(actual.slice(0,55)),releaseSha256:release,appliedHistorySha256:applied,sourceCutoffAt:at(1),restoreStartedAt:at(2),restoreCompletedAt:at(3),upgradeCompletedAt:at(4),targetVerifiedAt:at(90),completedAt:at(91),reviewedAt:at(92),executedBy:'synthetic-operator',reviewedBy:'synthetic-reviewer',checks};
  const raw=Buffer.from(JSON.stringify(e)),digest=crypto.createHash('sha256').update(raw).digest('hex'),filename=path.join(dir,'evidence.json');
  await fs.writeFile(filename,raw,{mode:0o600});
  const report={sourceSha256:sourceSha,databaseBinding,releaseSha256:release,appliedHistorySha256:applied,nativeEvidenceSha256:digest,checks};
  await auth.createUser({id:user,name:'Synthetic reviewer',username:user,email:user+'@example.test',passwordHash:'fixture',salt:'fixture',role:'CEO',businessRole:'CEO',...ACCESS_PROFILES.CEO,mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});
  const token=(await createSession((await auth.findUserById(user))!,'127.0.0.1','fixture')).token;
  const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api/system/production-readiness';
  async function check(expected:boolean){
   const response=await fetch(endpoint,{headers:{Cookie:'kapi_session='+token}});
   assert.equal(response.status,409);const body=await response.json();
   assert.equal(body.productionReady,false);assert.equal(body.gates.relationalReconciliation,expected,JSON.stringify(body.status.relationalReconciliation));
  }
  Object.assign(process.env,{KAPITECH_RELATIONAL_RECONCILIATION_MODE:'postgres-native',KAPITECH_RELATIONAL_RECONCILIATION_SOURCE_SHA256:sourceSha,KAPITECH_RELATIONAL_RECONCILIATION_VERIFIED_AT:at(93),KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_FILE:filename,KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256:digest});
  await check(false);
  await db.query("INSERT INTO migration_runs(id,source_kind,source_sha256,started_at,completed_at,status,report) VALUES($1,'postgres-native',$2,$3,$4,'succeeded',$5::jsonb)",[id,sourceSha,at(1),at(91),JSON.stringify(report)]);
  await check(true); // other production gates fail; no production ready claim
  process.env.KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256='a'.repeat(64);await check(false);process.env.KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256=digest;
  await db.query("INSERT INTO migration_runs(id,source_kind,source_sha256,started_at,completed_at,status,report) VALUES($1,'postgres-native',$2,$3,$4,'failed','{}')",[otherId,sourceSha,at(94),at(95)]);
  await check(false); // a newer failed run must not fall back to older success
  await db.query('DELETE FROM migration_runs WHERE id=$1',[otherId]);
  process.env.KAPITECH_RELATIONAL_RECONCILIATION_MODE='encrypted-json';await check(false); // cannot substitute native for JSON or vice versa
  t.diagnostic(JSON.stringify({productionEvidenceIssued:false,synthetic:true,strictNativeGateApiExercised:true,sourceMigrationCount:55,targetMigrationCount:97}));
 }finally{
  await new Promise<void>(r=>server.close(()=>r()));
  await db.query('DELETE FROM migration_runs WHERE id=ANY($1::uuid[])',[[id,otherId]]);await db.query('DELETE FROM sessions WHERE user_id=$1',[user]);await db.query('DELETE FROM users WHERE id=$1',[user]);await closePostgresPool();
  for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved);
  await fs.rm(dir,{recursive:true,force:true});
 }
});
