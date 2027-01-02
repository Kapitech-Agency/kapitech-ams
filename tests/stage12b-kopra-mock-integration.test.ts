import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {mockConfig} from './helpers/kopra-fixture.ts';
import {MandiriRepository} from '../server/kopra/mandiriRepository.ts';
import {MandiriHttpClient} from '../server/kopra/MandiriHttpClient.ts';
import {MandiriService} from '../server/kopra/MandiriService.ts';
import {MandiriCallback} from '../server/kopra/MandiriCallback.ts';
import {MandiriTransportFailure,type MandiriRequest,type MandiriTransport} from '../server/kopra/mandiriTransport.ts';
import {formatSnapTimestamp} from '../server/kopra/mandiriCrypto.ts';
import {financeToday} from '../server/finance-minor-units.ts';
test('Kopra mock PostgreSQL: maker-checker, immutable idempotency, timeout/status, callback replay, statement matching and no ledger movement',async t=>{
 const u=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(u.hostname!=='127.0.0.1'||!u.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {postgresExpenseRepository:expenses}=await import('../server/postgres-expense-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='kopra-mock-'+crypto.randomUUID(),maker=prefix+'-maker',owner=prefix+'-owner',admin=prefix+'-admin',ids=[maker,owner,admin],expenseIds=[prefix+'-expense',prefix+'-expense2'],transactionIds:string[]=[],mappingIds:string[]=[];
 const audit=(id:string)=>({action:'KOPRA_TEST',actor:id,actorRole:'Synthetic',actorUserId:id,details:'Synthetic local mock only',severity:'info' as const});
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 try{
  for(const [i,role] of (['Head of Finance','CEO','AMS Administration'] as const).entries()){const id=ids[i];await auth.createUser({id,name:role,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});}
  process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=owner;
  for(const id of expenseIds){await expenses.create({id,recordedByUserId:maker,recordedBy:'Synthetic Finance',description:id,type:'OpEx',category:'Software & Cloud',amount:50000,currency:'IDR',date:financeToday(),evidenceReference:'Synthetic evidence'},audit(maker));await expenses.approve(id,owner,1,'Synthetic expense evidence',audit(owner));}
  const ledgerBefore=(await db.query("SELECT count(*)::int n FROM finance_workbook_records WHERE record_type='journal-entry' AND payload->>'sourceId'=ANY($1::text[])",[expenseIds])).rows[0].n;
  const repo=new MandiriRepository(),sourceAcct='000000001234',beneficiary='000000005678';
  await assert.rejects(()=>repo.createMockMapping(sourceAcct,'1000',maker,audit(maker)));
  const map=await repo.createMockMapping(sourceAcct,'1000',owner,audit(owner));mappingIds.push(map.id);assert.equal(map.accountMask,'****1234');
  const ref='MOCK-'+crypto.randomBytes(8).toString('hex'), input={mappingId:map.id,beneficiaryAccount:beneficiary,beneficiaryBankCode:'008',rail:'interbank' as const,amount:'1000.00',currency:'IDR' as const,partnerReferenceNo:ref,sourceKind:'expense' as const,sourceId:expenseIds[0],sourceVersion:2};
  await assert.rejects(()=>repo.prepareMockTransfer(input,admin,audit(admin)));
  const drafts=await Promise.all([repo.prepareMockTransfer(input,maker,audit(maker)),repo.prepareMockTransfer(input,maker,audit(maker))]);assert.equal(drafts[0].id,drafts[1].id);const tx=drafts[0];transactionIds.push(tx.id);assert.equal(tx.status,'PENDING');assert.equal(tx.approvalState,'draft');assert.equal(tx.beneficiaryAccount,'****5678');
  await assert.rejects(()=>repo.prepareMockTransfer({...input,amount:'1001.00'},maker,audit(maker)),/different intent/);
  await assert.rejects(()=>repo.prepareMockTransfer({...input,partnerReferenceNo:ref+'-02'},maker,audit(maker)),/prior bank intent/);
  await assert.rejects(()=>repo.approveMockTransfer(tx.id,tx.version,maker,'not allowed',audit(maker)));
  await assert.rejects(()=>repo.approveMockTransfer(tx.id,tx.version,admin,'not allowed',audit(admin)));
  await assert.rejects(()=>repo.approveMockTransfer(tx.id,tx.version+1,owner,'stale',audit(owner)));
  const approved=await repo.approveMockTransfer(tx.id,tx.version,owner,'Synthetic explicit payment approval',audit(owner));assert.equal(approved.approvalState,'approved');
  let transferCalls=0,statusCalls=0;const requests:MandiriRequest[]=[],config=mockConfig();
  const transport:MandiriTransport={environment:'mock',async send(req){requests.push(req);if(req.relativeUrl==='/mock/token')return {httpStatus:200,body:{accessToken:'mock-not-bank-token',expiresIn:900}};if(req.relativeUrl==='/mock/transfer'){transferCalls++;throw new MandiriTransportFailure('timeout');}
   if(req.relativeUrl==='/mock/status'){statusCalls++;return {httpStatus:200,body:{responseCode:'2007300',referenceNo:'BANK-MOCK-'+prefix,partnerReferenceNo:ref,amount:{value:'1000.00',currency:'IDR'}}};}
   if(req.relativeUrl==='/mock/balance')return {httpStatus:200,body:{responseCode:'2007300',accountNo:sourceAcct,balance:{value:'0.00',currency:'IDR'}}};
   if(req.relativeUrl==='/mock/beneficiary')return {httpStatus:200,body:{responseCode:'2007300',beneficiaryAccountNo:beneficiary,beneficiaryBankCode:'008'}};
   return {httpStatus:200,body:{responseCode:'2007300',accountNo:sourceAcct,entries:[{referenceNo:'BANK-MOCK-'+prefix,date:financeToday(),direction:'out',amount:{value:'1000.00',currency:'IDR'}},{referenceNo:'UNMATCHED-'+prefix,date:financeToday(),direction:'in',amount:{value:'500.00',currency:'IDR'}}]}};}};
  const client=new MandiriHttpClient(config,transport,r=>repo.log(r)),service=new MandiriService(repo,client);
  const race=await Promise.allSettled([service.submitApprovedMockTransfer(tx.id,approved.version,owner,audit(owner)),service.submitApprovedMockTransfer(tx.id,approved.version,owner,audit(owner))]);assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.equal(transferCalls,1);const uncertain=(race.find(r=>r.status==='fulfilled') as PromiseFulfilledResult<any>).value;assert.equal(uncertain.status,'SUSPECT');
  await assert.rejects(()=>service.submitApprovedMockTransfer(tx.id,uncertain.version,owner,audit(owner)));
  assert.equal(transferCalls,1);
  const checked=await service.checkMockTransactionStatus(tx.id,owner,audit(owner));assert.equal(checked.transaction.status,'SUCCESS');assert.equal(statusCalls,1);assert.equal(transferCalls,1);
  const balance=await service.checkMockBalance(map.id,maker);assert.equal(balance.status,'SUCCESS');assert.equal((balance as any).balance.value,'0.00');
  assert.equal((await service.checkMockBeneficiary(beneficiary,'008',maker,map.id)).status,'SUCCESS');
  const statement=await service.checkMockStatement(map.id,maker,financeToday(),financeToday());assert.deepEqual(statement.entries.map((e:any)=>e.state),['candidate','unmatched']);
  const repeated=await service.checkMockStatement(map.id,maker,financeToday(),financeToday());assert.ok(repeated.entries.every((e:any)=>e.replayed));
  const bad=await repo.storeStatementEntry({mappingId:map.id,reference:'BANK-MOCK-'+prefix,date:financeToday(),direction:'out',amount:'1001.00'},maker);assert.equal(bad.state,'conflict');
  const secret=crypto.randomBytes(32),callback=new MandiriCallback(repo,{environment:'mock',allowlist:['127.0.0.1'],scheme:{kind:'mock-hmac-sha512',secret}}),ts=formatSnapTimestamp();
  const payload={responseCode:'2007300',originalExternalId:tx.externalId,partnerReferenceNo:ref,referenceNo:'BANK-MOCK-'+prefix,amount:{value:'1000.00',currency:'IDR'}};
  const raw=Buffer.from(JSON.stringify(payload)),sig=crypto.createHmac('sha512',secret).update(Buffer.concat([Buffer.from(ts+'|'),raw])).digest('base64');
  await assert.rejects(()=>callback.receiveMock({raw,timestamp:ts,signature:sig,peerAddress:'123.1.1.1'}),/UNAUTHORIZED/);
  await assert.rejects(()=>callback.receiveMock({raw:Buffer.from(raw.toString()+' '),timestamp:ts,signature:sig,peerAddress:'127.0.0.1'}),/UNAUTHORIZED/);
  assert.equal((await callback.receiveMock({raw,timestamp:ts,signature:sig,peerAddress:'127.0.0.1'})).outcome,'same_state');
  assert.equal((await callback.receiveMock({raw,timestamp:ts,signature:sig,peerAddress:'127.0.0.1'})).replayed,true);
  const conflict=Buffer.from(JSON.stringify({...payload,responseCode:'4037314'}));const cs=crypto.createHmac('sha512',secret).update(Buffer.concat([Buffer.from(ts+'|'),conflict])).digest('base64');
  assert.equal((await callback.receiveMock({raw:conflict,timestamp:ts,signature:cs,peerAddress:'127.0.0.1'})).outcome,'conflict');
  const stored=(await db.query('SELECT * FROM mandiri_transactions WHERE id=$1',[tx.id])).rows[0];
  assert.equal(stored.status,'SUCCESS');assert.equal(stored.review_required,true);assert.ok(Buffer.isBuffer(stored.raw_callback));assert.ok(!stored.raw_callback.toString().includes(ref));
  assert.equal((await db.query("SELECT count(*)::int n FROM mandiri_callback_events WHERE transaction_id=$1",[tx.id])).rows[0].n,2);
  const logRows=(await db.query('SELECT request_headers,request_body,response_body FROM mandiri_api_logs WHERE external_id=$1 OR operation=\'token\'',[tx.externalId])).rows;const logged=JSON.stringify(logRows);
  for(const secret of [config.clientSecret,'mock-not-bank-token',sourceAcct,beneficiary])assert.ok(!logged.includes(secret));
  const second=await repo.prepareMockTransfer({...input,sourceId:expenseIds[1],partnerReferenceNo:ref+'-stale'},maker,audit(maker));transactionIds.push(second.id);
  const secondApproved=await repo.approveMockTransfer(second.id,second.version,owner,'Synthetic payment review',audit(owner));
  await db.query('UPDATE expenses SET version=version+1 WHERE id=$1',[expenseIds[1]]);
  await assert.rejects(()=>service.submitApprovedMockTransfer(second.id,secondApproved.version,owner,audit(owner)),/latest version/);
  assert.equal(transferCalls,1);
  assert.equal((await db.query("SELECT count(*)::int n FROM finance_workbook_records WHERE record_type='journal-entry' AND payload->>'sourceId'=ANY($1::text[])",[expenseIds])).rows[0].n,ledgerBefore);
  for(const id of expenseIds){const r=(await db.query("SELECT status,metadata FROM expenses WHERE id=$1",[id])).rows[0];assert.equal(r.status,'posted');assert.equal(r.metadata?.payments?.length||0,0);}
  await assert.rejects(()=>db.query("UPDATE mandiri_transactions SET environment='production' WHERE id=$1",[tx.id]));
  const tables=(await db.query("SELECT relname,relrowsecurity FROM pg_class WHERE relname IN ('mandiri_transactions','mandiri_account_mappings','mandiri_api_logs','mandiri_callback_events','mandiri_statement_entries')")).rows;assert.equal(tables.length,5);assert.ok(tables.every(r=>r.relrowsecurity));
  const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  const ownerToken=(await createSession((await auth.findUserById(owner))!,'127.0.0.1','fixture')).token;const header={Cookie:'kapi_session='+ownerToken+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'};
  const status=await fetch(endpoint+'/integrations/kopra/preparation',{headers:header});assert.equal(status.status,200);const readiness=await status.json();assert.equal(readiness.networkEnabled,false);assert.equal(readiness.state,'disabled');
  const callbackRoute=await fetch(endpoint+'/integrations/kopra/callback',{method:'POST',headers:header,body:'{}'});assert.equal(callbackRoute.status,503);
 }finally{
  delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;await new Promise<void>(r=>server.close(()=>r()));
  await db.query('DELETE FROM mandiri_callback_events WHERE transaction_id=ANY($1::text[])',[transactionIds]);await db.query('DELETE FROM mandiri_statement_entries WHERE account_mapping_id=ANY($1::text[])',[mappingIds]);await db.query('DELETE FROM mandiri_transactions WHERE id=ANY($1::text[])',[transactionIds]);await db.query('DELETE FROM mandiri_account_mappings WHERE id=ANY($1::text[])',[mappingIds]);
  await db.query('DELETE FROM expenses WHERE id=ANY($1::text[])',[expenseIds]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();
 }
});
