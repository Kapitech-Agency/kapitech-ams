import type {PoolClient} from 'pg';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresTimeLogRepository} from './postgres-time-log-repository.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import crypto from 'node:crypto';
type Input={requestId:string;action:'record'|'defer';date?:string;durationMinutes?:number;billable?:boolean;note?:string};
const text=(v:unknown,n=2000)=>typeof v==='string'?v.trim().slice(0,n):'';
const iso=(v:any)=>new Date(v).toISOString();
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
function validated(raw:any):Input{
 const requestId=text(raw?.requestId,120),action=raw?.action,notes=text(raw?.note);
 if(!/^th_[A-Za-z0-9_-]{16,100}$/.test(requestId)||!['record','defer'].includes(action))throw Error('TASK_TIME_INPUT_INVALID');
 const date=raw?.date,minutes=Number(raw?.durationMinutes);
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(!day(date)||date>today)throw Error('TASK_TIME_INPUT_INVALID');
 if(action==='defer')return {requestId,action,date,note:notes};
 if(!Number.isInteger(minutes)||minutes<=0||minutes>1440||typeof raw.billable!=='boolean')throw Error('TASK_TIME_INPUT_INVALID');
 return {requestId,action,date,durationMinutes:minutes,billable:raw.billable,note:notes};
}
const fingerprint=(v:Input)=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function replayInlineTaskTime(db:PoolClient,taskId:string,actorId:string,raw:unknown){
 if(!raw)return false;
 const input=validated(raw),row=(await db.query('SELECT task_id,actor_user_id,request_fingerprint FROM task_time_handoffs WHERE id=$1 FOR SHARE',[input.requestId])).rows[0];
 if(!row)return false;
 if(row.task_id!==taskId||row.actor_user_id!==actorId||row.request_fingerprint!==fingerprint(input))throw Error('TASK_TIME_REQUEST_CONFLICT');return true;
}
async function recordTime(db:PoolClient,input:Input,row:{id:string;taskId:string;projectId:string;actorId:string},audit:AuditEntry){
 // Exact work date, explicit duration and billable choice. No inferred wall-clock timer.
 const logId='tim_'+crypto.randomUUID();
 await postgresTimeLogRepository.createWithinTransaction(db,{id:logId,projectId:row.projectId,taskId:row.taskId,userId:row.actorId,user:audit.actor,durationMinutes:input.durationMinutes,billable:input.billable,date:input.date,notes:input.note||'',createdAt:new Date().toISOString()},{...audit,action:'TIMELOG_CREATED',details:'Recorded explicit task-handover time.'});
 return logId;
}
export async function createInlineTaskTime(db:PoolClient,task:any,actorId:string,raw:unknown,audit:AuditEntry){
 const input=validated(raw);
 if(!task.project_id||task.assignee_user_id!==actorId)throw Error('TASK_TIME_SCOPE_DENIED');
 const row={id:input.requestId,taskId:task.id,projectId:task.project_id,actorId};
 await db.query("SELECT ams_timesheet_week_lock($1,date_trunc('week',$2::date)::date)",[actorId,input.date]);
 const protectedWeek=(await db.query("SELECT 1 FROM timesheets WHERE user_id=$1 AND week_start=date_trunc('week',$2::date)::date AND status<>'returned'",[actorId,input.date])).rowCount;
 if(protectedWeek)throw Error('TIMESHEET_PERIOD_PROTECTED');
 const timeLogId=input.action==='record'?await recordTime(db,input,row,audit):null;
 await db.query('INSERT INTO task_time_handoffs(id,task_id,project_id,actor_user_id,previous_task_updated_at,request_fingerprint,work_date,state,time_log_id,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[row.id,row.taskId,row.projectId,row.actorId,iso(task.updated_at),fingerprint(input),input.date,input.action==='record'?'recorded':'deferred',timeLogId,input.note||'']);
 await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:input.action==='record'?'TASK_TIME_RECORDED':'TASK_TIME_DEFERRED',details:'Recorded task-handover time choice.'});
}
export async function listDeferredTaskTime(actorId:string){
 const {rows}=await getPostgresPool().query("SELECT h.id,h.task_id AS \"taskId\",h.project_id AS \"projectId\",t.title AS \"taskTitle\",p.name AS \"projectName\",h.version,h.note,h.work_date::text AS \"workDate\",h.created_at AS \"createdAt\" FROM task_time_handoffs h JOIN tasks t ON t.id=h.task_id JOIN projects p ON p.id=h.project_id WHERE h.actor_user_id=$1 AND h.time_log_id IS NULL ORDER BY h.created_at,h.id",[actorId]);return rows;
}
export async function resolveDeferredTaskTime(id:string,actorId:string,raw:any,audit:AuditEntry){
 const input=validated({...raw,requestId:id,action:'record'});
 const version=Number(raw?.version);if(!Number.isInteger(version)||version<1)throw Error('TASK_TIME_INPUT_INVALID');
 return withPostgresTransaction(async db=>{
  // Acquire project lock before handoff/task, same order as status updates.
  const found=(await db.query('SELECT project_id FROM task_time_handoffs WHERE id=$1 AND actor_user_id=$2',[id,actorId])).rows[0];if(!found)throw Error('TASK_TIME_NOT_FOUND');
  await db.query('SELECT id FROM projects WHERE id=$1 FOR UPDATE',[found.project_id]);
  const row=(await db.query('SELECT * FROM task_time_handoffs WHERE id=$1 AND actor_user_id=$2 FOR UPDATE',[id,actorId])).rows[0];if(!row)throw Error('TASK_TIME_NOT_FOUND');
  if(row.time_log_id){if(row.version===version+1&&row.resolution_fingerprint===fingerprint(input))return {replayed:true};throw Error('TASK_TIME_VERSION_CONFLICT');}
  if(row.version!==version)throw Error('TASK_TIME_VERSION_CONFLICT');
  // Serialize against weekly submission even if the work date is corrected.
  const weeks=(await db.query("SELECT DISTINCT date_trunc('week',v::date)::date AS week FROM unnest(ARRAY[$1::text,$2::text]) v ORDER BY week",[row.work_date instanceof Date?row.work_date.toISOString().slice(0,10):String(row.work_date).slice(0,10),input.date])).rows;
  for(const w of weeks)await db.query('SELECT ams_timesheet_week_lock($1,$2::date)',[actorId,w.week]);
  const logId=await recordTime(db,input,{id,taskId:row.task_id,projectId:row.project_id,actorId},audit);
  await db.query("UPDATE task_time_handoffs SET state='recorded',time_log_id=$2,version=version+1,resolution_fingerprint=$3,work_date=$4,updated_at=NOW() WHERE id=$1",[id,logId,fingerprint(input),input.date]);
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'TASK_DEFERRED_TIME_RESOLVED',details:'Resolved deferred task time with a canonical entry.'});return {replayed:false,timeLogId:logId};
 });
}
