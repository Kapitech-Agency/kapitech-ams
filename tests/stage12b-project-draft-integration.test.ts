import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
test('guided project draft is durable, private, versioned and submits once with an unexecuted People directive',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s12-draft-'+crypto.randomUUID(),draftId='pdr_'+crypto.randomUUID().replace(/-/g,''),projectId='proj_'+draftId,clientId=prefix+'-client';
 const roles=['Executive Project','CTO','Chief People Officer','Creative Staff'] as const,users=roles.map((_,i)=>prefix+'-'+i),headers:Record<string,string>[]=[];
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');
 await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 try{
 const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 for(let i=0;i<roles.length;i++){
  const id=users[i],role=roles[i];await auth.createUser({id,name:id,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});
  const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;
  headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
 }
 const call=(i:number,path:string,method='GET',body?:unknown)=>fetch(endpoint+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const check=async(i:number,path:string,method:string,body:unknown,status:number)=>{const r=await call(i,path,method,body);const p=await r.json();assert.equal(r.status,status,JSON.stringify(p));return p;};
 await db.query('INSERT INTO clients(id,name,company,email) VALUES($1,$1,$1,$2)',[clientId,prefix+'@example.test']);
 const path='/projects/drafts/'+draftId;
 await check(3,path,'PUT',{version:0,payload:{name:'Partial project'}},403);
 const first=await check(0,path,'PUT',{version:0,payload:{name:'Partial project'}},200);assert.equal(first.draft.version,1);
 await check(0,path,'PUT',{version:0,payload:{name:'Partial project'}},200);
 await check(0,path+'/submit','POST',{version:1},409);
 await check(1,path,'PUT',{version:1,payload:{name:'Unauthorized'}},404);
 const others=await (await call(1,'/projects/drafts')).json();assert.equal(others.drafts.length,0);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM projects WHERE id=$1',[projectId])).rows[0].n,0);
 const payload={name:'Synthetic guided project',clientId,serviceCategory:'Creative',scope:'Synthetic scope',deliverables:'Synthetic deliverable',startDate:'2034-01-01',targetEndDate:'2034-01-20',teamLeadUserId:users[0],budget:'1000000',resourceNeeds:'Creative staff half capacity',milestones:[{id:'ms-'+prefix,title:'Review',dueDate:'2034-01-15'}],peopleOfficerId:users[2],allocations:[{memberId:users[3],allocationPercent:50,startDate:'2034-01-01',endDate:'2034-01-20'}]};
 const final=await check(0,path,'PUT',{version:1,payload},200);assert.equal(final.draft.version,2);
 await check(0,path,'PUT',{version:1,payload},409);
 await check(1,path+'/submit','POST',{version:2},404);
 const submissions=await Promise.all([call(0,path+'/submit','POST',{version:2}),call(0,path+'/submit','POST',{version:2})]);
 assert.deepEqual(submissions.map(r=>r.status).sort(),[200,201]);const values=await Promise.all(submissions.map(r=>r.json()));assert.ok(values.every(v=>v.project.id===projectId));
 const inserted=values.find(v=>!v.replayed);assert.ok(inserted.directiveId);assert.equal(inserted.project.status,'planning');assert.deepEqual(inserted.project.resourceAllocations,[]);
 const dh=await (await call(2,'/resources/directives')).json();assert.ok(dh.directives.some((d:any)=>d.id===inserted.directiveId&&d.status==='pending'));
 await check(3,'/resources/directives/'+inserted.directiveId+'/execute','POST',{},403);
 await check(2,'/resources/directives/'+inserted.directiveId+'/execute','POST',{},200);
 const record=(await db.query('SELECT metadata FROM projects WHERE id=$1',[projectId])).rows[0];
 assert.equal(record.metadata.resourceAllocations[0].memberId,users[3]);
 await check(0,path,'PUT',{version:2,payload},409);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM projects WHERE id=$1',[projectId])).rows[0].n,1);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM invoices WHERE project_id=$1',[projectId])).rows[0].n,0);
 }finally{await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM resource_allocation_directives WHERE project_id=$1',[projectId]);await db.query('DELETE FROM project_creation_drafts WHERE id=$1',[draftId]);await db.query('DELETE FROM projects WHERE id=$1',[projectId]);await db.query('DELETE FROM clients WHERE id=$1',[clientId]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[users]);await closePostgresPool();}
});
