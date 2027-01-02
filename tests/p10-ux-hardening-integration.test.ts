import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import {getNavigationGroupsForRole,canAccessAmsRoute} from '../src/lib/amsNavigationAccess';
import {getAmsModuleSubnavigation,isAmsModuleSubnavigationItemActive,getAmsWorkspaceNavigationModule} from '../src/lib/amsModuleSubnavigation';
import {hasProjectPortfolioAuthority,canRemoveProjectTask} from '../src/lib/projectAuthority';
import {recordedProjectHealth,projectHealthLabel,hasRecordedProjectRisk} from '../src/lib/projectHealth';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy';

test('AssignedStaff opens assigned tasks and keeps sprint as a separate authorized workspace',()=>{
 const item=getNavigationGroupsForRole('AssignedStaff').flatMap(g=>g.items).find(i=>i.key==='project-hub')!;
 assert.equal(item.to,'/admin/tasks?taskscope=my&workspace=project');
 assert.equal(canAccessAmsRoute('AssignedStaff','/admin/tasks','?taskscope=my&workspace=project'),true);
 assert.equal(canAccessAmsRoute('AssignedStaff','/admin/tasks','?taskscope=all'),false);
 assert.equal(getAmsWorkspaceNavigationModule('/admin/tasks','?taskscope=my','AssignedStaff'),'projects');
 const tabs=getAmsModuleSubnavigation('projects','AssignedStaff');
 assert.deepEqual(tabs.map(t=>t.label),['My Tasks','Sprint & Delivery']);
 assert.equal(tabs.filter(t=>isAmsModuleSubnavigationItemActive(t,'/admin/tasks','?taskscope=my&workspace=project','','AssignedStaff'))[0].key,'tasks');
 assert.equal(tabs.filter(t=>isAmsModuleSubnavigationItemActive(t,'/admin/projects','?projects=sprint','','AssignedStaff'))[0].key,'sprint');
});

test('Project health is not inferred from progress; only valid recorded risk states count',()=>{
 for(const v of [undefined,null,'','unverified','planning',0,'good']){assert.equal(recordedProjectHealth(v),undefined);assert.equal(projectHealthLabel(v),'Not assessed');assert.equal(hasRecordedProjectRisk(v),false);}
 assert.equal(recordedProjectHealth('Good'),'Good');assert.equal(hasRecordedProjectRisk('Good'),false);
 for(const v of ['At Risk','Delayed','Blocked'])assert.equal(hasRecordedProjectRisk(v),true);
});

test('Task removal is limited to existing portfolio authority, not contributor execution flags',()=>{
 for(const role of ['Creative Staff','IT Development Staff','Head of Finance'] as const){const u={id:role,...ACCESS_PROFILES[role]};assert.equal(hasProjectPortfolioAuthority(u),false);assert.equal(canRemoveProjectTask(u),false);}
 for(const role of ['CEO','CTO','Executive Project'] as const){const u={id:role,...ACCESS_PROFILES[role]};assert.equal(hasProjectPortfolioAuthority(u),true);assert.equal(canRemoveProjectTask(u),true);}
});

test('isolated PostgreSQL actual task delete authorization and project recorded health projection',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession,revokeSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const db=getPostgresPool(),p='p10-ux-'+crypto.randomUUID(),ceo=p+'-ceo',staff=p+'-staff',project=p+'-project',risk=p+'-risk',task=p+'-task';
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const tokens:string[]=[];
 try{
  for(const [id,role] of [[ceo,'CEO'],[staff,'Creative Staff']] as const){await auth.createUser({id,name:id,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});tokens.push((await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token);}
  const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  const headers=(i:number)=>({Cookie:'kapi_session='+tokens[i]+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
  const overview=async()=>{const r=await fetch(base+'/dashboard/overview',{headers:headers(0)});assert.equal(r.status,200);return r.json()};
  const before=await overview();
  await db.query("INSERT INTO projects(id,name,status,metadata,created_at,updated_at) VALUES($1,$1,'planning',$2::jsonb,NOW(),NOW()),($3,$3,'in_progress',$4::jsonb,NOW(),NOW())",[project,JSON.stringify({progressPercent:0,teamMemberUserIds:[staff]}),risk,JSON.stringify({health:'At Risk',progressPercent:60})]);
  await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,'Synthetic assigned task','todo','high',$3,(NOW() AT TIME ZONE 'Asia/Jakarta')::date,NOW(),NOW())",[task,project,staff]);
  const overviewNow=await overview();assert.equal(overviewNow.metrics.projectsAtRisk-before.metrics.projectsAtRisk,1);assert.ok(overviewNow.attentionItems.some((x:any)=>x.id==='att_projects_health_unassessed'));
  const own=await (await fetch(base+'/dashboard/personal',{headers:headers(1)})).json();const action=own.actions.find((a:any)=>a.id==='task:'+task);assert.equal(action.priority,'urgent');assert.equal(action.recordedPriority,'high');assert.ok(action.link.includes('focusTask='+encodeURIComponent(task)));
  const reject=await fetch(base+'/projects/tasks/'+encodeURIComponent(task),{method:'DELETE',headers:headers(1)});assert.equal(reject.status,403);assert.equal((await db.query('SELECT count(*)::int n FROM tasks WHERE id=$1',[task])).rows[0].n,1);
  const valid=await fetch(base+'/projects/tasks/'+encodeURIComponent(task),{method:'DELETE',headers:headers(0)});assert.equal(valid.status,200,await valid.text());assert.equal((await db.query('SELECT count(*)::int n FROM tasks WHERE id=$1',[task])).rows[0].n,0);
 }finally{
  for(const token of tokens)await revokeSession(token);
  await db.query('DELETE FROM tasks WHERE id=$1',[task]);await db.query('DELETE FROM projects WHERE id=ANY($1::text[])',[[project,risk]]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[[ceo,staff]]);
  await new Promise<void>(r=>server.close(()=>r()));await closePostgresPool();
 }
});
