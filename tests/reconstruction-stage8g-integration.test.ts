import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
const hash=(v:Buffer|string)=>crypto.createHash('sha256').update(v).digest('hex');
test('Stage 8G signed service commitments, retainer eligible time, SLA events and renewal on PostgreSQL',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY||=crypto.randomBytes(32).toString('hex');process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER='local';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresContractRepository:contracts}=await import('../server/postgres-contract-repository.ts');
 const {postgresContractHandoffRepository:handoff}=await import('../server/postgres-contract-handoff-repository.ts');
 const {postgresClientServiceRepository:service}=await import('../server/postgres-client-service-repository.ts');
 const {postgresTimeLogRepository:logs}=await import('../server/postgres-time-log-repository.ts');
 const {postgresLeadRepository:leads}=await import('../server/postgres-lead-repository.ts');
 const {postgresDocumentRepository:documents}=await import('../server/postgres-document-repository.ts');
 const {getDocumentStorage}=await import('../server/document-storage.ts');const {encryptPrivateDocument}=await import('../server/private-document-crypto.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const pg=getPostgresPool(),prefix='s8g-'+crypto.randomUUID(),author=prefix+'-author',reviewer=prefix+'-reviewer',clientId=prefix+'-client',projectId=prefix+'-project',contractId=prefix+'-agreement',docId=prefix+'-doc',leadId=prefix+'-lead',foreignLead=prefix+'-foreign-lead',storageKey=hash(docId);
 const audit=(actorUserId:string)=>({action:'SYNTHETIC_SERVICE',actor:actorUserId,actorRole:'Fixture',actorUserId,details:'Synthetic service fixture'});
 const now=new Date().toISOString(),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),day1='2020-01-01',dayEnd='2040-12-31',storage=getDocumentStorage();let server:import('node:http').Server|undefined;
 try{
  for(const id of [author,reviewer])await pg.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true)",[id,id+'@example.test']);
  await pg.query("INSERT INTO clients(id,name,company,email,status,created_at,updated_at) VALUES($1,'Synthetic client','Fixture company',$2,'active',NOW(),NOW())",[clientId,prefix+'@example.test']);
  await pg.query("INSERT INTO projects(id,client_id,name,status,created_at,updated_at) VALUES($1,$2,'Synthetic service project','in_progress',NOW(),NOW())",[projectId,clientId]);
  await contracts.create({id:contractId,contractNumber:prefix,title:'Synthetic retainer agreement',clientId,clientName:'Fixture company',projectId,contractValue:12000000,currency:'IDR',contractType:'service_agreement',status:'draft',startDate:day1,endDate:dayEnd,scope:'Synthetic support scope',paymentTerms:'Net 14',createdAt:now,updatedAt:now},audit(author));
  const terms={projectId,startDate:today,endDate:today,includedMinutes:600,cycleType:'custom',note:'Synthetic agreed cycle'};
  await assert.rejects(service.createCycle(contractId,terms,audit(reviewer)),/SERVICE_SIGNED_AGREEMENT_REQUIRED/);
  await contracts.update(contractId,{status:'in_review',expectedVersion:1},audit(author));await contracts.update(contractId,{status:'sent',expectedVersion:2},audit(author));
  const body=Buffer.from('Synthetic signed agreement'),encrypted=encryptPrivateDocument(body);await storage.put(storageKey,encrypted);await documents.create({id:docId,name:'Fixture signed proof',title:'Fixture signed proof',type:'TXT',mimeType:'text/plain',size:body.length+' B',sizeBytes:body.length,category:'Contract',relatedEntity:'Client',relatedId:clientId,owner:reviewer,ownerUserId:reviewer,accessUserIds:[reviewer],sourceType:'private_file',status:'ready',storageKey,contentSha256:hash(body),storageSha256:hash(encrypted),storageVersion:1,storageProvider:storage.provider,uploadedAt:now},audit(reviewer));
  await handoff.sign(contractId,{documentId:docId,storageVersion:1,note:'Synthetic verification',expectedVersion:3},audit(reviewer));
  const app=express();app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>{if(server!.listening)resolve();else{server!.once('listening',resolve);server!.once('error',reject);}});
  const token=(await createSession((await auth.findUserById(reviewer))!,'127.0.0.1','fixture')).token;const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  const req=(url:string,method:string,body?:any)=>fetch(base+url,{method,headers:{Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal((await req('/clients/'+clientId,'PUT',{activeRetainer:true,retainerCommittedHours:10})).status,409);
  const result=await req('/contracts/'+contractId+'/retainer-cycles','POST',terms);const resultBody=await result.json();assert.equal(result.status,200,JSON.stringify(resultBody));const cycleId=resultBody.id;
  await assert.rejects(service.createCycle(contractId,{...terms,includedMinutes:700},audit(reviewer)),/SERVICE_RETAINER_CYCLE_OVERLAP/);
  for(const [n,minutes,billable,date,userId] of [['eligible',120,true,today,author],['nonbillable',60,false,today,author],['outside',45,true,'2021-01-01',author],['unknown-owner',90,true,today,null]] as const){
   await logs.create({id:prefix+'-'+n,projectId,userId,user:'Fixture',durationMinutes:minutes,billable,date,notes:'Synthetic log'},audit(author));
  }
  const cycleList=await req('/clients/retainer-cycles','GET');const listBody=await cycleList.json();assert.equal(cycleList.status,200,JSON.stringify(listBody));assert.equal(Number(listBody.cycles.find((c:any)=>c.id===cycleId).used_minutes),120);
  const policy=await req('/contracts/'+contractId+'/service-policy','PUT',{version:0,responseMinutes:60,resolutionMinutes:240,note:'24/7 fixture terms'});assert.equal(policy.status,200,JSON.stringify(await policy.clone().json()));
  await leads.create({id:leadId,fullName:'Synthetic client',email:prefix+'@example.test',company:'Fixture company',message:'Synthetic support request',source:'fixture',type:'inquiry',status:'new',createdAt:new Date(Date.now()-120*60000).toISOString(),updatedAt:now});
  await leads.create({id:foreignLead,fullName:'Other sender',email:'other-'+prefix+'@example.test',message:'Synthetic wrong sender',source:'fixture',type:'inquiry',status:'new',createdAt:now,updatedAt:now});
  const request={contractId,projectId,requestType:'project_support',ownerId:reviewer,priority:'urgent',note:'Synthetic classified request'};
  assert.equal((await req('/leads/'+foreignLead+'/link-service-request','POST',request)).status,409);
  const linked=await req('/leads/'+leadId+'/link-service-request','POST',request);const linkedBody=await linked.json();assert.equal(linked.status,200,JSON.stringify(linkedBody));const requestId=linkedBody.id;
  assert.equal((await (await req('/leads/'+leadId+'/link-service-request','POST',request)).json()).id,requestId);
  assert.equal((await req('/clients/service-requests/'+requestId+'/transition','POST',{action:'resolve',version:1,note:'Fixture',reference:'Fixture'})).status,409);
  assert.equal((await req('/clients/service-requests/'+requestId+'/transition','POST',{action:'record_response',version:1,note:'Fixture',reference:'Fixture',occurredAt:'2099-01-01T00:00:00+07:00'})).status,409);
  const respond=await req('/clients/service-requests/'+requestId+'/transition','POST',{action:'record_response',version:1,note:'Actual response recorded',reference:'Fixture email evidence'});assert.equal(respond.status,200,JSON.stringify(await respond.clone().json()));
  const resolve=await req('/clients/service-requests/'+requestId+'/transition','POST',{action:'resolve',version:2,note:'Actual resolution',reference:'Fixture resolution evidence'});assert.equal(resolve.status,200,JSON.stringify(await resolve.clone().json()));
  const requestRows=await service.listRequests();const row=requestRows.find((r:any)=>r.id===requestId);assert.equal(row.status,'resolved');assert.equal(row.response_state,'breached');assert.equal(row.resolution_state,'met');assert.ok(Number(row.response_elapsed_minutes)>=120);
  await assert.rejects(leads.delete(leadId,audit(reviewer)),/LEAD_HAS_SERVICE_REQUEST/);
  const renew=await req('/contracts/'+contractId+'/renewal','POST',{startDate:'2041-01-01',endDate:'2041-12-31',note:'Fixture renewal'});const renewBody=await renew.json();assert.equal(renew.status,200,JSON.stringify(renewBody));const draft=await contracts.findById(renewBody.id);assert.equal(draft.clientId,clientId);assert.equal(draft.status,'draft');assert.equal(draft.startDate,'2041-01-01');assert.equal(draft.renewalOfId,contractId);await assert.rejects(contracts.update(draft.id,{startDate:'2040-12-31'},audit(reviewer)),/CONTRACT_RENEWAL_DATE_OVERLAP/);assert.equal((await contracts.findById(contractId)).status,'signed');
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM invoices WHERE project_id=$1',[projectId])).rows[0].n,0);
 }finally{
  if(server)await new Promise<void>(r=>server!.close(()=>r()));
  await pg.query('DELETE FROM client_service_requests WHERE client_id=$1',[clientId]);await pg.query('DELETE FROM client_service_policies WHERE client_id=$1',[clientId]);await pg.query('DELETE FROM client_retainer_cycles WHERE client_id=$1',[clientId]);await pg.query('DELETE FROM client_contracts WHERE renewal_of_id=$1',[contractId]);
  await pg.query('DELETE FROM client_contract_signoffs WHERE contract_id=$1',[contractId]);await pg.query('DELETE FROM client_contracts WHERE id=$1',[contractId]);await pg.query('DELETE FROM document_file_objects WHERE document_id=$1',[docId]);await pg.query('DELETE FROM documents WHERE id=$1',[docId]);await storage.delete(storageKey);
  await pg.query('DELETE FROM time_logs WHERE project_id=$1',[projectId]);await pg.query('DELETE FROM projects WHERE id=$1',[projectId]);await pg.query('DELETE FROM leads WHERE id=ANY($1::text[])',[[leadId,foreignLead]]);await pg.query('DELETE FROM client_interactions WHERE client_id=$1',[clientId]);await pg.query('DELETE FROM clients WHERE id=$1',[clientId]);await pg.query('DELETE FROM users WHERE id=ANY($1::text[])',[[author,reviewer]]);await closePostgresPool();
 }
});
