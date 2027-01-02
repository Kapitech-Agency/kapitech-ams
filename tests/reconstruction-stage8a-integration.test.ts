import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}
test('Stage 8A public inquiry replay, status scope and canonical client identity preserve source history',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY ||=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const pg=getPostgresPool(),prefix='s8a-'+crypto.randomUUID(),actor=prefix+'-user';
 const leadIds=Array.from({length:4},()=> 'web_'+crypto.randomUUID().replaceAll('-','') );
 const app=express();app.use(express.json());app.use('/api',apiRouter);
 const srv=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(srv.listening)r();else{srv.once('listening',r);srv.once('error',j);}});
 const base='http://127.0.0.1:'+(srv.address() as import('node:net').AddressInfo).port+'/api';
 const submit=(body:any)=>fetch(base+'/leads/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 try{
  await pg.query(`INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,mfa_enabled,division,status) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','{}',true,'Executive','active')`,[actor,actor+'@example.test']);
  const token=(await createSession((await auth.findUserById(actor))!,'127.0.0.1','fixture')).token!;
  const invoke=async(path:string,method='GET',body?:unknown)=>{const r=await fetch(base+path,{method,headers:{Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json()};};
  const request={submissionId:leadIds[0],fullName:'Synthetic contact',email:prefix+'@example.test',company:prefix+'-company',message:'Synthetic inquiry',type:'inquiry',source:'Website'};
  const concurrent=await Promise.all([submit(request),submit(request)]);assert.deepEqual(concurrent.map(r=>r.status),[200,200]);const bodies=await Promise.all(concurrent.map(r=>r.json()));assert.equal(bodies.filter(b=>b.replayed).length,1);
  assert.equal((await submit({...request,message:'Changed payload'})).status,409);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM leads WHERE id=$1',[leadIds[0]])).rows[0].n,1);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM notification_outbox WHERE event_key=$1',['lead.submitted:'+leadIds[0]])).rows[0].n,1);
  assert.equal((await invoke('/leads/'+leadIds[0],'PUT',{status:'hired'})).status,400);
  assert.equal((await invoke('/leads/'+leadIds[0],'PUT',{status:'contacted'})).status,200);
  assert.equal((await submit(request)).status,200); // replay matches original fingerprint after staff updates
  const first=await invoke('/leads/'+leadIds[0]+'/convert-to-client','POST');assert.equal(first.status,200);assert.equal(first.data.created,true);
  const clientId=first.data.client.id;
  assert.equal((await invoke('/leads/'+leadIds[0]+'/convert-to-client','POST')).data.replayed,true);
  assert.equal((await submit({...request,submissionId:leadIds[1],source:'Referral'})).status,200);
  const second=await invoke('/leads/'+leadIds[1]+'/convert-to-client','POST');assert.equal(second.status,200);assert.equal(second.data.client.id,clientId);assert.equal(second.data.client.convertedFromLeadId,leadIds[0]);assert.equal(second.data.client.leadSource,'Website');
  assert.deepEqual(second.data.client.inquirySourceHistory.map((x:any)=>x.leadId),leadIds.slice(0,2));
  assert.equal((await submit({...request,submissionId:leadIds[2],company:prefix+'-other'})).status,200);
  assert.equal((await invoke('/leads/'+leadIds[2]+'/convert-to-client','POST')).status,409);
  assert.equal((await submit({...request,submissionId:leadIds[3],email:prefix+'-other@example.test'})).status,200);
  assert.equal((await invoke('/leads/'+leadIds[3]+'/convert-to-client','POST')).status,409);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM clients WHERE company LIKE $1',[prefix+'%'])).rows[0].n,1);
 }finally{
  await new Promise<void>(r=>srv.close(()=>r()));
  await pg.query('DELETE FROM notifications WHERE id IN (SELECT notification_id FROM notification_outbox WHERE event_key=ANY($1::text[]))',[leadIds.map(id=>'lead.submitted:'+id)]);
  await pg.query('DELETE FROM notification_outbox WHERE event_key=ANY($1::text[])',[leadIds.map(id=>'lead.submitted:'+id)]);
  await pg.query('DELETE FROM leads WHERE id=ANY($1::text[])',[leadIds]);
  await pg.query('DELETE FROM clients WHERE company LIKE $1',[prefix+'%']);await pg.query('DELETE FROM users WHERE id=$1',[actor]);await closePostgresPool();
 }
});
