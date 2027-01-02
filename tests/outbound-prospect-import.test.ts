import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {normalizeOutboundImport,outboundCompanyKey} from '../server/outbound-prospect-import.ts';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
const sourceId='synthetic-'+crypto.randomUUID();
const row=(i:number,patch:Record<string,unknown>={})=>({sourceRow:i+4,sourceNumber:i,company:'Synthetic outbound '+sourceId+' '+i,email:'',phone:'+62812345'+String(i).padStart(4,'0'),contactRaw:'Synthetic telephone',region:'Test region',industry:'Test industry',location:'Test location',whatsapp:'https://wa.me/62812345'+String(i).padStart(4,'0'),website:'Not yet',social:'',mapUrl:'https://maps.google.com/',scale:'SME',outreachStatus:'Belum Dihubungi',sourceOwner:'Sales 1',priority:'medium',source:'Outbound Maps',recommendedService:'Website',...patch});
const batch=(rows:unknown[])=>({sourceId,sourceTitle:'Synthetic source / Test',rows});
test('outbound import validation uses no invented email or person',()=>{
 const b=normalizeOutboundImport(batch([row(1),row(2,{email:'confirmed@example.test',priority:'high'})]));
 assert.equal(b.rows[0].email,'');assert.equal(b.rows[0].priority,'normal');assert.equal(b.rows[1].email,'confirmed@example.test');assert.equal(outboundCompanyKey('  My  Company '),'my company');
 assert.throws(()=>normalizeOutboundImport(batch([row(1,{email:'bad'})])),/OUTBOUND_IMPORT_INVALID/);
 assert.throws(()=>normalizeOutboundImport(batch([row(1,{outreachStatus:'Won'})])),/OUTBOUND_IMPORT_INVALID/);
 assert.throws(()=>normalizeOutboundImport(batch([row(1),row(1)])),/OUTBOUND_IMPORT_INVALID/);
 assert.throws(()=>normalizeOutboundImport(batch(Array.from({length:101},(_,i)=>row(i+1)))),/OUTBOUND_IMPORT_INVALID/);
});
test('management-only import is audited, deduplicated, preserves existing leads and scopes officers',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default,db=getPostgresPool(),users=[sourceId+'-ceo',sourceId+'-sales',sourceId+'-finance'],roles=['CEO','Sales Officer','Head of Finance'] as const;
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');
 await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const headers:Record<string,string>[]=[];
 let existingId='lead_'+crypto.randomUUID().replace(/-/g,'');
 try{
  const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  for(let i=0;i<users.length;i++){const id=users[i],role=roles[i];await auth.createUser({id,name:id,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
  async function check(i:number,p:string,method:string,body:unknown,status:number){const r=await fetch(endpoint+p,{method,headers:headers[i],...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json();assert.equal(r.status,status,JSON.stringify(j));return j}
  const existing=row(3,{email:sourceId+'-existing@example.test'});await check(0,'/sales/prospects','POST',{id:existingId,fullName:'Prior contact',company:existing.company,email:existing.email,message:'Preserve this existing record.'},201);
  const valid=batch([row(1,{ownerId:users[1]}),row(2,{email:sourceId+'-valid@example.test',priority:'high'}),existing]);
  await check(1,'/sales/prospects/import','POST',valid,403);
  await check(2,'/sales/prospects/import','POST',valid,403);
  await check(0,'/sales/prospects/import','POST',batch([row(1,{ownerId:users[2]})]),409);
  const created=await check(0,'/sales/prospects/import','POST',valid,200);
  assert.deepEqual({inserted:created.inserted,already:created.alreadyImported,existing:created.existingProspects},{inserted:2,already:0,existing:1});
  const repeated=await check(0,'/sales/prospects/import','POST',valid,200);assert.deepEqual({inserted:repeated.inserted,already:repeated.alreadyImported,existing:repeated.existingProspects},{inserted:0,already:2,existing:1});
  const status=await check(0,'/sales/prospects/import-status?sourceId='+sourceId,'GET',undefined,200);assert.deepEqual({count:status.count,withEmail:status.withEmail,assigned:status.assigned},{count:2,withEmail:1,assigned:1});
  const found=(await db.query("SELECT id,email,company,status,metadata,sales_owner_user_id FROM leads WHERE metadata->'outboundImport'->>'sourceId'=$1 ORDER BY email",[sourceId])).rows;
  assert.equal(found.length,2);assert.equal(found[0].email,'');assert.equal(found[0].status,'new');assert.equal(found[0].metadata.priority,'normal');assert.equal(found[0].sales_owner_user_id,users[1]);
  assert.equal((await db.query('SELECT message FROM leads WHERE id=$1',[existingId])).rows[0].message,'Preserve this existing record.');
  const scoped=await check(1,'/sales/workspace?view=leads&search='+encodeURIComponent(sourceId),'GET',undefined,200);assert.equal(scoped.leadFiltered,1);
  assert.equal((await db.query("SELECT count(*)::int n FROM audit_logs WHERE action='SALES_OUTBOUND_PROSPECTS_IMPORTED' AND actor_user_id=$1",[users[0]])).rows[0].n,1);
  assert.equal((await db.query('SELECT count(*)::int n FROM crm_deals WHERE company LIKE $1',[sourceId+'%'])).rows[0].n,0);
 }finally{await new Promise<void>(r=>server.close(()=>r()));await db.query("DELETE FROM leads WHERE metadata->'outboundImport'->>'sourceId'=$1 OR id=$2",[sourceId,existingId]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[users]);await closePostgresPool();}
});
