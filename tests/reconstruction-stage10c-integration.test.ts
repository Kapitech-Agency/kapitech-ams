import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
test('Stage 10C public upload binding, stable retries, applicant privacy and unavailable position rejection',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY ||= crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {getDocumentStorage}=await import('../server/document-storage.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),id=()=> 'web_'+crypto.randomUUID(),inquiry=id(),wrong=id(),career=id(),ids=[inquiry,wrong,career];const app=express();app.set('trust proxy','loopback');app.use(express.json());app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 const pdf=Buffer.from('%PDF-1.4\n% Synthetic fixture only\n%%EOF\n');
 const upload=async(kind:'brief'|'resume',submissionId:string,body=pdf)=>{const r=await fetch(base+'/leads/'+kind+'-upload',{method:'POST',headers:{'X-Forwarded-For':'192.0.2.10','Content-Type':'application/pdf',[kind==='brief'?'X-Project-Brief-Filename':'X-Resume-Filename']:'fixture.pdf','X-Public-Submission-ID':submissionId},body:new Uint8Array(body)});return {status:r.status,data:await r.json()};};
 const submit=async(submissionId:string,extra:Record<string,unknown>)=>{const r=await fetch(base+'/leads/submit',{method:'POST',headers:{'X-Forwarded-For':'192.0.2.10','Content-Type':'application/json'},body:JSON.stringify({fullName:'Synthetic fixture',email:'synthetic@example.test',message:'Synthetic only',submissionId,...extra})});return {status:r.status,data:await r.json()};};
 try{
  const b=await upload('brief',inquiry);assert.equal(b.status,201,JSON.stringify(b));assert.ok(b.data.briefUrl);
  const replay=await upload('brief',inquiry);assert.equal(replay.status,200);assert.equal(replay.data.documentId,b.data.documentId);assert.equal(replay.data.replayed,true);
  assert.equal((await upload('brief',inquiry,Buffer.concat([pdf,Buffer.from('changed')]))).status,409);
  assert.equal((await submit(wrong,{type:'inquiry',briefUrl:b.data.briefUrl})).status,409);
  assert.equal((await submit(inquiry,{type:'inquiry',briefUrl:b.data.briefUrl})).status,200);
  assert.equal((await submit(inquiry,{type:'inquiry',briefUrl:b.data.briefUrl})).data.replayed,true);
  assert.equal((await submit(inquiry,{type:'inquiry',briefUrl:b.data.briefUrl,message:'changed'})).status,409);
  const r=await upload('resume',career);assert.equal(r.status,201,JSON.stringify(r));assert.ok(r.data.resumeUrl);
  assert.equal((await submit(career,{type:'career',positionId:'synthetic-withdrawn-position',resumeUrl:r.data.resumeUrl})).status,409);
  assert.equal((await submit(career,{type:'inquiry',resumeUrl:r.data.resumeUrl})).status,409);
  assert.equal((await submit(career,{type:'career',resumeUrl:r.data.resumeUrl})).status,200);
  const linked=(await db.query("SELECT related_entity,related_id,status FROM documents WHERE id=ANY($1) ORDER BY related_id",[[b.data.documentId,r.data.documentId]])).rows;
  assert.equal(linked.length,2);assert.deepEqual(linked.map(x=>x.related_id).sort(),[inquiry,career].sort());assert.ok(linked.every(x=>x.related_entity==='Lead'&&x.status==='ready'));
  assert.equal((await fetch(base+'/documents/'+r.data.documentId+'/content')).status,401);
  assert.equal(Number((await db.query('SELECT count(*) FROM notification_outbox WHERE event_key=ANY($1)',[[inquiry,career].map(i=>'lead.submitted:'+i)])).rows[0].count),2);
 }finally{
  await new Promise<void>(r=>server.close(()=>r()));
  const docs=(await db.query("SELECT id,storage_key FROM documents WHERE metadata->>'publicSubmissionId'=ANY($1)",[ids])).rows;
  for(const d of docs){await getDocumentStorage().delete(d.storage_key);await db.query('DELETE FROM document_file_objects WHERE document_id=$1',[d.id]);await db.query('DELETE FROM documents WHERE id=$1',[d.id]);}
  await db.query('DELETE FROM notification_outbox WHERE event_key=ANY($1)',[ids.map(i=>'lead.submitted:'+i)]);await db.query('DELETE FROM leads WHERE id=ANY($1)',[ids]);await db.query("DELETE FROM security_rate_limits WHERE bucket_key LIKE 'public:192.0.2.10:%'");await closePostgresPool();
 }
});
