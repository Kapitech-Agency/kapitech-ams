import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 10B durable in-app delivery attempts, bounded retries and uncertain review with no resend',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool,withPostgresTransaction}=await import('../server/postgres.ts');const {enqueueInternalNotification,drainInternalNotifications,notificationDeliveryHistory,reviewNotificationDelivery}=await import('../server/postgres-notification-outbox.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s10b-'+crypto.randomUUID(),user=prefix+'-user',idFor=(key:string)=>'notif_evt_'+crypto.createHash('sha256').update(key).digest('hex'),trigger='fixture_delivery_'+crypto.randomBytes(4).toString('hex');let server:import('node:http').Server|undefined;
 const payload={title:'Synthetic notice',message:'PRIVATE fixture recipient content',type:'system' as const,severity:'info',linkUrl:'/admin/dashboard',recipientUserId:user};
 try{
  await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  const stable=prefix+'-stable',retry=prefix+'-retry',uncertain=prefix+'-uncertain',max=prefix+'-max';
  await withPostgresTransaction(async c=>{
    await enqueueInternalNotification(c,stable,payload);await enqueueInternalNotification(c,stable,{...payload,recipientUserId:undefined,title:'Changed target'});
    await enqueueInternalNotification(c,retry,{...payload,title:prefix+'-transient'});
    await enqueueInternalNotification(c,max,{...payload,title:prefix+'-transient'});
    await enqueueInternalNotification(c,uncertain,payload);
  });
  await db.query("INSERT INTO notifications(id,title,message,type,severity,created_at,link_url) VALUES($1,'Conflicting fixture','Different fixture payload','system','info',NOW(),'/admin/dashboard')",[idFor(uncertain)]);
  // Isolated synthetic SQL error with confirmed rollback; no network error injection and no provider call.
  await db.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.title='${prefix}-transient' THEN RAISE EXCEPTION USING ERRCODE='55P03',MESSAGE='Synthetic transient error'; END IF;RETURN NEW;END;$$`);
  await db.query(`CREATE TRIGGER ${trigger} BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION ${trigger}()`);
  await Promise.all([drainInternalNotifications(),drainInternalNotifications()]);
  const state=async(key:string)=>(await db.query("SELECT * FROM notification_outbox WHERE event_key=$1",[key])).rows[0];
  assert.equal((await state(stable)).delivery_status,'delivered');assert.equal((await state(stable)).attempt_count,1);
  assert.equal((await state(retry)).delivery_status,'retry_scheduled');assert.equal((await state(uncertain)).delivery_status,'uncertain');
  for(let n=2;n<=5;n++){await db.query("UPDATE notification_outbox SET next_attempt_at=NOW()-interval '1 second' WHERE event_key=$1",[max]);await drainInternalNotifications();}
  assert.equal((await state(max)).delivery_status,'failed');assert.equal((await state(max)).attempt_count,5);
  await db.query(`DROP TRIGGER ${trigger} ON notifications`);await db.query(`DROP FUNCTION ${trigger}()`);
  await db.query("UPDATE notification_outbox SET next_attempt_at=NOW()-interval '1 second' WHERE event_key=$1",[retry]);await drainInternalNotifications();
  assert.equal((await state(retry)).delivery_status,'delivered');assert.equal((await state(retry)).attempt_count,2);assert.equal((await state(uncertain)).attempt_count,1);
  const history=await notificationDeliveryHistory();assert.equal(JSON.stringify(history).includes('PRIVATE fixture recipient content'),false);assert.equal(JSON.stringify(history).includes(user),false);
  await reviewNotificationDelivery(idFor(uncertain),'Synthetic reviewed outcome',{actor:user,actorRole:'Master',actorUserId:user,action:'INTERNAL_NOTIFICATION_DELIVERY_REVIEWED',details:'Synthetic review'});
  assert.equal((await state(uncertain)).delivery_status,'reviewed');assert.equal((await state(uncertain)).delivered_at,null);
  // API history exposes correlation/status only. Review is not a resend; enablement remains blocked.
  const app=express();app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server!.listening?r():server!.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';const token=(await createSession((await auth.findUserById(user))!,'127.0.0.1','fixture')).token,headers={Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'};
  const r=await fetch(base+'/notifications/delivery-history?status=failed',{headers});assert.equal(r.status,200);const h=await r.json();assert.ok(h.records.some((r:any)=>r.id===idFor(max)&&r.attempts.length===5));assert.equal(JSON.stringify(h).includes('PRIVATE fixture recipient content'),false);
  const rejected=await fetch(base+'/notifications/settings',{method:'PUT',headers,body:JSON.stringify({isTelegramActive:true})});assert.equal(rejected.status,409);
 }finally{
  if(server)await new Promise<void>(r=>server!.close(()=>r()));await db.query(`DROP TRIGGER IF EXISTS ${trigger} ON notifications`);await db.query(`DROP FUNCTION IF EXISTS ${trigger}()`);
  await db.query('DELETE FROM notifications WHERE id IN(SELECT notification_id FROM notification_outbox WHERE event_key LIKE $1)',[prefix+'%']);await db.query('DELETE FROM notification_outbox WHERE event_key LIKE $1',[prefix+'%']);await db.query('DELETE FROM users WHERE id=$1',[user]);await closePostgresPool();
 }
});
