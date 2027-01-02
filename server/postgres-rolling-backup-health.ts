import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {isProductionRuntime} from './runtime.ts';
import type {PostgresBackupHealth} from './postgres-backup-health.ts';

const MAX_ARCHIVE=72*1024*1024, MAX_JSON=128*1024, MINUTE=60000, DAY=86400000;
const sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const iso=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const integer=(v:unknown,min=0):v is number=>Number.isSafeInteger(v)&&Number(v)>=min;
const archiveName=(v:unknown):v is string=>typeof v==='string'&&/^ams-dr-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f0-9]{8}\.kamsdr$/.test(v);
const archiveDate=(name:string)=>name.slice(7,31).replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/,'T$1:$2:$3.$4Z');
function ensure(ok:unknown, reason:string):asserts ok{if(!ok)throw Error(reason);}
function dir(p:string,production:boolean){
 const st=fs.lstatSync(p);ensure(st.isDirectory()&&!st.isSymbolicLink()&&(!production||(st.mode&0o077)===0),'Backup directory is not private.');
 ensure(path.resolve(fs.realpathSync(p))===path.resolve(p),'Backup directory resolves outside its configured path.');
}
function file(p:string,max:number,production:boolean){
 const st=fs.lstatSync(p);ensure(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=max&&(!production||(st.mode&0o077)===0),'Backup evidence file is missing or unsafe.');
 const fd=fs.openSync(p,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{const actual=fs.fstatSync(fd);ensure(actual.isFile()&&actual.size===st.size&&actual.ino===st.ino&&actual.dev===st.dev,'Backup evidence changed during verification.');const b=fs.readFileSync(fd);ensure(b.length===actual.size,'Backup evidence read was incomplete.');return b;}finally{fs.closeSync(fd);}
}
function json(p:string,production:boolean){return JSON.parse(file(p,MAX_JSON,production).toString('utf8')) as Record<string,unknown>;}
function archive(p:string,name:string,source:string,created:string,expected:string,production:boolean,expectedBytes?:number){
 ensure(archiveName(name)&&archiveDate(name)===created&&hex(expected),'Backup archive receipt is malformed.');
 const b=file(path.join(p,name),MAX_ARCHIVE,production);
 ensure((expectedBytes===undefined||b.length===expectedBytes)&&sha(b)===expected,'Encrypted backup archive checksum mismatch.');
 ensure(b.length>64&&b.subarray(0,8).toString()==='KAMS-DR1','Encrypted backup archive header mismatch.');
 const headerBytes=b.readUInt32BE(8);ensure(headerBytes>=10&&headerBytes<=16384&&12+headerBytes+16<b.length,'Encrypted backup archive header is invalid.');
 const h=JSON.parse(b.subarray(12,12+headerBytes).toString('utf8'));
 ensure(h.version===1&&h.format==='KAMS-DR1'&&h.createdAt===created&&h.source===source&&typeof h.iv==='string'&&/^[a-f0-9]{24}$/.test(h.iv)&&typeof h.wrappedKey==='string'&&Buffer.from(h.wrappedKey,'base64').length>=256,'Encrypted backup source binding invalid.');
}
function pos(name:string,fallback:number){const raw=process.env[name];return raw===undefined||raw.trim()===''?fallback:Number(raw);}
export function getRollingPostgresBackupHealth():PostgresBackupHealth{
 const now=Date.now(),provider=process.env.KAPITECH_POSTGRES_BACKUP_PROVIDER?.trim()||'unconfigured';
 const rpoMinutes=pos('KAPITECH_POSTGRES_BACKUP_RPO_MINUTES',15),rtoMinutes=pos('KAPITECH_POSTGRES_BACKUP_RTO_MINUTES',60),retentionDays=pos('KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS',35);
 const policyCompliant=integer(rpoMinutes,1)&&rpoMinutes<=15&&integer(rtoMinutes,1)&&rtoMinutes<=60&&integer(retentionDays,35);
 const result:PostgresBackupHealth={configured:false,provider,latestBackupAt:null,latestBackupSha256:null,latestBackupAgeMinutes:null,backupFresh:false,rpoMinutes,rtoMinutes,retentionDays,integrity:{valid:false,checkedAt:new Date(now).toISOString(),latestBackupAt:null,restoreVerifiedAt:null,restoreVerified:false,restoreBackupSha256:null,restoreMatchesLatestBackup:false,evidenceVerified:false,restoreElapsedSeconds:null,retentionEvidenceDays:null,policyCompliant,restorePolicy:'weekly-restore',latestArchiveVerified:false,retentionPolicyVerified:false,retentionObservedDays:null,retentionWindowObserved:false}};
 try{
  ensure(policyCompliant&&provider!=='unconfigured','Backup policy must meet RPO 15 minutes, RTO 60 minutes and 35 day retention.');
  const root=process.env.KAPITECH_POSTGRES_BACKUP_RUNTIME_DIR?.trim()||'',source=process.env.KAPITECH_POSTGRES_BACKUP_SOURCE_ID?.trim()||'',production=isProductionRuntime();
  ensure(path.isAbsolute(root)&&/^[a-z0-9]{20}$/.test(source),'Backup runtime or source binding is not configured.');
  if(production){const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');ensure(u.hostname==='db.'+source+'.supabase.co'||(u.hostname.endsWith('.pooler.supabase.com')&&decodeURIComponent(u.username).endsWith('.'+source)),'Backup source does not match the configured database.');dir(path.dirname(root),true);}
  dir(root,production);const snapshots=path.join(root,'snapshots');dir(snapshots,production);
  const receipt=json(path.join(root,'latest-backup.json'),production);
  ensure(receipt.version===1&&receipt.status==='encrypted_native_backup_verified'&&receipt.source===source&&receipt.backupIntegrityVerified===true&&iso(receipt.latestBackupAt)&&iso(receipt.finishedAt)&&hex(receipt.sha256)&&archiveName(receipt.archive)&&integer(receipt.bytes,64)&&integer(receipt.tables,1)&&integer(receipt.rows)&&integer(receipt.migrations,1)&&integer(receipt.vaultObjects)&&typeof receipt.pgVersion==='string'&&/^17\d{4}$/.test(receipt.pgVersion)&&integer(receipt.retentionPolicyDays,retentionDays),'Latest backup receipt is invalid.');
  const cutoff=Date.parse(receipt.latestBackupAt),finished=Date.parse(receipt.finishedAt);
  result.latestBackupAt=receipt.latestBackupAt;result.latestBackupSha256=receipt.sha256;result.latestBackupAgeMinutes=Math.round((now-cutoff)/MINUTE);result.integrity.latestBackupAt=receipt.latestBackupAt;
  result.backupFresh=cutoff<=finished&&finished<=now&&now-cutoff<=rpoMinutes*MINUTE;
  ensure(result.backupFresh,'The latest encrypted backup is outside the configured RPO.');
  const failure=path.join(root,'last-failure.json');
  if(fs.existsSync(failure)){const f=json(failure,production);ensure(iso(f.at)&&Date.parse(f.at)<finished,'The last scheduled backup failed or its failure receipt is invalid.');}
  archive(snapshots,receipt.archive,source,receipt.latestBackupAt,receipt.sha256,production,receipt.bytes);result.integrity.latestArchiveVerified=true;
  // The no-prune worker keeps archives. Distinguish configured retention from elapsed observed history.
  result.integrity.retentionPolicyVerified=true;
  const points=fs.readdirSync(snapshots).filter(archiveName).map(n=>Date.parse(archiveDate(n))).filter(t=>Number.isFinite(t)&&t<=now).sort((a,b)=>a-b);
  const oldest=points[0];result.integrity.retentionObservedDays=oldest===undefined?null:Math.floor((now-oldest)/DAY);
  const threshold=now-retentionDays*DAY,window=points.filter(t=>t>=threshold-rpoMinutes*MINUTE);
  result.integrity.retentionWindowObserved=window.length>1&&window[0]<=threshold&&window[window.length-1]>=now-rpoMinutes*MINUTE&&window.slice(1).every((t,i)=>t-window[i]<=rpoMinutes*MINUTE);
  // Observed filenames are not independent verification of all retained archives.
  const proofFile=process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE?.trim()||'',expectedProof=process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256?.trim()||'';
  ensure(path.resolve(proofFile)===path.join(root,'reviewed-restore.json')&&hex(expectedProof),'Reviewed weekly restore evidence is not configured.');
  const bytes=file(proofFile,MAX_JSON,production);ensure(sha(bytes)===expectedProof,'Reviewed weekly restore evidence checksum mismatch.');
  const e=JSON.parse(bytes.toString('utf8')) as Record<string,unknown>;
  ensure(e.version===2&&e.sourceEnvironment===(production?'production':'test')&&e.restoreEnvironment==='isolated'&&e.ownerReviewed===true&&iso(e.reviewedAt)&&e.provider===provider&&e.source===source&&e.status==='actual_cron_snapshot_restore_pass'&&archiveName(e.archive)&&hex(e.encryptedSha256)&&iso(e.backupCreatedAt)&&iso(e.restoreStartedAt)&&iso(e.restoreCompletedAt)&&integer(e.elapsedMs)&&integer(e.tables,1)&&integer(e.rowDigestsMatch,1)&&e.rowDigestsMatch===e.tables&&integer(e.rows)&&integer(e.migrationCount,1)&&e.migrationCount===receipt.migrations&&e.rls===e.tables&&integer(e.auditChecked,1)&&e.auditValid===true&&e.schemaIsolationValid===true&&e.globalDefaultAclReconstructedFromVerifiedMigration059===true&&e.oldSessionsRevoked===true&&e.applicationKeyAndMfaVerified===true&&e.documentObjectsVerified===true&&integer(e.documentObjectCount)&&e.loopbackAppReady===true&&e.protectedEndpoint401===true,'Weekly restore evidence is incomplete or not bound to this source and migration version.');
  const done=Date.parse(e.restoreCompletedAt),started=Date.parse(e.restoreStartedAt),created=Date.parse(e.backupCreatedAt);
  result.integrity.restoreVerifiedAt=e.restoreCompletedAt;result.integrity.restoreBackupSha256=e.encryptedSha256;result.integrity.restoreMatchesLatestBackup=e.encryptedSha256===receipt.sha256;result.integrity.restoreElapsedSeconds=e.elapsedMs/1000;
  ensure(created<=started&&started<=done&&done<=Date.parse(e.reviewedAt)&&Date.parse(e.reviewedAt)<=now&&now-created<=7*DAY&&now-done<=7*DAY&&done-started===e.elapsedMs&&e.elapsedMs<=rtoMinutes*MINUTE,'Weekly restore is stale or exceeds the configured RTO.');
  archive(snapshots,e.archive,source,e.backupCreatedAt,e.encryptedSha256,production);
  result.integrity.evidenceVerified=true;result.integrity.restoreVerified=true;result.configured=true;result.integrity.valid=true;
 }catch(e){result.integrity.reason=e instanceof Error&&/^(Backup |Encrypted |Latest |The latest |The last |Reviewed |Weekly )/.test(e.message)?e.message:'Backup or weekly restore evidence could not be verified.';}
 return result;
}
