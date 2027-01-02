import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {createApiAdmission} from '../server/request-admission.ts';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 11B admission rejects excess requests before mutation and leaves liveness available',async()=>{
 const express=(await import('express')).default,app=express();app.use(createApiAdmission(2,1));let release!:()=>void;const pause=new Promise<void>(r=>release=r);let entered=0;
 app.post('/api/leads/brief-upload',async(_req,res)=>{entered++;await pause;res.json({success:true});});
 app.get('/api/health',(_req,res)=>res.json({status:'ok'}));app.get('/api/probe',async(_req,res)=>{entered++;await pause;res.json({success:true});});
 const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port;
 try{
  const upload=fetch(base+'/api/leads/brief-upload',{method:'POST'});while(entered<1)await new Promise(r=>setTimeout(r,5));
  const second=await fetch(base+'/api/leads/brief-upload',{method:'POST'});assert.equal(second.status,503);assert.equal(second.headers.get('retry-after'),'3');assert.equal(entered,1);
  const query=fetch(base+'/api/probe');while(entered<2)await new Promise(r=>setTimeout(r,5));assert.equal((await fetch(base+'/api/probe')).status,503);assert.equal((await fetch(base+'/api/health')).status,200);
  release();assert.equal((await upload).status,200);assert.equal((await query).status,200);assert.equal((await fetch(base+'/api/probe')).status,200);
 }finally{release();await new Promise<void>(r=>server.close(()=>r()));}
});
test('Stage 11B bounded PostgreSQL queue, 1500 rows, 10 concurrent searches and private record scope',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool,BoundedPostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s11b-'+crypto.randomUUID(),admin=prefix+'-admin',staff=prefix+'-staff',member=prefix+'-member',outsider=prefix+'-outsider',users=[admin,staff,member,outsider];let server:import('node:http').Server|undefined;
 const bounded=new BoundedPostgresPool({connectionString:process.env.KAPITECH_POSTGRES_URL,ssl:false,max:1,connectionTimeoutMillis:2000},2);
 try{
  const held=await bounded.connect(),waiting1=bounded.connect(),waiting2=bounded.connect();
  assert.equal(bounded.waitingCount,2);await assert.rejects(bounded.query('SELECT 1'),/queue is temporarily full/);
  held.release();const second=await waiting1;second.release();const third=await waiting2;third.release();assert.equal((await bounded.query('SELECT 1 AS n')).rows[0].n,1);
  for(const id of users)await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture',$3,$4,$5,'Fixture','active',true)",[id,id+'@example.test',id===admin?'Master':'Staff',id===admin?'Master':'Operations',JSON.stringify(id===staff?{canManageCrm:true}:id===member?{canManageProjects:true}:{})]);
  await db.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) SELECT $1||'-lead-'||g,$1||' load '||g,$1||g||'@example.test','Synthetic','new',jsonb_build_object('type',CASE WHEN g%3=0 THEN 'career' ELSE 'inquiry' END),NOW(),NOW() FROM generate_series(1,1500) g",[prefix]);
  const one=prefix+'-own',two=prefix+'-other',three=prefix+'-managed',four=prefix+'-unassigned',five=prefix+'-via-task';
  for(const [id,meta] of [[one,{teamMembers:[member],clientCompany:'Visible company'}],[two,{teamMembers:[outsider]}],[three,{executionPlanVersion:1,teamMembers:[member],teamMemberUserIds:[outsider]}],[four,{teamMembers:[]}],[five,{teamMembers:[]}]] as const)await db.query("INSERT INTO projects(id,name,status,metadata,created_at,updated_at) VALUES($1,$2,'in_progress',$3,NOW(),NOW())",[id,prefix+' project '+id,JSON.stringify(meta)]);
  await db.query("INSERT INTO tasks(id,project_id,title,status,assignee_user_id,metadata,created_at,updated_at) VALUES($1,$2,'Synthetic','todo',$3,'{}',NOW(),NOW())",[prefix+'-task',five,member]);
  const app=express();app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server!.listening?r():server!.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  const headers=async(id:string)=>({Cookie:'kapi_session='+(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture'});const master=await headers(admin),crm=await headers(staff),project=await headers(member),denied=await headers(outsider);
  const search=async(q:string,h:typeof master)=>{const r=await fetch(base+'/search?q='+encodeURIComponent(q),{headers:h});return {status:r.status,data:await r.json()};};
  const started=Date.now(),results=await Promise.all(Array.from({length:10},()=>search(prefix+' load',master)));const elapsed=Date.now()-started;
  assert.ok(results.every(r=>r.status===200&&r.data.results.length===20),JSON.stringify(results[0]));
  assert.ok(results.every(r=>r.data.results.every((v:any)=>v.type==='Lead'&&Number(v.id.split('-').at(-1))%3!==0)));
  assert.deepEqual(results[0].data.results,results[9].data.results);t.diagnostic('1500 synthetic records, 10 concurrent searches, wall time '+elapsed+' ms');
  assert.equal((await search(prefix+' load',crm)).data.results.length,20);assert.equal((await search(prefix+' project',crm)).data.results.length,0);
  assert.deepEqual((await search(prefix+' project',project)).data.results.map((v:any)=>v.id).sort(),[one,five].sort());
  assert.equal((await search(prefix+' project',master)).data.results.length,5);assert.equal((await search(prefix,denied)).data.results.length,0);
  assert.equal((await search('%',master)).data.results.length,0);assert.equal((await search('x'.repeat(121),master)).status,400);
 }finally{if(server)await new Promise<void>(r=>server!.close(()=>r()));await bounded.end();await db.query('DELETE FROM tasks WHERE id LIKE $1',[prefix+'%']);await db.query('DELETE FROM projects WHERE id LIKE $1',[prefix+'%']);await db.query('DELETE FROM leads WHERE id LIKE $1',[prefix+'%']);await db.query('DELETE FROM users WHERE id=ANY($1)',[users]);await closePostgresPool();}
});
