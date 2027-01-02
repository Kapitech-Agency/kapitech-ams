import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}
test('Stage 8C qualification, canonical quotation review and evidence-backed accepted invoice handoff',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY||=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresProposalRepository:quotes}=await import('../server/postgres-proposal-repository.ts');
 const {postgresQualificationRepository:qualification}=await import('../server/postgres-qualification-repository.ts');
 const {postgresLeadRepository:leads}=await import('../server/postgres-lead-repository.ts');
 const {postgresAuditLogRepository:auditRepo}=await import('../server/postgres-audit-log-repository.ts');
 const pg=getPostgresPool(),prefix='s8c-'+crypto.randomUUID(),author=prefix+'-author',reviewer=prefix+'-reviewer',leadId=prefix+'-lead';
 const audit=(actorUserId:string)=>({action:'SYNTHETIC_QUOTATION',actor:actorUserId,actorRole:'Fixture',actorUserId,details:'Synthetic qualification and quotation'});
 let clientId='',invoiceId='';const httpId='prop_'+crypto.randomUUID().replaceAll('-','');
 try{
  for(const id of [author,reviewer])await pg.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true)",[id,id+'@example.test']);
  const now=new Date().toISOString();
  await leads.create({id:leadId,fullName:'Synthetic qualification',company:prefix+' company',email:prefix+'@example.test',message:'Synthetic need',source:'test',type:'inquiry',status:'new',createdAt:now,updatedAt:now});
  const converted=await leads.convertToClient(leadId,audit(author));clientId=converted!.client.id;
  const quote={id:prefix+'-quote',proposalNumber:prefix,title:'Synthetic quote',clientId,sourceLeadId:leadId,items:[{id:prefix+'-item',description:'Synthetic implementation',quantity:1,unitPrice:500000}],subtotal:500000,discount:0,taxPercent:0,tax:0,total:500000,currency:'IDR',validityPeriod:'14 days',paymentTerms:'Net 14',owner:author,status:'Draft',notes:'Fixture',createdDate:now.slice(0,10),createdAt:now,updatedAt:now};
  await assert.rejects(quotes.create(quote,audit(author)),/QUOTATION_QUALIFIED_INQUIRY_REQUIRED/);
  const qualified=await qualification.save(leadId,{decision:'qualified',need:'Website',scope:'Synthetic scope',nextStep:'Quotation',version:0},author,audit(author));assert.equal(qualified.version,1);
  await assert.rejects(quotes.create({...quote,status:'Sent'},audit(author)),/PROPOSAL_CREATION_WORKFLOW_ONLY/);
  const results=await Promise.all([quotes.create(quote,audit(author)),quotes.create(quote,audit(author))]);assert.equal(results.filter(r=>r.replayed).length,1);
  await assert.rejects(quotes.create({...quote,title:'changed'},audit(author)),/QUOTATION_REQUEST_CONFLICT/);
  const edited=await quotes.update(quote.id,{expectedVersion:1,notes:'Updated fixture'},audit(author));assert.equal(edited.workflowVersion,2);
  await assert.rejects(quotes.update(quote.id,{expectedVersion:1,notes:'stale'},audit(author)),/QUOTATION_VERSION_CONFLICT/);
  await assert.rejects(quotes.convertToInvoice(quote.id,audit(author)),/QUOTATION_CUSTOMER_ACCEPTANCE_REQUIRED/);
  const submitted=await quotes.transition(quote.id,{action:'submit',version:2},audit(author));assert.equal(submitted.status,'Internal Review');
  await assert.rejects(quotes.update(quote.id,{expectedVersion:3,notes:'change after review'},audit(author)),/QUOTATION_DRAFT_ONLY/);
  await assert.rejects(quotes.transition(quote.id,{action:'approve',version:3},audit(author)),/QUOTATION_INDEPENDENT_REVIEW_REQUIRED/);
  const fail=t.mock.method(auditRepo,'appendWithinTransaction',async()=>{throw Error('Synthetic audit failure');});
  try{await assert.rejects(quotes.transition(quote.id,{action:'approve',version:3},audit(reviewer)),/Synthetic audit failure/);}finally{fail.mock.restore();}
  const approved=await quotes.transition(quote.id,{action:'approve',version:3},audit(reviewer));assert.equal(approved.workflowVersion,4);
  await assert.rejects(quotes.convertToInvoice(quote.id,audit(author)),/QUOTATION_CUSTOMER_ACCEPTANCE_REQUIRED/);
  await assert.rejects(quotes.transition(quote.id,{action:'record_sent',version:4},audit(author)),/QUOTATION_EVIDENCE_REQUIRED/);
  const sent=await quotes.transition(quote.id,{action:'record_sent',version:4,reference:'Recorded synthetic email'},audit(author));assert.equal(sent.status,'Sent');
  await assert.rejects(quotes.transition(quote.id,{action:'accept',version:5},audit(author)),/QUOTATION_EVIDENCE_REQUIRED/);
  const accepted=await quotes.transition(quote.id,{action:'accept',version:5,reference:'Synthetic signed acceptance reference'},audit(author));assert.equal(accepted.status,'Accepted');
  const invoice=await quotes.convertToInvoice(quote.id,audit(author));invoiceId=invoice.id;assert.equal(invoice.status,'draft');assert.equal(invoice.total,500000);assert.equal(invoice.clientId,clientId);
  assert.equal((await quotes.convertToInvoice(quote.id,audit(author))).id,invoiceId);
  assert.equal((await quotes.findById(quote.id)).invoiceId,invoiceId);
  const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
  const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
  const app=express();app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(server.listening)r();else{server.once('listening',r);server.once('error',j);}});
  const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  try{
   const token=(await createSession((await auth.findUserById(author))!,'127.0.0.1','fixture')).token!;
   const headers={Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'};
   const response=await fetch(base+'/crm/proposals',{method:'POST',headers,body:JSON.stringify({requestId:httpId,clientId,sourceLeadId:leadId,title:'Synthetic API quote',currency:'IDR',items:[{id:prefix+'-http-item',description:'Scope',quantity:1,unitPrice:10000}],taxPercent:0})});
   const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));assert.equal(result.proposal.clientId,clientId);assert.equal(result.proposal.workflowVersion,1);
   const deny=await fetch(base+'/crm/proposals/'+httpId+'/transition',{method:'POST',headers,body:JSON.stringify({action:'accept',version:1,reference:'unreviewed'})});assert.equal(deny.status,409);
  }finally{await new Promise<void>(r=>server.close(()=>r()));}

 }finally{
  if(invoiceId)await pg.query('DELETE FROM invoices WHERE id=$1',[invoiceId]);await pg.query('DELETE FROM proposals WHERE id=ANY($1::text[])',[[prefix+'-quote',httpId]]);
  await pg.query('DELETE FROM inquiry_qualifications WHERE lead_id=$1',[leadId]);await pg.query('DELETE FROM leads WHERE id=$1',[leadId]);if(clientId)await pg.query('DELETE FROM clients WHERE id=$1',[clientId]);await pg.query('DELETE FROM users WHERE id=ANY($1::text[])',[[author,reviewer]]);await closePostgresPool();
 }
});
