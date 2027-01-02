import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {ACCESS_PROFILES,type BusinessRole} from '../src/lib/amsAccessPolicy.ts';
import {compareRecordedKpi} from '../src/lib/kpiComparison.ts';

test('P3A critical UAT: all Finance mutations denied to read-only management, owner-only decisions and isolated role API scopes',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!/^\/ams_integration_[a-f0-9]+_test$/.test(url.pathname)){t.skip('Requires first-party isolated integration runner');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;const app=express();app.use(express.json());app.use('/api',apiRouter);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>server.listening?resolve():server.once('listening',resolve).once('error',reject));
 const db=getPostgresPool(),prefix='p3a-'+crypto.randomUUID(),actors=['CEO','AMS Administration','Executive Project','CTO','Head of Finance','Chief People Officer','Sales Officer','Creative Staff','IT Development Staff','Systems Engineer'] as const;
 const ids=actors.map((_,i)=>prefix+'-'+i),headers:Record<string,string>[]=[];const expenseIds:string[]=[];
 try{
  const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  for(let i=0;i<actors.length;i++){
   const role:BusinessRole=actors[i],id=ids[i];
   await auth.createUser({id,name:role,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});
   const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','synthetic')).token;
   headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
  }
  process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=ids[0];
  const call=async(i:number,method:string,path:string,body?:unknown)=>{const r=await fetch(endpoint+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,value:await r.json()};};
  const expense=(amount:number,currency:string,date:string,label:string)=>({description:prefix+' '+label,type:'OpEx',category:'Software & Cloud',amount,currency,date,paymentStatus:'unpaid',evidenceReference:prefix+' '+label,idempotencyKey:prefix+' '+label});
  const pending=await call(4,'POST','/finance/expenses',expense(2000000,'IDR','2020-02-12','pending'));assert.equal(pending.status,200,JSON.stringify(pending.value));expenseIds.push(pending.value.expense.id);
  const id=expenseIds[0];
  const snapshot=async()=>({expenses:(await db.query('SELECT id,status,version,amount,archived_at FROM expenses ORDER BY id')).rows,invoices:(await db.query('SELECT count(*)::int n FROM invoices')).rows,workbook:(await db.query('SELECT count(*)::int n FROM finance_workbook_records')).rows,payments:(await db.query('SELECT count(*)::int n FROM invoice_payments')).rows});
  const before=await snapshot();
  const routes=[...fs.readFileSync('server/routes.ts','utf8').matchAll(/apiRouter\.(post|put|patch|delete)\(\s*'(\/finance[^']+)'/g)].map(m=>({method:m[1].toUpperCase(),pattern:m[2]}));
  assert.equal(routes.length,18,'New Finance mutation routes must be explicitly reviewed in this test');
  const decision={kind:'expense',id,version:1,action:'approve',reason:'Synthetic owner review'};
  for(const actor of [1,2,3]){
   for(const path of ['/finance/invoices','/finance/expenses','/finance/metrics','/finance/workbook-snapshot','/finance/workbook/journal-entry'])assert.equal((await call(actor,'GET',path)).status,200,actors[actor]+' '+path);
   for(const route of routes){
    const path=route.pattern.replace(':id',id).replace(':period','2020-02').replace(':type','journal-entry');
    const body=route.pattern==='/finance/expenses'?expense(1000000,'IDR','2020-02-12','forbidden'):route.pattern.includes('approval-center')?decision:{version:1,reason:'Synthetic unauthorized mutation',amount:1000,currency:'IDR',action:'approve'};
    const res=await call(actor,route.method,path,body);assert.equal(res.status,403,actors[actor]+' '+route.method+' '+path+' '+JSON.stringify(res.value));
   }
  }
  assert.equal((await call(4,'POST','/finance/approval-center/decision',decision)).status,403);
  assert.equal((await call(4,'POST','/finance/expenses/'+id+'/approve',{version:1,evidenceReference:'Self review'})).status,403);
  assert.deepEqual(await snapshot(),before,'Unauthorized operations must not change canonical data');
  for(const actor of [2,3,4,5,6,7,8,9]){
   assert.equal((await call(actor,'GET','/auth/users')).status,403,actors[actor]);
   assert.equal((await call(actor,'PUT','/auth/users/'+ids[actor],{name:'Synthetic escalation',accessLevel:'Super Admin',businessRole:'CEO'})).status,403);
  }
  assert.equal((await call(9,'GET','/system/integration-diagnostics')).status,200);
  for(const path of ['/finance/invoices','/finance/expenses','/finance/workbook-snapshot','/sales/workspace','/projects','/system/security/status','/auth/users'])assert.equal((await call(9,'GET',path)).status,403,path);
  for(const actor of [5,6,7,8,9])assert.equal((await call(actor,'GET','/finance/metrics')).status,403);
  for(const row of await Promise.all(ids.map(id=>auth.findUserById(id))))assert.equal(row?.status,'active');
  // Recorded expenses returned through the live API, including draft and a separate currency.
  for(const [amount,currency,date,label,approved] of [[50000000,'IDR','2020-01-15','prior',true],[60000000,'IDR','2020-02-15','current',true],[999000000,'IDR','2020-02-17','unapproved',false],[500,'USD','2020-02-16','usd',true]] as const){
   const created=await call(4,'POST','/finance/expenses',expense(amount,currency,date,label));assert.equal(created.status,200,JSON.stringify(created.value));const e=created.value.expense;expenseIds.push(e.id);
   if(approved){const result=await call(0,'POST','/finance/expenses/'+e.id+'/approve',{version:e.version,evidenceReference:prefix+' '+label});assert.equal(result.status,200,JSON.stringify(result.value));}
  }
  const result=await call(0,'GET','/finance/expenses');assert.equal(result.status,200);
  const source=result.value.expenses.filter((e:any)=>expenseIds.includes(e.id));
  const recorded=(month:string,currency:string)=>source.filter((e:any)=>e.status==='posted'&&e.currency===currency&&e.date.startsWith(month)).reduce((n:number,e:any)=>n+e.amount,0);
  assert.equal(recorded('2020-01','IDR'),50000000);assert.equal(recorded('2020-02','IDR'),60000000);assert.equal(recorded('2020-02','USD'),500);
  const cmp=compareRecordedKpi(recorded('2020-02','IDR'),recorded('2020-01','IDR'),'January 2020',String,'higher-attention');
  assert.equal(cmp?.text,'+20.0%');assert.equal(cmp?.tone,'warning');assert.equal(compareRecordedKpi(60000000,null,'Missing',String),null);assert.equal(compareRecordedKpi(60000000,0,'Zero',String)!.text,'+60000000');
  t.diagnostic(JSON.stringify({guardedFinanceRoutes:routes.length,deniedManagementRequests:routes.length*3,ownerOnlyMakerDenials:2,readOnlySnapshotUnchanged:true,technicalDiagnosticsAndDenials:true,periodIDR:[50000000,60000000],otherCurrencyUSD:500,comparison:cmp,productionReady:false}));
 }finally{
  delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM expenses WHERE id=ANY($1::text[])',[expenseIds]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();
 }
});
