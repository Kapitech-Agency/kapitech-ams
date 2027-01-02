import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
test('P3B actual password failures, recovery one-use, MFA challenge, expense correction and independent review',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!/^\/ams_integration_[a-f0-9]+_test$/.test(url.pathname)){t.skip('Requires first-party isolated integration runner');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {preparePassword,generateMfaSecret,hashMfaRecoveryCode,createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');const {drainInternalNotifications}=await import('../server/postgres-notification-outbox.ts');
 const express=(await import('express')).default;const app=express();app.use(express.json());app.use('/api',apiRouter);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>server.listening?resolve():server.once('listening',resolve).once('error',reject));
 const db=getPostgresPool(),prefix='p3b-'+crypto.randomUUID(),roles=['CEO','Head of Finance','Sales Officer'] as const,ids=roles.map((_,i)=>prefix+'-'+i),pw='Fixture-'+crypto.randomBytes(12).toString('hex'),codes=[crypto.randomBytes(8).toString('hex').toUpperCase(),crypto.randomBytes(8).toString('hex').toUpperCase()],expenseIds:string[]=[];
 try{
 const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port;
 for(let i=0;i<roles.length;i++){const role=roles[i],id=ids[i];await auth.createUser({id,name:role,username:id,email:id+'@example.test',...preparePassword(pw),role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,mfaSecret:generateMfaSecret(),mfaRecoveryCodeHashes:codes.map(hashMfaRecoveryCode),status:'active',lastLogin:'',createdAt:new Date().toISOString()});}
 process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=ids[0];
 function client(){const cookies=new Map<string,string>();return async(method:string,route:string,body?:unknown)=>{const r=await fetch(endpoint+'/api'+route,{method,headers:{Origin:'http://127.0.0.1','Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'X-CSRF-Token':decodeURIComponent(cookies.get('kapi_csrf')||'')},...(body===undefined?{}:{body:JSON.stringify(body)})});for(const line of r.headers.getSetCookie()){const pair=line.split(';')[0],i=pair.indexOf('=');cookies.set(pair.slice(0,i),pair.slice(i+1));}return {status:r.status,value:await r.json()};};}
 const a=client();const wrong=await a('POST','/auth/login',{identifier:ids[2],password:'Wrong-synthetic-pass'});assert.equal(wrong.status,401);assert.equal(wrong.value.error,'Invalid username/email or password.');
 const missing=await a('POST','/auth/login',{identifier:prefix+'-missing',password:'Wrong-synthetic-pass'});assert.equal(missing.status,401);assert.deepEqual(missing.value,wrong.value);
 assert.equal((await a('POST','/auth/login',{identifier:ids[2],password:pw})).value.requiresMfa,true);assert.equal((await a('GET','/auth/me')).status,401);
 assert.equal((await a('POST','/auth/mfa/verify',{code:codes[0]})).status,200);assert.equal((await a('GET','/auth/me')).status,200);
 const b=client();assert.equal((await b('POST','/auth/login',{identifier:ids[2],password:pw})).value.requiresMfa,true);const used=await b('POST','/auth/mfa/verify',{code:codes[0]});assert.equal(used.status,401);assert.equal(used.value.error,'Invalid verification code.');assert.equal((await b('GET','/auth/me')).status,401);assert.equal((await b('POST','/auth/mfa/verify',{code:codes[1]})).status,200);assert.equal((await b('GET','/auth/me')).status,200);assert.equal((await auth.findUserById(ids[2]))!.mfaRecoveryCodeHashes.length,0);
 const audit=await db.query("SELECT action,count(*)::int n FROM audit_logs WHERE actor=$1 AND action IN ('LOGIN_FAILED','MFA_VERIFY_FAILED','LOGIN_SUCCESS') GROUP BY action",[ids[2]]);assert.equal(audit.rows.find(r=>r.action==='LOGIN_FAILED')?.n,1);assert.equal(audit.rows.find(r=>r.action==='MFA_VERIFY_FAILED')?.n,1);assert.equal(audit.rows.find(r=>r.action==='LOGIN_SUCCESS')?.n,2);
 const act=async(i:number)=>{const token=(await createSession((await auth.findUserById(ids[i]))!,'127.0.0.1','fixture')).token;return async(method:string,route:string,body?:unknown)=>{const r=await fetch(endpoint+'/api'+route,{method,headers:{Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,value:await r.json()};};};
 const owner=await act(0),maker=await act(1);const source=(amount:number,tag:string)=>({description:prefix+' '+tag,type:'OpEx',category:'Software & Cloud',amount,currency:'IDR',date:'2020-02-12',paymentStatus:'unpaid',evidenceReference:prefix+' '+tag,idempotencyKey:prefix+' '+tag});
 const draft=await maker('POST','/finance/expenses',source(2000000,'returned'));assert.equal(draft.status,200);const e=draft.value.expense;expenseIds.push(e.id);
 const returned=await owner('POST','/finance/approval-center/decision',{kind:'expense',id:e.id,version:e.version,action:'reject',reason:'Synthetic UAT correction needed'});assert.equal(returned.status,200);assert.equal((await owner('POST','/finance/expenses/'+e.id+'/approve',{version:e.version})).status,409);
 await drainInternalNotifications(100);const messages=(await maker('GET','/notifications')).value.notifications;const notice=messages.find((n:any)=>n.title==='Finance review returned'&&String(n.linkUrl).includes(e.id))||messages.find((n:any)=>String(n.title).toLowerCase().includes('returned'));assert.ok(notice,'maker must receive actual returned review notification');
 const other=await owner('POST','/notifications/'+notice.id+'/read',{});assert.equal(other.status,403);
 const read=await maker('POST','/notifications/'+notice.id+'/read',{});assert.equal(read.status,200);
 const old=await maker('DELETE','/finance/expenses/'+e.id,{version:e.version});assert.equal(old.status,200);assert.equal(old.value.expense.status,'voided');
 const corrected=await maker('POST','/finance/expenses',source(1900000,'corrected'));assert.equal(corrected.status,200);const c=corrected.value.expense;expenseIds.push(c.id);
 const replay=await maker('POST','/finance/expenses',source(1900000,'corrected'));assert.equal(replay.value.expense.id,c.id);
 assert.equal((await maker('POST','/finance/approval-center/decision',{kind:'expense',id:c.id,version:c.version,action:'approve',reason:'Maker cannot approve'})).status,403);
 assert.equal((await owner('POST','/finance/approval-center/decision',{kind:'expense',id:c.id,version:c.version,action:'approve',reason:'Synthetic verified correction'})).status,200);
 assert.equal((await owner('POST','/finance/approval-center/decision',{kind:'expense',id:c.id,version:c.version,action:'approve',reason:'Duplicate'})).status,409);
 const rows=(await db.query('SELECT id,status,amount FROM expenses WHERE id=ANY($1::text[]) ORDER BY id',[expenseIds])).rows;assert.equal(rows.length,2);assert.equal(rows.find(r=>r.id===e.id)?.status,'voided');assert.equal(rows.find(r=>r.id===c.id)?.status,'posted');assert.equal(Number(rows.find(r=>r.id===c.id)?.amount),1900000);
 assert.equal(Number((await db.query("SELECT count(*) n FROM finance_review_returns WHERE source_kind='expense' AND source_id=$1",[e.id])).rows[0].n),1);
 t.diagnostic(JSON.stringify({invalidLogin:401,unknownIdentifierSameMessage:true,usedMfa:401,newRecovery:200,consumedCodes:2,independentCorrection:true,returnedVoided:true,postedCorrected:1900000,duplicateDecision:409,notificationReadScope:true,productionReady:false}));
 }finally{delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM finance_review_returns WHERE source_id=ANY($1::text[])',[expenseIds]);await db.query('DELETE FROM notification_delivery_attempts WHERE event_key IN (SELECT event_key FROM notification_outbox WHERE payload->>\'recipientUserId\'=ANY($1::text[]))',[ids]);await db.query("DELETE FROM notification_outbox WHERE payload->>'recipientUserId'=ANY($1::text[])",[ids]);await db.query('DELETE FROM notifications WHERE recipient_user_id=ANY($1::text[])',[ids]);await db.query('DELETE FROM expenses WHERE id=ANY($1::text[])',[expenseIds]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();}
});
