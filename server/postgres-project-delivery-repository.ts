import crypto from 'node:crypto';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import {getDocumentStorage} from './document-storage.ts';
import {verifyVaultObject} from './document-vault-health.ts';
import {managedProject,validateTaskGraph,refreshProjectTaskProgress,resolveActiveIdentity} from './project-execution-workflow.ts';
import type {ProjectRecordScope} from './project-record-access.ts';
import {isProjectMember} from './project-record-access.ts';
type Q={query:(sql:string,args?:any[])=>Promise<any>};
type EvidenceInput={documentId:string;storageVersion:number;note:string};
type TransitionInput={action:'approve_qa'|'request_revision'|'record_sent'|'record_acceptance';version:number;note:string;documentId?:string;storageVersion?:number;revisionOwnerId?:string;revisionDueDate?:string};
const id=(prefix:string)=>prefix+'_'+crypto.randomBytes(12).toString('hex');
const day=(date:any)=>date instanceof Date?[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'):String(date||'').slice(0,10);
const validDate=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const plan=(p:any)=>({...p.metadata,status:p.status,startDate:day(p.start_date),targetEndDate:day(p.end_date),teamLead:p.metadata?.teamLead||p.owner});
async function actor(db:Q,audit:AuditEntry){
 const row=(await db.query("SELECT id,name,stakeholder_type,permissions,status,mfa_enabled FROM users WHERE id=$1 FOR SHARE",[audit.actorUserId||''])).rows[0];
 if(!row||row.status!=='active')throw Error('DELIVERY_ACCESS_DENIED');return row;
}
const portfolio=(u:any)=>u.stakeholder_type==='Master'||(['Executive','Project_Manager'].includes(u.stakeholder_type)&&u.permissions?.canManageProjects===true);
const canReview=(u:any)=>portfolio(u)&&u.mfa_enabled===true;
async function lockProject(db:Q,projectId:string){const row=(await db.query('SELECT * FROM projects WHERE id=$1 FOR UPDATE',[projectId])).rows[0];if(!row||!managedProject(row.metadata))throw Error('DELIVERY_PLAN_REQUIRED');return row;}
async function canUseDocument(db:Q,u:any,docId:string){
 const d=(await db.query('SELECT id,owner_user_id,related_entity,related_id FROM documents WHERE id=$1 FOR SHARE',[docId])).rows[0];if(!d)return false;
 return u.stakeholder_type==='Master'||d.owner_user_id===u.id||Boolean((await db.query('SELECT 1 FROM document_access WHERE document_id=$1 AND user_id=$2 FOR SHARE',[docId,u.id])).rowCount);
}
async function proof(db:Q,projectId:string,u:any,input:EvidenceInput){
 if(!input.documentId||!Number.isInteger(input.storageVersion)||input.storageVersion<1||!input.note.trim())throw Error('DELIVERY_EVIDENCE_REQUIRED');
 const d=(await db.query('SELECT * FROM documents WHERE id=$1 FOR SHARE',[input.documentId])).rows[0];
 if(!d||d.source_type!=='private_file'||d.status!=='ready'||d.related_entity!=='Project'||d.related_id!==projectId||Number(d.storage_version)!==input.storageVersion)throw Error('DELIVERY_EVIDENCE_INVALID');
 if(!await canUseDocument(db,u,d.id))throw Error('DELIVERY_DOCUMENT_ACCESS_DENIED');
 const row=(await db.query("SELECT * FROM document_file_objects WHERE document_id=$1 AND storage_version=$2 AND storage_key=$3 AND state='ready' FOR SHARE",[d.id,input.storageVersion,d.storage_key])).rows[0];
 if(!row||row.content_sha256!==d.content_sha256||row.storage_sha256!==d.storage_sha256||!await verifyVaultObject(getDocumentStorage(),row))throw Error('DELIVERY_EVIDENCE_INVALID');return row;
}
async function pinnedProof(db:Q,deliveryId:string,kind:string,u:any){
 const row=(await db.query(`SELECT e.*,f.state,f.storage_provider,f.size_bytes,f.document_id AS original_document_id FROM project_delivery_evidence e JOIN document_file_objects f ON e.storage_key=f.storage_key AND e.document_id=f.document_id AND e.storage_version=f.storage_version AND e.content_sha256=f.content_sha256 AND e.storage_sha256=f.storage_sha256 WHERE e.delivery_id=$1 AND e.kind=$2 AND f.state IN ('ready','retired') FOR SHARE OF f`,[deliveryId,kind])).rows[0];
 if(!row||!await verifyVaultObject(getDocumentStorage(),row))throw Error('DELIVERY_EVIDENCE_INVALID');
 if(!await canUseDocument(db,u,row.document_id))throw Error('DELIVERY_DOCUMENT_ACCESS_DENIED');return row;
}
async function pin(db:Q,deliveryId:string,kind:string,record:any,u:any,note:string){
 await db.query(`INSERT INTO project_delivery_evidence(delivery_id,kind,document_id,storage_key,storage_version,content_sha256,storage_sha256,recorded_by,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[deliveryId,kind,record.document_id,record.storage_key,record.storage_version,record.content_sha256,record.storage_sha256,u.id,note.trim().slice(0,2000)]);
}
async function assertReviewReady(db:Q,project:any){
 if(project.status!=='review'||!Number(project.metadata?.executionPlanVersion))throw Error('DELIVERY_REVIEW_STATUS_REQUIRED');
 const tasks=(await db.query('SELECT id,status FROM tasks WHERE project_id=$1 FOR SHARE',[project.id])).rows;
 if(!tasks.length||tasks.some((t:any)=>t.status!=='done')||!Array.isArray(project.metadata?.milestones)||!project.metadata.milestones.length||project.metadata.milestones.some((m:any)=>!m.completed))throw Error('DELIVERY_OPEN_WORK');
}
export const postgresProjectDeliveryRepository={
 async list(projectId:string,scope:ProjectRecordScope,audit:AuditEntry){
  const db=getPostgresPool();const u=await actor(db,audit);
  const project=(await db.query('SELECT * FROM projects WHERE id=$1',[projectId])).rows[0];
  if(!project||!scope.all&&!isProjectMember(plan(project),scope))throw Error('DELIVERY_ACCESS_DENIED');
  const records=(await db.query('SELECT * FROM project_delivery_reviews WHERE project_id=$1 ORDER BY submitted_at DESC',[projectId])).rows;
  const allProof=(await db.query(`SELECT e.delivery_id,e.kind,e.document_id,e.storage_version,e.note,e.recorded_at,d.name FROM project_delivery_evidence e JOIN project_delivery_reviews r ON r.id=e.delivery_id JOIN documents d ON d.id=e.document_id WHERE r.project_id=$1`,[projectId])).rows;
  const evidence=[];for(const item of allProof){const allowed=await canUseDocument(db,u,item.document_id);evidence.push(allowed?item:{delivery_id:item.delivery_id,kind:item.kind,recorded_at:item.recorded_at,restricted:true});}
  const closure=(await db.query('SELECT * FROM project_closure_reviews WHERE project_id=$1',[projectId])).rows[0]||null;
  return {records:records.map((r:any)=>({id:r.id,title:r.title,projectId:r.project_id,submittedBy:r.submitted_by,submittedAt:r.submitted_at,status:r.status,version:r.version,reviewerId:r.reviewer_id,revisionTaskId:r.revision_task_id,supersedesId:r.supersedes_id,milestoneId:r.milestone_id,reviewNote:r.review_note,history:r.history,evidence:evidence.filter((e:any)=>e.delivery_id===r.id)})),closure,canReview:canReview(u),canSubmit:scope.all||isProjectMember(plan(project),scope),managed:managedProject(project.metadata)};
 },
 async submit(projectId:string,input:EvidenceInput&{title:string;requestId:string;supersedesId?:string;milestoneId?:string},scope:ProjectRecordScope,audit:AuditEntry){
  if(!input.title.trim()||!/^[A-Za-z0-9_-]{12,120}$/.test(input.requestId))throw Error('DELIVERY_INPUT_REQUIRED');
  return withPostgresTransaction(async db=>{
   const project=await lockProject(db,projectId);const u=await actor(db,audit);
   if(!scope.all&&!isProjectMember(plan(project),scope))throw Error('DELIVERY_ACCESS_DENIED');
   const fingerprint=crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
   const existing=(await db.query('SELECT id,request_fingerprint FROM project_delivery_reviews WHERE project_id=$1 AND submitted_by=$2 AND request_id=$3',[projectId,u.id,input.requestId])).rows[0];
   if(existing){if(existing.request_fingerprint!==fingerprint)throw Error('DELIVERY_REQUEST_CONFLICT');return {id:existing.id,replayed:true};}
   await assertReviewReady(db,project);
   if(input.milestoneId&&!project.metadata.milestones.some((m:any)=>m.id===input.milestoneId))throw Error('DELIVERY_MILESTONE_INVALID');
   if(input.supersedesId){
    const prior=(await db.query('SELECT * FROM project_delivery_reviews WHERE id=$1 AND project_id=$2 FOR UPDATE',[input.supersedesId,projectId])).rows[0];
    if(!prior||prior.status!=='revision_requested'||prior.title!==input.title.trim()||String(prior.milestone_id||'')!==String(input.milestoneId||'')||!(await db.query("SELECT id FROM tasks WHERE id=$1 AND project_id=$2 AND status='done' FOR SHARE",[prior.revision_task_id,projectId])).rowCount)throw Error('DELIVERY_REVISION_NOT_READY');
    if((await db.query('SELECT id FROM project_delivery_reviews WHERE supersedes_id=$1',[prior.id])).rowCount)throw Error('DELIVERY_REVISION_ALREADY_SUBMITTED');
    const old=(await db.query("SELECT document_id,storage_version FROM project_delivery_evidence WHERE delivery_id=$1 AND kind='submission'",[prior.id])).rows[0];
    if(old?.document_id===input.documentId&&Number(old?.storage_version)===input.storageVersion)throw Error('DELIVERY_NEW_VERSION_REQUIRED');
   }
   const object=await proof(db,projectId,u,input);const key=id('delivery');
   await db.query(`INSERT INTO project_delivery_reviews(id,project_id,title,request_id,request_fingerprint,submitted_by,supersedes_id,milestone_id,history) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,[key,projectId,input.title.trim().slice(0,200),input.requestId,fingerprint,u.id,input.supersedesId||null,input.milestoneId||null,JSON.stringify([{action:'submitted',actorId:u.id,at:new Date().toISOString()}])]);
   await pin(db,key,'submission',object,u,input.note);
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return {id:key,replayed:false};
  });
 },
 async transition(projectId:string,deliveryId:string,input:TransitionInput,audit:AuditEntry){
  if(!Number.isInteger(input.version)||!input.note.trim())throw Error('DELIVERY_REVIEW_NOTE_REQUIRED');
  return withPostgresTransaction(async db=>{
   const project=await lockProject(db,projectId);const u=await actor(db,audit);
   if(!canReview(u))throw Error('DELIVERY_REVIEW_ACCESS_DENIED');
   await assertReviewReady(db,project);
   const row=(await db.query('SELECT * FROM project_delivery_reviews WHERE id=$1 AND project_id=$2 FOR UPDATE',[deliveryId,projectId])).rows[0];
   if(!row||Number(row.version)!==input.version)throw Error('DELIVERY_VERSION_CONFLICT');
   const allowed:Record<string,string[]>={submitted:['approve_qa','request_revision'],qa_approved:['record_sent'],sent:['record_acceptance']};
   if(!allowed[row.status]?.includes(input.action))throw Error('DELIVERY_TRANSITION_INVALID');
   if(['approve_qa','request_revision'].includes(input.action)&&row.submitted_by===u.id)throw Error('DELIVERY_INDEPENDENT_REVIEW_REQUIRED');
   await pinnedProof(db,row.id,'submission',u);
   let status:string='',reviewerId=row.reviewer_id,revisionTaskId:string|null=null;
   if(input.action==='approve_qa'){status='qa_approved';reviewerId=u.id;}
   if(input.action==='request_revision'){
    const p=plan(project);const owner=await resolveActiveIdentity(db,input.revisionOwnerId||'');
    if(!owner||!validDate(input.revisionDueDate)||input.revisionDueDate< p.startDate||input.revisionDueDate>p.targetEndDate)throw Error('DELIVERY_REVISION_TASK_REQUIRED');
    revisionTaskId=id('task_revision');const draft={id:revisionTaskId,title:'Revision: '+row.title,description:input.note.trim().slice(0,2000),status:'todo',priority:'high',assigneeUserId:owner.id,assignee:owner.name,dependencyIds:[],milestoneId:row.milestone_id||'',dueDate:input.revisionDueDate};
    validateTaskGraph({...p,status:'in_progress'},[],draft);
    await db.query("INSERT INTO tasks(id,project_id,title,description,status,priority,assignee_user_id,due_date,metadata,created_at,updated_at) VALUES($1,$2,$3,$4,'todo','high',$5,$6,$7::jsonb,NOW(),NOW())",[revisionTaskId,projectId,draft.title,draft.description,owner.id,draft.dueDate,JSON.stringify({assignee:owner.name,assignedTo:owner.name,dependencyIds:[],milestoneId:draft.milestoneId,executionVersion:1,sourceDeliveryReviewId:row.id})]);
    await db.query("UPDATE projects SET status='in_progress' WHERE id=$1",[projectId]);await refreshProjectTaskProgress(db,projectId);
    status='revision_requested';reviewerId=u.id;
   }
   if(input.action==='record_sent'||input.action==='record_acceptance'){
    if(input.action==='record_acceptance')await pinnedProof(db,row.id,'sent',u);
    const object=await proof(db,projectId,u,{documentId:input.documentId||'',storageVersion:Number(input.storageVersion),note:input.note});
    const duplicate=(await db.query('SELECT 1 FROM project_delivery_evidence WHERE delivery_id=$1 AND document_id=$2 AND storage_version=$3',[row.id,object.document_id,object.storage_version])).rowCount;
    if(duplicate)throw Error('DELIVERY_DISTINCT_EVIDENCE_REQUIRED');
    await pin(db,row.id,input.action==='record_sent'?'sent':'acceptance',object,u,input.note);status=input.action==='record_sent'?'sent':'accepted';
   }
   const event={action:input.action,actorId:u.id,at:new Date().toISOString(),note:input.note.trim().slice(0,2000),revisionTaskId};
   const updated=await db.query('UPDATE project_delivery_reviews SET status=$2,reviewer_id=$3,revision_task_id=$4,review_note=$5,version=version+1,history=history||$6::jsonb WHERE id=$1 RETURNING id,status,version',[row.id,status,reviewerId,revisionTaskId,event.note,JSON.stringify([event])]);
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return {...updated.rows[0],revisionTaskId};
  });
 },
 async close(projectId:string,input:{note:string;expectedUpdatedAt:string},audit:AuditEntry){
  if(!input.note.trim()||!input.expectedUpdatedAt)throw Error('DELIVERY_CLOSURE_REVIEW_REQUIRED');
  return withPostgresTransaction(async db=>{
   const project=await lockProject(db,projectId);const u=await actor(db,audit);
   if(!canReview(u))throw Error('DELIVERY_REVIEW_ACCESS_DENIED');
   const already=(await db.query('SELECT project_id FROM project_closure_reviews WHERE project_id=$1',[projectId])).rows[0];if(already&&project.status==='completed')return {projectId,replayed:true};
   if(new Date(project.updated_at).toISOString()!==input.expectedUpdatedAt)throw Error('DELIVERY_PROJECT_VERSION_CONFLICT');
   await assertReviewReady(db,project);
   if((await db.query("SELECT 1 FROM vendor_project_engagements WHERE project_id=$1 AND status<>'closed' LIMIT 1",[projectId])).rowCount)throw Error('DELIVERY_VENDOR_ENGAGEMENT_OPEN');
   const leaves=(await db.query(`SELECT r.* FROM project_delivery_reviews r WHERE r.project_id=$1 AND NOT EXISTS(SELECT 1 FROM project_delivery_reviews newer WHERE newer.supersedes_id=r.id) ORDER BY r.id FOR UPDATE OF r`,[projectId])).rows;
   if(!leaves.length||leaves.some((d:any)=>d.status!=='accepted'))throw Error('DELIVERY_ACCEPTANCE_REQUIRED');
   for(const leaf of leaves)for(const kind of ['submission','sent','acceptance'])await pinnedProof(db,leaf.id,kind,u);
   await db.query('INSERT INTO project_closure_reviews(project_id,reviewed_by,review_note,accepted_delivery_ids,execution_plan_version) VALUES($1,$2,$3,$4::jsonb,$5)',[projectId,u.id,input.note.trim().slice(0,2000),JSON.stringify(leaves.map((r:any)=>r.id)),project.metadata.executionPlanVersion]);
   await db.query("UPDATE projects SET status='completed',metadata=metadata||$2::jsonb,updated_at=GREATEST(NOW(),updated_at+interval '1 millisecond') WHERE id=$1",[projectId,JSON.stringify({progressPercent:100,formalClosure:true})]);
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return {projectId,replayed:false};
  });
 }
};
