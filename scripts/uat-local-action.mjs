#!/usr/bin/env node
/** First-party direct HTTP exerciser for a named disposable UAT instance.
 * No cookie/credential output, no production hosts, no arbitrary request API.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const root=fs.realpathSync(process.argv[2]||'.');
assert.ok(path.dirname(root).toLowerCase()===fs.realpathSync(os.tmpdir()).toLowerCase()&&path.basename(root).startsWith('kapitech-ams-uat-'));
assert.match(fs.readFileSync(path.join(root,'ISOLATED-UAT-MARKER'),'utf8'),/^KAPITECH-SYNTHETIC-UAT:[a-f0-9]+\s*$/);
const session=JSON.parse(fs.readFileSync(path.join(root,'SESSION.json'),'utf8'));assert.equal(session.synthetic,true);assert.equal(session.productionReady,false);assert.equal(fs.realpathSync(session.root),root);
const url=new URL(session.url);assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
const doc=JSON.parse(fs.readFileSync(path.join(root,'UAT-ACCOUNTS.json'),'utf8'));assert.equal(doc.synthetic,true);
const action=process.argv[3],index=Number(process.argv[4]||7);assert.ok(Number.isInteger(index)&&index>=1&&index<=7);
const def={directive:'uat-exec',qualify:'uat-sales',expense:'uat-finance',inspect:'uat-ceo'};
const username=def[action];assert.ok(username,'Unsupported synthetic action');
const account=doc.accounts.find(a=>a.username===username);assert.ok(account);
const cookies=new Map();
async function req(method,route,body){
 const res=await fetch(new URL('/api'+route,url),{method,headers:{Origin:url.origin,'Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'X-CSRF-Token':decodeURIComponent(cookies.get('kapi_csrf')||'')},...(body===undefined?{}:{body:JSON.stringify(body)})});
 for(const line of res.headers.getSetCookie()){const pair=line.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1));}
 const value=await res.json();if(!res.ok)throw Error(method+' '+route+' returned '+res.status+' '+String(value.error||'').slice(0,120));
 return {status:res.status,value};
}
const login=await req('POST','/auth/login',{identifier:username,password:account.password});assert.equal(login.value.requiresMfa,true);
const mfa=await req('POST','/auth/mfa/verify',{code:account.recoveryCodes[index]});assert.equal(mfa.value.user.businessRole,account.role);
if(action==='directive'){
 const {value:{projects}}=await req('GET','/projects');const p=projects.find(x=>x.name==='UAT Synthetic allocation project')||projects.find(x=>x.name==='UAT Synthetic service project');assert.ok(p);
 const {value:{assignees}}=await req('GET','/auth/task-assignees');const people=assignees.find(a=>a.name==='UAT Chief People Officer'),creative=assignees.find(a=>a.name==='UAT Creative Staff');assert.ok(people&&creative);
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const r=await req('POST','/resources/directives',{projectId:p.id,assigneeId:people.id,expectedUpdatedAt:new Date(p.updatedAt).toISOString(),allocations:[{memberId:creative.id,memberName:creative.name,allocationPercent:20,startDate:day,endDate:day}]});assert.equal(r.status,201);console.log(JSON.stringify({action,status:r.status,directiveId:r.value.directive.id,at:new Date().toISOString()}));
}else if(action==='qualify'){
 const {value:{leads}}=await req('GET','/sales/workspace?view=leads&page=1&pageSize=20');const lead=leads.find(l=>l.fullName==='UAT prospect for sales');assert.ok(lead);
 const r=await req('PUT','/sales/leads/'+encodeURIComponent(lead.id)+'/qualification',{decision:'qualified',need:'Concurrent UAT recorded need',scope:'Concurrent UAT recorded scope',nextStep:'Concurrent UAT recorded step',version:lead.qualificationVersion});assert.equal(r.status,200);console.log(JSON.stringify({action,status:r.status,leadId:lead.id,qualification:r.value.qualification,at:new Date().toISOString()}));
}else if(action==='expense'){
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const r=await req('POST','/finance/expenses',{description:'UAT live expense '+crypto.randomUUID().slice(0,8),type:'OpEx',category:'Software & Cloud',amount:2000000,currency:'IDR',date:day,paymentStatus:'unpaid',evidenceReference:'Synthetic UAT evidence',idempotencyKey:'uat-live-'+crypto.randomUUID()});assert.equal(r.status,200);console.log(JSON.stringify({action,status:r.status,id:r.value.expense.id,description:r.value.expense.description,at:new Date().toISOString()}));
}else if(action==='inspect'){
 const [center,notice]=await Promise.all([req('GET','/finance/approval-center'),req('GET','/notifications')]);console.log(JSON.stringify({action,pending:center.value.items.length,unread:notice.value.unread,at:new Date().toISOString()}));
}
