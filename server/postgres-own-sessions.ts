import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import {withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';

type SessionRow={token_hash:string;created_at:Date;last_activity_at:Date;expires_at:Date;user_agent:string};
type OwnSession={id:string;device:string;createdAt:string;lastActivityAt:string;expiresAt:string;current:boolean};
type SessionResult={status:'ok';sessions:OwnSession[];revokedHash?:string}|{status:'unauthorized'|'not_found'|'current'};

function opaqueId(currentHash:string,targetHash:string){
 // The alias is scoped to the initiating session and cannot authenticate.
 return crypto.createHmac('sha256',currentHash.trim()).update('ams-own-session:v1:'+targetHash.trim()).digest('hex');
}
function coarseDevice(agent:string){
 // Fixed labels only; never reflect arbitrary agent strings, model or fingerprint.
 const browser=/Edg\//i.test(agent)?'Edge':/OPR\//i.test(agent)?'Opera':/Firefox\//i.test(agent)?'Firefox':/Chrome\//i.test(agent)?'Chrome':/Safari\//i.test(agent)?'Safari':'Browser';
 const platform=/Android/i.test(agent)?'Android':/iPhone|iPad|iPod/i.test(agent)?'iOS':/Windows/i.test(agent)?'Windows':/Macintosh|Mac OS X/i.test(agent)?'macOS':/Linux/i.test(agent)?'Linux':'Unknown platform';
 return browser+' · '+platform;
}
function project(rows:SessionRow[],currentHash:string):OwnSession[]{
 return rows.map(row=>({id:opaqueId(currentHash,row.token_hash),device:coarseDevice(row.user_agent||''),
  createdAt:new Date(row.created_at).toISOString(),lastActivityAt:new Date(row.last_activity_at).toISOString(),
  expiresAt:new Date(Math.min(new Date(row.expires_at).getTime(),new Date(row.last_activity_at).getTime()+3600000)).toISOString(),
  current:row.token_hash.trim()===currentHash.trim()}));
}
async function activeRows(db:PoolClient,userId:string,currentHash:string){
 // Same account lock order as login, credential rotation and account policy updates.
 const user=(await db.query("SELECT status,mfa_enabled FROM users WHERE id=$1 FOR UPDATE",[userId])).rows[0];
 if(!user||user.status!=='active'||user.mfa_enabled!==true)return null;
 const rows=(await db.query<SessionRow>("SELECT token_hash,created_at,last_activity_at,expires_at,user_agent FROM sessions WHERE user_id=$1 AND kind='session' AND expires_at>clock_timestamp() AND last_activity_at>clock_timestamp()-interval '1 hour' ORDER BY (token_hash=$2) DESC,last_activity_at DESC,token_hash FOR UPDATE",[userId,currentHash])).rows;
 if(!rows.some(row=>row.token_hash.trim()===currentHash.trim()))return null;
 return rows;
}
export async function listOwnSessions(userId:string,currentHash:string):Promise<SessionResult>{
 return withPostgresTransaction(async db=>{
  const rows=await activeRows(db,userId,currentHash);
  return rows?{status:'ok',sessions:project(rows,currentHash)}:{status:'unauthorized'};
 });
}
export async function revokeOtherOwnSession(userId:string,currentHash:string,alias:string,audit:AuditEntry):Promise<SessionResult>{
 return withPostgresTransaction(async db=>{
  const rows=await activeRows(db,userId,currentHash);
  if(!rows)return {status:'unauthorized'};
  const target=rows.find(row=>opaqueId(currentHash,row.token_hash)===alias);
  if(!target)return {status:'not_found'};
  if(target.token_hash.trim()===currentHash.trim())return {status:'current'};
  const changed=await db.query("DELETE FROM sessions WHERE user_id=$1 AND token_hash=$2 AND token_hash<>$3 AND kind='session' AND expires_at>clock_timestamp() AND last_activity_at>clock_timestamp()-interval '1 hour'",[userId,target.token_hash,currentHash]);
  if(changed.rowCount!==1)return {status:'not_found'};
  // No session ID, token/hash, target UA or IP in audit content.
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,ip:undefined,userAgent:undefined});
  return {status:'ok',sessions:project(rows.filter(row=>row.token_hash!==target.token_hash),currentHash),revokedHash:target.token_hash.trim()};
 });
}
