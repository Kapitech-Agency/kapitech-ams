#!/usr/bin/env node
/** Synthetic-only HTTP assertions for managed task dependencies and private document bytes.
 * This exercises the actual Node server and private test DB, not user file uploads.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const root=fs.realpathSync(process.argv[2]||'.');
assert.equal(path.dirname(root).toLowerCase(),fs.realpathSync(os.tmpdir()).toLowerCase());
assert.match(path.basename(root),/^kapitech-ams-uat-/);
assert.match(fs.readFileSync(path.join(root,'ISOLATED-UAT-MARKER'),'utf8'),/^KAPITECH-SYNTHETIC-UAT:[a-f0-9]+\s*$/);
const session=JSON.parse(fs.readFileSync(path.join(root,'SESSION.json'),'utf8'));
assert.equal(session.synthetic,true);assert.equal(session.productionReady,false);assert.equal(fs.realpathSync(session.root),root);
const url=new URL(session.url);
assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
const accountFile=JSON.parse(fs.readFileSync(path.join(root,'UAT-ACCOUNTS.json'),'utf8'));
assert.equal(accountFile.synthetic,true);
function pdf(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>','<< /Length 0 >>\nstream\n\nendstream'];
 let text='%PDF-1.4\n';const offsets=[0];for(const [i,s] of objects.entries()){offsets.push(Buffer.byteLength(text));text+=(i+1)+' 0 obj\n'+s+'\nendobj\n';}
 const xref=Buffer.byteLength(text);text+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return Buffer.from(text);
}
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
async function login(username,index=7){
 const a=accountFile.accounts.find(x=>x.username===username);assert.ok(a);const cookies=new Map();
 async function req(method,route,body,extra={}){
  const binary=Buffer.isBuffer(body);
  const r=await fetch(new URL('/api'+route,url),{method,headers:{Origin:url.origin,'Content-Type':binary?'application/pdf':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'X-CSRF-Token':decodeURIComponent(cookies.get('kapi_csrf')||''),...extra},...(body===undefined?{}:{body:binary?body:JSON.stringify(body)})});
  for(const line of r.headers.getSetCookie()){const pair=line.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1));}
  const json=(r.headers.get('content-type')||'').includes('application/json');
  return {status:r.status,headers:r.headers,value:json?await r.json():Buffer.from(await r.arrayBuffer())};
 }
 const auth=await req('POST','/auth/login',{identifier:a.username,password:a.password});assert.equal(auth.status,200);assert.equal(auth.value.requiresMfa,true);
 const mfa=await req('POST','/auth/mfa/verify',{code:a.recoveryCodes[index]});assert.equal(mfa.status,200);assert.equal(mfa.value.user.businessRole,a.role);return req;
}
const exec=await login('uat-exec'),it=await login('uat-it'),creative=await login('uat-creative'),ceo=await login('uat-ceo');
const {value:{projects}}=await exec('GET','/projects');const project=projects.find(p=>p.name==='UAT Managed dependency project');assert.ok(project);
assert.equal(project.clientName,'UAT Synthetic Client');assert.equal(project.clientCompany,'UAT Synthetic Client');assert.equal(project.teamMemberUserIds.length,6);
const scoped=(await it('GET','/projects')).value.projects.find(p=>p.id===project.id);assert.equal(scoped.clientCompany,'UAT Synthetic Client');assert.equal(scoped.budget,undefined);assert.equal(scoped.clientEmail,undefined);
const read=async(actor=exec)=>(await actor('GET','/projects/tasks')).value.tasks;
let tasks=await read();const prereq=tasks.find(t=>t.title==='UAT prerequisite task'),blocked=tasks.find(t=>t.title==='UAT blocked dependent task');assert.ok(prereq&&blocked&&blocked.dependencyBlocked);
const forbidden=await it('PUT','/projects/tasks/'+blocked.id,{status:'in_progress',updatedAt:blocked.updatedAt});assert.equal(forbidden.status,409);assert.equal(forbidden.value.error,'TASK_DEPENDENCY_NOT_COMPLETE');
const jump=await exec('PUT','/projects/tasks/'+prereq.id,{status:'done',updatedAt:prereq.updatedAt});assert.equal(jump.status,409);assert.equal(jump.value.error,'TASK_STATUS_TRANSITION_INVALID');
tasks=await read();assert.equal(tasks.find(t=>t.id===blocked.id).updatedAt,blocked.updatedAt);assert.equal(tasks.find(t=>t.id===prereq.id).updatedAt,prereq.updatedAt);
let version=prereq.updatedAt;for(const status of ['in_progress','review','done']){const r=await exec('PUT','/projects/tasks/'+prereq.id,{status,updatedAt:version});assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.task.status,status);version=r.value.task.updatedAt;}
tasks=await read();const ready=tasks.find(t=>t.id===blocked.id);assert.equal(ready.dependencyBlocked,false);
const transition=await it('PUT','/projects/tasks/'+blocked.id,{status:'in_progress',updatedAt:ready.updatedAt});assert.equal(transition.status,200);assert.equal(transition.value.task.status,'in_progress');
const replay=await it('PUT','/projects/tasks/'+blocked.id,{status:'in_progress',updatedAt:ready.updatedAt});assert.equal(replay.status,409);
const final=(await read()).find(t=>t.id===blocked.id);assert.equal(final.status,'in_progress');assert.equal(final.updatedAt,transition.value.task.updatedAt);
const bytes=pdf(),sha=hash(bytes);
const payload={name:'UAT harmless synthetic.pdf',type:'PDF',mimeType:'application/pdf',sizeBytes:bytes.length,category:'Project & Client Files',relatedEntity:'Project',relatedId:project.id};
const creation=await exec('POST','/documents',payload);assert.equal(creation.status,201,JSON.stringify(creation.value));const pending=creation.value.document;assert.equal(pending.status,'pending_upload');assert.equal(pending.downloadUrl,undefined);assert.equal(pending.relatedId,project.id);assert.equal(pending.owner,'UAT Executive Project');
const content='/documents/'+pending.id+'/content';
assert.equal((await exec('GET',content)).status,409);
const stale=await exec('PUT',content,bytes,{'If-Match':'"999"'});assert.equal(stale.status,409);
const uploaded=await exec('PUT',content,bytes,{'If-Match':'"'+pending.storageVersion+'"'});assert.equal(uploaded.status,200,JSON.stringify(uploaded.value));const doc=uploaded.value.document;assert.equal(doc.status,'ready');assert.equal(doc.storageVersion,pending.storageVersion+1);assert.equal(doc.contentSha256,sha);assert.equal(doc.sizeBytes,bytes.length);assert.equal(doc.storageKey,undefined);assert.match(doc.storageSha256,/^[a-f0-9]{64}$/);assert.notEqual(doc.storageSha256,sha);
for(const actor of [exec,ceo]){const d=await actor('GET',content);assert.equal(d.status,200);assert.equal(d.headers.get('cache-control'),'private, no-store');assert.equal(d.headers.get('content-type'),'application/pdf');assert.deepEqual(d.value,bytes);assert.equal(hash(d.value),sha);}
for(const actor of [it,creative]){const list=await actor('GET','/documents');assert.ok(list.status===403||list.status===200&&!list.value.documents.some(x=>x.id===doc.id));assert.equal((await actor('GET',content)).status,403);assert.equal((await actor('PUT',content,bytes,{'If-Match':'"'+doc.storageVersion+'"'})).status,403);}
const reread=(await exec('GET','/documents')).value.documents.find(x=>x.id===doc.id);assert.equal(reread.storageVersion,doc.storageVersion);assert.equal(reread.contentSha256,sha);
const {value:{clients}}=await ceo('GET','/clients');assert.equal(clients.filter(c=>c.company.startsWith('UAT Paging Company')).length,53);
console.log(JSON.stringify({task:{invalidDependency:409,invalidJump:409,originalVersionsUnchanged:true,prerequisiteCompleted:true,legalTransition:200,staleReplay:409},project:{linkedName:project.clientCompany,teamCount:6,scopedPrivateFieldsDenied:true},document:{id:doc.id,version:doc.storageVersion,contentSha256:sha,storageSha256:doc.storageSha256,bytes:bytes.length,owner:doc.owner,authorizedByteIdenticalDownloads:2,unrelatedReadAndWriteDenied:4,stale409:true},longClients:53,productionReady:false}));
