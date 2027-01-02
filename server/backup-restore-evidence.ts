import crypto from 'node:crypto';
import fs from 'node:fs';
import {isProductionRuntime} from './runtime.ts';

export type RestoreEvidence={
 version:1;environment:'test'|'production';provider:string;backupSha256:string;
 backupCreatedAt:string;restoreStartedAt:string;restoreCompletedAt:string;retentionDays:number;
 tableCount:number;schemaMigrationCount:number;rowCount:number;
 tablesMatch:boolean;rowsMatch:boolean;migrationsMatch:boolean;documentObjectsVerified:boolean;
 auditChainVerified:boolean;schemaIsolationVerified:boolean;oldSessionsRevoked:boolean;
};
export function verifyRestoreEvidence(raw:Buffer,expectedSha:string,expected:{provider:string;backupSha256:string;backupCreatedAt:string;restoreVerifiedAt:string;production:boolean;now:number}){
 const rejected={valid:false,elapsedSeconds:null as number|null,retentionDays:null as number|null,reason:'Restore review evidence is missing or invalid.'};
 if(!raw.length||raw.length>128*1024||!/^[a-f0-9]{64}$/.test(expectedSha)||crypto.createHash('sha256').update(raw).digest('hex')!==expectedSha)return rejected;
 try{
  const e=JSON.parse(raw.toString('utf8')) as RestoreEvidence;
  const start=Date.parse(e.restoreStartedAt),end=Date.parse(e.restoreCompletedAt),created=Date.parse(e.backupCreatedAt);
  const checks=['tablesMatch','rowsMatch','migrationsMatch','documentObjectsVerified','auditChainVerified','schemaIsolationVerified','oldSessionsRevoked'] as const;
  const shape=e.version===1&&e.environment===(expected.production?'production':'test')&&e.provider===expected.provider&&e.backupSha256===expected.backupSha256&&
   created===Date.parse(expected.backupCreatedAt)&&end===Date.parse(expected.restoreVerifiedAt)&&Number.isFinite(start)&&Number.isFinite(end)&&start>=created&&end>=start&&end<=expected.now&&
   [e.tableCount,e.schemaMigrationCount].every(n=>Number.isSafeInteger(n)&&n>0)&&Number.isSafeInteger(e.rowCount)&&e.rowCount>=0&&Number.isSafeInteger(e.retentionDays)&&e.retentionDays>=35&&checks.every(key=>e[key]===true);
  if(!shape)return rejected;
  const elapsedSeconds=(end-start)/1000;
  return {valid:elapsedSeconds<=3600,elapsedSeconds,retentionDays:e.retentionDays,reason:elapsedSeconds<=3600?undefined:'Measured restore exceeds the 60 minute RTO.'};
 }catch{return rejected;}
}
export function readRestoreEvidence(expected:{provider:string;backupSha256:string;backupCreatedAt:string;restoreVerifiedAt:string;now:number}){
 const filename=process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE?.trim()||'';
 const expectedSha=process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256?.trim()||'';
 let fd:number|undefined;
 try{
  if(!filename)throw Error();
  fd=fs.openSync(filename,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.size>128*1024)throw Error();
  return verifyRestoreEvidence(fs.readFileSync(fd),expectedSha,{...expected,production:isProductionRuntime()});
 }catch{return {valid:false,elapsedSeconds:null,retentionDays:null,reason:'Restore review evidence is missing or invalid.'};}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
