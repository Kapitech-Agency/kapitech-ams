import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { getPostgresPool, closePostgresPool } from '../server/postgres.ts';
import { PostgresExpenseRepository, ExpenseImmutableError } from '../server/postgres-expense-repository.ts';
const configured=Boolean(process.env.KAPITECH_POSTGRES_URL);
const token=(p:string)=>p+'_'+Date.now()+'_'+crypto.randomBytes(3).toString('hex');
const today=()=>new Date().toISOString().slice(0,10);
test('PostgreSQL expense writes preserve idempotency and void lifecycle',async t=>{
  if(!configured){t.skip('KAPITECH_POSTGRES_URL is not configured');return;}
  const pool=getPostgresPool(),expenses=new PostgresExpenseRepository(),userId=token('expense_user'),expenseId=token('expense'),idempotencyKey=token('expense_idem');
  await pool.query('INSERT INTO users (id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,division,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [userId,'Expense Integration User',userId,userId+'@example.test','test-password-hash','test-salt','Integration','Finance','{}','Finance','active']);
  try{
    const expense=await expenses.create({id:expenseId,recordedByUserId:userId,recordedBy:'Expense Integration User',type:'OpEx',category:'Testing',description:'PostgreSQL expense integration',amount:125000.5,currency:'IDR',date:today(),idempotencyKey});
    assert.equal(expense.id,expenseId);assert.equal(expense.amount,125000.5);assert.equal(expense.currency,'IDR');assert.equal(expense.status,'draft');assert.equal(expense.version,1);
    await assert.rejects(()=>expenses.create({id:token('retry_expense'),recordedByUserId:userId,recordedBy:'Expense Integration User',type:'OpEx',category:'Testing',description:'Changed payload',amount:999999,currency:'IDR',date:today(),idempotencyKey}),/EXPENSE_IDEMPOTENCY_KEY_REUSE_CONFLICT/);
    const retry=await expenses.create({id:token('retry_expense'),recordedByUserId:userId,recordedBy:'Expense Integration User',type:'OpEx',category:'Testing',description:'PostgreSQL expense integration',amount:125000.5,currency:'IDR',date:today(),idempotencyKey});
    assert.equal(retry.id,expense.id);assert.equal(retry.amount,expense.amount);
    const voided=await expenses.void(expense.id,expense.version);assert.equal(voided.status,'voided');assert.equal(voided.version,2);
    await assert.rejects(()=>expenses.void(expense.id,voided.version),error=>error instanceof ExpenseImmutableError);
  }finally{await pool.query('DELETE FROM expenses WHERE id=$1',[expenseId]);await pool.query('DELETE FROM users WHERE id=$1',[userId]);await closePostgresPool();}
});
test('PostgreSQL expenses persist structured vendor contract references', async t => {
  if (!configured) { t.skip('KAPITECH_POSTGRES_URL is not configured'); return; }
  const pool = getPostgresPool();
  const expenses = new PostgresExpenseRepository();
  const userId = token('vendor_payment_user');
  const vendorId = token('vendor_payment_vendor');
  const expenseId = token('vendor_payment_expense');
  const contractId = token('vendor_contract');
  const idempotencyKey = token('vendor_payment_idem');

  await pool.query(
    'INSERT INTO users (id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,division,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [userId, 'Vendor Payment User', userId, userId + '@example.test', 'test-password-hash', 'test-salt', 'Integration', 'Operations', '{}', 'Operations', 'active']
  );
  await pool.query(
    'INSERT INTO vendors (id,name,category,status,monthly_spend,metadata,created_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,NOW())',
    [vendorId, 'Integration Vendor', 'Testing', 'active', 0, JSON.stringify({ contracts: [{ id: contractId, title: 'Integration Contract', currency: 'IDR' }] })]
  );

  try {
    const expense = await expenses.create({
      id: expenseId,
      recordedByUserId: userId,
      recordedBy: 'Vendor Payment User',
      type: 'OpEx',
      category: 'Salaries & Contractors',
      description: 'Vendor payment: Integration Vendor · Integration Contract',
      amount: 25000,
      currency: 'IDR',
      date: today(),
      idempotencyKey,
      vendorId,
      vendorContractId: contractId,
      metadata: { vendorPayment: { vendorId, contractId, contractTitle: 'Integration Contract', reference: 'TEST-REF', notes: 'Integration test' } }
    });

    assert.equal(expense.vendorId, vendorId);
    assert.equal(expense.vendorContractId, contractId);
    assert.equal(expense.vendorPayment.contractId, contractId);
    const reloaded = await expenses.findById(expenseId);
    assert.equal(reloaded.vendorId, vendorId);
    assert.equal(reloaded.vendorContractId, contractId);
    assert.equal(reloaded.vendorPayment.reference, 'TEST-REF');

    await assert.rejects(
      () => expenses.create({
        id: token('vendor_payment_retry'),
        recordedByUserId: userId,
        recordedBy: 'Vendor Payment User',
        type: 'OpEx',
        category: 'Salaries & Contractors',
        description: 'Vendor payment: another vendor contract',
        amount: 25000,
        currency: 'IDR',
        date: today(),
        idempotencyKey,
        vendorId: token('different_vendor'),
        vendorContractId: token('different_contract'),
        metadata: { vendorPayment: { vendorId: 'different', contractId: 'different' } }
      }),
      (error) => error instanceof Error && error.message === 'EXPENSE_IDEMPOTENCY_KEY_REUSE_CONFLICT'
    );
  } finally {
    await pool.query('DELETE FROM expenses WHERE id = $1', [expenseId]);
    await pool.query('DELETE FROM vendors WHERE id = $1', [vendorId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await closePostgresPool();
  }
});

test('Independent expense review protects settlement and exact native balances',async t=>{
  if(!configured){t.skip('KAPITECH_POSTGRES_URL is not configured');return;}
  const pool=getPostgresPool(),repo=new PostgresExpenseRepository(),maker=token('expense_maker'),reviewer=token('expense_reviewer'),id=token('expense_stage9b');
  for(const user of [maker,reviewer])await pool.query("INSERT INTO users (id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,division,status) VALUES ($1,$1,$1,$2,'test-hash','test-salt','Integration','Finance','{}','Finance','active')",[user,user+'@example.test']);
  try{
    const payload={id,recordedByUserId:maker,amount:'101.01',currency:'USD',date:today(),description:'Stage9B direct expense',idempotencyKey:id};
    await assert.rejects(()=>repo.create({...payload,metadata:{paymentStatus:'paid'}}),/INDEPENDENT_APPROVAL/);
    await assert.rejects(()=>repo.create({...payload,amount:'101.011'}),/PRECISION/);
    const draft=await repo.create(payload);
    assert.equal(draft.status,'draft');
    const payment={id:'p1',amount:'100.00',date:today(),method:'bank_transfer',paymentAccountCode:'1000',reference:'BANK-9B-1',expectedVersion:2};
    await assert.rejects(()=>repo.recordPayment(id,payment),/approved/);
    await assert.rejects(()=>repo.approve(id,maker,1,'receipt-1'),/independent/);
    await assert.rejects(()=>repo.approve(id,reviewer,1,''),/EVIDENCE/);
    await assert.rejects(()=>pool.query("UPDATE expenses SET status='posted' WHERE id=$1",[id]),/expenses_independent_review/);
    const approved=await repo.approve(id,reviewer,1,'receipt-1');
    assert.equal(approved.approvedByUserId,reviewer);assert.equal(approved.status,'posted');assert.equal(approved.version,2);
    const partial=await repo.recordPayment(id,payment);
    assert.equal(partial.paymentStatus,'partially_paid');
    assert.equal((await repo.recordPayment(id,payment)).__idempotentReplay,true);
    await assert.rejects(()=>repo.recordPayment(id,{...payment,id:'p2',amount:'1.01',expectedVersion:3,reference:'bank-9b-1'}),/reference already/);
    await assert.rejects(()=>repo.recordPayment(id,{...payment,id:'p2',amount:'1.02',expectedVersion:3,reference:'BANK-9B-2'}),/exceed/);
    await assert.rejects(()=>repo.void(id,3),/controlled reversal/);
    const paid=await repo.recordPayment(id,{...payment,id:'p2',amount:'1.01',expectedVersion:3,reference:'BANK-9B-2'});
    assert.equal(paid.paymentStatus,'paid');
    assert.equal(paid.currency,'USD');
    await assert.rejects(()=>repo.void(id,4),/controlled reversal/);
  }finally{
    await pool.query('DELETE FROM expenses WHERE id=$1',[id]);await pool.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();
  }
});
