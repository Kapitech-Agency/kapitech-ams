import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';

type InternalNotification={title:string;message:string;type:'lead'|'recruitment'|'finance'|'approval'|'project'|'system';severity?:string;recipientUserId?:string;linkUrl:string};
const safeRetryCodes=new Set(['40001','40P01','55P03','57014']);
export const INTERNAL_DELIVERY_POLICY={eventTypes:['lead','recruitment','finance','approval','project','system'],maxAttempts:5,initialRetrySeconds:30,maxRetrySeconds:900} as const;
const retryDelaySeconds=(n:number)=>Math.min(INTERNAL_DELIVERY_POLICY.maxRetrySeconds,INTERNAL_DELIVERY_POLICY.initialRetrySeconds*Math.pow(2,n-1));
const safeEventType=(v:unknown)=>INTERNAL_DELIVERY_POLICY.eventTypes.some(type=>type===String(v))?String(v):'unknown';

/** Event identity never includes a recipient or provider credential. Only internal AMS delivery is supported. */
export async function enqueueInternalNotification(client:PoolClient,eventKey:string,payload:InternalNotification):Promise<void>{
 if(!eventKey||eventKey.length>400)throw Error('INVALID_NOTIFICATION_EVENT');
 const id='notif_evt_'+crypto.createHash('sha256').update(eventKey).digest('hex');
 await client.query(`INSERT INTO notification_outbox(event_key,notification_id,payload)
 VALUES($1,$2,$3::jsonb) ON CONFLICT(event_key) DO NOTHING`,[eventKey,id,JSON.stringify(payload)]);
}
export async function drainInternalNotifications(max=100):Promise<number>{
 const limit=Math.min(100,Math.max(1,Math.floor(max)||1));
 let processed=0;
 for(let i=0;i<limit;i++){
  const picked=await withPostgresTransaction(async client=>{
   const row=(await client.query(`SELECT event_key,notification_id,payload,created_at,attempt_count FROM notification_outbox
    WHERE delivered_at IS NULL AND delivery_status IN ('pending','retry_scheduled') AND attempt_count<${INTERNAL_DELIVERY_POLICY.maxAttempts}
    AND (next_attempt_at IS NULL OR next_attempt_at<=NOW()) ORDER BY created_at,event_key LIMIT 1 FOR UPDATE SKIP LOCKED`)).rows[0];
   if(!row)return false;
   const attempt=Number(row.attempt_count)+1,p=row.payload as InternalNotification;
   let outcome:'delivered'|'retry_scheduled'|'failed'|'uncertain'='delivered',errorCode:string|null=null;
   await client.query('SAVEPOINT notification_attempt');
   try{
    if(!p||typeof p.title!=='string'||!p.title||typeof p.message!=='string'||safeEventType(p.type)==='unknown'||typeof p.linkUrl!=='string'||!/^\/(?!\/)/.test(p.linkUrl))throw Object.assign(Error('Invalid event payload'),{code:'INVALID_EVENT_PAYLOAD'});
    await client.query(`INSERT INTO notifications(id,title,message,type,severity,read,read_by,recipient_user_id,link_url,created_at,metadata)
     VALUES($1,$2,$3,$4,$5,false,'[]'::jsonb,$6,$7,$8,'{}'::jsonb) ON CONFLICT(id) DO NOTHING`,
     [row.notification_id,p.title,p.message,p.type,p.severity||'info',p.recipientUserId||null,p.linkUrl,row.created_at]);
    const n=(await client.query('SELECT id,title,message,type,severity,recipient_user_id,link_url FROM notifications WHERE id=$1',[row.notification_id])).rows[0];
    if(!n||n.title!==p.title||n.message!==p.message||n.type!==p.type||n.severity!==(p.severity||'info')||String(n.recipient_user_id||'')!==String(p.recipientUserId||'')||n.link_url!==p.linkUrl)throw Object.assign(Error('Delivery identity already exists with different payload'),{code:'DELIVERY_IDENTITY_MISMATCH'});
    await client.query('RELEASE SAVEPOINT notification_attempt');
   }catch(err){
    // A successful rollback to this savepoint proves no new notification from this attempt committed.
    // If the connection/rollback is uncertain, the surrounding transaction aborts and the event identity remains stable.
    await client.query('ROLLBACK TO SAVEPOINT notification_attempt');await client.query('RELEASE SAVEPOINT notification_attempt');
    const code=String((err as any)?.code||'UNKNOWN');
    if(code==='DELIVERY_IDENTITY_MISMATCH'){outcome='uncertain';errorCode=code;}
    else if(safeRetryCodes.has(code)){outcome=attempt<INTERNAL_DELIVERY_POLICY.maxAttempts?'retry_scheduled':'failed';errorCode=code;}
    else{outcome='failed';errorCode=code==='INVALID_EVENT_PAYLOAD'||code==='23503'||code==='23514'?code:'UNCLASSIFIED_FAILURE';}
   }
   await client.query('INSERT INTO notification_delivery_attempts(event_key,attempt_no,outcome,error_code) VALUES($1,$2,$3,$4)',[row.event_key,attempt,outcome,errorCode]);
   await client.query("UPDATE notification_outbox SET delivery_status=$2,attempt_count=$3,last_error_code=$4,next_attempt_at=CASE WHEN $2='retry_scheduled' THEN NOW()+($5::int*interval '1 second') ELSE NULL END,delivered_at=CASE WHEN $2='delivered' THEN NOW() ELSE delivered_at END WHERE event_key=$1",[row.event_key,outcome,attempt,errorCode,retryDelaySeconds(attempt)]);
   await postgresAuditLogRepository.appendWithinTransaction(client,{action:'INTERNAL_NOTIFICATION_DELIVERY_'+outcome.toUpperCase(),actor:'system',actorRole:'System',details:'Notification '+String(row.notification_id)+' attempt '+attempt+': '+outcome+(errorCode?' ('+errorCode+')':''),severity:outcome==='delivered'?'info':'warning'});
   return true;
  });
  if(!picked)break;processed++;
 }
 return processed;
}
export async function notificationDeliveryHistory(filters:{status?:string;limit?:number;offset?:number}={}){
 const status=String(filters.status||'');const limit=Math.max(1,Math.min(100,Math.floor(Number(filters.limit)||50))),offset=Math.max(0,Math.min(100000,Math.floor(Number(filters.offset)||0)));
 const where=['pending','retry_scheduled','delivered','failed','uncertain','reviewed'].includes(status)?status:null;
 const {rows}=await getPostgresPool().query(`SELECT notification_id,payload->>'type' AS event_type,created_at,delivered_at,delivery_status,attempt_count,next_attempt_at,last_error_code,reviewed_at,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('attempt',attempt_no,'outcome',outcome,'code',error_code,'at',attempted_at) ORDER BY attempt_no),'[]'::jsonb) FROM notification_delivery_attempts a WHERE a.event_key=o.event_key) AS attempts
    FROM notification_outbox o WHERE ($1::text IS NULL OR delivery_status=$1) ORDER BY created_at DESC,notification_id DESC LIMIT $2 OFFSET $3`,[where,limit+1,offset]);
 return {records:rows.slice(0,limit).map(r=>({id:r.notification_id,eventType:safeEventType(r.event_type),channel:'in-app',status:r.delivery_status,createdAt:r.created_at,deliveredAt:r.delivered_at,attemptCount:r.attempt_count,nextAttemptAt:r.next_attempt_at,lastErrorCode:r.last_error_code,reviewedAt:r.reviewed_at,attempts:r.attempts})),hasMore:rows.length>limit,nextOffset:rows.length>limit?offset+limit:null};
}
export async function reviewNotificationDelivery(id:string,note:string,audit:AuditEntry){
 if(!/^notif_evt_[a-f0-9]{64}$/.test(id)||!note.trim()||!audit.actorUserId)throw Error('DELIVERY_REVIEW_INVALID');
 return withPostgresTransaction(async client=>{
  const row=(await client.query('SELECT delivery_status FROM notification_outbox WHERE notification_id=$1 FOR UPDATE',[id])).rows[0];
  if(!row||!['failed','uncertain'].includes(row.delivery_status))throw Error('DELIVERY_REVIEW_NOT_AVAILABLE');
  await client.query("UPDATE notification_outbox SET delivery_status='reviewed',reviewed_at=NOW(),reviewed_by=$2,review_note=$3,next_attempt_at=NULL WHERE notification_id=$1",[id,audit.actorUserId,note.trim().slice(0,500)]);
  await postgresAuditLogRepository.appendWithinTransaction(client,audit);return true;
 });
}
