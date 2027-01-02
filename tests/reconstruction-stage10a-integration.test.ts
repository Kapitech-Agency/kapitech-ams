import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 10A diagnostics authorize read-only local checks; external providers stay off',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s10a-'+crypto.randomUUID(),master=prefix+'-master',employee=prefix+'-employee';let server:import('node:http').Server|undefined;
 const oldFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='synthetic-not-a-real-key';
 try{
  for(const user of [master,employee])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture',$3,$4,'Fixture','active',true)",[user,user+'@example.test',user===master?'Master':'Employee',user===master?'Master':'Employee']);
  const app=express();app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server!.listening?r():server!.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  let externalCalls=0;globalThis.fetch=async(input,init)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);if(u.hostname!=='127.0.0.1'){externalCalls++;throw Error('External requests prohibited by isolated fixture');}return oldFetch(input,init);};
  const headers=async(id:string)=>({Cookie:'kapi_session='+(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
  const admin=await headers(master),ordinary=await headers(employee);
  assert.equal((await fetch(base+'/system/integration-diagnostics',{headers:ordinary})).status,403);
  const resp=await fetch(base+'/system/integration-diagnostics',{headers:admin});assert.equal(resp.status,200);assert.equal(resp.headers.get('cache-control'),'no-store');const result=await resp.json();assert.equal(result.integrations.length,13);assert.equal(result.integrations.find((r:any)=>r.key==='database').state,'verified');assert.equal(result.integrations.find((r:any)=>r.key==='migrations').state,'verified');assert.equal(result.externalRequestsPerformed,false);
  const ai=await fetch(base+'/ai/generate',{method:'POST',headers:admin,body:JSON.stringify({prompt:'Synthetic fixture'})});assert.equal(ai.status,503);
  assert.equal(externalCalls,0);assert.equal(JSON.stringify(result).includes('synthetic-not-a-real-key'),false);
 }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;if(server)await new Promise<void>(r=>server!.close(()=>r()));await db.query('DELETE FROM users WHERE id=ANY($1)',[[master,employee]]);await closePostgresPool();}
});
