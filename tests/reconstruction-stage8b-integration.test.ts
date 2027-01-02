import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}
test('Stage 8B follow-up workflow, WIB views, immutable history, audit rollback and active inquiry/owner checks',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresFollowUpRepository:followUps,classifyFollowUp}=await import('../server/postgres-follow-up-repository.ts');
 const {postgresAuditLogRepository:auditRepo}=await import('../server/postgres-audit-log-repository.ts');
 const pg=getPostgresPool(),prefix='s8b-'+crypto.randomUUID(),actor={id:prefix+'-actor',username:'fixture',role:'Master'},other=prefix+'-other',unpermitted=prefix+'-no-crm';
 const audit={action:'FOLLOW_UP_SYNTHETIC',actor:actor.username,actorRole:actor.role,details:'Synthetic test'};
 const lead=prefix+'-inquiry',candidate=prefix+'-career';
 const auditFailure=()=>t.mock.method(auditRepo,'appendWithinTransaction',async()=>{throw Error('Synthetic audit rollback');});
 const future=new Date(Date.now()+3*86400000).toISOString(),later=new Date(Date.now()+4*86400000).toISOString();
 const create={id:'fu_'+crypto.randomUUID().replaceAll('-',''),leadId:lead,assigneeId:actor.id,scheduledAt:future,note:'Discuss synthetic scope'};
 try{
  for(const [id,stakeholder,perm] of [[actor.id,'Master',{}],[other,'Operations',{canManageCrm:true}],[unpermitted,'Operations',{}]])await pg.query(`INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,mfa_enabled,division,status) VALUES($1,$1,$1,$2,'fixture','fixture','Staff',$3,$4,true,'Operations','active')`,[id,id+'@example.test',stakeholder,JSON.stringify(perm)]);
  for(const [id,type] of [[lead,'inquiry'],[candidate,'career']])await pg.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) VALUES($1,$1,$2,'fixture','new',$3,NOW(),NOW())",[id,id+'@example.test',JSON.stringify({type})]);
  const {createSession}=await import('../server/auth.ts');
  const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
  const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
  const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(server.listening)r();else{server.once('listening',r);server.once('error',j);}});
  try{
   const bad=(await createSession((await auth.findUserById(unpermitted))!,'127.0.0.1','fixture')).token!;
   const good=(await createSession((await auth.findUserById(actor.id))!,'127.0.0.1','fixture')).token!;
   const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
   assert.equal((await fetch(base+'/inbox/follow-ups/options',{headers:{Cookie:'kapi_session='+bad}})).status,403);
   const optionResponse=await fetch(base+'/inbox/follow-ups/options',{headers:{Cookie:'kapi_session='+good}});
   assert.equal(optionResponse.status,200);assert.ok((await optionResponse.json()).inquiries.some((i:any)=>i.id===lead));
  }finally{await new Promise<void>(r=>server.close(()=>r()));}
  const opts=await followUps.options();assert.ok(opts.inquiries.some(i=>i.id===lead));assert.ok(!opts.inquiries.some(i=>i.id===candidate));assert.ok(!opts.assignees.some(u=>u.id===unpermitted));
  await assert.rejects(followUps.create({...create,leadId:candidate},actor,audit),/FOLLOW_UP_INQUIRY_INVALID/);
  await assert.rejects(followUps.create({...create,assigneeId:unpermitted},actor,audit),/FOLLOW_UP_ASSIGNEE_INVALID/);
  const failed=auditFailure();try{await assert.rejects(followUps.create(create,actor,audit),/Synthetic audit rollback/);}finally{failed.mock.restore();}
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM inbox_follow_ups WHERE id=$1',[create.id])).rows[0].n,0);
  const results=await Promise.all([followUps.create(create,actor,audit),followUps.create(create,actor,audit)]);assert.equal(results.filter(r=>r.replayed).length,1);
  await assert.rejects(followUps.create({...create,note:'changed'},actor,audit),/FOLLOW_UP_ID_CONFLICT/);
  await assert.rejects(followUps.create({...create,id:'fu_'+crypto.randomUUID().replaceAll('-','')},actor,audit),/FOLLOW_UP_ALREADY_SCHEDULED/);
  const queue=await followUps.list('upcoming',prefix,actor.id,1,10);assert.equal(queue.total,1);assert.equal(queue.items[0].id,create.id);
  const updated=await followUps.change(create.id,{version:1,action:'reschedule',scheduledAt:later,assigneeId:other,note:'Updated next step'},actor,audit);assert.equal(updated.version,2);assert.equal(updated.assigneeId,other);
  await assert.rejects(followUps.change(create.id,{version:1,action:'complete',outcome:'Completed'},actor,audit),/FOLLOW_UP_VERSION_CONFLICT/);
  await assert.rejects(followUps.change(create.id,{version:2,action:'complete',outcome:''},actor,audit),/FOLLOW_UP_OUTCOME_REQUIRED/);
  const failedUpdate=auditFailure();try{await assert.rejects(followUps.change(create.id,{version:2,action:'complete',outcome:'Completed'},actor,audit),/Synthetic audit rollback/);}finally{failedUpdate.mock.restore();}
  const completed=await followUps.change(create.id,{version:2,action:'complete',outcome:'Recorded synthetic outcome'},actor,audit);assert.equal(completed.status,'completed');assert.equal(completed.history.length,3);
  await assert.rejects(followUps.change(create.id,{version:3,action:'cancel',outcome:'Changed'},actor,audit),/FOLLOW_UP_HISTORY_IMMUTABLE/);
  const second=await followUps.create({...create,id:'fu_'+crypto.randomUUID().replaceAll('-','')},actor,audit);
  await followUps.change(second.item.id,{version:1,action:'cancel',outcome:'Recorded cancellation'},actor,audit);
  assert.equal((await followUps.list('completed',prefix,'',1,10)).total,1);assert.equal((await followUps.list('cancelled',prefix,'',1,10)).total,1);
  const now=new Date('2026-12-30T16:50:00Z');assert.equal(classifyFollowUp('scheduled','2026-12-30T17:10:00Z',now),'upcoming');assert.equal(classifyFollowUp('scheduled','2026-12-30T16:55:00Z',now),'today');assert.equal(classifyFollowUp('scheduled','2026-12-30T15:00:00Z',now),'overdue');
 }finally{await pg.query('DELETE FROM inbox_follow_ups WHERE lead_id=$1',[lead]);await pg.query('DELETE FROM leads WHERE id=ANY($1::text[])',[[lead,candidate]]);await pg.query('DELETE FROM users WHERE id LIKE $1',[prefix+'%']);await closePostgresPool();}
});
