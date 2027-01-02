import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const isolated=()=>{try{const url=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(url.hostname)&&url.pathname.endsWith('_test');}catch{return false;}};
test('Stage 8E project plan, canonical ownership, dependency graph, optimistic versions and task replay on real PostgreSQL',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresProjectRepository:projects}=await import('../server/postgres-project-repository.ts');
 const {postgresTaskRepository:tasks}=await import('../server/postgres-task-repository.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const pg=getPostgresPool(),prefix='s8e-'+crypto.randomUUID(),owner=prefix+'-owner',member=prefix+'-member',outside=prefix+'-outside',clientId=prefix+'-client',otherProject=prefix+'-other';
 const start='2030-01-01',end='2030-01-31',deadline='2030-01-15',milestone={id:prefix+'-milestone',title:'Implementation',dueDate:'2030-01-25',completed:false};
 const audit={action:'SYNTHETIC_EXECUTION',actor:owner,actorRole:'Fixture',actorUserId:owner,details:'Synthetic execution test'};
 let projectId='',server:import('node:http').Server|undefined;
 try{
  for(const id of [owner,member,outside])await pg.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true)",[id,id+'@example.test']);
  await pg.query("INSERT INTO clients(id,name,company,email,status,created_at,updated_at) VALUES($1,'Synthetic client','Synthetic company',$2,'active',NOW(),NOW())",[clientId,prefix+'@example.test']);
  const app=express();app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(server!.listening)r();else{server!.once('listening',r);server!.once('error',j);}});
  const token=(await createSession((await auth.findUserById(owner))!,'127.0.0.1','fixture')).token;
  const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  const req=(url:string,method:string,body?:any)=>fetch(base+url,{method,headers:{Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const plan={name:'Synthetic project',clientId,clientCompany:'Synthetic company',clientName:'Synthetic client',notes:'Synthetic scope',budget:1000000,startDate:start,targetEndDate:end,teamLead:owner,teamLeadUserId:owner,teamMembers:[member],status:'planning',milestones:[milestone],resourceAllocations:[{memberId:member,memberName:'Spoofed display name',allocationPercent:50,startDate:start,endDate:end}]};
  assert.equal((await req('/projects','POST',{...plan,status:'in_progress'})).status,409);
  assert.equal((await req('/projects','POST',{...plan,targetEndDate:'2029-12-01'})).status,409);
  const created=await req('/projects','POST',plan);const data=await created.json();assert.equal(created.status,200,JSON.stringify(data));projectId=data.project.id;
  assert.equal(data.project.teamLeadUserId,owner);assert.equal(data.project.resourceAllocations[0].memberName,member);
  await assert.rejects(projects.update(projectId,{milestones:[{...milestone,dueDate:'2030-02-01'}]},audit),/PROJECT_MILESTONE_INVALID/);
  await assert.rejects(projects.update(projectId,{resourceAllocations:[...plan.resourceAllocations,{...plan.resourceAllocations[0],allocationPercent:60}]},audit),/PROJECT_ALLOCATION_OVER_100/);
  await assert.rejects(projects.update(projectId,{teamLeadUserId:'missing'},audit),/PROJECT_ACTIVE_MEMBER_REQUIRED/);
  await pg.query("UPDATE users SET status='suspended' WHERE id=$1",[outside]);await assert.rejects(projects.update(projectId,{teamLeadUserId:outside},audit),/PROJECT_ACTIVE_MEMBER_REQUIRED/);
  await pg.query("UPDATE users SET status='active' WHERE id=$1",[outside]);
  const current=await projects.findById(projectId);
  const started=await req('/projects/'+projectId,'PUT',{status:'in_progress',updatedAt:current!.updatedAt});assert.equal(started.status,200,JSON.stringify(await started.clone().json()));
  assert.equal((await req('/projects/'+projectId,'PUT',{status:'on_hold',updatedAt:current!.updatedAt})).status,409);
  const form={requestId:'req_'+crypto.randomUUID(),projectId,title:'First task',assignee:member,status:'todo',priority:'medium',dueDate:deadline,milestoneId:milestone.id};
  const ares=await req('/projects/tasks','POST',form);const a=(await ares.json()).task;assert.equal(ares.status,200);assert.equal(a.assigneeUserId,member);
  const replay=await req('/projects/tasks','POST',form);assert.equal((await replay.json()).task.id,a.id);
  assert.equal((await req('/projects/tasks','POST',{...form,title:'Conflicting replay'})).status,409);
  assert.equal((await req('/projects/tasks','POST',{...form,requestId:'req_'+crypto.randomUUID(),assignee:outside})).status,409);
  const bres=await req('/projects/tasks','POST',{...form,requestId:'req_'+crypto.randomUUID(),title:'Second task',dependencyIds:[a.id]});const b=(await bres.json()).task;assert.equal(bres.status,200);
  await assert.rejects(tasks.update(a.id,{dependencyIds:[b.id]},audit),/TASK_DEPENDENCY_CYCLE/);
  await assert.rejects(tasks.update(b.id,{status:'in_progress'},audit),/TASK_DEPENDENCY_NOT_COMPLETE/);
  await assert.rejects(tasks.update(a.id,{status:'done'},audit),/TASK_STATUS_TRANSITION_INVALID/);
  await assert.rejects(tasks.delete(a.id,audit),/TASK_DEPENDENCY_IN_USE/);
  await assert.rejects(tasks.update(a.id,{dependencyIds:['unrelated-task']},audit),/TASK_DEPENDENCY_PROJECT_MISMATCH/);
  const initial=(await tasks.findById(a.id))!;const first=await tasks.update(a.id,{status:'in_progress',updatedAt:initial.updatedAt},audit);
  await assert.rejects(tasks.update(a.id,{status:'review',updatedAt:initial.updatedAt},audit),/modified since/);
  const reviewed=await tasks.update(a.id,{status:'review',updatedAt:first!.updatedAt},audit);await tasks.update(a.id,{status:'done',updatedAt:reviewed!.updatedAt},audit);
  assert.equal((await projects.findById(projectId))?.progressPercent,50);
  await tasks.update(b.id,{status:'in_progress'},audit);await tasks.update(b.id,{status:'review'},audit);await tasks.update(b.id,{status:'done'},audit);
  const complete=await projects.findById(projectId);assert.equal(complete?.progressPercent,100);assert.equal(complete?.milestones[0].completed,true);
  const adjusted=await projects.update(projectId,{progressPercent:5},audit);assert.equal(adjusted?.progressPercent,100);
  await assert.rejects(projects.update(projectId,{status:'completed'},audit),/PROJECT_CLOSURE_REVIEW_REQUIRED/);
  await assert.rejects(projects.update(projectId,{tasks:[]},audit),/PROJECT_TASKS_REQUIRE_TASK_WORKFLOW/);
 }finally{
  if(server)await new Promise<void>(r=>server!.close(()=>r()));
  if(projectId){await pg.query('DELETE FROM tasks WHERE project_id=$1',[projectId]);await pg.query('DELETE FROM projects WHERE id=$1',[projectId]);}
  await pg.query('DELETE FROM clients WHERE id=$1',[clientId]);await pg.query('DELETE FROM users WHERE id=ANY($1::text[])',[[owner,member,outside]]);await closePostgresPool();
 }
});
