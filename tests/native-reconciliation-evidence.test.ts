import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {validateProductionEnvironment} from '../scripts/validate-production-env.ts';
import {NATIVE_RECONCILIATION_CHECKS,verifyNativeReconciliationEvidence,readNativeReconciliationEvidence} from '../server/native-reconciliation-evidence.ts';
import {REQUIRED_RECONCILIATION_CHECKS} from '../server/reconciliation-evidence.ts';
import {migrationReleaseFingerprint} from '../server/migration-review-evidence.ts';
const sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
const at=(n:number)=>new Date(Date.UTC(2026,11,31,10,0,n)).toISOString();
const all=()=>Object.fromEntries([...REQUIRED_RECONCILIATION_CHECKS,...NATIVE_RECONCILIATION_CHECKS].map(k=>[k,true]));
function fixture(){
 const required=[{version:'001_init',checksum:'a'.repeat(64)},{version:'002_review',checksum:'b'.repeat(64)}];
 const applied=[...required];const sourceSha256='c'.repeat(64),databaseBinding='d'.repeat(64),id:string=crypto.randomUUID();
 const e={version:1,sourceKind:'postgres-native',sourceEnvironment:'test',rehearsalEnvironment:'isolated',sourceScope:'ams-database-and-required-vault-objects',sourceSha256,runId:id,databaseBinding,sourceMigrationCount:1,targetMigrationCount:2,sourceHistorySha256:migrationReleaseFingerprint(applied.slice(0,1)),releaseSha256:migrationReleaseFingerprint(required),appliedHistorySha256:migrationReleaseFingerprint(applied),sourceCutoffAt:at(0),restoreStartedAt:at(10),restoreCompletedAt:at(20),upgradeCompletedAt:at(30),targetVerifiedAt:at(40),completedAt:at(45),reviewedAt:at(50),executedBy:'operator-fixture',reviewedBy:'reviewer-fixture',checks:all()};
 const expected={production:false,databaseBinding,required,applied,sourceSha256,verifiedAt:at(55),targetMigrationAppliedAt:at(35),now:Date.parse(at(59)),run:{id,sourceKind:'postgres-native',status:'succeeded',rowSourceSha256:sourceSha256,completedAt:at(45),report:{sourceSha256,databaseBinding,releaseSha256:e.releaseSha256,appliedHistorySha256:e.appliedHistorySha256,checks:all(),nativeEvidenceSha256:''}}};
 return {e,expected};
}
function check(f:ReturnType<typeof fixture>){const raw=Buffer.from(JSON.stringify(f.e));const digest=sha(raw);f.expected.run.report.nativeEvidenceSha256=digest;return verifyNativeReconciliationEvidence(raw,digest,f.expected);}
test('native reconciliation is exact source, applied-history, database, release and independent review bound',()=>{
 const f=fixture();assert.equal(check(f).valid,true);
 const other=fixture();other.expected.applied[0]={version:'001_init',checksum:'e'.repeat(64)};assert.equal(check(other).valid,false);
 for(const key of ['sourceSha256','databaseBinding','releaseSha256','appliedHistorySha256','sourceHistorySha256','runId'] as const){const x=fixture();x.e[key]='f'.repeat(64);assert.equal(check(x).valid,false,key);}
 const wrongCount=fixture();wrongCount.e.sourceMigrationCount=3;assert.equal(check(wrongCount).valid,false);
 const wrongRow=fixture();wrongRow.expected.run.rowSourceSha256='e'.repeat(64);assert.equal(check(wrongRow).valid,false);
 const failed=fixture();failed.expected.run.status='failed';assert.equal(check(failed).valid,false);
 const wrongSource=fixture();wrongSource.expected.run.sourceKind='encrypted-json';assert.equal(check(wrongSource).valid,false);
 const same=fixture();same.e.reviewedBy=same.e.executedBy;assert.equal(check(same).valid,false);
 const early=fixture();early.e.restoreStartedAt=at(30);assert.equal(check(early).valid,false);
 const stale=fixture();stale.expected.targetMigrationAppliedAt=at(42);assert.equal(check(stale).valid,false);
 const premature=fixture();premature.expected.verifiedAt=at(48);assert.equal(check(premature).valid,false);
 const late=fixture();late.e.reviewedAt=at(60);assert.equal(check(late).valid,false);
 const changedRun=fixture();changedRun.expected.run.completedAt=at(44);assert.equal(check(changedRun).valid,false);
});
test('synthetic evidence cannot be production evidence; every check must be true twice',()=>{
 const f=fixture();f.expected.production=true;assert.equal(check(f).valid,false);
 for(const key of [...REQUIRED_RECONCILIATION_CHECKS,...NATIVE_RECONCILIATION_CHECKS]){
  const a=fixture();delete a.e.checks[key];assert.equal(check(a).valid,false,key);
  const b=fixture();b.expected.run.report.checks[key]=false;assert.equal(check(b).valid,false,key);
  const c=fixture();(c.e.checks as Record<string,unknown>)[key]='true';assert.equal(check(c).valid,false,key);
 }
 const x=fixture();x.e.checks.extra=true;assert.equal(check(x).valid,false);
});
test('native evidence file SHA, bounded real file and row hash must match',()=>{
 const f=fixture(),raw=Buffer.from(JSON.stringify(f.e)),digest=sha(raw);
 f.expected.run.report.nativeEvidenceSha256=digest;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-evidence-fixture-'));
 try{
  const filename=path.join(dir,'evidence.json');fs.writeFileSync(filename,raw,{mode:0o600});
  const env={KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_FILE:filename,KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256:digest};
  assert.equal(readNativeReconciliationEvidence(f.expected,env).valid,true);
  assert.equal(readNativeReconciliationEvidence(f.expected,{}).valid,false);
  assert.equal(readNativeReconciliationEvidence(f.expected,{...env,KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256:'f'.repeat(64)}).valid,false);
  f.expected.run.report.nativeEvidenceSha256='e'.repeat(64);assert.equal(readNativeReconciliationEvidence(f.expected,env).valid,false);
  f.expected.run.report.nativeEvidenceSha256=digest;
  const link=path.join(dir,'symlink');if(process.platform!=='win32'){fs.symlinkSync(filename,link);assert.equal(readNativeReconciliationEvidence(f.expected,{...env,KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_FILE:link}).valid,false);}
  fs.writeFileSync(filename,Buffer.alloc(128*1024+1));assert.equal(readNativeReconciliationEvidence(f.expected,env).valid,false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('native mode requires explicit evidence configuration and unknown mode fails closed',()=>{
 const env={KAPITECH_RELATIONAL_RECONCILIATION_MODE:'postgres-native'};
 const a=validateProductionEnvironment(env);
 assert.ok(a.errors.some(e=>e.includes('KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_FILE')));
 assert.ok(a.errors.some(e=>e.includes('KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256')));
 const b=validateProductionEnvironment({KAPITECH_RELATIONAL_RECONCILIATION_MODE:'other'});
 assert.ok(b.errors.some(e=>e.includes('KAPITECH_RELATIONAL_RECONCILIATION_MODE')));
});
