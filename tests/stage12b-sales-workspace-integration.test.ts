import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
test('Stage 12B canonical prospect to accepted quotation, recorded target and safe SOW handover',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s12-sales-'+crypto.randomUUID(),leadId='lead_'+crypto.randomUUID().replace(/-/g,''),quoteId='prop_'+crypto.randomUUID().replace(/-/g,'');
 const users=[prefix+'-sales',prefix+'-other',prefix+'-exec',prefix+'-master'];
 const roles=['Sales Officer','Sales Officer','Executive Project','CEO'] as const;
 process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID=users[3];
 const headers:Record<string,string>[]=[];let clientId='',dealId='',contractId='';
 const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');
 await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 try{
 const endpoint='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 for(let i=0;i<users.length;i++){
  const id=users[i],role=roles[i];await auth.createUser({id,name:id,username:id,email:id+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:true,status:'active',lastLogin:'',createdAt:new Date().toISOString()});
  const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token;
  headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
 }
 const call=(i:number,path:string,method='GET',body?:unknown)=>fetch(endpoint+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const check=async(i:number,path:string,method:string,body:unknown,status:number)=>{const r=await call(i,path,method,body);const p=await r.json();assert.equal(r.status,status,JSON.stringify(p));return p;};
 const prospect={id:leadId,fullName:'Synthetic Sales Prospect',email:prefix+'@example.test',company:prefix,message:'Synthetic test scope'};
 await check(0,'/sales/prospects','POST',prospect,201);
 await check(0,'/sales/prospects','POST',prospect,200);
 await check(0,'/sales/prospects','POST',{...prospect,id:'lead_'+crypto.randomUUID().replace(/-/g,'')},409);
 await check(1,'/sales/prospects','POST',prospect,409);
 await check(0,'/sales/leads/'+leadId+'/convert','POST',{},403);
 await check(2,'/sales/leads/'+leadId+'/convert','POST',{},409);
 await check(1,'/sales/leads/'+leadId+'/qualification','PUT',{decision:'qualified',need:'Need',scope:'Scope',nextStep:'Quote',version:0},404);
 await check(0,'/sales/leads/'+leadId+'/qualification','PUT',{decision:'qualified',need:'Need',scope:'Scope',nextStep:'Quote',version:0},200);
 const cv=await check(2,'/sales/leads/'+leadId+'/convert','POST',{title:'Synthetic deal'},201);clientId=cv.client.id;dealId=cv.deal.id;
 const again=await check(2,'/sales/leads/'+leadId+'/convert','POST',{title:'Synthetic deal'},200);assert.equal(again.deal.id,dealId);assert.equal(again.client.id,clientId);
 const officer=await (await call(0,'/sales/workspace')).json();assert.ok(officer.deals.some((d:any)=>d.id===dealId));
 const other=await (await call(1,'/sales/workspace')).json();assert.ok(!other.deals.some((d:any)=>d.id===dealId));
 await check(0,'/sales/deals/'+dealId+'/stage','PUT',{stage:'won',expectedUpdatedAt:cv.deal.updatedAt},409);
 await check(1,'/sales/deals/'+dealId+'/stage','PUT',{stage:'proposal',expectedUpdatedAt:cv.deal.updatedAt},404);
 const stage=await check(0,'/sales/deals/'+dealId+'/stage','PUT',{stage:'proposal',expectedUpdatedAt:cv.deal.updatedAt},200);
 await check(0,'/sales/deals/'+dealId+'/stage','PUT',{stage:'negotiation',expectedUpdatedAt:cv.deal.updatedAt},409);
 const quote={requestId:quoteId,clientId,dealId,sourceLeadId:leadId,title:'Synthetic quote',currency:'IDR',items:[{id:prefix+'-item',description:'Scope',quantity:1,unitPrice:50000}],taxPercent:0,status:'Draft'};
 await check(1,'/sales/quotations','POST',quote,404);
 await check(0,'/sales/quotations','POST',{...quote,dealId:'wrong'},404);
 await check(0,'/sales/quotations','POST',quote,200);
 await check(0,'/sales/quotations','POST',quote,200);
 await check(1,'/sales/quotations/'+quoteId,'GET',undefined,404);
 const details=await check(0,'/sales/quotations/'+quoteId,'GET',undefined,200);assert.equal(details.proposal.workflowVersion,1);
 const revised={expectedVersion:1,title:'Synthetic quote revised',items:[{id:prefix+'-item',description:'Scope A',quantity:1,unitPrice:30000},{id:prefix+'-item2',description:'Scope B',quantity:1,unitPrice:20000}],taxPercent:0,discount:0,validityPeriod:'30 days',paymentTerms:'Net 14'};
 await check(1,'/sales/quotations/'+quoteId,'PUT',revised,404);
 const revision=await check(0,'/sales/quotations/'+quoteId,'PUT',revised,200);assert.equal(revision.proposal.items.length,2);assert.equal(revision.proposal.total,50000);assert.equal(revision.proposal.workflowVersion,2);
 await check(0,'/sales/quotations/'+quoteId,'PUT',revised,409);
 await check(1,'/sales/quotations/'+quoteId+'/submit','POST',{version:2},404);
 await check(0,'/sales/quotations/'+quoteId+'/submit','POST',{version:2},200);
 await check(0,'/sales/quotations/'+quoteId+'/transition','POST',{version:3,action:'approve'},403);
 await check(2,'/crm/proposals/'+quoteId+'/transition','POST',{version:3,action:'approve'},403);
 const review=await check(3,'/finance/approval-center','GET',undefined,200);assert.ok(review.items.some((r:any)=>r.id===quoteId&&r.detail.quoteItems.length===2));
 await check(3,'/finance/approval-center/decision','POST',{kind:'quotation',id:quoteId,version:3,action:'approve',reason:'Synthetic owner review'},200);
 await check(0,'/sales/quotations/'+quoteId+'/transition','POST',{version:4,action:'record_sent',reference:'Synthetic evidence'},200);
 await check(0,'/sales/quotations/'+quoteId+'/transition','POST',{version:5,action:'accept',reference:'Synthetic acceptance'},200);
 const won=await check(0,'/sales/deals/'+dealId+'/stage','PUT',{stage:'won',expectedUpdatedAt:stage.deal.updatedAt},200);assert.equal(won.deal.stage,'won');
 const month=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'Asia/Jakarta'}).format(new Date()).slice(0,7);
 const target={ownerId:users[0],month,metric:'accepted_quotation_value',currency:'IDR',target:'100000',version:0};
 await check(0,'/sales/targets','PUT',target,403);await check(2,'/sales/targets','PUT',target,200);await check(2,'/sales/targets','PUT',target,409);
 const result=await (await call(0,'/sales/targets?month='+month)).json();assert.equal(Number(result.targets[0].actual),50000);assert.equal(Number(result.targets[0].target),100000);
 const unscoped=await (await call(1,'/sales/targets?month='+month)).json();assert.equal(unscoped.targets.length,0);
 await check(0,'/crm/proposals/'+quoteId+'/create-sow','POST',{},403);
 const sow=await check(2,'/crm/proposals/'+quoteId+'/create-sow','POST',{},200);
 contractId=sow.contract?.id||sow.contractId;assert.ok(contractId);
 const repeat=await check(2,'/crm/proposals/'+quoteId+'/create-sow','POST',{},200);assert.equal(repeat.contract?.id||repeat.contractId,contractId);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM invoices WHERE proposal_id=$1',[quoteId])).rows[0].n,0);
 // A complete scoped series must work even when only one register row is loaded.
 const {salesWorkspace}=await import('../server/postgres-sales-workspace.ts');
 const dateBase=(await db.query("SELECT ((now() AT TIME ZONE 'Asia/Jakarta')::date-29)::text AS recent_start,((now() AT TIME ZONE 'Asia/Jakarta')::date-30)::text AS prior_end")).rows[0];
 const recent=dateBase.recent_start+'T00:00:00+07:00',prior=dateBase.prior_end+'T23:59:59+07:00';
 await db.query("UPDATE leads SET created_at=$2 WHERE id=$1",[leadId,prior]);
 await db.query("UPDATE proposals SET created_at=$2 WHERE id=$1",[quoteId,prior]);
 await db.query("INSERT INTO leads(id,full_name,email,message,status,created_at,updated_at,metadata,sales_owner_user_id) SELECT $1||'-trend-'||n,'Trend fixture',$1||'-trend-'||n||'@example.test','Synthetic','new',CASE WHEN n<=55 THEN $2::timestamptz ELSE $3::timestamptz END,now(),jsonb_build_object('type','inquiry'),$4 FROM generate_series(1,60)n",[prefix,recent,prior,users[0]]);
 await db.query("INSERT INTO leads(id,full_name,email,message,status,created_at,updated_at,metadata,sales_owner_user_id) VALUES($1||'-trend-other','Other officer fixture',$1||'-otherfixture@example.test','Synthetic','new',$2,now(),jsonb_build_object('type','inquiry'),$3)",[prefix,recent,users[1]]);
 const paginated=await check(0,'/sales/workspace?view=leads&pageSize=1&page=2&search=Trend','GET',undefined,200);
 assert.equal(paginated.leads.length,1);assert.equal(paginated.leadCount,61);
 assert.deepEqual(paginated.trends.inquiries,{series:[55,0,0,0,0],recent:55,previous:6});
 assert.deepEqual(paginated.trends.qualified,{series:[0,0,0,0,1],recent:1,previous:0});
 assert.deepEqual(paginated.trends.accepted,{series:[0,0,0,0,1],recent:1,previous:0});
 assert.deepEqual(paginated.trends.openDeals,{series:[0,0,0,0,0],recent:null,previous:null});
 assert.deepEqual(paginated.trends.overdue,{series:[0,0,0,0,0],recent:null,previous:null});
 // Populate actual current-state cohorts and confirm there is no invented historic balance.
 await db.query("UPDATE crm_deals SET stage='proposal',created_at=$2 WHERE id=$1",[dealId,recent]);
 await db.query("INSERT INTO inbox_follow_ups(id,lead_id,assignee_user_id,scheduled_at,note,request_fingerprint) VALUES($1,$2,$3,$4,'Synthetic overdue follow-up',$5)",[prefix+'-trend-follow',leadId,users[0],recent,'a'.repeat(64)]);
 const currentCohorts=await check(0,'/sales/workspace?pageSize=1','GET',undefined,200);
 assert.deepEqual(currentCohorts.trends.openDeals,{series:[1,0,0,0,0],recent:null,previous:null});
 assert.deepEqual(currentCohorts.trends.overdue,{series:[1,0,0,0,0],recent:null,previous:null});
 await db.query("UPDATE crm_deals SET stage='won' WHERE id=$1",[dealId]);
 await db.query("DELETE FROM inbox_follow_ups WHERE id=$1",[prefix+'-trend-follow']);
 const otherCounts=await check(1,'/sales/workspace?pageSize=1','GET',undefined,200);
 assert.deepEqual(otherCounts.trends.inquiries,{series:[1,0,0,0,0],recent:1,previous:0});
 assert.deepEqual(otherCounts.trends.accepted,{series:[0,0,0,0,0],recent:0,previous:0});
 const financeScoped=await salesWorkspace({kind:'finance',clientIds:[clientId]},{pageSize:1});
 assert.deepEqual(financeScoped.trends.inquiries,{series:[0,0,0,0,0],recent:0,previous:1});
 assert.equal(financeScoped.trends.accepted.recent,1);
 const financeEmpty=await salesWorkspace({kind:'finance',clientIds:[]},{pageSize:1});assert.equal(financeEmpty.trends.inquiries.recent,0);assert.equal(financeEmpty.trends.accepted.recent,0);
 const management=await check(2,'/sales/workspace?pageSize=1','GET',undefined,200);assert.ok(management.trends.inquiries.recent>=56);
 // A legacy accepted record with non-date evidence is unavailable, not zero.
 const history=(await db.query("SELECT workflow_history FROM proposals WHERE id=$1",[quoteId])).rows[0].workflow_history;
 for(const invalid of ['2026-02-30T00:00:00Z','2026-12-31T20:00:00','not-a-date']){
  await db.query("UPDATE proposals SET workflow_history=$2::jsonb WHERE id=$1",[quoteId,JSON.stringify([{action:'accept',at:invalid}])]);
  const bad=await check(0,'/sales/workspace?pageSize=1','GET',undefined,200);
  assert.equal(bad.acceptedQuoteCount,1);assert.deepEqual(bad.trends.accepted,{series:null,recent:null,previous:null});
  assert.equal((await check(1,'/sales/workspace','GET',undefined,200)).trends.accepted.recent,0);
  const badTargets=await check(0,'/sales/targets?month='+month,'GET',undefined,200);assert.equal(badTargets.targets[0].actual,null);
 }
 await db.query("UPDATE proposals SET workflow_history=$2::jsonb WHERE id=$1",[quoteId,JSON.stringify(history)]);
 await check(2,'/sales/leads/'+leadId+'/assignment','PUT',{ownerId:users[1]},200);
 const after=await (await call(0,'/sales/workspace')).json();assert.ok(!after.deals.some((d:any)=>d.id===dealId));assert.ok(!after.quotations.some((q:any)=>q.id===quoteId));
 }finally{delete process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID;
  await new Promise<void>(r=>server.close(()=>r()));
  if(contractId){await db.query('DELETE FROM client_onboarding_records WHERE contract_id=$1',[contractId]);await db.query('DELETE FROM client_contract_signoffs WHERE contract_id=$1',[contractId]);await db.query('DELETE FROM client_contracts WHERE id=$1',[contractId]);}
  await db.query('DELETE FROM sales_targets WHERE owner_user_id=ANY($1::text[])',[users]);await db.query('DELETE FROM proposals WHERE id=$1',[quoteId]);await db.query('DELETE FROM inbox_follow_ups WHERE id=$1',[prefix+'-trend-follow']);await db.query('DELETE FROM leads WHERE id LIKE $1',[prefix+'-trend-%']);await db.query('DELETE FROM inquiry_qualifications WHERE lead_id=$1',[leadId]);await db.query('DELETE FROM leads WHERE id=$1',[leadId]);
  if(dealId)await db.query('DELETE FROM crm_deals WHERE id=$1',[dealId]);if(clientId){await db.query('DELETE FROM client_interactions WHERE client_id=$1',[clientId]);await db.query('DELETE FROM clients WHERE id=$1',[clientId]);}await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[users]);await closePostgresPool();
 }
});
