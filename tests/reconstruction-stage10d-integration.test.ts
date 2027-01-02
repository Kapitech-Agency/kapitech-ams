import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {convertReferenceAmount,referenceRateStatus,UNAVAILABLE_REFERENCE} from '../src/lib/displayExchangeRates.ts';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
const xml=(date:string,usd='1.10')=>`<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<gesmes:subject>Reference rates</gesmes:subject><gesmes:Sender><gesmes:name>European Central Bank</gesmes:name></gesmes:Sender>
<Cube><Cube time="${date}"><Cube currency="USD" rate="${usd}"/><Cube currency="IDR" rate="19000"/><Cube currency="GBP" rate="0.8"/></Cube></Cube></gesmes:Envelope>`;
test('Stage 10D strict daily format, freshness, numeric integrity and display-only calculations',async()=>{
 const {parseReviewedEcbXml,referenceDigest}=await import('../server/postgres-display-reference.ts');
 const now=new Date('2026-12-31T05:00:00Z'),s=parseReviewedEcbXml(xml('2026-12-30'),now);assert.equal(referenceRateStatus(s,now),'available');
 assert.equal(convertReferenceAmount(19000,'IDR','USD',s,now),1.1);assert.equal(convertReferenceAmount(80,'GBP','IDR',s,now),1900000);assert.equal(convertReferenceAmount(1,'EUR','IDR',UNAVAILABLE_REFERENCE,now),null);
 assert.equal(referenceDigest(s),referenceDigest({...s,rates:{GBP:.8,IDR:19000,USD:1.1,EUR:1}}));
 for(const z of [xml('2027-01-01'),xml('2026-12-01'),xml('2026-02-30'),xml('2026-12-30','0'),xml('2026-12-30').replace('currency="GBP"','currency="USD"'),xml('2026-12-30').replace('currency="IDR"','currency="AUD"'),'<!DOCTYPE evil>'+xml('2026-12-30')])assert.throws(()=>parseReviewedEcbXml(z,now),/DISPLAY_REFERENCE_INVALID/);
});
test('Stage 10D authoritative reviewed reference, role enforcement, tamper detection and no external calls',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;const {externalProviderEnabled}=await import('../server/integration-diagnostics.ts');
 const db=getPostgresPool(),prefix='s10d-'+crypto.randomUUID(),master=prefix+'-master',staff=prefix+'-staff',today=new Date().toISOString().slice(0,10),yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);let server:import('node:http').Server|undefined;
 const origFetch=globalThis.fetch;let externalCalls=0;
 try{
  assert.equal(Number((await db.query('SELECT count(*) FROM display_reference_snapshots')).rows[0].count),0,'fixture requires empty review table');
  for(const id of [master,staff])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture',$3,$4,'Fixture','active',true)",[id,id+'@example.test',id===master?'Master':'Employee',id===master?'Master':'Employee']);
  const app=express();app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server!.listening?r():server!.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  globalThis.fetch=async(input,init)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);if(u.hostname!=='127.0.0.1'){externalCalls++;throw Error('External request prohibited');}return origFetch(input,init);};
  const headers=async(id:string)=>({Cookie:'kapi_session='+(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});const admin=await headers(master),ordinary=await headers(staff);
  const get=async(h:typeof admin)=>{const r=await fetch(base+'/system/display-reference',{headers:h});return {status:r.status,data:await r.json()};};
  const put=async(h:typeof admin,raw:string,reviewed=true)=>{const r=await fetch(base+'/system/display-reference',{method:'POST',headers:h,body:JSON.stringify({xml:raw,reviewed})});return {status:r.status,data:await r.json()};};
  assert.equal((await fetch(base+'/system/display-reference')).status,401);assert.equal((await get(ordinary)).data.status,'invalid');
  assert.equal((await put(ordinary,xml(today))).status,403);assert.equal((await put(admin,xml(today),false)).status,400);assert.equal((await put(admin,xml('2000-01-01'))).status,400);
  const nativeBefore=(await db.query("SELECT count(*) FROM finance_workbook_records")).rows[0].count;
  assert.equal((await put(admin,xml(yesterday))).status,200);
  const write=await put(admin,xml(today));assert.equal(write.status,200,JSON.stringify(write));assert.equal(write.data.snapshot.date,today);
  assert.deepEqual((await get(ordinary)).data.snapshot,write.data.snapshot);
  assert.equal((await put(admin,xml(today))).status,200);assert.equal((await put(admin,xml(today,'1.20'))).status,409);assert.equal((await put(admin,xml(yesterday))).status,409);
  const evidence=(await db.query("SELECT source_sha256,snapshot_sha256 FROM display_reference_snapshots WHERE reference_date=$1",[today])).rows[0];assert.equal(evidence.source_sha256,crypto.createHash('sha256').update(xml(today)).digest('hex'));
  assert.equal((await db.query("SELECT count(*) FROM finance_workbook_records")).rows[0].count,nativeBefore);
  const notes=await fetch(base+'/system/integration-diagnostics',{headers:admin});assert.equal((await notes.json()).integrations.find((r:any)=>r.key==='exchange-rates').state,'verified');
  await db.query("UPDATE display_reference_snapshots SET rates=jsonb_set(rates,'{USD}','2.0') WHERE reference_date=$1",[today]);assert.equal((await get(ordinary)).data.status,'invalid');
  for(const provider of ['telegram','email','gemini','kopra'] as const)assert.equal(externalProviderEnabled(provider),false);
  assert.equal((await fetch(base+'/notifications/settings',{method:'PUT',headers:admin,body:JSON.stringify({isEmailActive:true})})).status,409);assert.equal(externalCalls,0);
 }finally{globalThis.fetch=origFetch;if(server)await new Promise<void>(r=>server!.close(()=>r()));await db.query('DELETE FROM display_reference_snapshots WHERE reviewed_by=$1',[master]);await db.query('DELETE FROM users WHERE id=ANY($1)',[[master,staff]]);await closePostgresPool();}
});
