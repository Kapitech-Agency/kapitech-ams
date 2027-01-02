import crypto from 'node:crypto';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
export const peopleKinds=['profile','onboarding','offboarding','employment_contract','leave'] as const;
export type PeopleKind=typeof peopleKinds[number];
export class PeopleConflict extends Error {status=409;}
const reject=(msg:string):never=>{throw new PeopleConflict(msg);};
const txt=(v:unknown,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const date=(v:unknown,required=false)=>{const s=txt(v,24);if(!s&&!required)return null;if(!/^\d{4}-\d{2}-\d{2}$/.test(s))reject('A valid date is required.');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)reject('Invalid calendar date.');return s;};
const states:Record<PeopleKind,string[]>={profile:['active','on_leave','ended'],onboarding:['draft','in_progress','blocked','completed'],offboarding:['draft','in_progress','blocked','completed'],employment_contract:['draft','active','ended'],leave:['draft','pending_review','approved','rejected','cancelled']};
const transitions:Record<string,string[]>={draft:['in_progress','active','pending_review','cancelled'],in_progress:['blocked','completed'],blocked:['in_progress'],active:['on_leave','ended'],on_leave:['active','ended'],pending_review:['approved','rejected','cancelled'],approved:['cancelled'],rejected:[],cancelled:[],completed:[],ended:[]};
const dataFields:Record<PeopleKind,string[]>={profile:['jobTitle','department','employmentType','documentReference','notes'],onboarding:['notes'],offboarding:['notes'],employment_contract:['contractType','documentReference','renewalReview','notes'],leave:['leaveType','documentReference','notes']};
const isoDate=(v:any)=>v instanceof Date?`${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`:String(v||'').slice(0,10)||null;
const map=(r:any)=>({...r,start_date:isoDate(r.start_date),end_date:isoDate(r.end_date)});
function cleanData(kind:PeopleKind,v:any){
 const data:Record<string,any>={};for(const key of dataFields[kind])if(v&&key in v)data[key]=txt(v[key],key==='notes'?3000:500);
 if(kind==='profile'&&(!data.jobTitle||!data.employmentType))reject('Job title and employment type are required.');
 if(kind==='employment_contract'&&(!data.contractType||!data.documentReference))reject('Contract type and document reference are required.');
 if(kind==='leave'&&!data.leaveType)reject('Leave type is required.');
 if(kind==='onboarding'||kind==='offboarding'){
  if(!Array.isArray(v?.checklist)||v.checklist.length<1||v.checklist.length>30)reject('Add 1–30 checklist items.');
  data.checklist=v.checklist.map((x:any)=>({label:txt(x?.label,200),completed:x?.completed===true,evidence:txt(x?.evidence,500)}));
  if(data.checklist.some((x:any)=>!x.label||x.completed&&!x.evidence)||new Set(data.checklist.map((x:any)=>x.label.toLowerCase())).size!==data.checklist.length)reject('Checklist labels must be unique and completed items require evidence.');
 }
 return data;
}
const requireActor=(audit:AuditEntry)=>audit.actorUserId||reject('Authenticated HR reviewer required.');
export const postgresPeopleOperations={
 async list(kind:PeopleKind){const {rows}=await getPostgresPool().query('SELECT p.*,u.name AS member_name,o.username AS owner_name,r.username AS reviewer_name FROM people_operations_records p JOIN users u ON u.id=p.member_id LEFT JOIN users o ON o.id=p.owner_id LEFT JOIN users r ON r.id=p.reviewer_id WHERE p.kind=$1 ORDER BY p.updated_at DESC',[kind]);return rows.map(map);},
 async directory(){const {rows}=await getPostgresPool().query('SELECT id,name,division,role,status FROM users ORDER BY name,id');return rows;},
 async availability(start:string,end:string){const from=date(start,true),to=date(end,true);if(from!>to!)reject('End date must be on or after start.');const {rows}=await getPostgresPool().query(`SELECT p.id,p.member_id,u.name AS member_name,u.division AS department,p.start_date,p.end_date FROM people_operations_records p JOIN users u ON u.id=p.member_id WHERE p.kind='leave' AND p.status='approved' AND p.start_date<=$2 AND p.end_date>=$1 ORDER BY p.start_date,p.member_id`,[from,to]);return rows.map(map);},
 async reports(){const {rows}=await getPostgresPool().query('SELECT kind,status,COUNT(*)::int AS total FROM (SELECT kind,status FROM people_operations_records UNION ALL SELECT kind,status FROM people_development_records) records GROUP BY kind,status ORDER BY kind,status');return rows;},
 async create(kind:PeopleKind,input:any,audit:AuditEntry){const actor=requireActor(audit),id='hr_'+crypto.randomUUID(),member=txt(input.memberId,120),owner=txt(input.ownerId,120)||null,from=date(input.startDate,true),to=date(input.endDate,kind==='leave');if(to&&from!>to)reject('End date precedes start.');const data=cleanData(kind,input.data);
  return withPostgresTransaction(async db=>{const person=(await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[member])).rows[0];if(!person)reject('Select an existing team member.');if(owner&&!(await db.query('SELECT id FROM users WHERE id=$1',[owner])).rowCount)reject('Select an existing owner.');if(kind==='profile'&&(await db.query("SELECT id FROM people_operations_records WHERE kind='profile' AND member_id=$1",[member])).rowCount)reject('An employment profile already exists.');const status=kind==='profile'?'active':'draft';
   const result=await db.query(`INSERT INTO people_operations_records(id,kind,member_id,owner_id,status,start_date,end_date,data,created_by,updated_by,history) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$9,$10::jsonb) RETURNING *`,[id,kind,member,owner,status,from,to,JSON.stringify(data),actor,JSON.stringify([{action:'created',actorId:actor,at:new Date().toISOString()}])]);await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'PEOPLE_RECORD_CREATED',details:'Restricted people record created.'});return map(result.rows[0]);});},
 async update(kind:PeopleKind,id:string,input:any,audit:AuditEntry){const actor=requireActor(audit);return withPostgresTransaction(async db=>{
  // Lock canonical member first, then the record, to serialize overlaps and lifecycle updates.
  const ref=(await db.query('SELECT member_id FROM people_operations_records WHERE id=$1 AND kind=$2',[id,kind])).rows[0];if(!ref)return null;
  await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[ref.member_id]);const old=(await db.query('SELECT * FROM people_operations_records WHERE id=$1 AND kind=$2 FOR UPDATE',[id,kind])).rows[0];if(!old)return null;
  if(!Number.isInteger(input.version)||input.version!==old.version)reject('The record changed. Refresh and retry.');
  if(input.memberId&&input.memberId!==old.member_id)reject('The team identity cannot be changed.');
  const next=txt(input.status,40)||old.status;if(!states[kind].includes(next)||next!==old.status&&!transitions[old.status]?.includes(next))reject('Invalid status transition.');
  const terminal=['completed','ended','rejected','cancelled'].includes(old.status);if(terminal)reject('Final records are retained as history.');
  const contentEdit=input.data!==undefined||input.startDate!==undefined||input.endDate!==undefined||input.ownerId!==undefined;
  if(kind==='leave'&&contentEdit&&old.status!=='draft')reject('Submitted leave cannot be edited.');
  if(kind==='leave'&&['approved','rejected'].includes(next)&&(old.created_by===actor||old.member_id===actor))reject('An independent reviewer must decide leave.');
  const from=input.startDate===undefined?isoDate(old.start_date):date(input.startDate,true),to=input.endDate===undefined?isoDate(old.end_date):date(input.endDate,kind==='leave');if(to&&from!>to)reject('End date precedes start.');
  const data=input.data===undefined?old.data:cleanData(kind,{...old.data,...input.data}),owner=input.ownerId===undefined?old.owner_id:txt(input.ownerId,120)||null;
  if(owner&&!(await db.query('SELECT id FROM users WHERE id=$1',[owner])).rowCount)reject('Select an existing owner.');
  if(kind==='leave'&&['pending_review','approved'].includes(next)){const overlap=await db.query("SELECT id FROM people_operations_records WHERE kind='leave' AND member_id=$1 AND id<>$2 AND status IN ('pending_review','approved') AND start_date<=$4 AND end_date>=$3 LIMIT 1",[old.member_id,id,from,to]);if(overlap.rowCount)reject('Leave dates overlap an existing submitted or approved absence.');}
  if(['onboarding','offboarding'].includes(kind)&&next==='completed'&&(!data.checklist?.length||data.checklist.some((x:any)=>!x.completed||!x.evidence)))reject('Complete and record evidence for all checklist items.');
  const note=txt(input.decisionReason,1000);if(next!==old.status&&['approved','rejected','cancelled','ended','completed'].includes(next)&&!note)reject('A recorded reason is required.');
  const reviewer=kind==='leave'&&['approved','rejected'].includes(next)?actor:old.reviewer_id;
  const {rows}=await db.query(`UPDATE people_operations_records SET status=$2,start_date=$3,end_date=$4,owner_id=$5,data=$6::jsonb,updated_by=$7,reviewer_id=$8,version=version+1,updated_at=NOW(),history=history||$9::jsonb WHERE id=$1 RETURNING *`,[id,next,from,to,owner,JSON.stringify(data),actor,reviewer,JSON.stringify([{action:'updated',from:old.status,to:next,actorId:actor,reason:note,at:new Date().toISOString(),...(contentEdit?{previous:{startDate:isoDate(old.start_date),endDate:isoDate(old.end_date),ownerId:old.owner_id,data:old.data}}:{})}])]);await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'PEOPLE_RECORD_UPDATED',details:'Restricted people record updated.'});return map(rows[0]);
 });}
};
