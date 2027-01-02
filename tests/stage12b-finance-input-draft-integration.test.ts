import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
test('Finance unfinished inputs are private, never posted, and atomically consumed once by canonical invoice, expense and workbook workflows',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s12-fin-draft-'+crypto.randomUUID(),clientId=prefix+'-client',draftIds=[0,1,2].map(()=> 'fid_'+crypto.randomUUID().replace(/-/g,''));
 const roles=['Head of Finance','Head of Finance','CTO','CEO'] as const,users=roles.map((_,i)=>prefix+'-'+i),headers:Record<string,string>[]=[];
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 let invoiceId='',expenseId='',bookId='';
 try{
 const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 for(let i=0;i<roles.length;i++){const id=users[i],role=roles[i];await auth.createUser({id,name:id,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
 const call=(i:number,path:string,method='GET',body?:unknown)=>fetch(endpoint+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const check=async(i:number,path:string,method:string,body:unknown,status:number)=>{const r=await call(i,path,method,body);const p=await r.json();assert.equal(r.status,status,JSON.stringify(p));return p;};
 const save=(i:number,idx:number,kind:string,version:number,payload:unknown,status=200)=>check(i,'/finance/input-drafts/'+draftIds[idx],'PUT',{kind,version,payload},status);
 const day='2005-02-07';
 await db.query('INSERT INTO clients(id,name,company,email) VALUES($1,$1,$1,$2)',[clientId,prefix+'@example.test']);
 const noTax={clientName:'Synthetic client',clientCompany:prefix,clientId,invoiceNumber:'INV-'+crypto.randomUUID(),currency:'IDR',issueDate:day,dueDate:day,items:[{id:prefix+'-invalid-tax',description:'Synthetic service',quantity:1,unitPrice:1000}],discountPercent:0,status:'draft'};
 const missingTax=await check(0,'/finance/invoices','POST',noTax,400);assert.match(missingTax.error,/explicit tax percentage/);
 await check(0,'/finance/invoices','POST',{...noTax,taxPercent:''},400);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM invoices WHERE client_id=$1',[clientId])).rows[0].n,0);
 const partial=await save(0,0,'invoice',0,{clientName:'Synthetic partial'});assert.equal(partial.draft.version,1);
 await save(1,0,'invoice',1,{clientName:'Other user'},404);await save(2,0,'invoice',1,{clientName:'CTO'},403);
 assert.equal((await (await call(1,'/finance/input-drafts?kind=invoice')).json()).drafts.length,0);
 await check(2,'/finance/input-drafts?kind=invoice','GET',undefined,403);
 await check(0,'/finance/invoices','POST',{financeDraft:{id:draftIds[0],version:1}},400);
 assert.equal((await db.query("SELECT count(*)::int AS n FROM invoices WHERE client_id=$1",[clientId])).rows[0].n,0);
 await save(0,0,'invoice',1,{clientName:'Synthetic client',clientCompany:prefix,clientId,invoiceNumber:'INV-'+crypto.randomUUID(),currency:'IDR',issueDate:day,dueDate:day,items:[{id:prefix+'-item',description:'Synthetic service',quantity:1,unitPrice:1000}],taxPercent:0,discountPercent:0,status:'sent'});
 await check(1,'/finance/invoices','POST',{financeDraft:{id:draftIds[0],version:2}},404);
 const invoiceRes=await Promise.all([0,1].map(()=>call(0,'/finance/invoices','POST',{financeDraft:{id:draftIds[0],version:2}})));
 const invoices=await Promise.all(invoiceRes.map(r=>r.json()));assert.ok(invoiceRes.every(r=>r.status===200),JSON.stringify(invoices));invoiceId=invoices[0].invoice.id;assert.ok(invoices.every(x=>x.invoice.id===invoiceId&&x.invoice.status==='draft'));
 assert.equal((await db.query('SELECT count(*)::int AS n FROM invoices WHERE client_id=$1',[clientId])).rows[0].n,1);
 assert.equal((await (await call(0,'/finance/input-drafts?kind=invoice')).json()).drafts.length,0);
 await save(0,0,'invoice',2,{clientName:'Cannot edit consumed'},409);
 await save(0,1,'expense',0,{description:'Synthetic expense unfinished'});
 await check(0,'/finance/expenses','POST',{financeDraft:{id:draftIds[1],version:1}},400);
 await save(0,1,'expense',1,{description:prefix+' expense',type:'OpEx',category:'Software & Cloud',amount:1234,currency:'IDR',date:day,paymentStatus:'unpaid',evidenceReference:prefix+'-evidence',idempotencyKey:prefix+'-expense'});
 const exp=await check(0,'/finance/expenses','POST',{financeDraft:{id:draftIds[1],version:2}},200);expenseId=exp.expense.id;
 const expReplay=await check(0,'/finance/expenses','POST',{financeDraft:{id:draftIds[1],version:2}},200);assert.equal(expReplay.expense.id,expenseId);
 assert.equal((await db.query('SELECT status FROM expenses WHERE id=$1',[expenseId])).rows[0].status,'draft');
 await save(0,2,'workbook:operational-budget',0,{month:'2005-02',category:prefix+' budget'});
 await save(0,2,'workbook:operational-budget',1,{month:'2005-02',category:prefix+' budget',budgetAmount:1000});
 const budget=await check(0,'/finance/workbook/operational-budget','POST',{financeDraft:{id:draftIds[2],version:2}},201);bookId=budget.record.id;assert.equal(budget.record.status,'pending_review');
 const replay=await check(0,'/finance/workbook/operational-budget','POST',{financeDraft:{id:draftIds[2],version:2}},201);assert.equal(replay.record.id,bookId);
 assert.equal((await db.query("SELECT count(*)::int AS n FROM finance_workbook_records WHERE record_type='journal-entry' AND (payload->>'sourceId'=ANY($1::text[]))",[[invoiceId,expenseId,bookId]])).rows[0].n,0);
 }finally{
 await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM finance_input_drafts WHERE id=ANY($1::text[])',[draftIds]);if(bookId)await db.query('DELETE FROM finance_workbook_records WHERE id=$1',[bookId]);if(expenseId)await db.query('DELETE FROM expenses WHERE id=$1',[expenseId]);if(invoiceId)await db.query('DELETE FROM invoices WHERE id=$1',[invoiceId]);await db.query('DELETE FROM clients WHERE id=$1',[clientId]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[users]);await closePostgresPool();
 }
});
