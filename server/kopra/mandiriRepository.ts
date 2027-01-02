import {assertSyntheticDatabaseUrl} from '../synthetic-recovery-archive.ts';
import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import {getPostgresPool,withPostgresTransaction} from '../postgres.ts';
import {encryptPrivateDocument,decryptPrivateDocument} from '../private-document-crypto.ts';
import {minorUnits} from '../finance-minor-units.ts';
import {postgresAuditLogRepository,type AuditEntry} from '../postgres-audit-log-repository.ts';
import {accountNumber,bankCode,bankReference,exactIdr,partnerReference,transferRail,type Rail} from './mandiriValidation.ts';
import {generateExternalId,hashBytes,minifyJson} from './mandiriCrypto.ts';
import {maskAccount,type MandiriAuditRecord} from './mandiriAudit.ts';
import type {Classification} from './mandiriResponse.ts';
export type SourceKind='expense'|'vendor-bill';
type Row=Record<string,any>;
type TransferInput={mappingId:string;beneficiaryAccount:string;beneficiaryBankCode?:string;rail:Rail;amount:string;currency:'IDR';partnerReferenceNo:string;sourceKind:SourceKind;sourceId:string;sourceVersion:number};
type TransferPayload={sourceAccount:string;beneficiaryAccount:string;beneficiaryBankCode?:string;rail:Rail;amount:{value:string;currency:'IDR'};partnerReferenceNo:string};
export type SafeTransaction={id:string;externalId:string;partnerReferenceNo:string;referenceNo:string|null;status:string;submissionState:string;approvalState:string;sourceKind:SourceKind;sourceId:string;sourceVersion:number;amount:string;currency:string;sourceAccount:string;beneficiaryAccount:string;version:number;reviewRequired:boolean};
export class MandiriConflict extends Error{}
const fail=(message:string):never=>{throw new MandiriConflict(message);};
const mkid=(prefix:string)=>prefix+'_'+crypto.randomUUID();
const encrypt=(value:unknown)=>encryptPrivateDocument(Buffer.from(minifyJson(value),'utf8'));
const decrypt=<T>(value:Buffer)=>JSON.parse(decryptPrivateDocument(value).toString('utf8')) as T;
const accountFingerprint=(account:string)=>{
 const raw=process.env.KAPITECH_DATA_ENCRYPTION_KEY?.trim()||'',key=/^[a-f0-9]{64}$/i.test(raw)?Buffer.from(raw,'hex'):Buffer.from(raw,'base64');
 if(key.length!==32)throw Error('KOPRA_ENCRYPTION_KEY_REQUIRED');
 return crypto.createHmac('sha256',key).update('mandiri-account-v1:'+account).digest('hex');
};
const safe=(r:Row):SafeTransaction=>({id:r.id,externalId:r.external_id,partnerReferenceNo:r.partner_reference_no,referenceNo:r.reference_no||null,status:r.status,submissionState:r.submission_state,approvalState:r.approval_state,sourceKind:r.finance_source_type,sourceId:r.finance_source_id,sourceVersion:r.finance_source_version,amount:String(r.amount),currency:String(r.currency).trim(),sourceAccount:r.source_account,beneficiaryAccount:r.beneficiary_account,version:Number(r.version),reviewRequired:Boolean(r.review_required)});
async function currentActor(db:PoolClient,id:string,kind:'maker'|'owner'){
 const row=(await db.query("SELECT id,name,username,role,status,access_level,business_role,stakeholder_type,permissions FROM users WHERE id=$1 FOR SHARE",[id])).rows[0];
 if(!row||row.status!=='active')fail('Authorized active account required.');
 if(kind==='maker'&&!(row.access_level==='Executive'&&row.business_role==='Head of Finance'&&row.permissions?.canManageInvoices===true))fail('Finance maker required.');
 if(kind==='owner'&&!(id===process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID?.trim()&&row.access_level==='Super Admin'&&row.business_role==='CEO'&&row.stakeholder_type==='Master'))fail('Designated Finance owner required.');
 return row;
}
async function source(db:PoolClient,kind:SourceKind,id:string,expected:number,requestedMinor:number):Promise<void>{
 if(!Number.isInteger(expected)||expected<1||!['expense','vendor-bill'].includes(kind))fail('Finance source/version required.');
 if(kind==='expense'){
  const r=(await db.query('SELECT * FROM expenses WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!r||r.archived_at||r.status!=='posted'||!r.approved_by_user_id||String(r.currency).trim()!=='IDR'||Number(r.version)!==expected)fail('Approved active IDR expense and latest version required.');
  const paid=Array.isArray(r.metadata?.payments)?r.metadata.payments.reduce((sum:number,x:any)=>sum+minorUnits(x.amount),0):0;
  if(requestedMinor>minorUnits(r.amount)-paid)fail('Transfer amount exceeds remaining expense.');
 }else{
  const r=(await db.query("SELECT * FROM finance_workbook_records WHERE id=$1 AND record_type='vendor-bill' AND archived_at IS NULL FOR UPDATE",[id])).rows[0];
  if(!r||r.status!=='open'||!r.payload?.approvedByUserId||String(r.payload?.currency||'').trim()!=='IDR'||Number(r.version)!==expected)fail('Approved open IDR supplier bill and latest version required.');
  const paid=(await db.query("SELECT payload->>'amount' AS amount FROM finance_workbook_records WHERE record_type='vendor-bill-payment' AND archived_at IS NULL AND payload->>'billId'=$1",[id])).rows.reduce((sum:number,x:any)=>sum+minorUnits(x.amount),0);
  if(requestedMinor>minorUnits(r.payload.total)-paid)fail('Transfer amount exceeds remaining supplier bill.');
 }
}
export class MandiriRepository{
 constructor(){if(process.env.NODE_ENV!=='test')throw Error('KOPRA_MOCK_TEST_ONLY');assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');}
 async log(entry:MandiriAuditRecord){
  await getPostgresPool().query(`INSERT INTO mandiri_api_logs(environment,external_id,operation,endpoint,http_method,request_headers,request_body,request_sha256,response_status,response_code,response_message,response_body,response_sha256,duration_ms) VALUES('mock',$1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11::jsonb,$12,$13)`,[entry.externalId,entry.operation,entry.endpoint,entry.httpMethod,JSON.stringify(entry.requestHeaders),JSON.stringify(entry.requestBody),entry.requestSha256,entry.responseStatus,entry.responseCode,entry.outcome,JSON.stringify(entry.responseBody),entry.responseSha256,entry.durationMs]);
 }
 async createMockMapping(account:string,glAccountCode:string,ownerId:string,audit:AuditEntry){
  accountNumber(account);if(!/^\d{4}$/.test(glAccountCode)||audit.actorUserId!==ownerId)fail('Authorized mock account mapping required.');
  const fingerprint=accountFingerprint(account),id=mkid('mkmap');
  return withPostgresTransaction(async db=>{
   await currentActor(db,ownerId,'owner');
   if(!(await db.query("SELECT 1 FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND record_key=$1 AND status='active' AND payload->>'accountType'='Asset' AND archived_at IS NULL",[glAccountCode])).rows[0])fail('Select an active canonical cash asset account.');
   if(!['1000','1100','1200'].includes(glAccountCode))fail('Only reviewed cash account mapping candidates are supported.');
   const old=(await db.query('SELECT id,gl_account_code,account_mask FROM mandiri_account_mappings WHERE account_fingerprint=$1 FOR SHARE',[fingerprint])).rows[0];
   if(old){if(old.gl_account_code!==glAccountCode)fail('Mock account is already mapped.');return {id:old.id,accountMask:old.account_mask};}
   await db.query("INSERT INTO mandiri_account_mappings(id,environment,account_fingerprint,account_mask,account_encrypted,gl_account_code,currency,created_by) VALUES($1,'mock',$2,$3,$4,$5,'IDR',$6)",[id,fingerprint,maskAccount(account),encrypt({account}),glAccountCode,ownerId]);
   await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'KOPRA_MOCK_MAPPING_CREATED',details:'Mock bank account mapping created; no bank connection.'});
   return {id,accountMask:maskAccount(account)};
  });
 }
 async prepareMockTransfer(input:TransferInput,makerId:string,audit:AuditEntry){
  if(audit.actorUserId!==makerId||input.currency!=='IDR')fail('Finance maker and exact IDR amount required.');
  const amount=exactIdr(input.amount),rail=transferRail(input.rail),beneficiary=accountNumber(input.beneficiaryAccount),ref=partnerReference(input.partnerReferenceNo),code=rail==='intrabank'?undefined:bankCode(input.beneficiaryBankCode);
  if(rail==='intrabank'&&input.beneficiaryBankCode)fail('Do not supply destination bank code for mock intrabank rail.');
  if(typeof input.mappingId!=='string'||!input.mappingId||typeof input.sourceId!=='string'||!input.sourceId)fail('Source and account mapping required.');
  return withPostgresTransaction(async db=>{
   await currentActor(db,makerId,'maker');
   // One reference is one intent. The persistent lock and fingerprint
   // make concurrent retries deterministic and refuse altered intent.
   await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,950))",['kopra-intent:'+ref]);
   const m=(await db.query("SELECT * FROM mandiri_account_mappings WHERE id=$1 AND environment='mock' FOR SHARE",[input.mappingId])).rows[0];if(!m)fail('Select an authorized mock mapping.');
   const sourceAccount=decrypt<{account:string}>(m.account_encrypted).account;
   if(sourceAccount===beneficiary&&rail==='intrabank')fail('Source and beneficiary must differ.');
   const payload:TransferPayload={sourceAccount,beneficiaryAccount:beneficiary,...(code?{beneficiaryBankCode:code}:{}),rail,amount:{value:amount.value,currency:'IDR'},partnerReferenceNo:ref};
   const fingerprint=hashBytes(minifyJson({payload,makerId,mappingId:input.mappingId,sourceKind:input.sourceKind,sourceId:input.sourceId,sourceVersion:input.sourceVersion}));
   const existing=(await db.query('SELECT * FROM mandiri_transactions WHERE partner_reference_no=$1 FOR UPDATE',[ref])).rows[0];
   if(existing){if(existing.request_fingerprint.trim()!==fingerprint||existing.maker_id!==makerId)fail('Reference already belongs to a different intent.');return safe(existing);}
   await source(db,input.sourceKind,input.sourceId,input.sourceVersion,amount.minor);
   if((await db.query("SELECT 1 FROM mandiri_transactions WHERE finance_source_type=$1 AND finance_source_id=$2 AND status IN ('PENDING','SUSPECT','SUCCESS') LIMIT 1",[input.sourceKind,input.sourceId])).rows[0])fail('A prior bank intent is unresolved or already successful; reconcile first.');
   const id=mkid('mktx'),externalId=generateExternalId();
   const r=(await db.query(`INSERT INTO mandiri_transactions(id,environment,external_id,partner_reference_no,request_fingerprint,transaction_type,transfer_rail,account_mapping_id,source_account,beneficiary_account,beneficiary_bank_code,amount_minor,currency,finance_source_type,finance_source_id,finance_source_version,maker_id,request_payload_encrypted) VALUES($1,'mock',$2,$3,$4,'transfer',$5,$6,$7,$8,$9,$10,'IDR',$11,$12,$13,$14,$15) RETURNING *`,[id,externalId,ref,fingerprint,rail,input.mappingId,maskAccount(sourceAccount),maskAccount(beneficiary),code||null,amount.minor,input.sourceKind,input.sourceId,input.sourceVersion,makerId,encrypt(payload)])).rows[0];
   await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'KOPRA_MOCK_TRANSFER_PREPARED',details:'Mock transfer intent '+id+' created; no bank request or ledger entry.'});
   return safe(r);
  });
 }
 async approveMockTransfer(id:string,version:number,ownerId:string,reason:string,audit:AuditEntry){
  if(audit.actorUserId!==ownerId||!reason.trim()||reason.length>500)fail('Independent recorded decision required.');
  return withPostgresTransaction(async db=>{
   await currentActor(db,ownerId,'owner');
   const r=(await db.query("SELECT * FROM mandiri_transactions WHERE id=$1 AND environment='mock' FOR UPDATE",[id])).rows[0];
   if(!r||r.version!==version||r.approval_state!=='draft'||r.status!=='PENDING'||r.maker_id===ownerId)fail('Stale or ineligible mock approval.');
   await source(db,r.finance_source_type,r.finance_source_id,r.finance_source_version,Number(r.amount_minor));
   const updated=(await db.query("UPDATE mandiri_transactions SET approval_state='approved',approved_by=$2,approved_at=NOW(),approval_reason=$3,version=version+1,updated_at=NOW() WHERE id=$1 RETURNING *",[id,ownerId,reason.trim()])).rows[0];
   await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'KOPRA_MOCK_TRANSFER_APPROVED',details:'Independent mock instruction review; no bank or posting.'});
   return safe(updated);
  });
 }
 async claimMockTransfer(id:string,version:number,ownerId:string,audit:AuditEntry){
  if(audit.actorUserId!==ownerId)fail('Designated owner required.');
  return withPostgresTransaction(async db=>{
   await currentActor(db,ownerId,'owner');
   const r=(await db.query("SELECT * FROM mandiri_transactions WHERE id=$1 AND environment='mock' FOR UPDATE",[id])).rows[0];
   if(!r||r.version!==version||r.approval_state!=='approved'||r.approved_by!==ownerId||r.submission_state!=='not_sent'||r.status!=='PENDING')fail('Mock transfer already claimed, stale or not approved. Check status rather than resubmitting.');
   await source(db,r.finance_source_type,r.finance_source_id,r.finance_source_version,Number(r.amount_minor));
   const upd=(await db.query("UPDATE mandiri_transactions SET submission_state='sending',submitted_at=NOW(),version=version+1,updated_at=NOW() WHERE id=$1 RETURNING *",[id])).rows[0];
   await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'KOPRA_MOCK_TRANSFER_CLAIMED',details:'Mock submission slot reserved exactly once.'});
   return {transaction:safe(upd),payload:decrypt<TransferPayload>(upd.request_payload_encrypted)};
  });
 }
 async recordMockResult(id:string,classification:Classification,body:unknown,audit:AuditEntry,sourceOperation:'transfer'|'status'|'callback'='transfer'){
  return withPostgresTransaction(async db=>{
   if(!audit.actorUserId)fail('Designated owner required.');await currentActor(db,audit.actorUserId,'owner');
   const r=(await db.query("SELECT * FROM mandiri_transactions WHERE id=$1 AND environment='mock' FOR UPDATE",[id])).rows[0];
   if(!r||r.submission_state==='not_sent')fail('Mock transfer was not claimed.');
   return this.recordResultWithin(db,r,classification,body,audit,sourceOperation);
  });
 }
 async recordResultWithin(db:PoolClient,r:Row,c:Classification,body:unknown,audit:AuditEntry,operation:string){
  const raw=body&&typeof body==='object'?body as Record<string,unknown>:{};
  // Exact reference correlation is mandatory for terminal/success evidence;
  // a contradictory or missing reference never authorizes ledger activity.
  let state=c.state;let reference:string|null=null;
  if(state==='SUCCESS'||state==='PENDING'){
   try{reference=bankReference(raw.referenceNo);}catch{if(state==='SUCCESS')state='SUSPECT';}
   if(raw.partnerReferenceNo!==r.partner_reference_no)state='SUSPECT';
  }
  if(operation!=='transfer'&&raw.partnerReferenceNo!==r.partner_reference_no)state='SUSPECT';
  if(state==='SUCCESS'){try{const reported=raw.amount as Record<string,unknown>;if(reported?.currency!=='IDR'||exactIdr(reported.value).minor!==Number(r.amount_minor))state='SUSPECT';}catch{state='SUSPECT';}}
  const terminal=['SUCCESS','FAILED'].includes(r.status);
  if(terminal){
   const conflict=state!==r.status||(reference!==null&&r.reference_no&&reference!==r.reference_no);
   if(conflict){await db.query("UPDATE mandiri_transactions SET review_required=true,updated_at=NOW() WHERE id=$1",[r.id]);await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'KOPRA_MOCK_TERMINAL_CONFLICT',details:'Conflicting mock status evidence retained for manual reconciliation.'});}
   return {...safe(r),reviewRequired:conflict||Boolean(r.review_required),outcome:conflict?'conflict':'same_state'};
  }
  if(r.reference_no&&reference&&r.reference_no!==reference){state='SUSPECT';reference=null;}
  if(state==='SUCCESS'&&reference)await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,952))",['kopra-bank-reference:'+reference]);
  if(state==='SUCCESS'&&reference&&(await db.query('SELECT 1 FROM mandiri_transactions WHERE reference_no=$1 AND id<>$2',[reference,r.id])).rows[0]){state='SUSPECT';reference=null;}
  const next=(await db.query(`UPDATE mandiri_transactions SET status=$2,submission_state='recorded',reference_no=COALESCE(reference_no,$3),bank_response_code=$4,review_required=$5,version=version+1,updated_at=NOW() WHERE id=$1 RETURNING *`,[r.id,state,reference,c.code,state==='SUSPECT'])).rows[0];
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'KOPRA_MOCK_RESULT_RECORDED',details:'Mock '+operation+' result '+state+'; no Finance posting or payment.'});
  return {...safe(next),outcome:'applied'};
 }
 async readMockTransactionForStatus(id:string,ownerId:string){
  return withPostgresTransaction(async db=>{await currentActor(db,ownerId,'owner');const r=(await db.query("SELECT * FROM mandiri_transactions WHERE id=$1 AND environment='mock' AND submission_state<>'not_sent'",[id])).rows[0];if(!r)fail('Submitted mock transaction not found.');return safe(r);});
 }
 async readMockMapping(id:string,actorId:string,actorKind:'maker'|'owner'){
  return withPostgresTransaction(async db=>{await currentActor(db,actorId,actorKind);const r=(await db.query("SELECT * FROM mandiri_account_mappings WHERE id=$1 AND environment='mock'",[id])).rows[0];if(!r)fail('Mock mapping not found.');return {id:r.id,account:decrypt<{account:string}>(r.account_encrypted).account,glAccountCode:r.gl_account_code};});
 }
 async storeStatementEntry(input:{mappingId:string;reference:string;date:string;direction:'in'|'out';amount:string},makerId:string){
  return withPostgresTransaction(async db=>{
   await currentActor(db,makerId,'maker');const mapping=(await db.query("SELECT id FROM mandiri_account_mappings WHERE id=$1 AND environment='mock' FOR SHARE",[input.mappingId])).rows[0];if(!mapping)fail('Mock account mapping required.');
   const amount=exactIdr(input.amount),ref=bankReference(input.reference);
   const date=input.date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||!['in','out'].includes(input.direction))fail('Invalid mock statement row.');
   const fingerprint=hashBytes(minifyJson({mappingId:input.mappingId,reference:ref,date,direction:input.direction,amount:amount.value}));
   await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,951))",['kopra-statement:'+input.mappingId+':'+ref]);
   const old=(await db.query('SELECT * FROM mandiri_statement_entries WHERE account_mapping_id=$1 AND bank_reference_no=$2 FOR UPDATE',[input.mappingId,ref])).rows[0];
   if(old){if(old.entry_fingerprint.trim()!==fingerprint){await db.query("UPDATE mandiri_statement_entries SET reconcile_state='conflict' WHERE id=$1",[old.id]);return {id:old.id,replayed:false,state:'conflict'};}return {id:old.id,replayed:true,state:old.reconcile_state};}
   const tx=(await db.query("SELECT id,finance_source_type,finance_source_id,amount_minor FROM mandiri_transactions WHERE account_mapping_id=$1 AND reference_no=$2 AND status='SUCCESS'",[input.mappingId,ref])).rows[0];
   // Existing manually recorded receipt/payment evidence wins over a mock
   // transfer intent. Exact reference, date, currency, direction and ledger
   // account must all agree. Ambiguity is a review exception, never a post.
   const manual=(await db.query(`SELECT 'invoice-payment' AS kind,ip.id AS source_id,ip.amount::text amount,i.currency,to_char(ip.paid_at,'YYYY-MM-DD') AS payment_day,'in' AS direction,ip.metadata->>'paymentAccountCode' AS account_code FROM invoice_payments ip JOIN invoices i ON i.id=ip.invoice_id WHERE lower(trim(ip.reference))=lower(trim($1))
    UNION ALL SELECT 'expense-payment',e.id||':'||(p->>'id'),p->>'amount',e.currency,p->>'date','out',p->>'paymentAccountCode' FROM expenses e CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e.metadata->'payments')='array' THEN e.metadata->'payments' ELSE '[]'::jsonb END) p WHERE e.archived_at IS NULL AND e.status='posted' AND lower(trim(p->>'reference'))=lower(trim($1))
    UNION ALL SELECT 'vendor-bill-payment',w.id,w.payload->>'amount',w.payload->>'currency',w.payload->>'paidDate','out',w.payload->>'settlementAccountCode' FROM finance_workbook_records w WHERE w.record_type='vendor-bill-payment' AND w.status='posted' AND w.archived_at IS NULL AND lower(trim(w.payload->>'reference'))=lower(trim($1))`,[ref])).rows;
   const gl=(await db.query('SELECT gl_account_code FROM mandiri_account_mappings WHERE id=$1',[input.mappingId])).rows[0].gl_account_code;
   const exactManual=manual.filter(x=>{try{return minorUnits(x.amount)===amount.minor&&String(x.currency||'').trim()==='IDR'&&x.payment_day===date&&x.direction===input.direction&&x.account_code===gl;}catch{return false;}});
   const state=manual.length?manual.length===1&&exactManual.length===1?'candidate':'conflict':tx?(Number(tx.amount_minor)===amount.minor&&input.direction==='out'?'candidate':'conflict'):'unmatched';
   const matchedKind=state==='candidate'?(manual.length?exactManual[0].kind:tx.finance_source_type):null,matchedId=state==='candidate'?(manual.length?exactManual[0].source_id:tx.finance_source_id):null;
   const id=mkid('mkstmt');await db.query("INSERT INTO mandiri_statement_entries(id,environment,account_mapping_id,bank_reference_no,statement_date,direction,amount_minor,currency,entry_fingerprint,reconcile_state,matched_source_type,matched_source_id) VALUES($1,'mock',$2,$3,$4,$5,$6,'IDR',$7,$8,$9,$10)",[id,input.mappingId,ref,date,input.direction,amount.minor,fingerprint,state,matchedKind,matchedId]);
   return {id,replayed:false,state};
  });
 }
}
