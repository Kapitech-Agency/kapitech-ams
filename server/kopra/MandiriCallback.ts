import {isIP} from 'node:net';
import {withPostgresTransaction} from '../postgres.ts';
import {encryptPrivateDocument} from '../private-document-crypto.ts';
import {hashBytes,verifyWebhookSignature,type CallbackScheme,validateExternalId} from './mandiriCrypto.ts';
import {partnerReference} from './mandiriValidation.ts';
import {classifyMandiriResponse} from './mandiriResponse.ts';
import {MandiriRepository,MandiriConflict} from './mandiriRepository.ts';
const audit={action:'KOPRA_MOCK_CALLBACK',actor:'system',actorRole:'System',details:'Verified local mock callback.',severity:'info' as const};
type MockCallbackPolicy={environment:'mock';allowlist:readonly string[];scheme:CallbackScheme;maxSkewSeconds?:number};
function normalizeIp(v:string){return v.startsWith('::ffff:')?v.slice(7):v;}
export class MandiriCallback {
 constructor(private readonly repository:MandiriRepository,private readonly policy:MockCallbackPolicy,private readonly clock=()=>new Date()){
  if(policy.environment!=='mock'||!policy.allowlist.length||policy.allowlist.some(ip=>!isIP(normalizeIp(ip))))throw Error('KOPRA_CALLBACK_POLICY_INVALID');
 }
 async receiveMock(input:{raw:Buffer;timestamp:string;signature:string;peerAddress:string}){
  // Caller must supply actual socket peer address. Do NOT use client-provided
  // forwarding headers; real provider ingress/trusted proxy remains pending.
  const peer=normalizeIp(input.peerAddress);
  if(!isIP(peer)||!this.policy.allowlist.some(v=>normalizeIp(v)===peer)||!verifyWebhookSignature(input.raw,input.timestamp,input.signature,this.policy.scheme,this.clock(),this.policy.maxSkewSeconds??120))throw Error('KOPRA_CALLBACK_UNAUTHORIZED');
  let p:any;try{p=JSON.parse(input.raw.toString('utf8'));}catch{throw Error('KOPRA_CALLBACK_INVALID');}
  if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.responseCode!=='string'||!/^\d{7}$/.test(p.responseCode))throw Error('KOPRA_CALLBACK_INVALID');
  const ref=partnerReference(p.partnerReferenceNo),externalId=validateExternalId(p.originalExternalId),digest=hashBytes(input.raw);
  const c=classifyMandiriResponse(Number(p.responseCode.slice(0,3)),p);
  return withPostgresTransaction(async db=>{
   const r=(await db.query("SELECT * FROM mandiri_transactions WHERE partner_reference_no=$1 AND external_id=$2 AND environment='mock' FOR UPDATE",[ref,externalId])).rows[0];
   if(!r||r.submission_state==='not_sent')throw new MandiriConflict('Mock callback reference not found or not submitted.');
   const previous=(await db.query('SELECT outcome FROM mandiri_callback_events WHERE transaction_id=$1 AND body_sha256=$2',[r.id,digest])).rows[0];
   if(previous)return {replayed:true,status:r.status,outcome:previous.outcome};
   const encrypted=encryptPrivateDocument(input.raw);
   const outcome=await this.repository.recordResultWithin(db,r,c,p,audit,'callback');
   const outcomeCode=outcome.outcome==='conflict'?'conflict':outcome.outcome==='same_state'?'same_state':'applied';
   await db.query("INSERT INTO mandiri_callback_events(id,environment,transaction_id,body_sha256,raw_payload_encrypted,signed_timestamp,outcome) VALUES($1,'mock',$2,$3,$4,$5,$6)",['mkcb_'+digest,r.id,digest,encrypted,input.timestamp,outcomeCode]);
   if(outcomeCode!=='conflict')await db.query('UPDATE mandiri_transactions SET raw_callback=$2 WHERE id=$1',[r.id,encrypted]);
   return {replayed:false,status:outcome.status,outcome:outcomeCode};
  });
 }
}
