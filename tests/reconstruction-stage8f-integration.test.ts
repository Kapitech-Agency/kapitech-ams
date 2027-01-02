import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}
const sha=(b:Buffer|string)=>crypto.createHash('sha256').update(b).digest('hex');
test('Stage 8F real vault evidence, independent QA, revision, client acceptance and atomic closure',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY||=crypto.randomBytes(32).toString('hex');process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER='local';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresProjectRepository:projects}=await import('../server/postgres-project-repository.ts');
 const {postgresTaskRepository:tasks}=await import('../server/postgres-task-repository.ts');
 const {postgresProjectDeliveryRepository:delivery}=await import('../server/postgres-project-delivery-repository.ts');
 const {postgresDocumentRepository:documents}=await import('../server/postgres-document-repository.ts');
 const {getDocumentStorage}=await import('../server/document-storage.ts');
 const {encryptPrivateDocument}=await import('../server/private-document-crypto.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const pg=getPostgresPool(),prefix='s8f-'+crypto.randomUUID(),author=prefix+'-author',reviewer=prefix+'-reviewer',clientId=prefix+'-client',projectId=prefix+'-project',taskId=prefix+'-task',milestoneId=prefix+'-milestone';
 const audit=(actorUserId:string)=>({action:'SYNTHETIC_DELIVERY',actor:actorUserId,actorRole:'Fixture',actorUserId,details:'Synthetic review fixture'});
 const storage=getDocumentStorage(),files:Array<{id:string;key:string}>=[];let httpServer:import('node:http').Server|undefined;
 const start='2030-01-01',end='2030-01-31',due='2030-01-20',now=new Date().toISOString();
 const addProof=async(name:string,allowReviewer=true)=>{
  const docId=prefix+'-'+name,key=sha(docId),body=Buffer.from('Synthetic '+name),encrypted=encryptPrivateDocument(body);files.push({id:docId,key});await storage.put(key,encrypted);
  await documents.create({id:docId,name:'Synthetic '+name,title:'Synthetic '+name,type:'TXT',mimeType:'text/plain',size:body.length+' B',sizeBytes:body.length,category:'Project',relatedEntity:'Project',relatedId:projectId,owner:author,ownerUserId:author,accessUserIds:allowReviewer?[author,reviewer]:[author],sourceType:'private_file',status:'ready',storageKey:key,contentSha256:sha(body),storageSha256:sha(encrypted),storageVersion:1,storageProvider:storage.provider,uploadedAt:now},audit(author));
  return {documentId:docId,storageVersion:1,note:'Synthetic '+name+' verified'};
 };
 try{
  await pg.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled,permissions) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true,$3::jsonb),($4,$4,$4,$5,'fixture','fixture','Executive','Executive','Executive','active',true,$6::jsonb)",[author,author+'@example.test','{}',reviewer,reviewer+'@example.test',JSON.stringify({canManageProjects:true,canManageKanbanTasks:true})]);
  await pg.query("INSERT INTO clients(id,name,company,email,status,created_at,updated_at) VALUES($1,'Synthetic client','Synthetic company',$2,'active',NOW(),NOW())",[clientId,prefix+'@example.test']);
  await projects.create({id:projectId,name:'Synthetic delivery project',clientId,clientName:'Fixture',clientCompany:'Fixture',clientEmail:'fixture@example.test',serviceCategory:'Creative',status:'planning',budget:1500000,progressPercent:0,startDate:start,targetEndDate:end,teamLead:author,teamLeadUserId:author,teamMembers:[author],executionPlanVersion:1,techStack:[],milestones:[{id:milestoneId,title:'Delivery checkpoint',dueDate:'2030-01-25',completed:false}],tasks:[],notes:'Synthetic agreed scope',createdAt:now,updatedAt:now},audit(author));
  await projects.update(projectId,{status:'in_progress'},audit(author));
  await tasks.create({id:taskId,projectId,title:'Synthetic task',assignee:author,status:'todo',priority:'medium',dueDate:due,milestoneId,dependencyIds:[],executionVersion:1},audit(author));
  for(const status of ['in_progress','review','done'])await tasks.update(taskId,{status},audit(author));
  await projects.update(projectId,{status:'review'},audit(author));
  await assert.rejects(tasks.update(taskId,{title:'Tamper while review locked'},audit(author)),/TASK_PROJECT_REVIEW_LOCKED/);
  await assert.rejects(tasks.delete(taskId,audit(author)),/TASK_PROJECT_REVIEW_LOCKED/);
  await assert.rejects(projects.update(projectId,{status:'completed'},audit(author)),/PROJECT_REVIEW_LOCKED/);
  const initial=await addProof('delivery-original',false),scope={all:true,userId:author,identities:[]};
  const app=express();app.use(express.json());app.use('/api',apiRouter);httpServer=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(httpServer!.listening)r();else{httpServer!.once('listening',r);httpServer!.once('error',j);}});
  const base='http://127.0.0.1:'+(httpServer.address() as import('node:net').AddressInfo).port+'/api/projects/'+projectId;
  const headers=async(id:string)=>({Cookie:'kapi_session='+(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
  const authorHeader=await headers(author),reviewerHeader=await headers(reviewer);
  const req=(url:string,method:string,head:Record<string,string>,body?:any)=>fetch(base+url,{method,headers:head,...(body===undefined?{}:{body:JSON.stringify(body)})});
  const originalInput={...initial,title:'Synthetic delivery',milestoneId,requestId:'req_'+crypto.randomUUID()};const first=await req('/delivery-reviews','POST',authorHeader,originalInput);const firstBody=await first.json();assert.equal(first.status,200,JSON.stringify(firstBody));const firstId=firstBody.id;
  assert.equal((await (await req('/delivery-reviews','POST',authorHeader,originalInput)).json()).id,firstId);
  await assert.rejects(delivery.transition(projectId,firstId,{action:'approve_qa',version:1,note:'Synthetic author'},audit(author)),/DELIVERY_INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(delivery.transition(projectId,firstId,{action:'approve_qa',version:1,note:'Synthetic reviewer'},audit(reviewer)),/DELIVERY_DOCUMENT_ACCESS_DENIED/);
  const listing=await req('/delivery-reviews','GET',reviewerHeader);const listingData=await listing.json();assert.equal(listing.status,200,JSON.stringify(listingData));assert.equal(listingData.records[0].evidence[0].restricted,true);assert.equal(listingData.records[0].evidence[0].document_id,undefined);
  await pg.query('INSERT INTO document_access(document_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[initial.documentId,reviewer]);
  const revision=await req('/delivery-reviews/'+firstId+'/transition','POST',reviewerHeader,{action:'request_revision',version:1,note:'Synthetic feedback',revisionOwnerId:author,revisionDueDate:due});const revisionBody=await revision.json();assert.equal(revision.status,200,JSON.stringify(revisionBody));const revisionTaskId=revisionBody.revisionTaskId;assert.ok(revisionTaskId);
  assert.equal((await projects.findById(projectId))?.status,'in_progress');assert.equal((await projects.findById(projectId))?.progressPercent,50);
  await assert.rejects(tasks.delete(revisionTaskId,audit(author)),/TASK_DEPENDENCY_IN_USE/);
  for(const status of ['in_progress','review','done'])await tasks.update(revisionTaskId,{status},audit(author));await projects.update(projectId,{status:'review'},audit(author));
  const afterWork=(await projects.findById(projectId))!;await assert.rejects(delivery.close(projectId,{expectedUpdatedAt:afterWork.updatedAt,note:'Premature'},audit(reviewer)),/DELIVERY_ACCEPTANCE_REQUIRED/);
  await assert.rejects(delivery.submit(projectId,{...originalInput,requestId:'req_'+crypto.randomUUID(),supersedesId:firstId},scope,audit(author)),/DELIVERY_NEW_VERSION_REQUIRED/);
  const revised=await addProof('delivery-revised');const second=await req('/delivery-reviews','POST',authorHeader,{...revised,title:'Synthetic delivery',milestoneId,requestId:'req_'+crypto.randomUUID(),supersedesId:firstId});const secondBody=await second.json();assert.equal(second.status,200,JSON.stringify(secondBody));const secondId=secondBody.id;
  const approval=await req('/delivery-reviews/'+secondId+'/transition','POST',reviewerHeader,{action:'approve_qa',version:1,note:'QA verified'});assert.equal(approval.status,200,JSON.stringify(await approval.clone().json()));
  await assert.rejects(delivery.transition(projectId,secondId,{action:'record_sent',version:2,...revised},audit(reviewer)),/DELIVERY_DISTINCT_EVIDENCE_REQUIRED/);
  const sent=await addProof('sent-receipt');const sentRes=await req('/delivery-reviews/'+secondId+'/transition','POST',reviewerHeader,{action:'record_sent',version:2,...sent});assert.equal(sentRes.status,200,JSON.stringify(await sentRes.clone().json()));
  const accepted=await addProof('client-acceptance');const acceptRes=await req('/delivery-reviews/'+secondId+'/transition','POST',reviewerHeader,{action:'record_acceptance',version:3,...accepted});assert.equal(acceptRes.status,200,JSON.stringify(await acceptRes.clone().json()));
  const project=(await projects.findById(projectId))!;
  const {postgresAuditLogRepository:auditRepo}=await import('../server/postgres-audit-log-repository.ts');
  const failure=t.mock.method(auditRepo,'appendWithinTransaction',async()=>{throw Error('Synthetic closure audit failure');});
  try{await assert.rejects(delivery.close(projectId,{expectedUpdatedAt:project.updatedAt,note:'Synthetic closure audit failure'},audit(reviewer)),/Synthetic closure audit failure/);}finally{failure.mock.restore();}
  assert.equal((await projects.findById(projectId))?.status,'review');
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM project_closure_reviews WHERE project_id=$1',[projectId])).rows[0].n,0);
  const closure=await req('/close-review','POST',reviewerHeader,{expectedUpdatedAt:project.updatedAt,note:'Synthetic closure approved'});assert.equal(closure.status,200,JSON.stringify(await closure.clone().json()));
  assert.equal((await projects.findById(projectId))?.status,'completed');
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM invoices WHERE project_id=$1',[projectId])).rows[0].n,0);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM project_closure_reviews WHERE project_id=$1',[projectId])).rows[0].n,1);
  assert.equal((await (await req('/close-review','POST',reviewerHeader,{expectedUpdatedAt:project.updatedAt,note:'Synthetic closure approved'})).json()).replayed,true);
 }finally{
  if(httpServer)await new Promise<void>(r=>httpServer!.close(()=>r()));
  await pg.query('DELETE FROM project_closure_reviews WHERE project_id=$1',[projectId]);
  await pg.query('DELETE FROM project_delivery_evidence WHERE delivery_id IN (SELECT id FROM project_delivery_reviews WHERE project_id=$1)',[projectId]);
  await pg.query('DELETE FROM project_delivery_reviews WHERE project_id=$1',[projectId]);
  await pg.query('DELETE FROM tasks WHERE project_id=$1',[projectId]);await pg.query('DELETE FROM projects WHERE id=$1',[projectId]);
  for(const f of files){await pg.query('DELETE FROM document_file_objects WHERE document_id=$1',[f.id]);await pg.query('DELETE FROM documents WHERE id=$1',[f.id]);await storage.delete(f.key);}
  await pg.query('DELETE FROM clients WHERE id=$1',[clientId]);await pg.query('DELETE FROM users WHERE id=ANY($1::text[])',[[author,reviewer]]);await closePostgresPool();
 }
});
