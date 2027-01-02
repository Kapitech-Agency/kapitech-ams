import type {AuditEntry} from '../postgres-audit-log-repository.ts';
import {MandiriRepository,type SafeTransaction} from './mandiriRepository.ts';
import {MandiriHttpClient} from './MandiriHttpClient.ts';
import {generateExternalId} from './mandiriCrypto.ts';
import {transportUncertain} from './mandiriResponse.ts';
import {accountNumber,bankCode,bankReference,exactIdr,statementWindow} from './mandiriValidation.ts';
import {maskAccount} from './mandiriAudit.ts';

/** Mock adapter only. DTO structure below is a test contract, not Bank
 * Mandiri FSD/TSD. No AMS HTTP endpoint can call these operations. */
export class MandiriService {
 constructor(private readonly repo:MandiriRepository,private readonly client:MandiriHttpClient){}
 async checkMockBalance(mappingId:string,makerId:string){
  const m=await this.repo.readMockMapping(mappingId,makerId,'maker');
  const result=await this.client.request('balance',{accountNo:m.account},generateExternalId());
  if(result.classification.state!=='SUCCESS')return {status:result.classification.state,reason:result.classification.reason,accountMask:maskAccount(m.account)};
  const raw=result.body as any;
  if(raw?.accountNo!==m.account||raw?.balance?.currency!=='IDR')throw Error('KOPRA_BALANCE_RESPONSE_UNVERIFIED');
  const balance=exactIdr(raw.balance.value,true);
  return {status:'SUCCESS' as const,accountMask:maskAccount(m.account),balance:{value:balance.value,currency:'IDR'},source:'mock'};
 }
 async checkMockBeneficiary(account:string,bank:string,actorId:string,mappingId:string){
  await this.repo.readMockMapping(mappingId,actorId,'maker');accountNumber(account);bankCode(bank);
  const result=await this.client.request('beneficiary',{beneficiaryAccountNo:account,beneficiaryBankCode:bank},generateExternalId());
  if(result.classification.state!=='SUCCESS')return {status:result.classification.state,reason:result.classification.reason};
  const raw=result.body as any;if(raw?.beneficiaryAccountNo!==account||raw?.beneficiaryBankCode!==bank)throw Error('KOPRA_BENEFICIARY_RESPONSE_UNVERIFIED');
  return {status:'SUCCESS',accountMask:maskAccount(account),bankCode:bank,source:'mock'};
 }
 async checkMockStatement(mappingId:string,makerId:string,start:string,end:string){
  const window=statementWindow(start,end),m=await this.repo.readMockMapping(mappingId,makerId,'maker');
  const result=await this.client.request('statement',{accountNo:m.account,...window},generateExternalId());
  if(result.classification.state!=='SUCCESS')return {status:result.classification.state,reason:result.classification.reason,entries:[]};
  const raw=result.body as any;if(raw?.accountNo!==m.account||!Array.isArray(raw.entries)||raw.entries.length>1000)throw Error('KOPRA_STATEMENT_RESPONSE_UNVERIFIED');
  // Validate the complete mock response before staging any row. Rows have
  // durable unique references; retries are safe and never create GL entries.
  const verified=raw.entries.map((r:any)=>{
   const reference=bankReference(r.referenceNo),date=String(r.date||'');
   if(r.amount?.currency!=='IDR'||!['in','out'].includes(r.direction))throw Error('KOPRA_STATEMENT_RESPONSE_UNVERIFIED');
   if(date<start||date>end)throw Error('KOPRA_STATEMENT_DATE_INVALID');
   statementWindow(date,date);const amount=exactIdr(r.amount.value);
   return {mappingId,reference,date,direction:r.direction as 'in'|'out',amount:amount.value};
  });
  const entries=[];for(const r of verified)entries.push(await this.repo.storeStatementEntry(r,makerId));
  return {status:'SUCCESS',source:'mock',entries};
 }
 async submitApprovedMockTransfer(id:string,version:number,ownerId:string,audit:AuditEntry):Promise<SafeTransaction>{
  const claim=await this.repo.claimMockTransfer(id,version,ownerId,audit);
  try{
   const result=await this.client.request('transfer',{...claim.payload},claim.transaction.externalId);
   return await this.repo.recordMockResult(id,result.classification,result.body,audit,'transfer');
  }catch{
   // A failed/uncertain audit or response is not authorization to send again.
   // The durable claim prevents a second submission even if DB write-back
   // has failed. Inquiry is the only subsequent allowed action.
   return this.repo.recordMockResult(id,transportUncertain('network'),null,audit,'transfer');
  }
 }
 async checkMockTransactionStatus(id:string,ownerId:string,audit:AuditEntry){
  if(audit.actorUserId!==ownerId)throw Error('KOPRA_STATUS_ACTOR_INVALID');
  const tx=await this.repo.readMockTransactionForStatus(id,ownerId);
  const result=await this.client.request('status',{partnerReferenceNo:tx.partnerReferenceNo,originalExternalId:tx.externalId},generateExternalId());
  // Inquiry failure is not evidence of a failed transfer. No terminal state
  // can be overwritten by failed/noncorrelated inquiry.
  if(result.classification.state==='FAILED'||result.classification.state==='SUSPECT')return {transaction:tx,inquiryStatus:result.classification.state};
  const transaction=await this.repo.recordMockResult(id,result.classification,result.body,audit,'status');
  return {transaction,inquiryStatus:result.classification.state};
 }
}
