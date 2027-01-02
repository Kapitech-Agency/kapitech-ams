import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 9B vendor bill review, configurable installments, distinct direct costs and exact settlements',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');const {postgresExpenseRepository:expenses}=await import('../server/postgres-expense-repository.ts');const {buildFinanceSourceJournalDrafts}=await import('../src/lib/financeWorkbook.ts');
 const db=getPostgresPool(),prefix='s9b-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',vendor=prefix+'-vendor',day='2020-01-01';
 const actor=(id:string)=>({id,name:id,username:id,role:'Master'});
 const bill={billNo:prefix+'-bill',vendorId:vendor,vendorName:'Fixture vendor',billDate:day,dueDate:'2020-01-31',currency:'USD',total:'101.01',expenseAccountCode:'5100',evidenceReference:prefix+'-evidence',paymentSchedule:[40,60,0]};
 const pay=(id:string,amount:string)=>({billId:id,amount,paidDate:day,method:'bank_transfer',reference:prefix+'-bank1',installmentNumber:'Unassigned'});
 try{
  for(const user of [maker,reviewer])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  await db.query("INSERT INTO vendors(id,name,category,status,monthly_spend,metadata,created_at) VALUES($1,'Fixture vendor','Testing','active',0,'{}',NOW())",[vendor]);
  await assert.rejects(repo.create('vendor-bill',{...bill,paymentSchedule:[50,20,10]},actor(maker)),/total 100/);
  await assert.rejects(repo.create('vendor-bill',{...bill,total:'101.011'},actor(maker)),/two decimal/);
  const pending=await repo.create('vendor-bill',bill,actor(maker));assert.equal(pending.status,'pending_review');assert.deepEqual(pending.payload.paymentSchedule,[40,60,0]);
  await assert.rejects(repo.create('vendor-bill',{...bill,billNo:String(bill.billNo).toUpperCase()},actor(maker)),/already recorded/);
  await assert.rejects(repo.create('vendor-bill-payment',pay(pending.id,'10'),actor(maker)),/independently approved/);
  await assert.rejects(repo.approve('vendor-bill',pending.id,actor(maker),undefined,'',1),/creator cannot/);
  await assert.rejects(db.query("UPDATE finance_workbook_records SET status='open' WHERE id=$1",[pending.id]),/finance_vendor_bill_independent_review/);
  await assert.rejects(repo.approve('vendor-bill',pending.id,actor(reviewer),undefined,'',2),/changed/);
  await assert.rejects(expenses.create({id:prefix+'-expense',recordedByUserId:maker,vendorId:vendor,amount:101.01,currency:'USD',date:day,evidenceReference:bill.billNo}),/USE_VENDOR_BILL_PAYMENT_REGISTER/);
  const approved=await repo.approve('vendor-bill',pending.id,actor(reviewer),undefined,'',1);assert.equal(approved.status,'open');assert.equal(approved.payload.approvedByUserId,reviewer);
  await assert.rejects(repo.update('vendor-bill',approved.id,{...bill,total:120},2,actor(maker)),/cannot be edited/);
  const p1=await repo.create('vendor-bill-payment',{...pay(approved.id,'40.40'),installmentNumber:'1'},actor(maker));assert.equal(p1.payload.currency,'USD');
  assert.equal((await repo.create('vendor-bill-payment',{...pay(approved.id,'40.40'),installmentNumber:'1'},actor(maker))).id,p1.id);
  await assert.rejects(repo.create('vendor-bill-payment',{...pay(approved.id,'40.41'),installmentNumber:'1'},actor(maker)),/reference already/);
  await assert.rejects(repo.create('vendor-bill-payment',{...pay(approved.id,'0.01'),reference:prefix+'-bank2',installmentNumber:'1'},actor(maker)),/outstanding amount/);
  await assert.rejects(repo.create('vendor-bill-payment',{...pay(approved.id,'60.62'),reference:prefix+'-bank3'},actor(maker)),/exceed/);
  const p2=await repo.create('vendor-bill-payment',{...pay(approved.id,'60.61'),reference:prefix+'-bank4'},actor(maker));assert.equal(p2.status,'posted');
  const listed=(await repo.list('vendor-bill')).find(b=>b.id===approved.id)!;assert.equal(listed.payload.outstanding,0);assert.equal(listed.payload.paymentStatus,'Paid');assert.equal(listed.payload.paidAmount,101.01);
  await assert.rejects(repo.archive('vendor-bill-payment',p1.id,1,actor(maker)),/controlled adjustment/);
  await assert.rejects(repo.archive('vendor-bill',approved.id,2,actor(maker)),/controlled adjustment/);
  const single=await repo.create('vendor-bill',{...bill,billNo:prefix+'-single',currency:'IDR',paymentSchedule:undefined},actor(maker));assert.deepEqual(single.payload.paymentSchedule,[100,0,0]);
  const plan=buildFinanceSourceJournalDrafts([],[],[],[{...single,payload:single.payload}],[]);assert.equal(plan.drafts.filter(d=>d.sourceType==='vendor-bill-issued').length,0);
 }finally{await db.query("DELETE FROM finance_workbook_records WHERE payload->>'vendorId'=$1 OR payload->>'reference' LIKE $2",[vendor,prefix+'%']);await db.query('DELETE FROM expenses WHERE id=$1',[prefix+'-expense']);await db.query('DELETE FROM vendors WHERE id=$1',[vendor]);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();}
});
