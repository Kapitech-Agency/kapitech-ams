import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 7B: immutable document reservations, CAS, persistence and archive',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresDocumentRepository:docs}=await import('../server/postgres-document-repository.ts');
 const pg=getPostgresPool(),id='reconstruction-vault-'+crypto.randomUUID();
 const audit={action:'DOCUMENT_SYNTHETIC',actor:'fixture',actorRole:'Fixture',details:'Synthetic document reservation'};
 const hash=(s:string)=>crypto.createHash('sha256').update(s).digest('hex');
 const evidence={contentSha256:hash('synthetic'),storageSha256:hash('encrypted'),storageProvider:'local',sizeBytes:9};
 const patch={...evidence,mimeType:'text/plain',type:'TXT',size:'9 B'};
 try{
  const doc=await docs.create({id,name:'fixture',title:'fixture',type:'TXT',mimeType:'text/plain',size:'0 B',sizeBytes:0,category:'General',relatedEntity:'General',relatedId:'',owner:'',sourceType:'private_file',status:'pending_upload',storageKey:hash('placeholder')},audit);
  assert.equal(doc.uploadedAt,undefined);
  const key1=hash('attempt1'),key2=hash('attempt2');
  const results=await Promise.allSettled([docs.reserveUpload(id,1,key1,'fixture',evidence,audit),docs.reserveUpload(id,1,key2,'fixture',evidence,audit)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const winner=results[0].status==='fulfilled'?key1:key2;
  await assert.rejects(docs.confirmUpload(id,1,winner,'wrong actor',patch,audit),/DOCUMENT_UPLOAD_RESERVATION_MISMATCH/);
  await assert.rejects(docs.confirmUpload(id,1,winner,'fixture',{...patch,storageSha256:hash('wrong')},audit),/DOCUMENT_UPLOAD_RESERVATION_MISMATCH/);
  assert.equal((await docs.findById(id)).status,'pending_upload');
  const uploaded=await docs.confirmUpload(id,1,winner,'fixture',patch,audit);
  assert.equal(uploaded.storageVersion,2);assert.equal(uploaded.storageKey,winner);assert.ok(uploaded.uploadedAt);
  await assert.rejects(docs.reserveUpload(id,1,hash('stale'),'fixture',evidence,audit),/DOCUMENT_VERSION_CONFLICT/);
  const replacement=hash('replacement');await docs.reserveUpload(id,2,replacement,'fixture',evidence,audit);
  assert.equal((await docs.findById(id)).storageKey,winner);
  await assert.rejects(docs.delete(id,audit),/DOCUMENT_UPLOAD_PENDING/);
  await docs.confirmUpload(id,2,replacement,'fixture',patch,audit);
  let objects=(await pg.query('SELECT storage_key,state FROM document_file_objects WHERE document_id=$1 ORDER BY storage_version',[id])).rows;
  assert.deepEqual(objects,[{storage_key:winner,state:'retired'},{storage_key:replacement,state:'ready'}]);
  assert.equal(await docs.delete(id,audit),true);assert.equal(await docs.findById(id),null);
  objects=(await pg.query('SELECT storage_key,state FROM document_file_objects WHERE document_id=$1 ORDER BY storage_version',[id])).rows;
  assert.deepEqual(objects,[{storage_key:winner,state:'retired'},{storage_key:replacement,state:'retired'}]);
 }finally{await pg.query('DELETE FROM document_file_objects WHERE document_id=$1',[id]);await pg.query('DELETE FROM documents WHERE id=$1',[id]);await closePostgresPool();}
});

test('Stage 7B: record scope and applicant privacy verified through authenticated HTTP and PostgreSQL',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 process.env.KAPITECH_DATA_ENCRYPTION_KEY ||=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const pg=getPostgresPool(),prefix='s7b-'+crypto.randomUUID();
 const actor=prefix+'-staff',manager=prefix+'-pm',other=prefix+'-other',one=prefix+'-project1',two=prefix+'-project2',own=prefix+'-task1',notOwn=prefix+'-task2',unassigned=prefix+'-unassigned',candidate=prefix+'-candidate',inquiry=prefix+'-inquiry';
 const tokens:Record<string,string>={};
 const app=express();app.use(express.json());app.use('/api',apiRouter);
 const srv=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(srv.listening)r();else {srv.once('listening',r);srv.once('error',j);}});
 const base='http://127.0.0.1:'+(srv.address() as import('node:net').AddressInfo).port+'/api';
 const invoke=async (who:string,path:string,method='GET',body?:unknown)=>{
  const r=await fetch(base+path,{method,headers:{Cookie:'kapi_session='+tokens[who]+'; kapi_csrf=synthetic-csrf','X-CSRF-Token':'synthetic-csrf','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,data:await r.json()};
 };
 try{
  for(const [id,role,stakeholder] of [[actor,'Marketing','Operations'],[manager,'Project Manager','Project_Manager'],[other,'Staff','Operations']]){
   await pg.query(`INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,mfa_enabled,division,status) VALUES($1,$1,$1,$2,'fixture','fixture',$3,$4,$5,true,'Operations','active')`,[id,id+'@example.test',role,stakeholder,JSON.stringify({canManageCrm:true,canManageProjects:true,canManageKanbanTasks:true})]);
   tokens[id]=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token!;
  }
  for(const p of [one,two])await pg.query("INSERT INTO projects(id,name,status,budget,metadata,created_at,updated_at) VALUES($1,$1,'in_progress',12345,$2,NOW(),NOW())",[p,JSON.stringify({clientEmail:'confidential@example.test',clientName:'Secret',teamMembers:[]})]);
  for(const [task,project,assignee] of [[own,one,actor],[notOwn,two,other],[unassigned,two,null]])await pg.query("INSERT INTO tasks(id,project_id,title,status,assignee_user_id,metadata,created_at,updated_at) VALUES($1,$2,$1,'todo',$3,$4,NOW(),NOW())",[task,project,assignee,JSON.stringify({assignedTo:actor})]);
  for(const [id,type] of [[candidate,'career'],[inquiry,'inquiry']])await pg.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) VALUES($1,$1,$2,'fixture','new',$3,NOW(),NOW())",[id,id+'@example.test',JSON.stringify({type})]);
  const {postgresNotificationRepository:notifications}=await import('../server/postgres-notification-repository.ts');
  await notifications.create({id:prefix+'-career-notification',title:'New job application',message:'Sensitive applicant',type:'lead',linkUrl:'/admin/cms/careers?tab=applicants'});
  const {postgresDocumentRepository:documents}=await import('../server/postgres-document-repository.ts');
  await documents.create({id:prefix+'-resume',name:'Sensitive applicant resume',title:'Resume',type:'Resume',size:'0 B',sizeBytes:0,category:'Recruitment',relatedEntity:'Public Lead Upload',relatedId:'',owner:'',sourceType:'external_link',status:'external_link',url:'https://example.test/resume',metadata:{publicUpload:true}});
  const noteResult=await invoke(actor,'/notifications');assert.equal(noteResult.status,200);assert.equal(JSON.stringify(noteResult.data).includes('Sensitive applicant'),false);
  assert.equal((await invoke(actor,'/notifications/'+prefix+'-career-notification/read','POST')).status,403);
  assert.equal((await invoke(actor,'/notifications/mark-all-read','POST')).status,200);
  assert.equal((await notifications.findById(prefix+'-career-notification')).readBy.includes(actor),false);
  const docResult=await invoke(actor,'/documents');assert.equal(docResult.status,200);assert.equal(docResult.data.documents.some((d:any)=>d.id===prefix+'-resume'),false);
  assert.equal((await invoke(actor,'/documents/'+prefix+'-resume/content')).status,403);
  const registry=await invoke(actor,'/projects');assert.equal(registry.status,200);
  const myProjects=registry.data.projects.filter((p:any)=>p.id.startsWith(prefix));assert.deepEqual(myProjects.map((p:any)=>p.id),[one]);assert.equal(myProjects[0].budget,undefined);assert.equal(myProjects[0].clientEmail,undefined);
  const tasks=await invoke(actor,'/projects/tasks');assert.deepEqual(tasks.data.tasks.filter((p:any)=>p.id.startsWith(prefix)).map((p:any)=>p.id),[own]);
  assert.equal((await invoke(actor,'/projects/tasks/'+notOwn,'PUT',{status:'done'})).status,404);
  assert.equal((await invoke(actor,'/projects/tasks/'+unassigned,'DELETE')).status,404);
  assert.equal((await invoke(actor,'/projects/tasks/'+own,'PUT',{assignee:other})).status,403);
  assert.equal((await invoke(actor,'/projects/tasks/'+own,'PUT',{projectId:two})).status,403);
  assert.equal((await invoke(actor,'/projects/tasks/'+own,'PUT',{status:'done'})).status,200);
  const options=await invoke(actor,'/projects/timelog-options');assert.deepEqual(options.data.projects.filter((p:any)=>p.id.startsWith(prefix)).map((p:any)=>p.id),[one]);
  assert.equal((await invoke(actor,'/projects/timelogs','POST',{projectId:two,taskId:notOwn,durationMinutes:30,date:'2026-12-30'})).status,403);
  assert.equal((await invoke(actor,'/documents','POST',{name:'fixture',relatedEntity:'Project',relatedId:two})).status,404);
  assert.equal((await invoke(actor,'/cms/careers/applicants')).status,403);
  const business=await invoke(actor,'/leads');assert.deepEqual(business.data.leads.filter((p:any)=>p.id.startsWith(prefix)).map((p:any)=>p.id),[inquiry]);
  assert.equal((await invoke(actor,'/leads/'+candidate,'PUT',{status:'contacted'})).status,404);
  assert.equal((await invoke(actor,'/leads/'+candidate,'DELETE')).status,404);
  const applicants=await invoke(manager,'/cms/careers/applicants');assert.equal(applicants.status,200);assert.deepEqual(applicants.data.leads.filter((p:any)=>p.id.startsWith(prefix)).map((p:any)=>p.id),[candidate]);
  assert.equal((await invoke(manager,'/cms/careers/applicants/'+candidate,'PUT',{status:'screening',expectedStatus:'new'})).status,200);
  assert.equal((await invoke(manager,'/cms/careers/applicants/'+candidate,'PUT',{status:'hired',expectedStatus:'screening',decisionReason:'Synthetic decision'})).status,409);
  assert.equal((await invoke(manager,'/cms/careers/applicants/'+candidate,'PUT',{status:'rejected',expectedStatus:'screening'})).status,409);
  const decided=await invoke(manager,'/cms/careers/applicants/'+candidate,'PUT',{status:'rejected',expectedStatus:'screening',decisionReason:'Synthetic decision'});
  assert.equal(decided.status,200);assert.equal(decided.data.lead.decisionHistory.length,2);assert.equal(decided.data.lead.decisionHistory[1].reason,'Synthetic decision');
  const search=await invoke(actor,'/search?q='+encodeURIComponent(candidate));assert.equal(search.status,200);assert.equal(JSON.stringify(search.data).includes(candidate),false);
  assert.equal((await invoke(manager,'/projects')).data.projects.filter((p:any)=>p.id.startsWith(prefix)).length,2);
 }finally{
  await new Promise<void>(r=>srv.close(()=>r()));
  await pg.query('DELETE FROM notifications WHERE id LIKE $1',[prefix+'%']);
  await pg.query('DELETE FROM documents WHERE id LIKE $1',[prefix+'%']);
  await pg.query('DELETE FROM leads WHERE id LIKE $1',[prefix+'%']);
  await pg.query('DELETE FROM projects WHERE id LIKE $1',[prefix+'%']);
  await pg.query('DELETE FROM users WHERE id LIKE $1',[prefix+'%']);
  await closePostgresPool();
 }
});
