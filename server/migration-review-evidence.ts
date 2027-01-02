import crypto from 'node:crypto';
import fs from 'node:fs';
import {isAcceptedLegacyMigrationChecksum} from './postgres-migrations.ts';

export const migrationReviewBinding=(databaseName:string,databaseOid:string|number)=>crypto.createHash('sha256').update(JSON.stringify([databaseName,String(databaseOid)])).digest('hex');
export const migrationReleaseFingerprint=(migrations:{version:string;checksum:string}[])=>crypto.createHash('sha256').update(JSON.stringify(migrations.map(m=>[m.version,m.checksum]))).digest('hex');

export function verifyMigrationReviewEvidence(raw:Buffer,hash:string,expected:{version:string;applied:string;required:string;requiredCount:number;databaseBinding:string;releaseSha256:string},now=Date.now()){
 if(raw.length>128*1024||!raw.length||!/^[a-f0-9]{64}$/.test(hash)||crypto.createHash('sha256').update(raw).digest('hex')!==hash||
  !isAcceptedLegacyMigrationChecksum(expected.version,expected.applied))return false;
 try{
  const e=JSON.parse(raw.toString('utf8'));
  const timestamp=Date.parse(e.reviewedAt);
  return e.version===expected.version&&e.appliedChecksum===expected.applied&&e.requiredChecksum===expected.required&&e.migrationCount===expected.requiredCount&&/^[a-f0-9]{64}$/.test(expected.databaseBinding)&&/^[a-f0-9]{64}$/.test(expected.releaseSha256)&&e.databaseBinding===expected.databaseBinding&&e.releaseSha256===expected.releaseSha256&&
   e.schemaParity===true&&e.articleContentParity===true&&e.identityReferencesPreserved===true&&e.testEnvironment==='isolated'&&Number.isFinite(timestamp)&&timestamp<=now;
 }catch{return false;}
}
export function hasReviewedMigrationVariant(expected:{version:string;applied:string;required:string;requiredCount:number;databaseBinding:string;releaseSha256:string}){
 let fd:number|undefined;
 try{
  const filename=process.env.KAPITECH_MIGRATION_REVIEW_EVIDENCE_FILE?.trim(),hash=process.env.KAPITECH_MIGRATION_REVIEW_EVIDENCE_SHA256?.trim()||'';
  if(!filename)return false;
  fd=fs.openSync(filename,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size>128*1024)return false;
  return verifyMigrationReviewEvidence(fs.readFileSync(fd),hash,expected);
 }catch{return false;}finally{if(fd!==undefined)fs.closeSync(fd);}
}
