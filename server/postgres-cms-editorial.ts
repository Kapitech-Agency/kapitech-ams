import type {PoolClient} from 'pg';
import type {StoredUser} from './db.ts';
import {resolveActorUsernames} from './actor-usernames.ts';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';

const tables={service:'cms_services',project:'cms_projects',testimonial:'cms_testimonials',insight:'cms_insights'} as const;
export type EditorialKind=keyof typeof tables|'career';
export const editorialKinds=['service','project','testimonial','insight','career'] as const;
type Stage='draft'|'review'|'approved'|'published'|'archived';
export class EditorialConflict extends Error {status=409;}
const conflict=(message:string):never=>{throw new EditorialConflict(message);};
export function legacyEditorialStage(kind:EditorialKind,record:any):Stage{
 if(kind==='insight')return record.status==='published'?'published':record.status==='archived'?'archived':'draft';
 const published=(kind==='service'||kind==='career')?record.isPublished===true:record.isPublished!==false;
 return published?'published':'draft';
}
export async function adminEditorialStages(kind:EditorialKind,records:any[]){
 if(!records.length)return records;
 const {rows}=await getPostgresPool().query('SELECT record_id,stage FROM cms_editorial_reviews WHERE kind=$1 AND record_id=ANY($2::text[])',[kind,records.map(x=>x.id)]);
 const stages=new Map(rows.map(x=>[x.record_id,x.stage]));return records.map(x=>({...x,editorialStage:stages.get(x.id)??legacyEditorialStage(kind,x)}));
}
export async function readEditorial(db:PoolClient,kind:EditorialKind,id:string,legacy:Stage){
 return (await db.query('SELECT * FROM cms_editorial_reviews WHERE kind=$1 AND record_id=$2 FOR UPDATE',[kind,id])).rows[0]??{kind,record_id:id,stage:legacy,version:0,history:[],author_id:null,editor_id:null,submitter_id:null,reviewer_id:null};
}
export async function recordDraftEdit(db:PoolClient,kind:EditorialKind,id:string,legacy:Stage,audit?:AuditEntry){
 const state=await readEditorial(db,kind,id,legacy);
 if(state.stage!=='draft')conflict('Reopen the editorial record before editing.');
 const actor=audit?.actorUserId??null;
 await db.query(`INSERT INTO cms_editorial_reviews(kind,record_id,stage,author_id,editor_id,version) VALUES($1,$2,'draft',$3,$3,1)
 ON CONFLICT(kind,record_id) DO UPDATE SET author_id=COALESCE(cms_editorial_reviews.author_id,EXCLUDED.author_id),editor_id=EXCLUDED.editor_id,version=cms_editorial_reviews.version+1`,[kind,id,actor]);
}
export async function assertEditorialDelete(db:PoolClient,kind:EditorialKind,id:string,legacy:Stage){
 const state=await readEditorial(db,kind,id,legacy);
 if(!['draft','archived'].includes(state.stage))conflict('Reopen the editorial record before deleting.');
 await db.query('DELETE FROM cms_editorial_reviews WHERE kind=$1 AND record_id=$2',[kind,id]);
}
export async function lockCareerPositions(db:PoolClient,initialize=true):Promise<any[]>{
 if(initialize)await db.query("INSERT INTO cms_settings(key,value) VALUES('careerPositions',$1::jsonb) ON CONFLICT(key) DO NOTHING",['[]']);
 const row=(await db.query("SELECT value FROM cms_settings WHERE key='careerPositions' FOR UPDATE")).rows[0];
 if(!row)return [];
 if(!Array.isArray(row.value))conflict('Career records require migration review.');return row.value;
}
async function lockContent(db:PoolClient,kind:EditorialKind,id:string,initialize=true){
 if(kind==='career'){
  const positions=await lockCareerPositions(db,initialize),record=positions.find(x=>x.id===id);
  return record?{record,positions}:null;
 }
 const row=(await db.query(`SELECT * FROM ${tables[kind]} WHERE id=$1 FOR UPDATE`,[id])).rows[0];
 return row?{record:kind==='insight'?row:row.data,positions:null}:null;
}
// Owner-approved exception, 2027-01-02: only the active CEO's canonical
// server identity may self-approve Website CMS content. No other workflow uses it.
export function mayCeoSelfApproveCms(user?:Pick<StoredUser,'status'|'stakeholderType'|'accessLevel'|'businessRole'>|null):boolean{
 return Boolean(user&&user.status==='active'&&user.stakeholderType==='Master'&&user.accessLevel==='Super Admin'&&user.businessRole==='CEO');
}
const isOwnReview=(s:any,actor:string)=>actor===s.author_id||actor===s.editor_id||actor===s.submitter_id;
const actions=(s:any,actor:string,ceoSelfApproval=false)=>s.stage==='draft'?['submit']:s.stage==='review'?(!isOwnReview(s,actor)?['approve','return']:ceoSelfApproval?['approve']:[]):s.stage==='approved'?['publish','reopen']:['reopen'];
const view=async(db:PoolClient,s:any,actor:string,ceoSelfApproval=false)=>{
 const history=Array.isArray(s.history)?s.history:[];
 const names=await resolveActorUsernames([s.author_id,s.editor_id,s.submitter_id,s.reviewer_id,...history.map((event:any)=>event.actorId)],db);
 return {stage:s.stage,version:s.version,actions:actions(s,actor,ceoSelfApproval),
  history:history.map((event:any)=>({...event,actorUsername:names.get(event.actorId)??null})),
  authorUsername:names.get(s.author_id)??null,editorUsername:names.get(s.editor_id)??null,
  submitterUsername:names.get(s.submitter_id)??null,reviewerUsername:names.get(s.reviewer_id)??null,
  ceoSelfApprovalAvailable:s.stage==='review'&&isOwnReview(s,actor)&&ceoSelfApproval};
};
async function linkedCaseRequirements(db:PoolClient,kind:EditorialKind,id:string,record:any){
 if(kind!=='project'||!(await db.query('SELECT 1 FROM case_study_project_sources WHERE case_study_id=$1',[id])).rowCount)return {requiresPublicationEvidence:false,missingPublicFields:[] as string[]};
 const fields=[['title','title'],['service','service category'],['pillar','service pillar'],['desc','English description'],['descId','Indonesian description'],['image','cover media']];
 const missingPublicFields=fields.filter(([key])=>typeof record?.[key]!=='string'||!record[key].trim()).map(([,label])=>label);
 return {requiresPublicationEvidence:true,missingPublicFields};
}

export const postgresCmsEditorial={
 async read(kind:EditorialKind,id:string,actor:string,authorOnly=false,ceoSelfApproval=false){return withPostgresTransaction(async db=>{
  const content=await lockContent(db,kind,id,false);if(!content)return null;
  const state=await readEditorial(db,kind,id,legacyEditorialStage(kind,content.record));
  if(authorOnly&&(kind!=='project'||state.author_id!==actor))return null;
  const result={...await view(db,state,actor,!authorOnly&&ceoSelfApproval),...await linkedCaseRequirements(db,kind,id,content.record)};return authorOnly?{...result,actions:result.actions.filter(a=>a==='submit')}:result;
 });},
 async transition(kind:EditorialKind,id:string,action:string,version:number,reason:string,audit:AuditEntry,authorOnly=false,ceoSelfApproval=false){return withPostgresTransaction(async db=>{
  const actor=audit.actorUserId;if(!actor)conflict('An authenticated editor is required.');
  if(!Number.isInteger(version)||version<0)conflict('Refresh the editorial version.');
  const content=await lockContent(db,kind,id);if(!content)return null;
  const state=await readEditorial(db,kind,id,legacyEditorialStage(kind,content.record));
  if(authorOnly&&(kind!=='project'||action!=='submit'||state.author_id!==actor))return null;
  if(version!==state.version)conflict('The editorial record changed. Refresh and retry.');
  if(!actions(state,actor!,!authorOnly&&ceoSelfApproval).includes(action))conflict('This editorial transition is not allowed.');
  const selfApproved=action==='approve'&&isOwnReview(state,actor!);
  const note=reason.trim().slice(0,1000)||(selfApproved?'CEO self-approval under Website CMS policy.':'');if(['return','reopen'].includes(action)&&!note)conflict('A reason is required.');
  const linked=await linkedCaseRequirements(db,kind,id,content.record);
  if(linked.requiresPublicationEvidence&&['submit','publish'].includes(action)){
   if(linked.missingPublicFields.length)conflict('Complete public content: '+linked.missingPublicFields.join(', ')+'.');
   if(action==='submit'&&!note)conflict('Record the authorization or client publication consent reference before review.');
   if(action==='publish'&&!(Array.isArray(state.history)&&state.history.some((event:any)=>event.action==='submit'&&String(event.reason||'').trim())))conflict('Publication authorization evidence is missing. Return to draft and resubmit.');
  }
  const stage:Stage=action==='submit'?'review':action==='approve'?'approved':action==='publish'?'published':'draft';
  const author=action==='reopen'?actor:state.author_id??actor,editor=action==='reopen'?actor:state.editor_id??actor;
  const submitter=action==='submit'?actor:stage==='draft'?null:state.submitter_id;
  const reviewer=action==='approve'?actor:stage==='draft'||stage==='review'?null:state.reviewer_id;
  const now=new Date().toISOString(),event={from:state.stage,to:stage,action,actorId:actor,at:now,reason:note,...(selfApproved?{reviewMode:'ceo_self_approval'}:{})};
  const {rows}=await db.query(`INSERT INTO cms_editorial_reviews(kind,record_id,stage,author_id,editor_id,submitter_id,reviewer_id,version,history)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) ON CONFLICT(kind,record_id) DO UPDATE SET stage=EXCLUDED.stage,author_id=EXCLUDED.author_id,editor_id=EXCLUDED.editor_id,submitter_id=EXCLUDED.submitter_id,reviewer_id=EXCLUDED.reviewer_id,version=EXCLUDED.version,history=EXCLUDED.history RETURNING *`,[kind,id,stage,author,editor,submitter,reviewer,state.version+1,JSON.stringify([...state.history,event])]);
  const published=stage==='published';
  if(kind==='career')await db.query("UPDATE cms_settings SET value=$1::jsonb,updated_at=NOW() WHERE key='careerPositions'",[JSON.stringify(content.positions!.map(x=>x.id===id?{...x,isPublished:published,updatedAt:now}:x))]);
  else if(kind==='insight')await db.query("UPDATE cms_insights SET status=$2,published_at=CASE WHEN $2='published' THEN NOW() ELSE NULL END,updated_at=NOW() WHERE id=$1",[id,published?'published':'draft']);
  else await db.query(`UPDATE ${tables[kind]} SET data=jsonb_set(data,'{isPublished}',to_jsonb($2::boolean)),updated_at=NOW() WHERE id=$1`,[id,published]);
  await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:selfApproved?'CMS_EDITORIAL_APPROVE_CEO_SELF':'CMS_EDITORIAL_'+action.toUpperCase(),details:`Editorial ${kind} ${id}: ${state.stage} to ${stage}.${selfApproved?' CEO self-approval under Website CMS policy.':''}`});
  return {...await view(db,rows[0],actor!,!authorOnly&&ceoSelfApproval),...linked};
 });}
};
