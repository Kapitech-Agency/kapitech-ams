import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 7C durable internal outbox deduplication, atomic rollback and access filtered cursor',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool,withPostgresTransaction}=await import('../server/postgres.ts');
 const {enqueueInternalNotification,drainInternalNotifications}=await import('../server/postgres-notification-outbox.ts');
 const {postgresNotificationRepository:notifications}=await import('../server/postgres-notification-repository.ts');
 const {postgresLeadRepository:leads}=await import('../server/postgres-lead-repository.ts');
 const pg=getPostgresPool(),prefix='s7c-'+crypto.randomUUID(),user='synthetic-user';
 const payload={title:'Synthetic event',message:'Synthetic internal update',type:'system' as const,linkUrl:'/admin/dashboard'};
 try{
  await assert.rejects(withPostgresTransaction(async client=>{await enqueueInternalNotification(client,prefix+'-rollback',payload);throw Error('rollback');}),/rollback/);
  assert.equal((await pg.query('SELECT count(*)::int AS count FROM notification_outbox WHERE event_key=$1',[prefix+'-rollback'])).rows[0].count,0);
  const lead={id:prefix+'-lead',fullName:'Synthetic lead',email:'fixture@example.test',message:'fixture',status:'new',type:'inquiry',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
  await leads.create(lead,{action:'LEAD_SUBMISSION',actor:'fixture',actorRole:'public_lead',details:'Synthetic fixture'});
  assert.equal((await pg.query('SELECT count(*)::int AS count FROM notification_outbox WHERE event_key=$1',['lead.submitted:'+lead.id])).rows[0].count,1);
  await withPostgresTransaction(async client=>{
   await enqueueInternalNotification(client,prefix+'-dedup',payload);
   await enqueueInternalNotification(client,prefix+'-dedup',payload);
   await enqueueInternalNotification(client,prefix+'-finance',{...payload,type:'finance'});
   await enqueueInternalNotification(client,prefix+'-applicant',{...payload,type:'recruitment'});
  });
  await Promise.all([drainInternalNotifications(),drainInternalNotifications()]);
  assert.equal((await pg.query('SELECT count(*)::int AS count FROM notification_outbox WHERE (event_key LIKE $1 OR event_key=$2) AND delivered_at IS NOT NULL',[prefix+'%','lead.submitted:'+lead.id])).rows[0].count,4);
  assert.equal((await pg.query('SELECT count(*)::int AS count FROM notifications WHERE id IN (SELECT notification_id FROM notification_outbox WHERE event_key LIKE $1)',[prefix+'%'])).rows[0].count,3);
  await drainInternalNotifications();
  const first=await notifications.listForUser(user,['finance','recruitment'],1);
  assert.equal(first.notifications.length,1);assert.ok(first.nextCursor);assert.ok(first.total>=2);
  const second=await notifications.listForUser(user,['finance','recruitment'],1,first.nextCursor!);
  assert.notEqual(first.notifications[0].id,second.notifications[0].id);
  for(const n of [...first.notifications,...second.notifications])assert.ok(!['finance','recruitment'].includes(n.type));
 }finally{
  await pg.query('DELETE FROM notifications WHERE id IN (SELECT notification_id FROM notification_outbox WHERE event_key LIKE $1 OR event_key=$2)',[prefix+'%','lead.submitted:'+prefix+'-lead']);
  await pg.query('DELETE FROM notification_outbox WHERE event_key LIKE $1 OR event_key=$2',[prefix+'%','lead.submitted:'+prefix+'-lead']);
  await pg.query('DELETE FROM leads WHERE id=$1',[prefix+'-lead']);await closePostgresPool();
 }
});
