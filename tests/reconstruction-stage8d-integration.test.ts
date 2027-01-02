import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}
const sha=(b:Buffer|string)=>crypto.createHash('sha256').update(b).digest('hex');
test('Stage 8D SOW preserves accepted quotation, signed vault version and reviewed onboarding produces one planning project',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY||=crypto.randomBytes(32).toString('hex');process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER='local';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresProposalRepository:quotes}=await import('../server/postgres-proposal-repository.ts');
 const {postgresContractRepository:contracts}=await import('../server/postgres-contract-repository.ts');
 const {postgresContractHandoffRepository:handoff}=await import('../server/postgres-contract-handoff-repository.ts');
 const {postgresDocumentRepository:documents}=await import('../server/postgres-document-repository.ts');
 const {getDocumentStorage}=await import('../server/document-storage.ts');
 const {encryptPrivateDocument}=await import('../server/private-document-crypto.ts');
 const pg=getPostgresPool(),prefix='s8d-'+crypto.randomUUID(),author=prefix+'-author',reviewer=prefix+'-reviewer',clientId=prefix+'-client',quoteId=prefix+'-quote',docId=prefix+'-document',storageKey=sha(prefix+'-file');
 const audit=(actorUserId:string)=>({action:'SYNTHETIC_HANDOFF',actor:actorUserId,actorRole:'Fixture',actorUserId,details:'Synthetic SOW fixture'});
 const storage=getDocumentStorage();
 let contractId='',projectId='';let httpServer:import('node:http').Server|undefined;const outsider=prefix+'-outsider';
 try{
  for(const id of [author,reviewer])await pg.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true)",[id,id+'@example.test']);
  const now=new Date().toISOString();
  await pg.query("INSERT INTO clients(id,name,company,email,status,created_at,updated_at) VALUES($1,'Synthetic client','Synthetic company',$2,'active',NOW(),NOW())",[clientId,prefix+'@example.test']);
  await quotes.create({id:quoteId,proposalNumber:prefix,title:'Synthetic quote',clientId,items:[{id:prefix+'-item',description:'Synthetic project scope',quantity:1,unitPrice:1000000}],subtotal:1000000,discount:0,taxPercent:10,tax:100000,total:1100000,currency:'IDR',validityPeriod:'14 days',paymentTerms:'Net 14',owner:author,status:'Draft',createdAt:now,updatedAt:now},audit(author));
  await assert.rejects(handoff.fromQuotation(quoteId,audit(author)),/CONTRACT_ACCEPTED_QUOTATION_REQUIRED/);
  await quotes.transition(quoteId,{action:'submit',version:1},audit(author));await quotes.transition(quoteId,{action:'approve',version:2},audit(reviewer));await quotes.transition(quoteId,{action:'record_sent',version:3,reference:'Synthetic delivery'},audit(author));await quotes.transition(quoteId,{action:'accept',version:4,reference:'Synthetic acceptance'},audit(author));
  await pg.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Employee','Operations','Operations','active',true)",[outsider,outsider+'@example.test']);
  const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
  const {createSession}=await import('../server/auth.ts');
  const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
  const app=express();app.use(express.json());app.use('/api',apiRouter);
  httpServer=app.listen(0,'127.0.0.1');
  await new Promise<void>((r,j)=>{if(httpServer!.listening)r();else{httpServer!.once('listening',r);httpServer!.once('error',j);}});
  const base='http://127.0.0.1:'+(httpServer.address() as import('node:net').AddressInfo).port+'/api';
  const headers=async(userId:string)=>({Cookie:'kapi_session='+(await createSession((await auth.findUserById(userId))!,'127.0.0.1','fixture')).token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});
  const authorHeaders=await headers(author),reviewerHeaders=await headers(reviewer),outsiderHeaders=await headers(outsider);
  const request=(url:string,method:string,headers:Record<string,string>,body?:any)=>fetch(base+url,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal((await request('/crm/proposals/'+quoteId+'/create-sow','POST',outsiderHeaders)).status,403);
  const created=await request('/crm/proposals/'+quoteId+'/create-sow','POST',authorHeaders);
  const result=await created.json();assert.equal(created.status,200,JSON.stringify(result));contractId=result.contract.id;assert.equal(result.contract.contractValue,1100000);assert.equal(result.contract.clientId,clientId);assert.equal(result.contract.paymentTerms,'Net 14');
  assert.equal((await handoff.fromQuotation(quoteId,audit(author))).contract.id,contractId);
  const stale=await request('/contracts/'+contractId,'PUT',authorHeaders,{expectedVersion:0,notes:'stale'});assert.equal(stale.status,409);
  assert.equal((await request('/contracts/'+contractId,'PUT',authorHeaders,{expectedVersion:1,scope:'altered'})).status,409);
  await contracts.update(contractId,{status:'in_review',expectedVersion:1},audit(author));await contracts.update(contractId,{status:'sent',expectedVersion:2},audit(author));
  await assert.rejects(contracts.update(contractId,{status:'signed',expectedVersion:3},audit(author)),/CONTRACT_SIGNOFF_REQUIRED/);
  const body=Buffer.from('Synthetic signed agreement'),encrypted=encryptPrivateDocument(body);await storage.put(storageKey,encrypted);
  await documents.create({id:docId,name:'Synthetic signature proof',title:'Synthetic signature proof',type:'TXT',mimeType:'text/plain',size:body.length+' B',sizeBytes:body.length,category:'Contract',relatedEntity:'Client',relatedId:clientId,owner:reviewer,ownerUserId:reviewer,accessUserIds:[reviewer],sourceType:'private_file',status:'ready',storageKey,contentSha256:sha(body),storageSha256:sha(encrypted),storageVersion:1,storageProvider:storage.provider,uploadedAt:now},audit(reviewer));
  await assert.rejects(handoff.sign(contractId,{documentId:docId,storageVersion:1,note:'Verified',expectedVersion:3},audit(author)),/CONTRACT_INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(handoff.sign(contractId,{documentId:docId,storageVersion:2,note:'Verified',expectedVersion:3},audit(reviewer)),/CONTRACT_DOCUMENT_EVIDENCE_INVALID/);
  const signature=await request('/contracts/'+contractId+'/transition','POST',reviewerHeaders,{status:'signed',documentId:docId,storageVersion:1,notes:'Synthetic verified proof',expectedVersion:3});const signed=await signature.json();assert.equal(signature.status,200,JSON.stringify(signed));assert.equal(signed.contract.status,'signed');
  assert.equal((await request('/clients/onboarding','GET',outsiderHeaders)).status,403);
  const listing=await request('/clients/onboarding','GET',reviewerHeaders);const list=await listing.json();assert.equal(listing.status,200,JSON.stringify(list));assert.ok(list.items.some((item:any)=>item.contract_id===contractId&&item.storage_version===1));assert.ok(list.owners.some((item:any)=>item.id===reviewer));
  await assert.rejects(handoff.handoff(contractId,1,audit(reviewer)),/ONBOARDING_EVIDENCE_REQUIRED/);
  const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
  const form={version:0,contactVerified:true,scopeVerified:true,ownerId:reviewer,kickoffDate:date,internalBudget:500000,reviewNote:'Synthetic reviewed evidence'};
  assert.equal((await request('/contracts/'+contractId+'/onboarding','PUT',reviewerHeaders,{...form,scopeVerified:false})).status,409);
  const reviewed=await request('/contracts/'+contractId+'/onboarding','PUT',reviewerHeaders,form);const onboarding=await reviewed.json();assert.equal(reviewed.status,200,JSON.stringify(onboarding));assert.equal(onboarding.item.version,1);
  assert.equal((await request('/contracts/'+contractId+'/handoff','POST',outsiderHeaders,{version:1})).status,403);
  const handoffs=await Promise.all([1,2].map(async()=>{const res=await request('/contracts/'+contractId+'/handoff','POST',reviewerHeaders,{version:1});const result=await res.json();assert.equal(res.status,200,JSON.stringify(result));return result;}));
  assert.equal(handoffs[0].projectId,handoffs[1].projectId);assert.equal(handoffs.filter(h=>h.replayed).length,1);projectId=handoffs[0].projectId;
  const row=(await pg.query('SELECT * FROM projects WHERE id=$1',[projectId])).rows[0];assert.equal(row.status,'planning');assert.equal(row.client_id,clientId);assert.equal(Number(row.budget),500000);assert.equal((await pg.query('SELECT project_id FROM proposals WHERE id=$1',[quoteId])).rows[0].project_id,projectId);assert.match(row.description,/Synthetic project scope/);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM invoices WHERE proposal_id=$1',[quoteId])).rows[0].n,0);
  const {postgresInvoiceRepository:invoiceRepo}=await import('../server/postgres-invoice-repository.ts');
  const issuedInvoice=await invoiceRepo.create({id:prefix+'-invoice',invoiceNumber:prefix+'-inv',proposalId:quoteId,clientId,projectId,type:'invoice',status:'draft',items:[{id:prefix+'-invoice-item',description:'Synthetic project scope',quantity:1,unitPrice:1000000,amount:1000000}],subtotal:1000000,discountPercent:0,discountAmount:0,taxPercent:10,taxAmount:100000,total:1100000,currency:'IDR',issueDate:'2020-01-01',dueDate:'2020-01-31',createdAt:now,updatedAt:now},audit(author));
  const issuedLinked=await invoiceRepo.update(issuedInvoice.id,{status:'sent'},audit(author));assert.equal(issuedLinked.projectId,projectId);
  const received=await invoiceRepo.recordPayment(issuedInvoice.id,{id:prefix+'-receipt',amount:1100000,date:'2020-01-02',method:'bank_transfer',reference:prefix+'-receipt',idempotencyKey:prefix+'-receipt'},audit(reviewer));assert.equal(received.status,'paid');
  const {postgresFinanceWorkbookRepository:finance}=await import('../server/postgres-finance-workbook-repository.ts');
  const financeActor={id:reviewer,name:reviewer,username:reviewer,role:'Master'};
  const configured=await finance.create('project-finance',{projectId,projectName:'Untrusted label',contractValue:999999999,vendorCommitment:200000,otherObligations:100000},financeActor);
  assert.equal(configured.payload.contractValue,1000000);assert.equal(configured.payload.contractGross,1100000);assert.equal(configured.payload.contractTax,100000);assert.equal(configured.payload.sourceContractId,contractId);assert.equal(configured.payload.projectName,row.name);
  await assert.rejects(finance.create('project-finance',{projectName:'unlinked',contractValue:999,vendorCommitment:0,otherObligations:0},financeActor),/signed SOW/);
  const allocation=await finance.create('project-allocation',{projectId,projectName:'Untrusted',contractValue:999999999,vendorCost:0,otherObligations:0,teamFeeAmount:0},financeActor);
  assert.equal(allocation.payload.netProjectProfit,700000);assert.equal(allocation.payload.forecastOnly,true);
  const {postgresExpenseRepository:expenseRepo}=await import('../server/postgres-expense-repository.ts');
  const expense=await expenseRepo.create({id:prefix+'-cost',recordedByUserId:author,projectId,category:'Company Operational Expense',amount:1200000,currency:'IDR',date:'2020-01-01',description:'Synthetic project cost',evidenceReference:'synthetic project cost'});
  await expenseRepo.approve(expense.id,reviewer,1,'synthetic project cost');
  const staleAllocation=(await finance.list('project-allocation')).find(r=>r.id===allocation.id)!;assert.equal(staleAllocation.payload.forecastStale,true);assert.equal(staleAllocation.payload.netProjectProfit,null);
  const revised=await finance.update('project-allocation',allocation.id,{projectId,projectName:row.name,contractValue:999999999,vendorCost:0,otherObligations:0,teamFeeAmount:0},1,financeActor);
  assert.equal(revised.payload.netProjectProfit,-400000);assert.equal(revised.payload.pettyCashReserve,0);assert.equal(revised.payload.emergencyFund,0);assert.equal(revised.payload.teamReward,0);assert.equal(revised.payload.companyOperationalFund,0);
 }finally{
  if(httpServer)await new Promise<void>(r=>httpServer!.close(()=>r()));
  await pg.query('DELETE FROM invoice_payments WHERE invoice_id=$1',[prefix+'-invoice']);await pg.query('DELETE FROM invoices WHERE id=$1',[prefix+'-invoice']);
  if(contractId){await pg.query('DELETE FROM client_onboarding_records WHERE contract_id=$1',[contractId]);await pg.query('DELETE FROM client_contract_signoffs WHERE contract_id=$1',[contractId]);await pg.query('DELETE FROM client_contracts WHERE id=$1',[contractId]);}
  if(projectId){await pg.query('DELETE FROM expenses WHERE project_id=$1',[projectId]);await pg.query('DELETE FROM finance_workbook_records WHERE project_id=$1',[projectId]);await pg.query('DELETE FROM projects WHERE id=$1',[projectId]);}
  await pg.query('DELETE FROM document_file_objects WHERE document_id=$1',[docId]);await pg.query('DELETE FROM documents WHERE id=$1',[docId]);await storage.delete(storageKey);
  await pg.query('DELETE FROM proposals WHERE id=$1',[quoteId]);await pg.query('DELETE FROM client_interactions WHERE client_id=$1',[clientId]);await pg.query('DELETE FROM clients WHERE id=$1',[clientId]);await pg.query('DELETE FROM users WHERE id=ANY($1::text[])',[[author,reviewer,outsider]]);await closePostgresPool();
 }
});
