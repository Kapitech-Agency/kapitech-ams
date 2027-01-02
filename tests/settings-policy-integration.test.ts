import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {SETTINGS_GROUPS,visibleSettingsGroups,searchSettings} from '../src/lib/settingsCatalog.ts';
import {SETTINGS_POLICY_INDEX,settingsPolicyKind} from '../src/lib/settingsPolicyIndex.ts';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {canAccessAmsRoute} from '../src/lib/amsNavigationAccess.ts';
import {FINANCE_INVOICE_TEMPLATES,FINANCE_QUOTATION_TEMPLATES} from '../src/lib/financeDocumentTemplates.ts';

test('All 35 decision-dependent Settings worksheets have an explicit disposition, real source links and no editable policy claims',()=>{
 const preview=SETTINGS_GROUPS.flatMap(g=>g.worksheets).filter(w=>w.layout!=='existing'&&w.key!=='currency');
 assert.equal(preview.length,35);
 assert.deepEqual(Object.keys(SETTINGS_POLICY_INDEX).sort(),preview.map(w=>w.key).sort());
 for(const w of preview){
   const entry=SETTINGS_POLICY_INDEX[w.key];assert.ok(entry.decision.length>20);
   assert.ok(['effective','linked','pending'].includes(entry.kind));
   assert.ok(['Current rules','Linked workspace','Policy required'].includes(settingsPolicyKind(w.key,w.layout)));
   if(entry.kind==='linked')assert.ok(entry.links.length>0,w.key);
   for(const l of entry.links){const u=new URL(l.to,'https://ams.kapitech.local');assert.equal(u.origin,'https://ams.kapitech.local');assert.ok(canAccessAmsRoute('Admin',u.pathname,u.search),w.key+' '+l.to);}
 }
 const restricted=visibleSettingsGroups({canAccessServer:false,canManageAdminAccounts:false,canViewAuditLogs:false,mfaSetupRequired:false});assert.equal(searchSettings(restricted,'company').length,0);
 assert.equal(settingsPolicyKind('currency','form'),'Connected workspace');
 assert.equal(settingsPolicyKind('devices','existing'),'Connected workspace');
});

test('Effective Settings API checks actual authority and returns safe current policy metadata, not configuration data',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const {TASK_PRIORITY_VALUES,taskStatusNext}=await import('../server/project-execution-workflow.ts');const {TIMESHEET_PERIOD}=await import('../server/postgres-timesheet-repository.ts');const {LIVE_REMINDER_POLICY}=await import('../server/postgres-live-reminders.ts');const {INTERNAL_DELIVERY_POLICY}=await import('../server/postgres-notification-outbox.ts');
 const express=(await import('express')).default,db=getPostgresPool(),prefix='policy-'+crypto.randomUUID(),roles=['CEO','AMS Administration','CTO','Head of Finance','Chief People Officer','Creative Staff','Systems Engineer','CEO'] as const,ids=roles.map((_,i)=>prefix+'-'+i);
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api/system/settings/effective/';
 const headers:Record<string,string>[]=[];const prior=process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;
 try{
  for(let i=0;i<roles.length;i++){const role=roles[i];await auth.createUser({id:ids[i],name:role,username:ids[i],email:ids[i]+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:i!==7,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(ids[i]))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
  const call=(i:number,key:string,method='GET')=>fetch(base+key,{method,headers:headers[i],...(method!=='GET'?{body:'{}'}:{})});
  const verify=async(i:number,key:string,status:number)=>{const r=await call(i,key);const body=await r.json();assert.equal(r.status,status,JSON.stringify(body));return {body,r};};
  assert.equal((await fetch(base+'departments')).status,401);
  for(const i of [2,3,4,5,6,7])await verify(i,'approval-rules',403);
  delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;
  let approval=await verify(0,'approval-rules',200);assert.match(JSON.stringify(approval.body.policy.rows),/Not verified/);
  process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=ids[0];
  const results=new Map<string,any>();
  for(const [key,entry] of Object.entries(SETTINGS_POLICY_INDEX)){
    const {body,r}=await verify(0,key,200);assert.equal(r.headers.get('cache-control'),'no-store');
    const policy=body.policy;assert.equal(policy.key,key);assert.ok(policy.source);
    assert.equal(policy.rows.length>0,entry.kind==='effective',key);
    for(const row of policy.rows){assert.deepEqual(Object.keys(row).sort(),['label','value']);assert.equal(typeof row.value,'string');}
    assert.doesNotMatch(JSON.stringify(body),/password_hash|mfa_secret|postgresql:|@example.test|KAPITECH_FINANCE_APPROVAL_OWNER_ID/);
    assert.ok(!JSON.stringify(body).includes(prefix));
    results.set(key,policy);
  }
  assert.match(JSON.stringify(results.get('approval-rules').rows),/Verified active CEO binding/);
  assert.equal(results.get('departments').rows.length,Object.keys(ACCESS_PROFILES).length);
  assert.equal(results.get('projects').rows.length,Object.keys(taskStatusNext).length+1);
  for(const v of TASK_PRIORITY_VALUES)assert.ok(results.get('project-types').rows[0].value.toLowerCase().includes(v));
  assert.ok(JSON.stringify(results.get('team')).includes(TIMESHEET_PERIOD.timezone));
  assert.ok(JSON.stringify(results.get('escalation')).includes(String(LIVE_REMINDER_POLICY.salesAdvanceHours)+' hours'));
  assert.ok(JSON.stringify(results.get('event-notifications')).includes(String(INTERNAL_DELIVERY_POLICY.maxAttempts)+' attempts'));
  for(const key of ['payment-defaults','commercial-templates'])assert.equal(results.get(key).rows.length,FINANCE_INVOICE_TEMPLATES.length+FINANCE_QUOTATION_TEMPLATES.length);
  assert.equal((await verify(1,'departments',200)).body.policy.rows.length,Object.keys(ACCESS_PROFILES).length);
  await verify(1,'toString',404);await verify(1,'does-not-exist',404);
  assert.equal((await call(1,'approval-rules','POST')).status,404);
  process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=ids[1];approval=await verify(1,'approval-rules',200);assert.match(JSON.stringify(approval.body.policy.rows),/Not verified/);
 }finally{if(prior===undefined)delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;else process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=prior;await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();}
});
