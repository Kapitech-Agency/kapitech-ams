import {assignedSalesOwnerSQL} from './scoped-sales-access.ts';
import crypto from 'node:crypto';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
type Actor={id:string;username:string;role:string};
type Create={id:string;leadId:string;assigneeId:string;scheduledAt:string;note:string};
type Change={version:number;action:'reschedule'|'complete'|'cancel';scheduledAt?:string;assigneeId?:string;note?:string;outcome?:string};
type Q={query:(sql:string,args?:any[])=>Promise<any>};
const timestamp=(value:any)=>new Date(value).toISOString();
const text=(v:unknown,max=2000)=>typeof v==='string'?v.trim().slice(0,max):'';
function schedule(value:unknown,now=Date.now()){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value))||Date.parse(value)<=now)throw Error('FOLLOW_UP_DATE_INVALID');
 const date=new Date(value);
 // Reject impossible local dates rolled forward by the JavaScript parser.
 const parts=value.slice(0,10).split('-').map(Number);
 const calendar=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]));
 if(calendar.getUTCFullYear()!==parts[0]||calendar.getUTCMonth()!==parts[1]-1||calendar.getUTCDate()!==parts[2])throw Error('FOLLOW_UP_DATE_INVALID');
 return date.toISOString();
}
async function assignee(client:Q,id:string,leadId?:string){
 const {rows}=await client.query(`SELECT id,name FROM users WHERE id=$1 AND status='active' AND (stakeholder_type='Master' OR permissions->>'canManageCrm'='true' OR (${assignedSalesOwnerSQL} AND EXISTS(SELECT 1 FROM leads WHERE id=$2 AND sales_owner_user_id=$1 AND metadata->>'type'='inquiry'))) FOR SHARE`,[id,leadId||null]);
 if(!rows[0])throw Error('FOLLOW_UP_ASSIGNEE_INVALID');
 return rows[0];
}
function map(row:any){return{
 id:row.id,leadId:row.lead_id,leadName:row.full_name||'',company:row.company||'',assigneeId:row.assignee_user_id,assigneeName:row.assignee_name||'',
 scheduledAt:timestamp(row.scheduled_at),note:row.note,status:row.status,outcome:row.outcome,version:Number(row.version),
 resolvedAt:row.resolved_at?timestamp(row.resolved_at):null,createdBy:row.created_by,createdAt:timestamp(row.created_at),updatedAt:timestamp(row.updated_at),history:row.history||[]
};}
const join="SELECT f.*,l.full_name,l.company,u.name AS assignee_name FROM inbox_follow_ups f JOIN leads l ON l.id=f.lead_id LEFT JOIN users u ON u.id=f.assignee_user_id";
const views=['today','upcoming','overdue','completed','cancelled'] as const;
type View=typeof views[number];
export function followUpView(value:unknown):View{
 if(!views.includes(value as View))throw Error('FOLLOW_UP_VIEW_INVALID');return value as View;
}
export function classifyFollowUp(status:string,scheduledAt:string,now=new Date()):View{
 if(status==='completed'||status==='cancelled')return status;
 const date=new Date(scheduledAt);
 if(date<now)return 'overdue';
 const day=(v:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(v);
 return day(date)===day(now)?'today':'upcoming';
}
export class PostgresFollowUpRepository{
 async options(){
  const pool=getPostgresPool();
  const [leads,users]=await Promise.all([
   pool.query("SELECT id,full_name,company FROM leads WHERE lower(trim(COALESCE(metadata->>'type','inquiry'))) IN ('','inquiry') AND status<>'closed' ORDER BY created_at DESC,id"),
   pool.query("SELECT id,name,username FROM users WHERE status='active' AND (stakeholder_type='Master' OR permissions->>'canManageCrm'='true') ORDER BY name,id")
  ]);
  return {inquiries:leads.rows.map(r=>({id:r.id,name:r.full_name,company:r.company||''})),assignees:users.rows};
 }
 async list(view:View,search:string,assigneeId:string,page:number,pageSize:number){
  const pool=getPostgresPool();
  const predicate=view==='completed'||view==='cancelled'?"f.status=$1":
   view==='overdue'?"f.status='scheduled' AND f.scheduled_at<NOW()":
   view==='today'?"f.status='scheduled' AND f.scheduled_at>=NOW() AND (f.scheduled_at AT TIME ZONE 'Asia/Jakarta')::date=(NOW() AT TIME ZONE 'Asia/Jakarta')::date":
   "f.status='scheduled' AND (f.scheduled_at AT TIME ZONE 'Asia/Jakarta')::date>(NOW() AT TIME ZONE 'Asia/Jakarta')::date";
  // Bind view as well in every branch; no user-provided SQL string.
  const where=` WHERE ($1::text IN ('today','upcoming','overdue','completed','cancelled')) AND ${predicate}
    AND ($2='' OR f.assignee_user_id=$2) AND ($3='' OR strpos(lower(concat_ws(' ',l.full_name,l.company,f.note,u.name)),lower($3))>0)`;
  const result=await pool.query(`WITH matching AS (${join}${where}), page_rows AS (SELECT * FROM matching ORDER BY scheduled_at,id LIMIT $4 OFFSET $5)
    SELECT (SELECT count(*)::int FROM matching) total,COALESCE((SELECT jsonb_agg(to_jsonb(page_rows) ORDER BY scheduled_at,id) FROM page_rows),'[]'::jsonb) AS page`,[view,assigneeId,search,pageSize,(page-1)*pageSize]);
  return {items:result.rows[0].page.map(map),total:Number(result.rows[0].total)};
 }
 async create(input:Create,actor:Actor,audit:AuditEntry,scoped=false){
  const note=text(input.note);if(!/^fu_[a-zA-Z0-9_-]{16,100}$/.test(input.id)||!note||!input.leadId||!input.assigneeId)throw Error('FOLLOW_UP_INPUT_INVALID');
  const requestedAt=typeof input.scheduledAt==='string'&&Number.isFinite(Date.parse(input.scheduledAt))?timestamp(input.scheduledAt):'';
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify([input.leadId,input.assigneeId,requestedAt,note])).digest('hex');
  return withPostgresTransaction(async client=>{
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['follow-up:'+input.id]);
   if(scoped){const lead=(await client.query("SELECT id FROM leads WHERE id=$1 AND sales_owner_user_id=$2 AND metadata->>'type'='inquiry' FOR UPDATE",[input.leadId,actor.id])).rows[0];if(!lead||input.assigneeId!==actor.id)throw Error('FOLLOW_UP_NOT_FOUND');}
   const duplicate=await client.query('SELECT * FROM inbox_follow_ups WHERE id=$1 FOR UPDATE',[input.id]);
   if(duplicate.rows[0]){
    if(duplicate.rows[0].request_fingerprint!==fingerprint||duplicate.rows[0].created_by!==actor.id)throw Error('FOLLOW_UP_ID_CONFLICT');
    return {item:map((await client.query(join+' WHERE f.id=$1',[input.id])).rows[0]),replayed:true};
   }
   const scheduledAt=schedule(input.scheduledAt);
   const {rows}=await client.query("SELECT id,status,metadata FROM leads WHERE id=$1 FOR UPDATE",[input.leadId]);
   if(!rows[0]||!['','inquiry'].includes(String(rows[0].metadata?.type||'').toLowerCase())||rows[0].status==='closed')throw Error('FOLLOW_UP_INQUIRY_INVALID');
   await assignee(client,input.assigneeId,input.leadId);
   if((await client.query("SELECT id FROM inbox_follow_ups WHERE lead_id=$1 AND status='scheduled'",[input.leadId])).rowCount)throw Error('FOLLOW_UP_ALREADY_SCHEDULED');
   const at=new Date().toISOString();
   await client.query(`INSERT INTO inbox_follow_ups(id,lead_id,assignee_user_id,scheduled_at,note,created_by,history,request_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,[input.id,input.leadId,input.assigneeId,scheduledAt,note,actor.id,JSON.stringify([{action:'created',actorId:actor.id,at,scheduledAt,assigneeId:input.assigneeId,note}]),fingerprint]);
   await postgresAuditLogRepository.appendWithinTransaction(client,audit);
   return {item:map((await client.query(join+' WHERE f.id=$1',[input.id])).rows[0]),replayed:false};
  });
 }
 async change(id:string,input:Change,actor:Actor,audit:AuditEntry,scoped=false){
  if(!Number.isInteger(input.version)||input.version<1||!['reschedule','complete','cancel'].includes(input.action))throw Error('FOLLOW_UP_INPUT_INVALID');
  return withPostgresTransaction(async client=>{
   if(scoped){const lead=(await client.query("SELECT l.id FROM leads l JOIN inbox_follow_ups f ON f.lead_id=l.id WHERE f.id=$1 AND f.assignee_user_id=$2 AND l.sales_owner_user_id=$2 AND l.metadata->>'type'='inquiry' FOR UPDATE OF l",[id,actor.id])).rows[0];if(!lead||input.assigneeId&&input.assigneeId!==actor.id)throw Error('FOLLOW_UP_NOT_FOUND');}
   const {rows}=await client.query('SELECT * FROM inbox_follow_ups WHERE id=$1 FOR UPDATE',[id]);const row=rows[0];
   if(!row||scoped&&row.assignee_user_id!==actor.id)throw Error('FOLLOW_UP_NOT_FOUND');
   if(Number(row.version)!==input.version)throw Error('FOLLOW_UP_VERSION_CONFLICT');
   if(row.status!=='scheduled')throw Error('FOLLOW_UP_HISTORY_IMMUTABLE');
   let scheduledAt=timestamp(row.scheduled_at),assigneeId=row.assignee_user_id,note=row.note,status=row.status,outcome:string|null=null;
   const at=new Date().toISOString();
   if(input.action==='reschedule'){
    scheduledAt=schedule(input.scheduledAt);
    assigneeId=input.assigneeId||assigneeId;
    await assignee(client,assigneeId,row.lead_id);
    note=input.note!==undefined?text(input.note):note;if(!note)throw Error('FOLLOW_UP_INPUT_INVALID');
   }else{
    outcome=text(input.outcome);if(!outcome)throw Error('FOLLOW_UP_OUTCOME_REQUIRED');status=input.action==='complete'?'completed':'cancelled';
   }
   const event={action:input.action,actorId:actor.id,at,scheduledAt,assigneeId,note,outcome,previousVersion:input.version};
   await client.query(`UPDATE inbox_follow_ups SET scheduled_at=$2,assignee_user_id=$3,note=$4,status=$5,outcome=$6,
      resolved_at=CASE WHEN $5='scheduled' THEN NULL ELSE NOW() END,resolved_by=CASE WHEN $5='scheduled' THEN NULL ELSE $7 END,
      version=version+1,updated_at=NOW(),history=history||$8::jsonb WHERE id=$1`,[id,scheduledAt,assigneeId,note,status,outcome,actor.id,JSON.stringify([event])]);
   await postgresAuditLogRepository.appendWithinTransaction(client,audit);
   return map((await client.query(join+' WHERE f.id=$1',[id])).rows[0]);
  });
 }
}
export const postgresFollowUpRepository=new PostgresFollowUpRepository();
