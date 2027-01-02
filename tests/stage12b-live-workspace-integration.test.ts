import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {projectLiveMarkers} from '../server/postgres-live-workspace.ts';
test('Live projection filters audience/topic and notices out-of-order commits',()=>{
 const user={id:'u1',...ACCESS_PROFILES['Creative Staff'],businessRole:'Creative Staff',role:'Creative Staff',status:'active'} as any;
 const base=[{audience:'u:u1',topic:'tasks',latest:'100',count:'1'},{audience:'u:u2',topic:'tasks',latest:'200',count:'1'},{audience:'r:finance',topic:'finance',latest:'300',count:'1'}] as any;
 const before=projectLiveMarkers(user,base);assert.equal(before.keys.size,1);
 assert.equal(projectLiveMarkers(user,[...base,{audience:'u:u2',topic:'sales',latest:'400',count:'1'}] as any).cursor,before.cursor);
 assert.notEqual(projectLiveMarkers(user,[{...base[0],count:'2'},base[1],base[2]]).cursor,before.cursor);
 assert.ok(!before.topics.includes('finance'));assert.ok(!before.topics.includes('sales'));
});
test('isolated PostgreSQL live SSE scope, durable catch-up, notification and revoked session',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession,revokeSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const {drainInternalNotifications}=await import('../server/postgres-notification-outbox.ts');const {queueLiveReminders}=await import('../server/postgres-live-reminders.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),p='s12b-live-'+crypto.randomUUID(),roles=['Creative Staff','IT Development Staff','Sales Officer','CEO','Head of Finance'] as const,ids=roles.map((_,i)=>p+'-'+i),headers:Record<string,string>[]=[],tokens:string[]=[],controllers:AbortController[]=[];
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const project=p+'-project',task=p+'-task',overdueTask=p+'-overdue-task',lead=p+'-lead',follow=p+'-follow',expenseIds:string[]=[];
 try{
 const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 for(let i=0;i<roles.length;i++){const role=roles[i],id=ids[i];await auth.createUser({id,name:role,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;tokens.push(token);headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
 process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=ids[3];
 const anon=await fetch(base+'/live/workspace');assert.equal(anon.status,401);
 async function stream(i:number,cursor?:string){
  const ctrl=new AbortController();controllers.push(ctrl);const r=await fetch(base+'/live/workspace',{headers:{...headers[i],...(cursor?{'Last-Event-ID':cursor}:{})},signal:ctrl.signal});assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/text\/event-stream/);const reader=r.body!.getReader(),dec=new TextDecoder();let buffer='';const events:any[]=[];
  const receive=(async()=>{try{while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=dec.decode(chunk.value,{stream:true});let k;while((k=buffer.indexOf('\n\n'))>=0){const frame=buffer.slice(0,k);buffer=buffer.slice(k+2);const data=frame.split('\n').find(x=>x.startsWith('data: '));if(data)events.push({data:JSON.parse(data.slice(6)),cursor:frame.split('\n').find(x=>x.startsWith('id: '))?.slice(4),event:frame.split('\n').find(x=>x.startsWith('event: '))?.slice(7)});}}}catch{}})();
  return {events,ctrl,receive};
 }
 const wait=async(fn:()=>boolean,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end&&!fn())await new Promise(r=>setTimeout(r,100));assert.ok(fn(),'Timed out waiting for live event');};
 const a=await stream(0),b=await stream(1),sales=await stream(2);
 await wait(()=>a.events.length>0&&b.events.length>0&&sales.events.length>0);
 const aCursor=a.events.at(-1).cursor;const bCount=b.events.length,sCount=sales.events.length;
 await db.query("INSERT INTO projects(id,name,status,metadata,created_at,updated_at) VALUES($1,$1,'planning',$2,NOW(),NOW())",[project,JSON.stringify({teamMemberUserIds:[ids[0]],teamLeadUserId:ids[0]})]);
 await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,'Synthetic private task','todo','high',$3,((NOW() AT TIME ZONE 'Asia/Jakarta')::date+1),NOW(),NOW())",[task,project,ids[0]]);
 await wait(()=>a.events.some(e=>e.cursor!==aCursor&&e.data.topics.includes('tasks')));
 assert.equal(b.events.length,bCount);assert.equal(sales.events.length,sCount);
 assert.ok(!JSON.stringify(a.events).includes('Synthetic private task'));assert.ok(!JSON.stringify(a.events).includes(ids[0]));
 await drainInternalNotifications(100);
 await wait(()=>a.events.slice(1).some(e=>e.data.topics.includes('notifications')));
 const notifications=await (await fetch(base+'/notifications',{headers:headers[0]})).json();assert.ok(notifications.notifications.some((x:any)=>x.title==='Task assigned'&&x.linkUrl.includes('focusTask=')));assert.ok(notifications.notifications.some((x:any)=>x.title==='Project assigned'&&x.linkUrl.includes('project=')));
 const other=await (await fetch(base+'/notifications',{headers:headers[1]})).json();assert.ok(!other.notifications.some((x:any)=>x.linkUrl.includes(task)));
 await db.query("INSERT INTO leads(id,full_name,email,message,status,sales_owner_user_id,metadata,created_at,updated_at) VALUES($1,'Synthetic assigned inquiry','test@example.test','Synthetic','new',$2,$3,NOW(),NOW())",[lead,ids[2],JSON.stringify({type:'inquiry'})]);
 await db.query("INSERT INTO inbox_follow_ups(id,lead_id,assignee_user_id,scheduled_at,note,request_fingerprint) VALUES($1,$2,$3,NOW()-interval '1 minute','Synthetic',$4)",[follow,lead,ids[2],'a'.repeat(64)]);
 const expense=await fetch(base+'/finance/expenses',{method:'POST',headers:headers[4],body:JSON.stringify({description:'Synthetic owner request',type:'OpEx',category:'Software & Cloud',currency:'IDR',amount:123,date:'2026-12-31',evidenceReference:'Synthetic',idempotencyKey:p+'-exp'})});const expenseResult=await expense.json();assert.equal(expense.status,200,JSON.stringify(expenseResult));expenseIds.push(expenseResult.expense.id);
 const beforeOwner=(await db.query("SELECT count(*)::int n FROM notification_outbox WHERE payload->>'recipientUserId'=$1 AND payload->>'title'='Finance review required'",[ids[3]])).rows[0].n;assert.equal(beforeOwner,1);
 await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,'Synthetic overdue task','todo','high',$3,((NOW() AT TIME ZONE 'Asia/Jakarta')::date-1),NOW(),NOW())",[overdueTask,project,ids[0]]);
 await queueLiveReminders();await queueLiveReminders();
 const reminders=await db.query("SELECT payload->>'title' AS title,count(*)::int n FROM notification_outbox WHERE payload->>'recipientUserId'=ANY($1::text[]) GROUP BY payload->>'title'",[[ids[0],ids[2],ids[3]]]);
 assert.equal(reminders.rows.find(r=>r.title==='Finance review required')?.n,1);
 assert.equal(reminders.rows.find(r=>r.title==='Sales follow-up due')?.n,1);
 assert.equal(reminders.rows.find(r=>r.title==='Task deadline approaching')?.n,1);
 assert.equal(reminders.rows.find(r=>r.title==='Task overdue')?.n,1);
 await drainInternalNotifications(100);
 const salesFeed=await (await fetch(base+'/notifications',{headers:headers[2]})).json();assert.ok(salesFeed.notifications.some((n:any)=>n.title==='Sales follow-up due'));
 const ownerFeed=await (await fetch(base+'/notifications',{headers:headers[3]})).json();assert.ok(ownerFeed.notifications.some((n:any)=>n.title==='Finance review required'&&n.linkUrl.includes('reviewId=')));
 const makerFeed=await (await fetch(base+'/notifications',{headers:headers[4]})).json();assert.ok(!makerFeed.notifications.some((n:any)=>n.title==='Finance review required'));
 const prior=a.events.at(-1).cursor;a.ctrl.abort();await a.receive;
 await db.query("UPDATE tasks SET priority='urgent',updated_at=NOW() WHERE id=$1",[task]);
 const reconnected=await stream(0,prior);await wait(()=>reconnected.events.length>0);assert.notEqual(reconnected.events[0].cursor,prior);assert.ok(reconnected.events[0].data.topics.includes('tasks'));
 await revokeSession(tokens[0]);await db.query("UPDATE tasks SET priority='medium',updated_at=NOW() WHERE id=$1",[task]);await wait(()=>reconnected.events.some(e=>e.event==='session-ended'));
 }finally{
 for(const c of controllers)c.abort();await new Promise<void>(r=>server.close(()=>r()));
 await db.query("DELETE FROM notification_delivery_attempts WHERE event_key IN (SELECT event_key FROM notification_outbox WHERE payload->>'recipientUserId'=ANY($1::text[]))",[ids]);await db.query("DELETE FROM notification_outbox WHERE payload->>'recipientUserId'=ANY($1::text[])",[ids]);await db.query('DELETE FROM notifications WHERE recipient_user_id=ANY($1::text[])',[ids]);await db.query('DELETE FROM inbox_follow_ups WHERE id=$1',[follow]);await db.query('DELETE FROM leads WHERE id=$1',[lead]);await db.query('DELETE FROM expenses WHERE id=ANY($1::text[])',[expenseIds]);await db.query('DELETE FROM tasks WHERE id=ANY($1::text[])',[[task,overdueTask]]);await db.query('DELETE FROM projects WHERE id=$1',[project]);await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;await closePostgresPool();
 }
});
