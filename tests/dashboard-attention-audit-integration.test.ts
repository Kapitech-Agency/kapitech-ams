import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';

test('isolated dashboard attention agrees with WIB due dates and counts only unassigned sales inquiries',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession,revokeSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const db=getPostgresPool(),p='dashboard-audit-'+crypto.randomUUID(),id=p+'-ceo',sales=p+'-sales',project=p+'-project';
 const app=express();app.use(express.json());app.use('/api',apiRouter);
 const server=app.listen(0,'127.0.0.1');
 await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 let token='';
 try{
  for(const [uid,role] of [[id,'CEO'],[sales,'Sales Officer']] as const)await auth.createUser({id:uid,name:uid,username:uid,email:uid+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});
  token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;
  const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api/dashboard/overview';
  const overview=async()=>{const r=await fetch(base,{headers:{Cookie:'kapi_session='+token}});assert.equal(r.status,200);return await r.json()};
  const original=await overview(),before=original.metrics.overdueTasks,openBefore=original.metrics.openLeads;
  await db.query("INSERT INTO projects(id,name,status,metadata,created_at,updated_at) VALUES($1,$1,'in_progress','{}',NOW(),NOW())",[project]);
  const dateOffsets=[['today','todo',0],['yesterday','review',-1],['future','todo',1],['done','done',-1]] as const;
  for(const [label,state,offset] of dateOffsets)await db.query("INSERT INTO tasks(id,project_id,title,status,priority,due_date,created_at,updated_at) VALUES($1,$2,$3,$4,'medium',((NOW() AT TIME ZONE 'Asia/Jakarta')::date+$5::int),NOW(),NOW())",[p+'-'+label,project,label,state,offset]);
  await db.query("INSERT INTO tasks(id,project_id,title,status,priority,due_date,created_at,updated_at) VALUES($1,$2,'Missing date','todo','medium',NULL,NOW(),NOW())",[p+'-missing',project]);
  for(let i=0;i<4;i++)await db.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) VALUES($1,$1,$2,'Synthetic vendor','new','{\"type\":\"vendor\"}',NOW(),NOW())",[p+'-vendor-'+i,p+'-vendor-'+i+'@example.test']);
  await db.query("INSERT INTO leads(id,full_name,email,message,status,metadata,sales_owner_user_id,created_at,updated_at) VALUES($1,$1,$2,'Synthetic assigned inquiry','new','{\"type\":\"inquiry\"}',$3,NOW(),NOW())",[p+'-assigned',p+'-assigned@example.test',sales]);
  for(let i=0;i<4;i++)await db.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) VALUES($1,$1,$2,'Synthetic unassigned inquiry','new','{\"type\":\"inquiry\"}',NOW(),NOW())",[p+'-inquiry-'+i,p+'-inquiry-'+i+'@example.test']);
  const actual=await overview();
  assert.equal(actual.metrics.overdueTasks-before,1,'Only unfinished past due date is overdue');
  assert.equal(actual.metrics.openLeads-openBefore,5,'Commercial inquiry count excludes vendor intake');
  const task=actual.attentionItems.find((x:any)=>x.id==='att_tasks_overdue');
  assert.ok(task);assert.equal(task.linkUrl,'/admin/tasks?taskscope=due');assert.match(task.title,/Overdue Task/);
  const attention=actual.attentionItems.find((x:any)=>x.id==='att_leads_new');assert.ok(attention);
  const previousUnassigned=Number(original.attentionItems.find((x:any)=>x.id==='att_leads_new')?.title.split(' ')[0]||0);
  // Fresh isolated cluster contains no other leads for this test file.
  assert.equal(Number(attention.title.split(' ')[0]),previousUnassigned+4);
 }finally{
  if(token)await revokeSession(token);
  await db.query('DELETE FROM tasks WHERE project_id=$1',[project]);await db.query('DELETE FROM projects WHERE id=$1',[project]);
  await db.query('DELETE FROM leads WHERE id LIKE $1',[p+'-%']);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[[id,sales]]);
  await new Promise<void>(r=>server.close(()=>r()));await closePostgresPool();
 }
});
