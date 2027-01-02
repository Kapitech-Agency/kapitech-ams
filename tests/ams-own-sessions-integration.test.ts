import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';

test('Own sessions inventory and revocation: scoped opaque references, CSRF/MFA, atomic audit and live-stream termination',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');
 if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {hashSessionToken}=await import('../server/db.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='sessions-'+crypto.randomUUID(),ids=[prefix+'-owner',prefix+'-other',prefix+'-unenrolled'];
 const app=express();app.use(express.json());app.use('/api',apiRouter);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
 const controllers:AbortController[]=[];
 const headers=(token:string,csrf=true)=>({Cookie:'kapi_session='+token+'; kapi_csrf=fixture',...(csrf?{'X-CSRF-Token':'fixture'}:{}),'Content-Type':'application/json'});
 const request=(token:string,path:string,id?:string,csrf=true)=>fetch(base+path,{headers:headers(token,csrf),...(id!==undefined?{method:'POST',body:JSON.stringify({id})}:{})});
 const inspect=async(r:Response,status:number)=>{const body=await r.json();assert.equal(r.status,status,JSON.stringify(body));return body};
 try{
  for(let i=0;i<ids.length;i++)await auth.createUser({id:ids[i],name:'Synthetic session account',username:ids[i],email:ids[i]+'@example.test',passwordHash:'fixture',salt:'fixture',role:'Creative Staff',businessRole:'Creative Staff',...ACCESS_PROFILES['Creative Staff'],mfaEnabled:i!==2,status:'active',lastLogin:'',createdAt:new Date().toISOString()});
  const owner=(await auth.findUserById(ids[0]))!,other=(await auth.findUserById(ids[1]))!,unenrolled=(await auth.findUserById(ids[2]))!;
  const current=(await createSession(owner,'127.0.0.1','Windows Chrome/130 secret-current')).token;
  const target=(await createSession(owner,'127.0.0.1','Android Firefox/130 secret-target')).token;
  const another=(await createSession(owner,'127.0.0.1','Linux Chrome/130 secret-another')).token;
  const foreign=(await createSession(other,'127.0.0.1','Macintosh Safari/17 secret-foreign')).token;
  const noMfa=(await createSession(unenrolled,'127.0.0.1','fixture')).token;
  const expired=crypto.randomBytes(32).toString('hex'),idle=crypto.randomBytes(32).toString('hex'),challenge=crypto.randomBytes(32).toString('hex');
  await db.query("INSERT INTO sessions(token_hash,user_id,created_at,last_activity_at,expires_at,remember_me,user_agent,kind) VALUES($1,$4,now()-interval '2 hours',now()-interval '2 hours',now()-interval '1 minute',false,'secret-expired','session'),($2,$4,now()-interval '2 hours',now()-interval '2 hours',now()+interval '1 hour',false,'secret-idle','session'),($3,$4,now(),now(),now()+interval '5 minutes',false,'secret-challenge','mfa')",[hashSessionToken(expired),hashSessionToken(idle),hashSessionToken(challenge),owner.id]);
  assert.equal((await fetch(base+'/auth/sessions')).status,401);
  await inspect(await request(noMfa,'/auth/sessions'),403);
  await inspect(await request(expired,'/auth/sessions'),401);
  await inspect(await request(idle,'/auth/sessions'),401);
  await inspect(await request(challenge,'/auth/sessions'),401);
  const response=await request(current,'/auth/sessions');assert.equal(response.headers.get('cache-control'),'no-store');
  const list=(await inspect(response,200)).sessions;assert.equal(list.length,3);assert.equal(list.filter((x:any)=>x.current).length,1);
  assert.equal(list[0].device,'Chrome · Windows');const targetRow=list.find((x:any)=>x.device==='Firefox · Android');assert.ok(targetRow);assert.equal(targetRow.current,false);
  for(const row of list){assert.deepEqual(Object.keys(row).sort(),['createdAt','current','device','expiresAt','id','lastActivityAt']);assert.match(row.id,/^[a-f0-9]{64}$/);assert.ok(![current,target,another,foreign].some(tok=>row.id===tok||row.id===hashSessionToken(tok)));}
  assert.doesNotMatch(JSON.stringify(list),/secret-|127\.0\.0\.1|token_hash|user_id|user_agent/);
  const otherList=(await inspect(await request(foreign,'/auth/sessions'),200)).sessions;assert.equal(otherList.length,1);
  await inspect(await request(current,'/auth/sessions/revoke','wrong'),400);
  await inspect(await request(current,'/auth/sessions/revoke',targetRow.id,false),403);
  await inspect(await request(current,'/auth/sessions/revoke',list[0].id),409);
  await inspect(await request(current,'/auth/sessions/revoke',otherList[0].id),404);
  await inspect(await request(foreign,'/auth/sessions/revoke',targetRow.id),404);
  const alternateList=(await inspect(await request(another,'/auth/sessions'),200)).sessions;
  assert.notEqual(alternateList.find((x:any)=>x.device==='Firefox · Android').id,targetRow.id);
  await inspect(await request(another,'/auth/sessions/revoke',targetRow.id),404);
  const ctrl=new AbortController();controllers.push(ctrl);
  const stream=await fetch(base+'/live/workspace',{headers:headers(target),signal:ctrl.signal});
  assert.equal(stream.status,200);const reader=stream.body!.getReader(),decoder=new TextDecoder();let streamText='';
  const readStream=(async()=>{try{while(true){const v=await reader.read();if(v.done)break;streamText+=decoder.decode(v.value,{stream:true});}}catch{}})();
  async function waitFor(predicate:()=>boolean){const deadline=Date.now()+15000;while(!predicate()&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));assert.ok(predicate(),'Timed out waiting for SSE');}
  await waitFor(()=>streamText.includes('data:'));
  const concurrent=await Promise.all([request(current,'/auth/sessions/revoke',targetRow.id),request(current,'/auth/sessions/revoke',targetRow.id)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,404]);const success=await concurrent.find(r=>r.status===200)!.json();assert.equal(success.sessions.length,2);
  await waitFor(()=>streamText.includes('event: session-ended'));
  ctrl.abort();await readStream;
  await inspect(await request(target,'/auth/sessions'),401);
  await inspect(await request(current,'/auth/sessions/revoke',targetRow.id),404);
  assert.equal((await inspect(await request(current,'/auth/sessions'),200)).sessions.length,2);
  assert.equal((await inspect(await request(foreign,'/auth/sessions'),200)).sessions.length,1);
  const audit=(await db.query("SELECT action,details,actor_user_id,ip,user_agent FROM audit_logs WHERE actor_user_id=$1 AND action='OTHER_SESSION_REVOKED'",[owner.id])).rows;
  assert.equal(audit.length,1);assert.doesNotMatch(JSON.stringify(audit),/secret-|\b[a-f0-9]{64}\b/);
  assert.equal((await db.query("SELECT count(*)::int n FROM sessions WHERE token_hash=$1",[hashSessionToken(target)])).rows[0].n,0);
  assert.equal((await db.query("SELECT count(*)::int n FROM sessions WHERE token_hash=$1",[hashSessionToken(challenge)])).rows[0].n,1);
 }finally{
  controllers.forEach(c=>c.abort());await new Promise<void>(r=>server.close(()=>r()));
  await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();
 }
});
