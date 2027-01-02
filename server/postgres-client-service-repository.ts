import crypto from 'node:crypto';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import {appendSystemClientInteractionWithinTransaction} from './postgres-client-interaction-repository.ts';
import {getDocumentStorage} from './document-storage.ts';
import {verifyVaultObject} from './document-vault-health.ts';
import {isClientInquiry} from './applicant-access.ts';
type Q={query:(sql:string,args?:any[])=>Promise<any>};
const id=(prefix:string)=>prefix+'_'+crypto.randomBytes(12).toString('hex');
const day=(v:any)=>v instanceof Date?[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-'):String(v||'').slice(0,10);
const validDay=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const email=(v:any)=>String(v||'').trim().toLowerCase();
async function actor(db:Q,audit:AuditEntry){
 const row=(await db.query("SELECT id,name,stakeholder_type,status,mfa_enabled,permissions FROM users WHERE id=$1 FOR SHARE",[audit.actorUserId||''])).rows[0];
 if(!row||row.status!=='active'||!(row.stakeholder_type==='Master'||row.permissions?.canManageClients||row.permissions?.canManageCrm))throw Error('SERVICE_ACCESS_DENIED');return row;
}
async function owner(db:Q,ownerId:string){
 const row=(await db.query("SELECT id,name FROM users WHERE id=$1 AND status='active' AND (stakeholder_type='Master' OR permissions->>'canManageClients'='true' OR permissions->>'canManageCrm'='true') FOR SHARE",[ownerId])).rows[0];
 if(!row)throw Error('SERVICE_OWNER_INVALID');return row;
}
async function signedContract(db:Q,contractId:string,allowHistorical=false){
 const contract=(await db.query('SELECT * FROM client_contracts WHERE id=$1 FOR UPDATE',[contractId])).rows[0];
 if(!contract||!contract.client_id||!['signed','active',...(allowHistorical?['completed','expired']:[])].includes(contract.status)||!['msa','sow','service_agreement'].includes(contract.contract_type))throw Error('SERVICE_SIGNED_AGREEMENT_REQUIRED');
 const proof=(await db.query(`SELECT f.* FROM client_contract_signoffs s JOIN document_file_objects f ON f.storage_key=s.storage_key AND f.document_id=s.document_id AND f.storage_version=s.storage_version AND f.content_sha256=s.content_sha256 AND f.storage_sha256=s.storage_sha256 WHERE s.contract_id=$1 AND f.state IN ('ready','retired') FOR SHARE OF f`,[contractId])).rows[0];
 if(!proof||!await verifyVaultObject(getDocumentStorage(),proof))throw Error('SERVICE_SIGNED_PROOF_INVALID');return contract;
}
async function event(db:any,clientId:string,audit:AuditEntry,code:string,ref:string,title:string,summary:string){
 const now=new Date().toISOString();await appendSystemClientInteractionWithinTransaction(db,{id:id('interaction'),clientId,type:'note',sourceType:'system',systemAction:code,sourceReferenceId:ref,subject:title,summary,contactName:'',outcome:'',nextStep:'',occurredAt:now,createdByUserId:audit.actorUserId||'',createdByName:audit.actor,createdAt:now});await postgresAuditLogRepository.appendWithinTransaction(db,audit);
}
async function linkedProject(db:Q,contract:any,projectId:string){
 const project=(await db.query('SELECT id,name,client_id FROM projects WHERE id=$1 FOR UPDATE',[projectId])).rows[0];
 if(!project||project.client_id!==contract.client_id||contract.project_id&&contract.project_id!==projectId)throw Error('SERVICE_PROJECT_CLIENT_MISMATCH');return project;
}
export const postgresClientServiceRepository={
 async context(){
  const db=getPostgresPool();
  const [contracts,projects,owners]=await Promise.all([
   db.query(`SELECT c.id,c.contract_number,c.client_id,c.project_id,c.status,c.contract_type,to_char(c.start_date,'YYYY-MM-DD') AS start_date,to_char(c.end_date,'YYYY-MM-DD') AS end_date,l.company,l.name,l.email AS client_email,EXISTS(SELECT 1 FROM client_service_policies s WHERE s.contract_id=c.id) AS has_policy FROM client_contracts c JOIN client_contract_signoffs f ON f.contract_id=c.id JOIN clients l ON l.id=c.client_id WHERE c.status IN ('signed','active') AND c.contract_type IN ('msa','sow','service_agreement') ORDER BY c.contract_number`),
   db.query(`SELECT p.id,p.name,p.client_id FROM projects p WHERE EXISTS(SELECT 1 FROM client_contracts c JOIN client_contract_signoffs s ON s.contract_id=c.id WHERE c.client_id=p.client_id AND c.status IN ('signed','active') AND (c.project_id IS NULL OR c.project_id=p.id)) ORDER BY p.name`),
   db.query("SELECT id,name FROM users WHERE status='active' AND (stakeholder_type='Master' OR permissions->>'canManageClients'='true' OR permissions->>'canManageCrm'='true') ORDER BY name")
  ]);return {contracts:contracts.rows,projects:projects.rows,owners:owners.rows};
 },
 async renew(contractId:string,input:{startDate:string;endDate:string;note:string},audit:AuditEntry){
  if(!validDay(input.startDate)||!validDay(input.endDate)||input.endDate<input.startDate||!input.note.trim())throw Error('SERVICE_RENEWAL_TERMS_REQUIRED');
  return withPostgresTransaction(async db=>{
   const user=await actor(db,audit),contract=await signedContract(db,contractId,true);
   if(!contract.end_date||input.startDate<=day(contract.end_date))throw Error('SERVICE_RENEWAL_DATE_OVERLAP');
   const prior=(await db.query('SELECT id,start_date,end_date,data FROM client_contracts WHERE renewal_of_id=$1',[contractId])).rows[0];
   if(prior){if(day(prior.start_date)!==input.startDate||day(prior.end_date)!==input.endDate||prior.data?.renewalNote!==input.note.trim().slice(0,2000))throw Error('SERVICE_RENEWAL_CONFLICT');return {id:prior.id,replayed:true};}
   const key=id('ctr_renewal'),number='KAPI-REN-'+crypto.createHash('sha256').update(contractId).digest('hex').slice(0,16).toUpperCase();
   const data={title:contract.data?.title||contract.contract_number,clientName:contract.data?.clientName||'',scope:contract.data?.scope||'',deliverables:contract.data?.deliverables||[],paymentTerms:contract.data?.paymentTerms||'',renewalNote:input.note.trim().slice(0,2000),renewedContractNumber:contract.contract_number};
   await db.query(`INSERT INTO client_contracts(id,contract_number,client_id,project_id,status,contract_type,currency,contract_value,start_date,end_date,data,created_at,updated_at,workflow_version,workflow_created_by,renewal_of_id) VALUES($1,$2,$3,$4,'draft',$5,$6,$7,$8,$9,$10::jsonb,NOW(),NOW(),1,$11,$12)`,[key,number,contract.client_id,contract.project_id,contract.contract_type,contract.currency,contract.contract_value,input.startDate,input.endDate,JSON.stringify(data),user.id,contractId]);
   await event(db,contract.client_id,audit,'client_contract_renewal_created','renewal:'+contractId,'Renewal draft created','Original agreement remains unchanged.');return {id:key,replayed:false};
  });
 },
 async cycles(){
  const {rows}=await getPostgresPool().query(`SELECT r.*,to_char(r.cycle_start,'YYYY-MM-DD') AS cycle_start,to_char(r.cycle_end,'YYYY-MM-DD') AS cycle_end,c.contract_number,c.contract_value,c.currency,c.status AS agreement_status,l.company,l.name,p.name AS project_name,
   COALESCE((SELECT SUM(round(t.hours*60))::bigint FROM time_logs t WHERE t.project_id=r.project_id AND t.user_id IS NOT NULL AND t.metadata->>'billable'='true' AND t.hours>0 AND (t.logged_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN r.cycle_start AND r.cycle_end AND (t.task_id IS NULL OR EXISTS(SELECT 1 FROM tasks k WHERE k.id=t.task_id AND k.project_id=r.project_id))),0) AS used_minutes
   FROM client_retainer_cycles r JOIN client_contracts c ON c.id=r.contract_id JOIN clients l ON l.id=r.client_id JOIN projects p ON p.id=r.project_id ORDER BY r.cycle_start DESC`);return rows;
 },
 async createCycle(contractId:string,input:{projectId:string;startDate:string;endDate:string;includedMinutes:number;cycleType:string;note:string},audit:AuditEntry){
  if(!validDay(input.startDate)||!validDay(input.endDate)||input.endDate<input.startDate||!Number.isInteger(input.includedMinutes)||input.includedMinutes<1||input.includedMinutes>1000000||!['monthly','quarterly','annual','custom'].includes(input.cycleType)||!input.note.trim())throw Error('SERVICE_RETAINER_TERMS_REQUIRED');
  return withPostgresTransaction(async db=>{
   const user=await actor(db,audit),contract=await signedContract(db,contractId);await linkedProject(db,contract,input.projectId);
   if(!contract.start_date||!contract.end_date||input.startDate<day(contract.start_date)||input.endDate>day(contract.end_date))throw Error('SERVICE_RETAINER_OUTSIDE_AGREEMENT');
   const overlapping=(await db.query('SELECT * FROM client_retainer_cycles WHERE project_id=$1 AND cycle_start<=$3 AND cycle_end>=$2 FOR UPDATE',[input.projectId,input.startDate,input.endDate])).rows[0];
   if(overlapping){if(overlapping.contract_id===contractId&&day(overlapping.cycle_start)===input.startDate&&day(overlapping.cycle_end)===input.endDate&&Number(overlapping.included_minutes)===input.includedMinutes&&overlapping.cycle_type===input.cycleType&&overlapping.note===input.note.trim())return {id:overlapping.id,replayed:true};throw Error('SERVICE_RETAINER_CYCLE_OVERLAP');}
   const key=id('ret_cycle');await db.query('INSERT INTO client_retainer_cycles(id,contract_id,client_id,project_id,cycle_start,cycle_end,included_minutes,cycle_type,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[key,contractId,contract.client_id,input.projectId,input.startDate,input.endDate,input.includedMinutes,input.cycleType,input.note.trim().slice(0,2000),user.id]);
   await event(db,contract.client_id,audit,'client_retainer_cycle_created','retainer-cycle:'+key,'Retainer cycle recorded','Eligible recorded billable project time is used; no charge is generated.');return {id:key,replayed:false};
  });
 },
 async policies(){
  const {rows}=await getPostgresPool().query(`SELECT s.*,c.contract_number,c.status AS agreement_status,l.company,l.name FROM client_service_policies s JOIN client_contracts c ON c.id=s.contract_id JOIN clients l ON l.id=s.client_id ORDER BY s.updated_at DESC`);return rows;
 },
 async savePolicy(contractId:string,input:{version:number;responseMinutes:number;resolutionMinutes:number;note:string},audit:AuditEntry){
  if(!Number.isInteger(input.version)||!Number.isInteger(input.responseMinutes)||!Number.isInteger(input.resolutionMinutes)||input.responseMinutes<1||input.resolutionMinutes<input.responseMinutes||input.resolutionMinutes>525600||!input.note.trim())throw Error('SERVICE_SLA_TARGET_INVALID');
  return withPostgresTransaction(async db=>{
   const user=await actor(db,audit),contract=await signedContract(db,contractId);
   const current=(await db.query('SELECT * FROM client_service_policies WHERE contract_id=$1 FOR UPDATE',[contractId])).rows[0];if(Number(current?.version||0)!==input.version)throw Error('SERVICE_VERSION_CONFLICT');
   const {rows}=await db.query(`INSERT INTO client_service_policies(contract_id,client_id,response_minutes,resolution_minutes,note,updated_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(contract_id) DO UPDATE SET response_minutes=EXCLUDED.response_minutes,resolution_minutes=EXCLUDED.resolution_minutes,note=EXCLUDED.note,updated_by=EXCLUDED.updated_by,version=client_service_policies.version+1,updated_at=NOW() RETURNING *`,[contractId,contract.client_id,input.responseMinutes,input.resolutionMinutes,input.note.trim().slice(0,2000),user.id]);
   await event(db,contract.client_id,audit,'client_sla_policy_recorded','sla-policy:'+contractId+':'+rows[0].version,'Service targets recorded','Continuous 24/7 response and resolution targets; no working-hours pause.');return rows[0];
  });
 },
 async listRequests(){
  const {rows}=await getPostgresPool().query(`SELECT r.*,c.contract_number,l.company,l.name,u.name AS owner_name,
  CASE WHEN r.responded_at IS NULL THEN CASE WHEN NOW()>r.response_due_at THEN 'breached' ELSE 'pending' END WHEN r.responded_at>r.response_due_at THEN 'breached' ELSE 'met' END AS response_state,
  CASE WHEN r.resolved_at IS NULL THEN CASE WHEN NOW()>r.resolution_due_at THEN 'breached' ELSE 'pending' END WHEN r.resolved_at>r.resolution_due_at THEN 'breached' ELSE 'met' END AS resolution_state,
  CASE WHEN r.responded_at IS NOT NULL THEN round(EXTRACT(EPOCH FROM r.responded_at-r.received_at)/60)::int END AS response_elapsed_minutes,
  CASE WHEN r.resolved_at IS NOT NULL THEN round(EXTRACT(EPOCH FROM r.resolved_at-r.received_at)/60)::int END AS resolution_elapsed_minutes
  FROM client_service_requests r JOIN client_contracts c ON c.id=r.contract_id JOIN clients l ON l.id=r.client_id JOIN users u ON u.id=r.owner_user_id ORDER BY r.received_at DESC`);return rows;
 },
 async linkRequest(leadId:string,input:{contractId:string;projectId?:string;requestType:string;ownerId:string;priority:string;note:string},audit:AuditEntry){
  if(!['client_request','project_support'].includes(input.requestType)||!['low','normal','high','urgent'].includes(input.priority)||!input.note.trim()||input.requestType==='project_support'&&!input.projectId)throw Error('SERVICE_REQUEST_INPUT_REQUIRED');
  return withPostgresTransaction(async db=>{
   const user=await actor(db,audit);
   const lead=(await db.query('SELECT * FROM leads WHERE id=$1 FOR UPDATE',[leadId])).rows[0];if(!lead||!isClientInquiry(lead.metadata)||lead.status==='closed')throw Error('SERVICE_INBOX_REQUEST_REQUIRED');
   const contract=await signedContract(db,input.contractId);
   const client=(await db.query('SELECT * FROM clients WHERE id=$1 FOR SHARE',[contract.client_id])).rows[0];
   // Exact verified primary email or previously linked canonical inquiry. Never auto-create a client.
   if(!client||!(email(client.email)&&email(client.email)===email(lead.email))&&String(lead.metadata?.convertedClientId||lead.metadata?.clientId||'')!==String(contract.client_id))throw Error('SERVICE_REQUEST_CLIENT_MISMATCH');
   const received=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(lead.created_at));
   if(contract.start_date&&received<day(contract.start_date)||contract.end_date&&received>day(contract.end_date))throw Error('SERVICE_REQUEST_OUTSIDE_AGREEMENT');
   if(input.projectId)await linkedProject(db,contract,input.projectId);
   await owner(db,input.ownerId);
   const policy=(await db.query('SELECT * FROM client_service_policies WHERE contract_id=$1 FOR SHARE',[contract.id])).rows[0];if(!policy)throw Error('SERVICE_SLA_POLICY_REQUIRED');
   const current=(await db.query('SELECT * FROM client_service_requests WHERE lead_id=$1',[leadId])).rows[0];
   if(current){if(current.contract_id===contract.id&&current.owner_user_id===input.ownerId&&current.request_type===input.requestType&&String(current.project_id||'')===String(input.projectId||'')&&current.priority===input.priority)return {id:current.id,replayed:true};throw Error('SERVICE_REQUEST_ALREADY_LINKED');}
   const key=id('sr'),now=new Date().toISOString();const history=[{action:'linked',actorId:user.id,at:now,note:input.note.trim().slice(0,2000)}];
   await db.query(`INSERT INTO client_service_requests(id,lead_id,contract_id,client_id,project_id,request_type,owner_user_id,priority,received_at,response_due_at,resolution_due_at,history,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$9::timestamptz+($10::int*interval '1 minute'),$9::timestamptz+($11::int*interval '1 minute'),$12::jsonb,$13)`,[key,leadId,contract.id,contract.client_id,input.projectId||null,input.requestType,input.ownerId,input.priority,lead.created_at,policy.response_minutes,policy.resolution_minutes,JSON.stringify(history),user.id]);
   await event(db,contract.client_id,audit,'client_service_request_linked','service-request:'+key,'Client request linked','Original Inbox submission linked to the signed service commitment.');return {id:key,replayed:false};
  });
 },
 async transition(requestId:string,input:{version:number;action:string;note:string;reference:string;occurredAt?:string},audit:AuditEntry){
  if(!Number.isInteger(input.version)||!input.note.trim()||!input.reference.trim()||!['record_response','resolve'].includes(input.action))throw Error('SERVICE_EVENT_EVIDENCE_REQUIRED');
  return withPostgresTransaction(async db=>{
   const user=await actor(db,audit);const row=(await db.query('SELECT * FROM client_service_requests WHERE id=$1 FOR UPDATE',[requestId])).rows[0];
   if(!row||row.version!==input.version)throw Error('SERVICE_VERSION_CONFLICT');
   if(user.stakeholder_type!=='Master'&&row.owner_user_id!==user.id&&!user.permissions?.canManageClients)throw Error('SERVICE_ACCESS_DENIED');
   const response=input.action==='record_response';if(response&&row.status!=='open'||!response&&row.status!=='responded')throw Error('SERVICE_TRANSITION_INVALID');
   const recordedAt=new Date().toISOString();
   if(input.occurredAt&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(input.occurredAt)||!Number.isFinite(Date.parse(input.occurredAt))))throw Error('SERVICE_TIMESTAMP_INVALID');
   const at=input.occurredAt?new Date(input.occurredAt).toISOString():recordedAt;
   if(Date.parse(at)>Date.parse(recordedAt)||Date.parse(at)<Date.parse(row.received_at)||!response&&Date.parse(at)<Date.parse(row.responded_at))throw Error('SERVICE_TIMESTAMP_INVALID');
   const history=[{action:input.action,actorId:user.id,at,recordedAt,note:input.note.trim().slice(0,2000),reference:input.reference.trim().slice(0,500)}];
   const {rows}=await db.query(`UPDATE client_service_requests SET status=$2,responded_at=CASE WHEN $2='responded' THEN $3::timestamptz ELSE responded_at END,resolved_at=CASE WHEN $2='resolved' THEN $3::timestamptz ELSE resolved_at END,version=version+1,history=history||$4::jsonb WHERE id=$1 RETURNING *`,[requestId,response?'responded':'resolved',at,JSON.stringify(history)]);
   await event(db,row.client_id,audit,'client_service_request_updated','service-event:'+requestId+':'+rows[0].version,response?'Service response recorded':'Service request resolved','Actual response or resolution timestamp recorded; no external communication was sent.');return rows[0];
  });
 }
};
