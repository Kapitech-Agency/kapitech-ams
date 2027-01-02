import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 9D budget revisions preserve the effective approved amount until independent review',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');
 const db=getPostgresPool(),prefix='s9d-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',ids:string[]=[];const actor=(id:string)=>({id,name:id,username:id,role:'Master'});
 try{
  for(const user of [maker,reviewer])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  const body={month:'2011-01',category:prefix,budgetAmount:100.01};
  const first=await repo.create('operational-budget',body,actor(maker));ids.push(first.id);assert.equal(first.status,'pending_review');assert.equal(first.payload.budgetAmount,null);assert.equal(first.payload.proposedBudgetAmount,100.01);
  await assert.rejects(repo.approve('operational-budget',first.id,actor(maker),undefined,'',1),/Independent reviewer/);
  const approved=await repo.approve('operational-budget',first.id,actor(reviewer),undefined,'',1);assert.equal(approved.payload.budgetAmount,100.01);
  const revision=await repo.update('operational-budget',first.id,{...body,budgetAmount:200.02},2,actor(maker));assert.equal(revision.status,'pending_review');assert.equal(revision.payload.budgetAmount,100.01);assert.equal(revision.payload.proposedBudgetAmount,200.02);
  await assert.rejects(repo.approve('operational-budget',first.id,actor(reviewer),undefined,'',2),/changed/);
  await assert.rejects(repo.archive('operational-budget',first.id,3,actor(maker)),/revised/);
  const final=await repo.approve('operational-budget',first.id,actor(reviewer),undefined,'',3);assert.equal(final.payload.budgetAmount,200.02);assert.equal((final.payload.reviewHistory as any[]).length,4);
 }finally{await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1)',[ids]);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer]]);await closePostgresPool();}
});
test('Stage 9D linked team fee uses canonical assigned member and actual expense settlement',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresFinanceWorkbookRepository:repo}=await import('../server/postgres-finance-workbook-repository.ts');const {postgresExpenseRepository:expenses}=await import('../server/postgres-expense-repository.ts');
 const db=getPostgresPool(),prefix='s9dfee-'+crypto.randomUUID(),maker=prefix+'-maker',reviewer=prefix+'-reviewer',member=prefix+'-member',project=prefix+'-project',day='2011-01-01',ids:string[]=[];const actor=(id:string)=>({id,name:id,username:id,role:'Master'});
 try{
  for(const user of [maker,reviewer,member])await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Fixture','active',true)",[user,user+'@example.test']);
  await db.query("INSERT INTO projects(id,name,status,metadata,created_at,updated_at) VALUES($1,'Synthetic project','planning',$2::jsonb,NOW(),NOW())",[project,JSON.stringify({teamLeadUserId:member,teamMemberUserIds:[member]})]);
  const body={projectId:project,memberUserId:member,feeAmount:100.01,paymentReference:prefix+'-milestone',dueDate:day,paymentStatus:'planned'};
  await assert.rejects(repo.create('team-fee',{...body,memberUserId:maker},actor(maker)),/assigned/);
  await assert.rejects(repo.create('team-fee',{...body,paymentStatus:'paid'},actor(maker)),/linked settled expense/);
  const fee=await repo.create('team-fee',body,actor(maker));ids.push(fee.id);assert.equal(fee.payload.memberName,member);assert.equal(fee.status,'planned');
  const expense=await expenses.create({id:prefix+'-expense',recordedByUserId:maker,projectId:project,category:'Project Team Fee',description:'Synthetic verified fee',amount:100.01,currency:'IDR',date:day,evidenceReference:body.paymentReference});
  await assert.rejects(repo.update('team-fee',fee.id,{...body,linkedExpenseId:expense.id},1,actor(maker)),/approved IDR/);
  await expenses.approve(expense.id,reviewer,1,body.paymentReference);
  const linked=await repo.update('team-fee',fee.id,{...body,linkedExpenseId:expense.id},1,actor(maker));assert.equal(linked.status,'pending');
  await assert.rejects(repo.update('team-fee',fee.id,{...body,feeAmount:20},2,actor(maker)),/controlled adjustment/);
  await expenses.recordPayment(expense.id,{id:prefix+'-p',amount:100.01,date:day,method:'bank_transfer',paymentAccountCode:'1000',reference:prefix+'-bank',expectedVersion:2});
  await db.query("INSERT INTO time_logs(id,project_id,user_id,hours,description,logged_at,created_at) VALUES($1,$2,$3,2,'Synthetic approved time','2011-01-01T04:00:00Z',NOW())",[prefix+'-time',project,member]);
  await db.query("INSERT INTO timesheets(user_id,week_start,status,reviewer_id,snapshot) VALUES($1,'2010-12-27','approved',$2,'{}')",[member,reviewer]);
  const rollup=await repo.projectCostRollup(project);assert.deepEqual(rollup.actualCostsByCurrency,{IDR:100.01});assert.equal(rollup.teamFeeActual,100.01);assert.equal(rollup.unlinkedTeamFeeCommitment,0);assert.equal(rollup.approvedTimeMinutes,120);
  const settled=(await repo.list('team-fee')).find(r=>r.id===fee.id)!;assert.equal(settled.status,'paid');assert.equal(settled.payload.paidAmount,100.01);assert.equal(settled.payload.paidDate,day);
 }finally{await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1)',[ids]);await db.query('DELETE FROM expenses WHERE id=$1',[prefix+'-expense']);await db.query('DELETE FROM timesheets WHERE user_id=$1',[member]);await db.query('DELETE FROM time_logs WHERE project_id=$1',[project]);await db.query('DELETE FROM projects WHERE id=$1',[project]);await db.query('DELETE FROM users WHERE id=ANY($1)',[[maker,reviewer,member]]);await closePostgresPool();}
});
