import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {overviewPriority} from '../server/postgres-personal-overview.ts';
test('Personal priorities elevate due tasks without inventing activity',()=>{
 assert.equal(overviewPriority('low','2026-12-31','2026-12-31'),'urgent');
 assert.equal(overviewPriority('medium','2027-01-02','2026-12-31'),'high');
 assert.equal(overviewPriority('low',undefined,'2026-12-31'),'low');
 assert.equal(overviewPriority('urgent','2027-01-20','2026-12-31'),'urgent');
});
test('Stage 12B personal Overview and owner-only review center retain exact scope, correction and transactional decision controls',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),p='s12b-overview-'+crypto.randomUUID(),roles=['CEO','AMS Administration','CTO','Executive Project','Head of Finance','Chief People Officer','Sales Officer','Creative Staff','IT Development Staff','Systems Engineer','Head of Finance'] as const,ids=roles.map((_,i)=>p+'-'+i),headers:Record<string,string>[]=[];
 const project=p+'-project',taskA=p+'-creative-task',taskB=p+'-it-task',leadA=p+'-lead',leadB=p+'-other-lead',dir=p+'-directive',expenseIds:string[]=[],bookIds:string[]=[],vendorId=p+'-vendor',agreementIds:string[]=[];
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 try{
 const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 for(let i=0;i<roles.length;i++){const role=roles[i],id=ids[i];await auth.createUser({id,name:role,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
 process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=ids[0];
 const call=(i:number,path:string,method='GET',body?:unknown)=>fetch(endpoint+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const check=async(i:number,path:string,method:string,body:unknown,status:number)=>{const r=await call(i,path,method,body);const v=await r.json();assert.equal(r.status,status,roles[i]+' '+path+' '+JSON.stringify(v));return v;};
 const get=(i:number,path:string,status=200)=>check(i,path,'GET',undefined,status);
 await db.query("INSERT INTO projects(id,name,status,end_date,metadata,created_at,updated_at) VALUES($1,$1,'in_progress','2005-01-01',$2,NOW(),NOW())",[project,JSON.stringify({serviceCategory:'IT Development',teamMemberUserIds:[ids[7],ids[8]]})]);
 for(const [tid,uid] of [[taskA,ids[7]],[taskB,ids[8]]])await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,$1,'todo','low',$3,'2005-01-01',NOW(),NOW())",[tid,project,uid]);
 for(const [lid,owner] of [[leadA,ids[6]],[leadB,null]])await db.query("INSERT INTO leads(id,full_name,email,message,status,sales_owner_user_id,metadata,created_at,updated_at) VALUES($1,$1,$1||'@example.test','Synthetic','new',$2,$3,NOW(),NOW())",[lid,owner,JSON.stringify({type:'inquiry'})]);
 await db.query("INSERT INTO resource_allocation_directives(id,project_id,requester_id,assignee_id,expected_project_version,allocations) SELECT $1,id,$2,$3,updated_at,'[]'::jsonb FROM projects WHERE id=$4",[dir,ids[3],ids[5],project]);
 const expense=(desc:string)=>({description:p+' '+desc,type:'OpEx',category:'Software & Cloud',amount:1234,currency:'IDR',date:'2005-02-07',paymentStatus:'unpaid',evidenceReference:p+'-'+desc,idempotencyKey:p+'-'+desc});
 for(const desc of ['return','approve','race']){const e=await check(4,'/finance/expenses','POST',expense(desc),200);expenseIds.push(e.expense.id);}
 await db.query("INSERT INTO vendors(id,name,status,created_at) VALUES($1,$1,'active',NOW())",[vendorId]);
 const agreement=(await check(4,'/vendor-agreements','POST',{vendorId,rateType:'fixed',currency:'IDR',rate:'12000',startDate:'2026-01-01',terms:'Synthetic vendor terms'},201)).agreement;agreementIds.push(agreement.id);
 await check(4,'/vendor-agreements/'+agreement.id+'/action','POST',{version:1,action:'submit',reason:'Synthetic review submission'},200);
 await check(4,'/vendor-agreements/'+agreement.id+'/action','POST',{version:2,action:'return',reason:'Unauthorized owner action'},403);
 const payload={month:'2005-03',category:p+' budget',budgetAmount:1000};
 const budget=(await check(4,'/finance/workbook/operational-budget','POST',payload,201)).record;bookIds.push(budget.id);
 for(let i=0;i<roles.length;i++){const d=await get(i,'/dashboard/personal');assert.equal(d.role,roles[i]);assert.ok(Array.isArray(d.actions));if(i!==7)assert.ok(!d.actions.some((a:any)=>a.id==='task:'+taskA));if(i!==8)assert.ok(!d.actions.some((a:any)=>a.id==='task:'+taskB));if(i!==5)assert.ok(!d.actions.some((a:any)=>a.id==='allocation:'+dir));if(i!==4)assert.ok(!d.actions.some((a:any)=>a.id==='expense:'+expenseIds[0]));if(i>0)await get(i,'/finance/approval-center',403);}
 const creative=await get(7,'/dashboard/personal');assert.equal(creative.actions.find((a:any)=>a.id==='task:'+taskA).priority,'urgent');assert.equal(creative.actions.find((a:any)=>a.id==='task:'+taskA).due,'2005-01-01');
 const taskList=await get(0,'/projects/tasks');assert.equal(taskList.tasks.find((r:any)=>r.id===taskA).assigneeName,'Creative Staff');assert.equal(taskList.tasks.find((r:any)=>r.id===taskA).assigneeUserId,ids[7]);const scopedTaskList=await get(7,'/projects/tasks');assert.ok(scopedTaskList.tasks.some((r:any)=>r.id===taskA&&r.assigneeName==='Creative Staff'));assert.ok(!scopedTaskList.tasks.some((r:any)=>r.id===taskB));
 const sales=await get(6,'/dashboard/personal');assert.ok(sales.actions.some((a:any)=>a.id==='lead:'+leadA));assert.ok(!JSON.stringify(sales).includes(leadB));
 const people=await get(5,'/dashboard/personal');assert.ok(people.actions.some((a:any)=>a.id==='allocation:'+dir));
 const cto=await get(2,'/dashboard/personal');assert.ok(cto.actions.some((a:any)=>a.id==='project:'+project));assert.equal(cto.actions.find((a:any)=>a.id==='project:'+project).due,'2005-01-01');
 const owner=await get(0,'/finance/approval-center');assert.ok(owner.items.some((r:any)=>r.id===expenseIds[0]&&r.eligible&&r.amount==='1234.00'));assert.ok(owner.items.some((r:any)=>r.id===budget.id));
 const decide=(kind:string,id:string,version:number,action:string)=>({kind,id,version,action,reason:'Synthetic review reason'});
 await check(1,'/finance/approval-center/decision','POST',decide('expense',expenseIds[0],1,'approve'),403);
 await check(0,'/finance/approval-center/decision','POST',decide('expense',expenseIds[0],2,'reject'),409);
 await check(0,'/finance/approval-center/decision','POST',decide('expense',expenseIds[0],1,'reject'),200);
 await check(0,'/finance/approval-center/decision','POST',decide('expense',expenseIds[0],1,'reject'),409);
 await check(0,'/finance/expenses/'+expenseIds[0]+'/approve','POST',{version:1},409);
 const expenseList=await get(4,'/finance/expenses');assert.equal(expenseList.expenses.find((r:any)=>r.id===expenseIds[0]).reviewReturned,true);
 const maker=await get(4,'/dashboard/personal');assert.ok(maker.actions.some((a:any)=>a.id==='returned:expense:'+expenseIds[0]&&a.detail.includes('Synthetic review reason')));
 assert.ok(!(await get(10,'/dashboard/personal')).actions.some((a:any)=>String(a.id).includes(expenseIds[0])));
 assert.equal((await db.query('SELECT status FROM expenses WHERE id=$1',[expenseIds[0]])).rows[0].status,'draft');
 await check(0,'/finance/approval-center/decision','POST',decide('expense',expenseIds[1],1,'approve'),200);
 await check(0,'/finance/approval-center/decision','POST',decide('expense',expenseIds[1],1,'approve'),409);
 const race=await Promise.all(['approve','reject'].map(action=>call(0,'/finance/approval-center/decision','POST',decide('expense',expenseIds[2],1,action))));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 await check(0,'/finance/approval-center/decision','POST',decide('operational-budget',budget.id,budget.version,'reject'),200);
 await check(0,'/finance/workbook/operational-budget/'+budget.id+'/approve','POST',{version:budget.version},409);
 const corrected=(await check(4,'/finance/workbook/operational-budget/'+budget.id,'PUT',{version:budget.version,payload:{...payload,budgetAmount:1100}},200)).record;
 assert.equal(corrected.version,budget.version+1);assert.equal(corrected.status,'pending_review');
 await check(0,'/finance/approval-center/decision','POST',decide('operational-budget',budget.id,budget.version,'approve'),409);
 const approved=await check(0,'/finance/approval-center/decision','POST',decide('operational-budget',budget.id,corrected.version,'approve'),200);assert.equal(approved.result.payload.budgetAmount,1100);
 await check(1,'/finance/approval-center/decision','POST',decide('vendor-agreement',agreement.id,2,'approve'),403);
 await check(0,'/finance/approval-center/decision','POST',decide('vendor-agreement',agreement.id,2,'approve'),200);
 assert.equal((await db.query('SELECT status FROM vendor_rate_agreements WHERE id=$1',[agreement.id])).rows[0].status,'approved');
 const after=await get(0,'/finance/approval-center');assert.ok(!after.items.some((r:any)=>expenseIds.includes(r.id)||bookIds.includes(r.id)));
 assert.equal((await db.query("SELECT count(*)::int n FROM finance_review_returns WHERE source_id=ANY($1::text[])",[[...expenseIds,...bookIds]])).rows[0].n>=2,true);
 }finally{
 delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM vendor_rate_agreements WHERE id=ANY($1::text[])',[agreementIds]);await db.query('DELETE FROM vendors WHERE id=$1',[vendorId]);await db.query('DELETE FROM finance_review_returns WHERE maker_id=ANY($1::text[])',[ids]);await db.query('DELETE FROM finance_workbook_records WHERE id=ANY($1::text[])',[bookIds]);await db.query('DELETE FROM expenses WHERE id=ANY($1::text[])',[expenseIds]);await db.query('DELETE FROM tasks WHERE id=ANY($1::text[])',[[taskA,taskB]]);await db.query('DELETE FROM resource_allocation_directives WHERE id=$1',[dir]);await db.query('DELETE FROM projects WHERE id=$1',[project]);await db.query('DELETE FROM leads WHERE id=ANY($1::text[])',[[leadA,leadB]]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();
 }
});
