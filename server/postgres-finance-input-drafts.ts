import type {PoolClient} from 'pg';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
const workbookKinds=['chart-of-accounts','cash-bank-opening','cash-bank-transaction','petty-cash-voucher','vendor-bill','vendor-bill-payment','operational-budget','project-finance','team-fee','project-allocation','journal-entry','monthly-closing','cash-reconciliation','balance-sheet-opening'];
export const isFinanceInputDraftKind=(kind:string)=>kind==='invoice'||kind==='expense'||kind.startsWith('workbook:')&&workbookKinds.includes(kind.slice(9));
export type FinanceInputBinding={id:string;version:number;ownerId:string;kind:string};
const unsafeKey=/^(?:__proto__|constructor|prototype|password|passwordHash|secret|token|accessToken|refreshToken|apiKey|privateKey|credential|authorization)$/i;
function validatePayload(v:unknown,depth=0):void{
 if(depth>12)throw Error('FINANCE_INPUT_DRAFT_INVALID');
 if(Array.isArray(v)){if(v.length>150)throw Error('FINANCE_INPUT_DRAFT_INVALID');for(const x of v)validatePayload(x,depth+1);}
 else if(v&&typeof v==='object'){for(const [k,x] of Object.entries(v)){if(unsafeKey.test(k))throw Error('FINANCE_INPUT_DRAFT_INVALID');validatePayload(x,depth+1);}}
}
function payloadSafe(v:unknown):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||JSON.stringify(v).length>50000)throw Error('FINANCE_INPUT_DRAFT_INVALID');
 validatePayload(v);return v as Record<string,unknown>;
}
export async function saveFinanceInputDraft(binding:FinanceInputBinding,raw:unknown,audit:AuditEntry){
 const {id,version,ownerId,kind}=binding;
 if(!/^fid_[A-Za-z0-9_-]{16,100}$/.test(id)||!Number.isInteger(version)||version<0||!isFinanceInputDraftKind(kind))throw Error('FINANCE_INPUT_DRAFT_INVALID');
 const payload=payloadSafe(raw);
 return withPostgresTransaction(async db=>{
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['finance-input-draft:'+id]);
  const current=(await db.query('SELECT * FROM finance_input_drafts WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(current&&(current.owner_user_id!==ownerId||current.kind!==kind))throw Error('FINANCE_INPUT_DRAFT_NOT_FOUND');
  if(current?.state==='consumed')throw Error('FINANCE_INPUT_DRAFT_CONSUMED');
  if(Number(current?.version||0)!==version){
   if(current&&Number(current.version)===version+1&&(await db.query('SELECT $1::jsonb=$2::jsonb AS identical',[JSON.stringify(current.payload),JSON.stringify(payload)])).rows[0]?.identical)return current;
   throw Error('FINANCE_INPUT_DRAFT_VERSION_CONFLICT');
  }
  const {rows}=await db.query("INSERT INTO finance_input_drafts(id,owner_user_id,kind,payload) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,version=finance_input_drafts.version+1,updated_at=NOW() RETURNING *",[id,ownerId,kind,JSON.stringify(payload)]);
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'FINANCE_INPUT_DRAFT_SAVED',details:'Saved unsubmitted financial input.'});return rows[0];
 });
}
export async function listFinanceInputDrafts(ownerId:string,kind:string){
 if(!isFinanceInputDraftKind(kind))throw Error('FINANCE_INPUT_DRAFT_INVALID');
 const {rows}=await getPostgresPool().query("SELECT id,kind,payload,version,updated_at FROM finance_input_drafts WHERE owner_user_id=$1 AND kind=$2 AND state='draft' ORDER BY updated_at DESC,id LIMIT 200",[ownerId,kind]);return rows;
}
export async function loadFinanceInputSubmission(raw:any,ownerId:string,kind:string){
 if(!raw)return null;
 const binding:FinanceInputBinding={id:String(raw.id||''),version:Number(raw.version),ownerId,kind};
 if(!/^fid_[A-Za-z0-9_-]{16,100}$/.test(binding.id)||!Number.isInteger(binding.version)||binding.version<1||!isFinanceInputDraftKind(kind))throw Error('FINANCE_INPUT_DRAFT_INVALID');
 const row=(await getPostgresPool().query('SELECT * FROM finance_input_drafts WHERE id=$1 AND owner_user_id=$2 AND kind=$3',[binding.id,ownerId,kind])).rows[0];
 if(!row)throw Error('FINANCE_INPUT_DRAFT_NOT_FOUND');
 if(Number(row.version)!==binding.version+(row.state==='consumed'?1:0))throw Error('FINANCE_INPUT_DRAFT_VERSION_CONFLICT');
 return {binding,payload:row.payload as Record<string,any>};
}
// The original repository operation and source draft consumption share a
// PostgreSQL transaction. The draft stores only its canonical reference,
// never a second invoice/expense/ledger record.
export async function consumeFinanceInputDraft<T extends {id?:unknown}>(db:PoolClient,binding:FinanceInputBinding|undefined,readExisting:(id:string)=>Promise<T|null>,operation:()=>Promise<T>,audit?:AuditEntry):Promise<T>{
 if(!binding)return operation();
 const row=(await db.query('SELECT * FROM finance_input_drafts WHERE id=$1 AND owner_user_id=$2 AND kind=$3 FOR UPDATE',[binding.id,binding.ownerId,binding.kind])).rows[0];
 if(!row)throw Error('FINANCE_INPUT_DRAFT_NOT_FOUND');
 if(row.state==='consumed'){
  if(Number(row.version)!==binding.version+1)throw Error('FINANCE_INPUT_DRAFT_VERSION_CONFLICT');
  const result=await readExisting(row.consumed_ref);if(!result)throw Error('FINANCE_INPUT_DRAFT_CONSUMED_RECORD_UNAVAILABLE');return result;
 }
 if(Number(row.version)!==binding.version)throw Error('FINANCE_INPUT_DRAFT_VERSION_CONFLICT');
 const result=await operation(),id=String(result?.id||'');if(!id)throw Error('FINANCE_INPUT_DRAFT_RESULT_INVALID');
 await db.query("UPDATE finance_input_drafts SET state='consumed',consumed_ref=$2,version=version+1,updated_at=NOW() WHERE id=$1",[binding.id,id]);
 if(audit)await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'FINANCE_INPUT_DRAFT_CONSUMED',details:'Linked submitted input to its canonical financial record.'});
 return result;
}
