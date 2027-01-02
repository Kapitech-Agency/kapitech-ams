import crypto from 'node:crypto';
import fs from 'node:fs';
import { completeReconciliationChecks, validReconciliationTime } from './reconciliation-evidence.ts';
import { migrationReleaseFingerprint } from './migration-review-evidence.ts';

/** An explicitly reviewed native PostgreSQL cutover cannot be represented as an
 * encrypted JSON import. Require both an independently retained evidence file
 * and an actual migration_runs row bound to this exact database/release/history.
 * This verifier never creates or signs evidence, nor modifies the database. */
export const NATIVE_RECONCILIATION_CHECKS = [
  'sourceSnapshotIntegrity', 'nativeRestoreComplete', 'sourceTableParity',
  'sourceRowDigestParity', 'sourceAclParity', 'sourceSequenceParity',
  'migrationHistoryPreserved', 'targetSchemaIsolation', 'targetRelationalIntegrity',
  'cmsIdentityPreserved', 'sourceLedgerReconciled', 'documentVaultVerified',
  'independentReview'
] as const;
const SHA=/^[a-f0-9]{64}$/;
const hash=(value:Buffer)=>crypto.createHash('sha256').update(value).digest('hex');
type Migration={version:string;checksum:string};
type NativeRun={id:string;sourceKind:string;status:string;rowSourceSha256:string;completedAt:string;report:unknown};
type Expected={production:boolean;databaseBinding:string;required:Migration[];applied:Migration[];sourceSha256:string;verifiedAt:string;targetMigrationAppliedAt:string;run:NativeRun;now:number};
type Result={valid:boolean;reason?:string;sourceBound:boolean;historyBound:boolean;reviewBound:boolean};
const rejected=(reason='Native PostgreSQL reconciliation evidence is missing or invalid.'):Result=>({valid:false,reason,sourceBound:false,historyBound:false,reviewBound:false});
const plainObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
function exactChecks(value:unknown){
 if(!completeReconciliationChecks(value))return false;
 const checks=value as Record<string,unknown>;
 return NATIVE_RECONCILIATION_CHECKS.every(key=>Object.hasOwn(checks,key)&&checks[key]===true);
}
function nonemptyIdentity(value:unknown):value is string{
 return typeof value==='string'&&value.trim()===value&&value.length>=1&&value.length<=128;
}
function chronology(values:unknown[],now:number):boolean{
 if(!values.every(v=>typeof v==='string'))return false;
 const ms=(values as string[]).map(Date.parse);
 return ms.every((v,i)=>Number.isFinite(v)&&v<=now&&(i===0||v>=ms[i-1]));
}
export function verifyNativeReconciliationEvidence(raw:Buffer,evidenceSha256:string,expected:Expected):Result{
 if(!raw.length||raw.length>128*1024||!SHA.test(evidenceSha256)||hash(raw)!==evidenceSha256||!SHA.test(expected.databaseBinding)||!SHA.test(expected.sourceSha256))return rejected();
 try{
  const e=JSON.parse(raw.toString('utf8'));const report=expected.run.report;
  if(!plainObject(e)||!plainObject(report))return rejected();
  if(e.version!==1||e.sourceKind!=='postgres-native'||e.sourceEnvironment!==(expected.production?'production':'test')||e.rehearsalEnvironment!=='isolated'||e.sourceScope!=='ams-database-and-required-vault-objects')return rejected();
  const sourceBound=e.sourceSha256===expected.sourceSha256&&expected.run.sourceKind==='postgres-native'&&expected.run.status==='succeeded'&&
   expected.run.rowSourceSha256===expected.sourceSha256&&report.sourceSha256===expected.sourceSha256&&report.nativeEvidenceSha256===evidenceSha256&&
   e.runId===expected.run.id&&e.databaseBinding===expected.databaseBinding&&report.databaseBinding===expected.databaseBinding;
  if(!sourceBound)return rejected('Native reconciliation source or target binding is invalid.');
  // Build the applied sequence in the exact runtime-loader order, not caller order.
  const required=expected.required,byVersion=new Map(expected.applied.map(m=>[m.version,m.checksum]));
  if(!required.length||new Set(required.map(x=>x.version)).size!==required.length||byVersion.size!==required.length||expected.applied.length!==required.length||!required.every(x=>SHA.test(x.checksum)&&SHA.test(byVersion.get(x.version)||'')))return rejected();
  const actual=required.map(m=>({version:m.version,checksum:byVersion.get(m.version)!}));
  const sourceCount=Number(e.sourceMigrationCount);
  if(!Number.isSafeInteger(sourceCount)||e.sourceMigrationCount!==sourceCount||sourceCount<1||sourceCount>required.length||e.targetMigrationCount!==required.length)return rejected();
  const release=migrationReleaseFingerprint(required),applied=migrationReleaseFingerprint(actual),source=migrationReleaseFingerprint(actual.slice(0,sourceCount));
  const historyBound=e.releaseSha256===release&&e.appliedHistorySha256===applied&&e.sourceHistorySha256===source&&report.releaseSha256===release&&report.appliedHistorySha256===applied;
  if(!historyBound)return rejected('Native reconciliation migration history or release binding is invalid.');
  // The sign-off must follow the real source cutoff, isolated restore, upgrade,
  // production cutover verification and completion recorded by the DB operator.
  if(!chronology([e.sourceCutoffAt,e.restoreStartedAt,e.restoreCompletedAt,e.upgradeCompletedAt,e.targetVerifiedAt,e.completedAt,e.reviewedAt,expected.verifiedAt],expected.now)||
    typeof e.completedAt!=='string'||Date.parse(e.completedAt)!==Date.parse(expected.run.completedAt)||
    typeof e.targetVerifiedAt!=='string'||!Number.isFinite(Date.parse(expected.targetMigrationAppliedAt))||Date.parse(e.targetVerifiedAt)<Date.parse(expected.targetMigrationAppliedAt)||
    !validReconciliationTime(expected.run.completedAt,expected.verifiedAt,expected.now)||
    !nonemptyIdentity(e.executedBy)||!nonemptyIdentity(e.reviewedBy)||e.executedBy===e.reviewedBy)return rejected('Native reconciliation chronology or independent review is invalid.');
  // Every existing check and native-specific check must be explicit literal true
  // in BOTH the evidence file and the reviewed database record. No truthy strings.
  if(!exactChecks(e.checks)||!exactChecks(report.checks))return rejected('Native reconciliation checks are incomplete.');
  const a=Object.keys(e.checks as Record<string,unknown>).sort(),b=Object.keys(report.checks as Record<string,unknown>).sort();
  if(JSON.stringify(a)!==JSON.stringify(b))return rejected('Native reconciliation evidence and run checks differ.');
  return {valid:true,sourceBound:true,historyBound:true,reviewBound:true};
 }catch{return rejected();}
}
export function readNativeReconciliationEvidence(expected:Expected,env:NodeJS.ProcessEnv=process.env):Result{
 const filename=env.KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_FILE?.trim(),digest=env.KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256?.trim()||'';
 let fd:number|undefined;
 try{
  if(!filename||!SHA.test(digest))return rejected();
  fd=fs.openSync(filename,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  const st=fs.fstatSync(fd);if(!st.isFile()||!st.size||st.size>128*1024)return rejected();
  // Bound the read even if a file is modified after fstat.
  const raw=Buffer.alloc(st.size+1);
  let offset=0;while(offset<raw.length){const n=fs.readSync(fd,raw,offset,raw.length-offset,null);if(!n)break;offset+=n;}
  if(offset!==st.size)return rejected();
  return verifyNativeReconciliationEvidence(raw.subarray(0,offset),digest,expected);
 }catch{return rejected();}finally{if(fd!==undefined)fs.closeSync(fd);}
}
