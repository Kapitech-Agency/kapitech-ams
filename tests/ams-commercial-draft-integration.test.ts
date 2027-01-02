import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {normalizeCommercialDraft} from '../server/postgres-commercial-draft-repository.ts';
test('Private draft field allowlist and forced Sales owner',()=>{
 assert.equal(normalizeCommercialDraft('prospect',{fullName:' A ',ownerId:'other'},'self').ownerId,'self');
 assert.throws(()=>normalizeCommercialDraft('prospect',{password:'no'}),/COMMERCIAL_DRAFT_INVALID/);
 assert.throws(()=>normalizeCommercialDraft('client',{projectsCount:1.5}),/COMMERCIAL_DRAFT_INVALID/);
 assert.throws(()=>normalizeCommercialDraft('client',{status:'unknown'}),/COMMERCIAL_DRAFT_INVALID/);
});
test('Commercial drafts are private, resumable, version-locked, consumed atomically and deduplicated through authenticated APIs',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default,db=getPostgresPool(),prefix='cdr-fixture-'+crypto.randomUUID();
 const roles=['Sales Officer','Sales Officer','CEO','Executive Project','Creative Staff'] as const,ids=roles.map((_,i)=>prefix+i),headers:Record<string,string>[]=[];
 const app=express();app.use(express.json());app.use('/api',apiRouter);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 const id=()=> 'cdr_'+crypto.randomUUID().replace(/-/g,'');
 const p1=id(),p2=id(),c1=id(),c2=id(),clientId='cli_'+c1.slice(4),leadId='lead_'+p1.slice(4);
 async function call(i:number,route:string,method='GET',body?:unknown){const r=await fetch(base+route,{method,headers:i<0?{'Content-Type':'application/json'}:headers[i],...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json()};}
 try{
  for(let i=0;i<roles.length;i++){const role=roles[i],userId=ids[i];await auth.createUser({id:userId,name:userId,username:userId,email:userId+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(userId))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
  const prospect='/sales/prospect-drafts/',client='/clients/creation-drafts/';
  assert.equal((await call(-1,prospect.slice(0,-1))).status,401);assert.equal((await call(4,prospect.slice(0,-1))).status,403);
  assert.equal((await call(0,client.slice(0,-1))).status,403);assert.equal((await call(4,client.slice(0,-1))).status,403);
  const partial={fullName:'Synthetic prospect '+prefix,ownerId:ids[1]};
  const a=await call(0,prospect+p1,'PUT',{version:0,payload:partial});assert.equal(a.status,200,JSON.stringify(a.data));assert.equal(a.data.draft.version,1);assert.equal(a.data.draft.payload.ownerId,ids[0]);
  assert.equal((await call(0,prospect+p1,'PUT',{version:0,payload:partial})).data.draft.version,1);
  assert.equal((await call(1,prospect+p1,'PUT',{version:1,payload:partial})).status,404);
  assert.equal((await call(1,prospect.slice(0,-1))).data.drafts.length,0);
  assert.equal((await call(2,prospect.slice(0,-1))).data.drafts.length,0,'management cannot view a staff private draft');
  assert.equal((await call(0,prospect+p1+'/submit','POST',{version:1})).status,400);
  assert.equal((await db.query('SELECT id FROM leads WHERE id=$1',[leadId])).rowCount,0);
  const payload={...partial,email:prefix+'@example.test',message:'Synthetic unique requirement '+prefix};
  const b=await call(0,prospect+p1,'PUT',{version:1,payload});assert.equal(b.status,200);assert.equal(b.data.draft.version,2);
  assert.equal((await call(0,prospect+p1,'PUT',{version:1,payload:{...payload,message:'different'}})).status,409);
  const simultaneous=await Promise.all([call(0,prospect+p1+'/submit','POST',{version:2}),call(0,prospect+p1+'/submit','POST',{version:2})]);
  assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,201]);assert.ok(simultaneous.every(r=>r.data.lead.id===leadId&&r.data.lead.salesOwnerUserId===ids[0]));
  assert.equal((await call(0,prospect.slice(0,-1))).data.drafts.length,0);assert.equal((await call(1,prospect+p1+'/submit','POST',{version:2})).status,404);
  assert.equal((await call(0,prospect+p2,'PUT',{version:0,payload})).status,200);assert.equal((await call(0,prospect+p2+'/submit','POST',{version:1})).status,409);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM leads WHERE id=$1',[leadId])).rows[0].n,1);
  const c={name:'Synthetic Client '+prefix,company:'Firm '+prefix,email:prefix+'-client@example.test',status:'lead'};
  const incomplete=await call(2,client+c1,'PUT',{version:0,payload:{name:c.name}});assert.equal(incomplete.status,200);
  assert.equal((await call(2,client+c1+'/submit','POST',{version:1})).status,400);
  assert.equal((await call(3,client+c1,'PUT',{version:1,payload:c})).status,404);
  assert.equal((await call(2,client+c1,'PUT',{version:1,payload:c})).status,200);
  const created=await Promise.all([call(2,client+c1+'/submit','POST',{version:2}),call(2,client+c1+'/submit','POST',{version:2})]);assert.deepEqual(created.map(r=>r.status).sort(),[200,201]);assert.ok(created.every(r=>r.data.client.id===clientId&&r.data.client.status==='lead'));
  assert.equal((await call(2,client+c2,'PUT',{version:0,payload:c})).status,200);assert.equal((await call(2,client+c2+'/submit','POST',{version:1})).status,409);
  assert.equal((await call(2,'/clients','POST',c)).status,409,'legacy create cannot bypass the canonical identity lock');
  assert.equal((await call(2,'/clients','POST',{...c,company:'Different firm '+prefix})).status,409,'the same primary contact email cannot create a second account');
  assert.equal((await call(2,'/clients','POST',{...c,email:prefix+'-other@example.test'})).status,409,'the same normalized company requires existing account review');
  const other=await call(2,'/clients','POST',{...c,company:'Other firm '+prefix,email:prefix+'-other@example.test'});assert.equal(other.status,200);
  const otherId=other.data.client.id;try{
  assert.equal((await call(2,'/clients/'+otherId,'PUT',{email:c.email})).status,409,'duplicate contact cannot bypass creation guard through edit');
  assert.equal((await call(2,'/clients/'+otherId,'PUT',{company:c.company.toUpperCase()})).status,409,'normalized duplicate company through edit blocked');
  const unchanged=(await db.query('SELECT company,email FROM clients WHERE id=$1',[otherId])).rows[0];assert.equal(unchanged.company,'Other firm '+prefix);assert.equal(unchanged.email,prefix+'-other@example.test');
  assert.equal((await call(2,'/clients/'+otherId,'PUT',{company:'Updated other firm '+prefix,phone:'123'})).status,200);
  }finally{await db.query('DELETE FROM clients WHERE id=$1',[otherId]);}
  const state=(await db.query('SELECT state,version,payload,consumed_ref FROM commercial_creation_drafts WHERE id=$1',[c1])).rows[0];assert.deepEqual(state,{state:'consumed',version:3,payload:{},consumed_ref:clientId});
  assert.equal((await call(2,client.slice(0,-1))).data.drafts.some((d:any)=>d.id===c1),false);
  assert.equal((await call(2,client+c1,'PUT',{version:3,payload:c})).status,409);
 }finally{
  await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM commercial_creation_drafts WHERE owner_user_id=ANY($1)',[ids]);await db.query('DELETE FROM leads WHERE id=$1',[leadId]);await db.query('DELETE FROM clients WHERE id=$1',[clientId]);await db.query('DELETE FROM sessions WHERE user_id=ANY($1)',[ids]);await db.query('DELETE FROM users WHERE id=ANY($1)',[ids]);await closePostgresPool();
 }
});
