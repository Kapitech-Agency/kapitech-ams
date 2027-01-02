import type {PoolClient} from 'pg';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
export type CommercialDraftKind='prospect'|'client';
export type CommercialPayload=Record<string,string|number>;
const prospectFields={fullName:160,email:254,company:200,phone:80,message:3000,ownerId:120};
const clientFields={name:160,company:200,email:254,phone:40,website:2000,location:160,industry:160,status:25,contactPersonRole:160,notes:3000};
const clientNumbers={totalSpend:100000000000,projectsCount:100000,slaDailyAdSpendBudget:100000000000,currentDailyAdSpend:100000000000};
export function normalizeCommercialDraft(kind:CommercialDraftKind,raw:unknown,forcedOwner?:string):CommercialPayload{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||JSON.stringify(raw).length>20000)throw Error('COMMERCIAL_DRAFT_INVALID');
 const input=raw as Record<string,unknown>,fields:Record<string,number>=kind==='prospect'?prospectFields:clientFields,nums:Record<string,number>=kind==='client'?clientNumbers:{};
 if(Object.keys(input).some(k=>!Object.hasOwn(fields,k)&&!Object.hasOwn(nums,k)))throw Error('COMMERCIAL_DRAFT_INVALID');
 const result:CommercialPayload={};
 for(const [key,max] of Object.entries(fields)){
  const v=input[key]??'';if(typeof v!=='string'||v.length>max)throw Error('COMMERCIAL_DRAFT_INVALID');
  result[key]=v.trim();
 }
 for(const [key,max] of Object.entries(nums)){
  const v=input[key]??0;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max||(key==='projectsCount'&&!Number.isInteger(v)))throw Error('COMMERCIAL_DRAFT_INVALID');
  result[key]=Math.round(v*100)/100;
 }
 if(kind==='prospect'&&forcedOwner)result.ownerId=forcedOwner;
 if(kind==='client'&&result.status&&!['active','inactive','lead','completed','prospect','on_hold'].includes(String(result.status)))throw Error('COMMERCIAL_DRAFT_INVALID');
 return result;
}
const valid=(id:string,version:number)=>/^cdr_[A-Za-z0-9_-]{16,90}$/.test(id)&&Number.isInteger(version)&&version>=0;
export async function listCommercialDrafts(kind:CommercialDraftKind,owner:string){
 const {rows}=await getPostgresPool().query("SELECT id,kind,version,payload,updated_at FROM commercial_creation_drafts WHERE kind=$1 AND owner_user_id=$2 AND state='draft' ORDER BY updated_at DESC,id LIMIT 200",[kind,owner]);return rows;
}
export async function saveCommercialDraft(kind:CommercialDraftKind,owner:string,id:string,version:number,raw:unknown,audit:AuditEntry,forcedOwner?:string){
 if(!valid(id,version))throw Error('COMMERCIAL_DRAFT_INVALID');
 const payload=normalizeCommercialDraft(kind,raw,forcedOwner);
 return withPostgresTransaction(async db=>{
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['commercial-draft:'+id]);
  const current=(await db.query('SELECT * FROM commercial_creation_drafts WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(current&&(current.owner_user_id!==owner||current.kind!==kind))throw Error('COMMERCIAL_DRAFT_NOT_FOUND');
  if(current?.state==='consumed')throw Error('COMMERCIAL_DRAFT_CONSUMED');
  if(Number(current?.version||0)!==version){
   if(current&&Number(current.version)===version+1&&(await db.query('SELECT $1::jsonb=$2::jsonb AS identical',[JSON.stringify(current.payload),JSON.stringify(payload)])).rows[0]?.identical)return {id:current.id,kind:current.kind,version:current.version,payload:current.payload,updated_at:current.updated_at};
   throw Error('COMMERCIAL_DRAFT_VERSION_CONFLICT');
  }
  const {rows}=await db.query("INSERT INTO commercial_creation_drafts(id,owner_user_id,kind,payload) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,version=commercial_creation_drafts.version+1,updated_at=NOW() RETURNING id,kind,version,payload,updated_at",[id,owner,kind,JSON.stringify(payload)]);
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'COMMERCIAL_DRAFT_SAVED',details:'Saved private unsubmitted commercial input.'});
  return rows[0];
 });
}
export async function submitCommercialDraft<T>(kind:CommercialDraftKind,owner:string,id:string,version:number,create:(db:PoolClient,payload:CommercialPayload,ref:string)=>Promise<T>,read:(db:PoolClient,ref:string)=>Promise<T|null>,audit:AuditEntry){
 if(!valid(id,version)||version===0)throw Error('COMMERCIAL_DRAFT_INVALID');
 return withPostgresTransaction(async db=>{
  const row=(await db.query('SELECT * FROM commercial_creation_drafts WHERE id=$1 AND kind=$2 AND owner_user_id=$3 FOR UPDATE',[id,kind,owner])).rows[0];
  if(!row)throw Error('COMMERCIAL_DRAFT_NOT_FOUND');
  if(row.state==='consumed'){
   if(Number(row.version)!==version+1)throw Error('COMMERCIAL_DRAFT_VERSION_CONFLICT');
   const record=await read(db,String(row.consumed_ref));if(!record)throw Error('COMMERCIAL_DRAFT_RECORD_UNAVAILABLE');
   return {record,replayed:true};
  }
  if(Number(row.version)!==version)throw Error('COMMERCIAL_DRAFT_VERSION_CONFLICT');
  const ref=(kind==='prospect'?'lead_':'cli_')+id.slice(4);
  const record=await create(db,row.payload,ref);
  await db.query("UPDATE commercial_creation_drafts SET state='consumed',consumed_ref=$2,payload='{}'::jsonb,version=version+1,updated_at=NOW() WHERE id=$1",[id,ref]);
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'COMMERCIAL_DRAFT_CONSUMED',details:'Submitted private draft to its canonical record.'});
  return {record,replayed:false};
 });
}
