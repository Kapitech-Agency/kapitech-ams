import crypto from 'node:crypto';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import {appendSystemClientInteractionWithinTransaction} from './postgres-client-interaction-repository.ts';
import {getDocumentStorage} from './document-storage.ts';
import {verifyVaultObject} from './document-vault-health.ts';
type Q={query:(sql:string,args?:any[])=>Promise<any>};
const id=(prefix:string)=>prefix+'_'+crypto.randomBytes(12).toString('hex');
function day(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
function contract(row:any){return {...row.data,id:row.id,contractNumber:row.contract_number,clientId:row.client_id,projectId:row.project_id,status:row.status,contractType:row.contract_type,currency:row.currency,contractValue:Number(row.contract_value),sourceProposalId:row.source_proposal_id,workflowVersion:Number(row.workflow_version||0)};}
async function timeline(db:any,clientId:string,actor:AuditEntry,code:string,reference:string,subject:string,summary:string){
 const at=new Date().toISOString();
 await appendSystemClientInteractionWithinTransaction(db,{id:id('interaction'),clientId,type:'note',sourceType:'system',systemAction:code,sourceReferenceId:reference,subject,summary,contactName:'',outcome:'',nextStep:'',occurredAt:at,createdByUserId:actor.actorUserId||'',createdByName:actor.actor,createdAt:at});
}
async function owner(db:Q,userId:string){
 const {rows}=await db.query("SELECT id,name FROM users WHERE id=$1 AND status='active' AND (stakeholder_type='Master' OR permissions->>'canManageProjects'='true') FOR SHARE",[userId]);
 if(!rows[0])throw Error('ONBOARDING_OWNER_INVALID');return rows[0];
}
async function actorCanReview(db:Q,actorId:string){
 const {rows}=await db.query("SELECT stakeholder_type,permissions,status,mfa_enabled FROM users WHERE id=$1 FOR SHARE",[actorId]);
 const u=rows[0];if(!u||u.status!=='active'||!u.mfa_enabled||!(u.stakeholder_type==='Master'||u.permissions?.canManageClients||u.permissions?.canManageCrm))throw Error('CONTRACT_REVIEW_ACCESS_DENIED');
 return u;
}
export const postgresContractHandoffRepository={
 async fromQuotation(quotationId:string,audit:AuditEntry){
  if(!audit.actorUserId)throw Error('CONTRACT_REVIEW_ACCESS_DENIED');
  return withPostgresTransaction(async db=>{
   const quote=(await db.query('SELECT * FROM proposals WHERE id=$1 FOR UPDATE',[quotationId])).rows[0];
   if(!quote||quote.status!=='Accepted'||!quote.workflow_version||!quote.customer_outcome_reference||!quote.client_id)throw Error('CONTRACT_ACCEPTED_QUOTATION_REQUIRED');
   const existing=(await db.query('SELECT * FROM client_contracts WHERE source_proposal_id=$1',[quotationId])).rows[0];
   if(existing)return {contract:contract(existing),replayed:true};
   const client=(await db.query('SELECT id,name,company FROM clients WHERE id=$1 FOR SHARE',[quote.client_id])).rows[0];
   if(!client)throw Error('CONTRACT_CLIENT_REQUIRED');
   const details=(await db.query('SELECT description,quantity,unit_price FROM proposal_items WHERE proposal_id=$1 ORDER BY id',[quotationId])).rows;
   if(!details.length)throw Error('CONTRACT_SCOPE_REQUIRED');
   const key=id('ctr'),number='KAPI-SOW-'+crypto.createHash('sha256').update(quotationId).digest('hex').slice(0,16).toUpperCase(),now=new Date().toISOString();
   const data={title:quote.title,clientName:client.company||client.name,scope:details.map(d=>d.description+' · '+d.quantity).join('\n'),deliverables:details.map(d=>d.description),paymentTerms:quote.payment_terms||'',quotedItems:details.map(d=>({description:d.description,quantity:Number(d.quantity),unitPrice:Number(d.unit_price)})),sourceQuotationNumber:quote.proposal_number};
   const result=await db.query(`INSERT INTO client_contracts(id,contract_number,client_id,status,contract_type,currency,contract_value,data,created_at,updated_at,source_proposal_id,workflow_version,workflow_created_by)
      VALUES($1,$2,$3,'draft','sow',$4,$5,$6::jsonb,$7,$7,$8,1,$9) RETURNING *`,[key,number,client.id,quote.currency,quote.total,JSON.stringify(data),now,quotationId,audit.actorUserId]);
   await timeline(db,client.id,audit,'client_contract_created','quotation-sow:'+quotationId,'Accepted quotation converted to SOW','Commercial scope, value and payment terms carried forward.');
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return {contract:contract(result.rows[0]),replayed:false};
  });
 },
 async sign(contractId:string,input:{documentId:string;storageVersion:number;note:string;expectedVersion:number},audit:AuditEntry){
  if(!audit.actorUserId||!input.note.trim()||!Number.isInteger(input.storageVersion))throw Error('CONTRACT_SIGNOFF_REQUIRED');
  return withPostgresTransaction(async db=>{
   const row=(await db.query('SELECT * FROM client_contracts WHERE id=$1 FOR UPDATE',[contractId])).rows[0];
   if(!row||!row.client_id||row.status!=='sent'||Number(row.workflow_version)!==input.expectedVersion)throw Error('CONTRACT_VERSION_OR_STATUS_CONFLICT');
   const actor=await actorCanReview(db,audit.actorUserId!);
   if(row.workflow_created_by&&row.workflow_created_by===audit.actorUserId)throw Error('CONTRACT_INDEPENDENT_REVIEW_REQUIRED');
   const doc=(await db.query('SELECT * FROM documents WHERE id=$1 FOR SHARE',[input.documentId])).rows[0];
   if(!doc||doc.status!=='ready'||doc.source_type!=='private_file'||doc.related_entity!=='Client'||String(doc.related_id)!==String(row.client_id)||Number(doc.storage_version)!==input.storageVersion)throw Error('CONTRACT_DOCUMENT_EVIDENCE_INVALID');
   if(actor.stakeholder_type!=='Master'&&doc.owner_user_id!==audit.actorUserId&&!(await db.query('SELECT 1 FROM document_access WHERE document_id=$1 AND user_id=$2 FOR SHARE',[doc.id,audit.actorUserId])).rowCount)throw Error('CONTRACT_DOCUMENT_ACCESS_DENIED');
   const object=(await db.query("SELECT * FROM document_file_objects WHERE document_id=$1 AND storage_version=$2 AND storage_key=$3 AND state='ready' FOR SHARE",[doc.id,input.storageVersion,doc.storage_key])).rows[0];
   if(!object||object.content_sha256!==doc.content_sha256||object.storage_sha256!==doc.storage_sha256||!await verifyVaultObject(getDocumentStorage(),object))throw Error('CONTRACT_DOCUMENT_EVIDENCE_INVALID');
   await db.query(`INSERT INTO client_contract_signoffs(contract_id,document_id,storage_key,storage_version,content_sha256,storage_sha256,reviewed_by,review_note)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[row.id,doc.id,object.storage_key,input.storageVersion,object.content_sha256,object.storage_sha256,audit.actorUserId,input.note.trim().slice(0,1000)]);
   const updated=await db.query("UPDATE client_contracts SET status='signed',workflow_version=workflow_version+1,updated_at=NOW(),data=data||$2::jsonb WHERE id=$1 RETURNING *",[row.id,JSON.stringify({signedAt:new Date().toISOString(),signedDocumentId:doc.id,signedDocumentVersion:input.storageVersion})]);
   await timeline(db,row.client_id,audit,'client_contract_status_changed','contract-signed:'+row.id,'Contract signature evidence recorded','Authorized reviewer verified the exact retained private document version.');
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return contract(updated.rows[0]);
  });
 },
 async onboardingOwners(){
  const {rows}=await getPostgresPool().query("SELECT id,name FROM users WHERE status='active' AND (stakeholder_type='Master' OR permissions->>'canManageProjects'='true') ORDER BY name,id");return rows;
 },
 async listOnboarding(){
  const {rows}=await getPostgresPool().query(`SELECT o.*,to_char(o.kickoff_date,'YYYY-MM-DD') AS kickoff_date,to_char(o.target_end_date,'YYYY-MM-DD') AS target_end_date,c.id AS contract_id,c.contract_number,c.client_id,l.company,l.name,c.status AS contract_status,c.project_id AS linked_project_id,d.name AS document_name,s.document_id,s.storage_version,s.reviewed_at AS signed_reviewed_at,
     u.name AS owner_name FROM client_contracts c JOIN clients l ON l.id=c.client_id LEFT JOIN client_contract_signoffs s ON s.contract_id=c.id
     LEFT JOIN documents d ON d.id=s.document_id LEFT JOIN client_onboarding_records o ON o.contract_id=c.id LEFT JOIN users u ON u.id=o.owner_user_id WHERE c.status IN ('signed','active') ORDER BY c.created_at DESC`);
  return rows;
 },
 async saveOnboarding(contractId:string,input:{version:number;contactVerified:boolean;scopeVerified:boolean;ownerId:string;kickoffDate:string;targetEndDate?:string;internalBudget:number;reviewNote:string},audit:AuditEntry){
  if(!audit.actorUserId||input.contactVerified!==true||input.scopeVerified!==true||!day(input.kickoffDate)||input.targetEndDate&&(!day(input.targetEndDate)||input.targetEndDate<input.kickoffDate)||!Number.isFinite(input.internalBudget)||input.internalBudget<0||!input.reviewNote.trim()||!Number.isInteger(input.version))throw Error('ONBOARDING_EVIDENCE_REQUIRED');
  return withPostgresTransaction(async db=>{
   const row=(await db.query("SELECT * FROM client_contracts WHERE id=$1 FOR UPDATE",[contractId])).rows[0];
   if(!row||!row.client_id||!['signed','active'].includes(row.status)||row.project_id)throw Error('ONBOARDING_CONTRACT_INVALID');
   await actorCanReview(db,audit.actorUserId!);await owner(db,input.ownerId);
   const client=(await db.query('SELECT id,name,email,phone FROM clients WHERE id=$1 FOR SHARE',[row.client_id])).rows[0];
   const signoff=(await db.query('SELECT * FROM client_contract_signoffs WHERE contract_id=$1 FOR SHARE',[row.id])).rows[0];
   if(!client||!client.name||(!client.email&&!client.phone)||!String(row.data?.scope||'').trim()||!signoff)throw Error('ONBOARDING_EVIDENCE_REQUIRED');
   const proof=(await db.query("SELECT * FROM document_file_objects WHERE storage_key=$1 AND storage_version=$2 AND state IN ('ready','retired') FOR SHARE",[signoff.storage_key,signoff.storage_version])).rows[0];
   if(!proof||proof.content_sha256!==signoff.content_sha256||proof.storage_sha256!==signoff.storage_sha256||!await verifyVaultObject(getDocumentStorage(),proof))throw Error('ONBOARDING_SIGNED_PROOF_INVALID');
   const current=(await db.query('SELECT * FROM client_onboarding_records WHERE contract_id=$1 FOR UPDATE',[contractId])).rows[0];
   if(Number(current?.version||0)!==input.version||current?.status==='handed_off')throw Error('ONBOARDING_VERSION_CONFLICT');
   const event={action:'reviewed',actorId:audit.actorUserId,at:new Date().toISOString(),...input};
   const result=await db.query(`INSERT INTO client_onboarding_records(contract_id,client_id,contact_verified,scope_verified,owner_user_id,kickoff_date,target_end_date,internal_budget,review_note,reviewed_by,history)
     VALUES($1,$2,true,true,$3,$4,$5,$6,$7,$8,$9::jsonb) ON CONFLICT(contract_id) DO UPDATE SET contact_verified=true,scope_verified=true,owner_user_id=EXCLUDED.owner_user_id,kickoff_date=EXCLUDED.kickoff_date,target_end_date=EXCLUDED.target_end_date,
     internal_budget=EXCLUDED.internal_budget,review_note=EXCLUDED.review_note,reviewed_by=EXCLUDED.reviewed_by,reviewed_at=NOW(),version=client_onboarding_records.version+1,history=client_onboarding_records.history||EXCLUDED.history RETURNING *`,
     [row.id,row.client_id,input.ownerId,input.kickoffDate,input.targetEndDate||null,input.internalBudget,input.reviewNote.trim().slice(0,2000),audit.actorUserId,JSON.stringify([event])]);
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return result.rows[0];
  });
 },
 async handoff(contractId:string,expectedVersion:number,audit:AuditEntry){
  if(!audit.actorUserId)throw Error('ONBOARDING_ACCESS_DENIED');
  return withPostgresTransaction(async db=>{
   const actor=(await db.query("SELECT stakeholder_type,permissions,status,mfa_enabled FROM users WHERE id=$1 FOR SHARE",[audit.actorUserId])).rows[0];
   if(!actor||actor.status!=='active'||!actor.mfa_enabled||!(actor.stakeholder_type==='Master'||(['Executive','Project_Manager'].includes(actor.stakeholder_type)&&actor.permissions?.canManageProjects===true)))throw Error('ONBOARDING_ACCESS_DENIED');
   const row=(await db.query("SELECT * FROM client_contracts WHERE id=$1 FOR UPDATE",[contractId])).rows[0];
   const o=(await db.query('SELECT * FROM client_onboarding_records WHERE contract_id=$1 FOR UPDATE',[contractId])).rows[0];
   if(!row||!o)throw Error('ONBOARDING_EVIDENCE_REQUIRED');
   if(o.status==='handed_off'&&o.project_id&&row.project_id===o.project_id)return {projectId:o.project_id,replayed:true};
   if(!['signed','active'].includes(row.status)||row.project_id||Number(o.version)!==expectedVersion||!o.contact_verified||!o.scope_verified)throw Error('ONBOARDING_VERSION_CONFLICT');
   const user=await owner(db,o.owner_user_id);
   const client=(await db.query('SELECT * FROM clients WHERE id=$1 FOR SHARE',[row.client_id])).rows[0];
   if(!client||(!client.email&&!client.phone)||!String(row.data?.scope||'').trim())throw Error('ONBOARDING_EVIDENCE_REQUIRED');
   const proof=(await db.query(`SELECT f.* FROM client_contract_signoffs s JOIN document_file_objects f ON f.storage_key=s.storage_key AND f.storage_version=s.storage_version AND f.content_sha256=s.content_sha256 AND f.storage_sha256=s.storage_sha256
     WHERE s.contract_id=$1 AND f.state IN ('ready','retired') FOR SHARE OF f`,[row.id])).rows[0];
   if(!proof||!await verifyVaultObject(getDocumentStorage(),proof))throw Error('ONBOARDING_SIGNED_PROOF_INVALID');
   if(row.source_proposal_id){
     const quote=(await db.query("SELECT id,project_id,client_id,status FROM proposals WHERE id=$1 FOR UPDATE",[row.source_proposal_id])).rows[0];
     if(!quote||quote.status!=='Accepted'||quote.client_id!==row.client_id||quote.project_id)throw Error('ONBOARDING_QUOTATION_PROJECT_ALREADY_LINKED');
   }
   const projectId=id('proj'),now=new Date().toISOString(),metadata={sourceContractId:row.id,sourceProposalId:row.source_proposal_id,clientName:client.name,clientCompany:client.company,clientEmail:client.email,teamLead:user.name,teamLeadUserId:user.id,teamMembers:[user.name],progressPercent:0,notes:String(row.data.scope),internalBudgetCurrency:'IDR',serviceCategory:'',milestones:[],resourceAllocations:[]};
   await db.query("INSERT INTO projects(id,client_id,name,status,owner,budget,start_date,end_date,metadata,created_at,updated_at,description) VALUES($1,$2,$3,'planning',$4,$5,$6,$7,$8::jsonb,$9,$9,$10)",[projectId,row.client_id,row.data.title||row.contract_number,user.name,o.internal_budget,o.kickoff_date,o.target_end_date,JSON.stringify(metadata),now,String(row.data.scope)]);
   if(row.source_proposal_id)await db.query("UPDATE proposals SET project_id=$2,updated_at=NOW() WHERE id=$1 AND status='Accepted' AND project_id IS NULL",[row.source_proposal_id,projectId]);
   await db.query("UPDATE client_contracts SET project_id=$2,workflow_version=workflow_version+1,updated_at=NOW() WHERE id=$1",[row.id,projectId]);
   await db.query("UPDATE client_onboarding_records SET status='handed_off',project_id=$2,version=version+1,history=history||$3::jsonb WHERE contract_id=$1",[row.id,projectId,JSON.stringify([{action:'handed_off',projectId,actorId:audit.actorUserId,at:now}])]);
   await timeline(db,row.client_id,audit,'client_project_handoff','contract-handoff:'+row.id,'Project planning handoff','Reviewed onboarding created one planning project; no invoice or payment was generated.');
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return {projectId,replayed:false};
  });
 }
};
