import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 9C independent opening review and exact reconciliation stale detection',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');
 const db=getPostgresPool(),prefix='s9c-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',day='2010-01-01';
 const actor=(id:string)=>({id,name:id,username:id,role:'Master'});
 const opening={accountCode:'1000',openingDate:day,openingBalance:100.01,evidenceReference:prefix+'-opening'};
 const ids:string[]=[];
 try{
  for(const user of [maker,reviewer])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  await assert.rejects(repo.create('cash-bank-opening',{...opening,evidenceReference:''},actor(maker)),/evidence/);
  const pending=await repo.create('cash-bank-opening',opening,actor(maker));ids.push(pending.id);assert.equal(pending.status,'pending_review');
  const journal={date:day,reference:prefix+'-j1',description:'Synthetic opening journal',sourceType:'cash-bank-opening',sourceId:pending.id,status:'draft',lines:[{accountCode:'1000',debit:100.01,credit:0},{accountCode:'3200',debit:0,credit:100.01}]};
  await assert.rejects(repo.create('journal-entry',journal,actor(maker)),/independently approved/);
  await assert.rejects(repo.approve('cash-bank-opening',pending.id,actor(maker),undefined,'',1),/creator cannot/);
  await assert.rejects(db.query("UPDATE finance_workbook_records SET status='active' WHERE id=$1",[pending.id]),/finance_cash_evidence_review/);
  const approved=await repo.approve('cash-bank-opening',pending.id,actor(reviewer),undefined,'',1);assert.equal(approved.status,'active');
  const draft=await repo.create('journal-entry',journal,actor(maker));ids.push(draft.id);await repo.approve('journal-entry',draft.id,actor(reviewer));
  const recon=await repo.create('cash-reconciliation',{reconciliationMonth:'2010-01',accountCode:'1000',statementDate:'2010-01-31',statementBalance:100,statementReference:prefix+'-statement'},actor(maker));ids.push(recon.id);
  await assert.rejects(repo.approve('cash-reconciliation',recon.id,actor(reviewer),undefined,'',1),/one-cent/);
  const corrected=await repo.update('cash-reconciliation',recon.id,{...recon.payload,statementBalance:100.01},1,actor(maker));
  const verified=await repo.approve('cash-reconciliation',corrected.id,actor(reviewer),undefined,'',2);assert.equal(verified.status,'verified');
  assert.equal((await repo.list('cash-reconciliation')).find(r=>r.id===recon.id)?.payload.verificationState,'verified');
  const later=await repo.create('journal-entry',{date:'2010-01-02',reference:prefix+'-j2',description:'Synthetic correction',status:'draft',lines:[{accountCode:'1000',debit:0.01,credit:0},{accountCode:'3200',debit:0,credit:0.01}]},actor(maker));ids.push(later.id);await repo.approve('journal-entry',later.id,actor(reviewer));
  const stale=(await repo.list('cash-reconciliation')).find(r=>r.id===recon.id);assert.equal(stale?.status,'stale');assert.equal(stale?.payload.verificationState,'stale');
  await assert.rejects(repo.approve('cash-reconciliation',verified.id,actor(reviewer),undefined,'',3),/one-cent/);
 }finally{await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1)',[ids]);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();}
});
test('Stage 9C recorded transfers and petty vouchers are duplicate-safe, funded and linked exactly once',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');const {postgresExpenseRepository:expenses}=await import('../server/postgres-expense-repository.ts');
 const db=getPostgresPool(),prefix='s9c2-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',day='2010-02-01';
 const actor=(id:string)=>({id,name:id,username:id,role:'Master'}),ids:string[]=[];
 try{
  for(const user of [maker,reviewer])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  const opening=await repo.create('cash-bank-opening',{accountCode:'1100',openingDate:day,openingBalance:100,evidenceReference:prefix+'-opening'},actor(maker));ids.push(opening.id);await repo.approve('cash-bank-opening',opening.id,actor(reviewer),undefined,'',1);
  const journal=await repo.create('journal-entry',{date:day,reference:prefix+'-j1',description:'Synthetic petty opening',sourceType:'cash-bank-opening',sourceId:opening.id,status:'draft',lines:[{accountCode:'1100',debit:100,credit:0},{accountCode:'3200',debit:0,credit:100}]},actor(maker));ids.push(journal.id);await repo.approve('journal-entry',journal.id,actor(reviewer));
  const move={date:day,reference:prefix+'-movement',description:'Synthetic bank adjustment',transactionKind:'manual',accountCode:'1000',counterpartAccountCode:'5600',direction:'out',amount:'10.01'};
  await assert.rejects(repo.create('cash-bank-transaction',{...move,reference:''},actor(maker)),/reference/);
  const recorded=await repo.create('cash-bank-transaction',move,actor(maker));ids.push(recorded.id);
  assert.equal((await repo.create('cash-bank-transaction',move,actor(maker))).id,recorded.id);
  await assert.rejects(repo.create('cash-bank-transaction',{...move,amount:'10.02'},actor(maker)),/reference already/);
  await assert.rejects(repo.archive('cash-bank-transaction',recorded.id,1,actor(maker)),/controlled adjustment/);
  const expense=await expenses.create({id:prefix+'-expense',recordedByUserId:maker,amount:10.01,currency:'IDR',date:day,description:'Synthetic expense'});await expenses.approve(expense.id,reviewer,1,'fixture evidence');
  await assert.rejects(expenses.recordPayment(expense.id,{id:prefix+'-payment',amount:10.01,date:day,method:'bank_transfer',paymentAccountCode:'1000',reference:move.reference,expectedVersion:2}),/BANK_REFERENCE_ALREADY_RECORDED/);
  const v={date:day,voucherNo:prefix+'-v1',description:'Synthetic voucher',custodian:maker,direction:'out',amount:'60.00',evidenceReference:prefix+'-receipt1',counterpartAccountCode:'5600'};
  const voucher=await repo.create('petty-cash-voucher',v,actor(maker));ids.push(voucher.id);await assert.rejects(repo.postPettyCashVoucher(voucher.id,actor(reviewer)),/approved/);
  await repo.approve('petty-cash-voucher',voucher.id,actor(reviewer));
  const posted=await repo.postPettyCashVoucher(voucher.id,actor(reviewer));assert.equal(posted.status,'posted');assert.ok(posted.payload.movementId);ids.push(String(posted.payload.movementId));
  await assert.rejects(repo.postPettyCashVoucher(voucher.id,actor(reviewer)),/approved/);
  const linked=(await repo.list('cash-bank-transaction')).filter(r=>r.payload.voucherId===voucher.id);assert.equal(linked.length,1);assert.equal(linked[0].payload.amount,60);
  const v2=await repo.create('petty-cash-voucher',{...v,voucherNo:prefix+'-v2',amount:'40.01',evidenceReference:prefix+'-receipt2'},actor(maker));ids.push(v2.id);await repo.approve('petty-cash-voucher',v2.id,actor(reviewer));await assert.rejects(repo.postPettyCashVoucher(v2.id,actor(reviewer)),/Insufficient verified petty cash/);
 }finally{await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1)',[ids]);await db.query('DELETE FROM expenses WHERE id=$1',[prefix+'-expense']);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();}
});
