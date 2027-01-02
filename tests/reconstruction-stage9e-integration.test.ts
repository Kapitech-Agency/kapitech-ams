import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 9E exact source journals, independent posting and draft-only reversal',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');const {postgresExpenseRepository:expenses}=await import('../server/postgres-expense-repository.ts');
 const db=getPostgresPool(),prefix='s9e-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',day='2002-01-01',ids:string[]=[];const actor=(id:string)=>({id,name:id,username:id,role:'Master'});
 try{
  for(const user of [maker,reviewer])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  const manual={date:day,reference:prefix+'-manual',description:'Synthetic manual posting',status:'draft',lines:[{accountCode:'1000',debit:1.01,credit:0},{accountCode:'3000',debit:0,credit:1}]};
  await assert.rejects(repo.create('journal-entry',manual,actor(maker)),/balance/);
  await assert.rejects(repo.create('journal-entry',{...manual,lines:[{accountCode:'1000',debit:1.001,credit:0},{accountCode:'3000',debit:0,credit:1.001}]},actor(maker)),/decimal/);
  const cost=await expenses.create({id:prefix+'-expense',recordedByUserId:maker,description:'Synthetic software operating expense',category:'Operational expense',amount:10.01,currency:'IDR',date:day,evidenceReference:prefix+'-proof'});
  await expenses.approve(cost.id,reviewer,1,prefix+'-proof');
  const source={date:day,reference:prefix+'-cost',description:'Synthetic source',sourceType:'expense',sourceId:cost.id,status:'draft',lines:[{accountCode:'5600',debit:10.01,credit:0},{accountCode:'2000',debit:0,credit:10.01}]};
  await assert.rejects(repo.create('journal-entry',{...source,lines:[{accountCode:'5100',debit:10.01,credit:0},{accountCode:'2000',debit:0,credit:10.01}]},actor(maker)),/canonical source/);
  const draft=await repo.create('journal-entry',source,actor(maker));ids.push(draft.id);
  await assert.rejects(repo.approve('journal-entry',draft.id,actor(maker)),/creator cannot/);
  const posted=await repo.approve('journal-entry',draft.id,actor(reviewer));assert.equal(posted.status,'posted');assert.equal(posted.payload.debitTotal,10.01);
  await assert.rejects(db.query("UPDATE finance_workbook_records SET payload=payload||'{\"debitTotal\":1}'::jsonb WHERE id=$1",[posted.id]),/POSTED_JOURNAL_IMMUTABLE/);
  const reversal=await repo.createReversal(posted.id,{date:'2002-01-02',reason:'Synthetic review'},actor(maker));ids.push(reversal.id);assert.equal(reversal.status,'draft');assert.equal(reversal.payload.reversalOfJournalId,posted.id);
  await assert.rejects(repo.createReversal(posted.id,{date:'2002-01-02',reason:'Duplicate'},actor(maker)),/already exists/);
  await assert.rejects(repo.approve('journal-entry',reversal.id,actor(maker)),/creator cannot/);
  const reversed=await repo.approve('journal-entry',reversal.id,actor(reviewer));assert.equal(reversed.status,'posted');
  assert.equal((await repo.get('journal-entry',posted.id))?.payload.debitTotal,10.01);
 }finally{await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1)',[ids]);await db.query('DELETE FROM expenses WHERE id=$1',[prefix+'-expense']);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();}
});
test('Stage 9E all eleven independent closing controls, pending sources and real period lock',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');
 const db=getPostgresPool(),prefix='s9eclose-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',period='2001-01',ids:string[]=[];const actor=(id:string)=>({id,name:id,username:id,role:'Master'});
 const labels=['All revenue recorded','All expenses recorded','Cash & Bank reconciled','Receivables reviewed','Payables reviewed','Project margins reviewed','Journal balanced','P&L reviewed','Cash Flow reviewed','Balance Sheet reviewed','Management approval'];
 try{
  for(const user of [maker,reviewer])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  await assert.rejects(repo.create('monthly-closing',{period,checklistItem:labels[0],status:'Done'},actor(maker)),/independently approved/);
  for(const label of labels){const row=await repo.create('monthly-closing',{period,checklistItem:label,status:'Open'},actor(maker));ids.push(row.id);if(label!==labels.at(-1))await repo.approve('monthly-closing',row.id,actor(reviewer));}
  await assert.rejects(repo.closePeriod(period,actor(reviewer),undefined,async()=>[]),/Complete:/);
  await repo.approve('monthly-closing',ids.at(-1)!,actor(reviewer));
  const lock=await repo.closePeriod(period,actor(reviewer),undefined,async()=>[]);ids.push(lock.id);assert.equal(lock.status,'closed');
  await assert.rejects(repo.create('operational-budget',{month:period,category:'Synthetic locked budget',budgetAmount:1},actor(maker)),/closed/);
 }finally{await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1)',[ids]);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();}
});
