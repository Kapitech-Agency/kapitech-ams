import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
test('task handover records actual time atomically or defers with scoped reminder and protected timesheet',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s12-time-'+crypto.randomUUID(),projectId=prefix+'-project',taskIds=[0,1,2].map(i=>prefix+'-task-'+i);
 const roles=['Creative Staff','IT Development Staff','Executive Project'] as const,users=roles.map((_,i)=>prefix+'-'+i),headers:Record<string,string>[]=[];
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');
 await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 try{
 const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 for(let i=0;i<roles.length;i++){const id=users[i],role=roles[i];await auth.createUser({id,name:id,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
 const call=(i:number,path:string,method='GET',body?:unknown)=>fetch(endpoint+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const check=async(i:number,path:string,method:string,body:unknown,status:number)=>{const r=await call(i,path,method,body);const p=await r.json();assert.equal(r.status,status,JSON.stringify(p));return p;};
 const date=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Jakarta'}).format(new Date());
 const monday=new Date(date+'T00:00:00Z');monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));const week=monday.toISOString().slice(0,10);
 await db.query("INSERT INTO projects(id,name,status,start_date,end_date,metadata,created_at,updated_at) VALUES($1,$1,'in_progress',$2,$2,$3,NOW(),NOW())",[projectId,date,JSON.stringify({executionPlanVersion:1,teamLeadUserId:users[2],teamMemberUserIds:[users[0],users[1]],milestones:[]})]);
 const versions:string[]=[];
 for(const id of taskIds){const row=(await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,metadata,created_at,updated_at) VALUES($1,$2,$1,'in_progress','medium',$3,$4,$5,NOW(),NOW()) RETURNING updated_at",[id,projectId,users[0],date,JSON.stringify({executionVersion:1,dependencyIds:[],subtasks:[]})])).rows[0];versions.push(new Date(row.updated_at).toISOString());}
 const th1='th_'+crypto.randomUUID().replace(/-/g,''),th2='th_'+crypto.randomUUID().replace(/-/g,''),th3='th_'+crypto.randomUUID().replace(/-/g,'');
 const record={requestId:th1,action:'record',date,durationMinutes:120,billable:true,note:'Synthetic work'};
 await check(0,'/projects/tasks/'+taskIds[0],'PUT',{status:'review',updatedAt:versions[0]},409);
 await check(1,'/projects/tasks/'+taskIds[0],'PUT',{status:'review',updatedAt:versions[0],inlineTime:record},404);
 await check(0,'/projects/tasks/'+taskIds[0],'PUT',{status:'review',updatedAt:versions[0],inlineTime:record},200);
 await check(0,'/projects/tasks/'+taskIds[0],'PUT',{status:'review',updatedAt:versions[0],inlineTime:record},200);
 await check(0,'/projects/tasks/'+taskIds[0],'PUT',{status:'review',updatedAt:versions[0],inlineTime:{...record,durationMinutes:121}},409);
 const logs=await db.query('SELECT hours,user_id FROM time_logs WHERE task_id=$1',[taskIds[0]]);assert.equal(logs.rows.length,1);assert.equal(Number(logs.rows[0].hours),2);assert.equal(logs.rows[0].user_id,users[0]);
 await check(0,'/projects/tasks/'+taskIds[1],'PUT',{status:'review',updatedAt:versions[1],inlineTime:{requestId:th2,action:'defer',date,note:'Urgent delivery'}},200);
 const pending=await (await call(0,'/projects/time-handoffs/my')).json();assert.deepEqual(pending.items.map((p:any)=>p.id),[th2]);
 assert.equal((await (await call(1,'/projects/time-handoffs/my')).json()).items.length,0);
 await check(0,'/timesheets/my/submit','POST',{week,version:0},409);
 const entry={date,durationMinutes:45,billable:false,note:'Deferred actual duration',version:1};
 await check(1,'/projects/time-handoffs/'+th2,'PUT',entry,404);
 await check(0,'/projects/time-handoffs/'+th2,'PUT',entry,200);
 const replay=await check(0,'/projects/time-handoffs/'+th2,'PUT',entry,200);assert.equal(replay.replayed,true);
 assert.equal((await (await call(0,'/projects/time-handoffs/my')).json()).items.length,0);
 await check(0,'/timesheets/my/submit','POST',{week,version:0},200);
 await check(0,'/projects/tasks/'+taskIds[2],'PUT',{status:'review',updatedAt:versions[2],inlineTime:{requestId:th3,action:'record',date,durationMinutes:30,billable:true}},409);
 assert.equal((await db.query('SELECT status FROM tasks WHERE id=$1',[taskIds[2]])).rows[0].status,'in_progress');
 assert.equal((await db.query('SELECT count(*)::int AS n FROM time_logs WHERE project_id=$1',[projectId])).rows[0].n,2);
 }finally{await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM timesheets WHERE user_id=ANY($1::text[])',[users]);await db.query('DELETE FROM task_time_handoffs WHERE project_id=$1',[projectId]);await db.query('DELETE FROM time_logs WHERE project_id=$1',[projectId]);await db.query('DELETE FROM tasks WHERE project_id=$1',[projectId]);await db.query('DELETE FROM projects WHERE id=$1',[projectId]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[users]);await closePostgresPool();}
});
