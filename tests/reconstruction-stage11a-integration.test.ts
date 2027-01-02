import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};
const publicRoutes=new Set(['POST /auth/login','POST /auth/firebase-login','POST /auth/mfa/verify','POST /leads/submit','POST /leads/resume-upload','POST /leads/brief-upload','GET /cms/services','GET /cms/projects','GET /cms/testimonials','GET /cms/careers','GET /cms/public-settings','GET /cms/insights','GET /cms/insights/sitemap.xml','GET /cms/insights/:slug','GET /cms/insight-categories','GET /cms/insight-authors','GET /cms/insight-tags']);
function totp(secret:string){
 const a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,val=0;const bytes:number[]=[];
 for(const c of secret){val=(val<<5)|a.indexOf(c);bits+=5;if(bits>=8){bits-=8;bytes.push((val>>>bits)&255);}}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const hash=crypto.createHmac('sha1',Buffer.from(bytes)).update(counter).digest(),off=hash[hash.length-1]&15;
 return String((hash.readUInt32BE(off)&0x7fffffff)%1000000).padStart(6,'0');
}
test('Stage 11A runtime anonymous perimeter, concurrent credential/MFA changes, expiry and sanitized denial audit',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY ||=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession,issueMfaChallenge,preparePassword,verifyPasswordForUser}=await import('../server/auth.ts');const {hashSessionToken}=await import('../server/db.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s11a-'+crypto.randomUUID(),user=prefix+'-active',setup=prefix+'-setup',staff=prefix+'-staff',ids=[user,setup,staff],old='Fixture-Old-Password-2026',next1='Fixture-New-Password-A',next2='Fixture-New-Password-B',secretMarker='sensitive-url-'+crypto.randomUUID();let server:import('node:http').Server|undefined;
 try{
  const prepared=preparePassword(old);
  for(const id of ids)await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,password_algorithm,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,$3,$4,$5,$6,$7,'Fixture','active',$8)",[id,id+'@example.test',prepared.passwordHash,prepared.salt,prepared.passwordAlgorithm,id===staff?'Employee':'Master',id===staff?'Employee':'Master',id!==setup]);
  const app=express();app.set('trust proxy','loopback');app.use(express.json());app.use('/api',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server!.listening?r():server!.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';
  const routes=(apiRouter as any).stack.flatMap((layer:any)=>layer.route?Object.keys(layer.route.methods).filter(m=>layer.route.methods[m]).map(m=>({method:m.toUpperCase(),path:layer.route.path})):[]).filter((r:any)=>typeof r.path==='string'&&!publicRoutes.has(r.method+' '+r.path));
  assert.ok(routes.length>=170,'runtime route coverage too low');
  for(const route of routes){const p=route.path.replace(/:[A-Za-z0-9_]+/g,'stage11a-fixture');const response=await fetch(base+p,{method:route.method,headers:{'Content-Type':'application/json'},...(['GET','HEAD'].includes(route.method)?{}:{body:'{}'})});assert.equal(response.status,401,route.method+' '+route.path);await response.arrayBuffer();}
  t.diagnostic('Anonymous private route methods verified: '+routes.length);
  const snapshot=(await auth.findUserById(user))!,token1=(await createSession(snapshot,'127.0.0.1','fixture')).token!,token2=(await createSession(snapshot,'127.0.0.1','fixture')).token!;
  const headers=(token:string)=>({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json','X-Forwarded-For':'192.0.2.11'});
  const post=(p:string,token:string,body:object)=>fetch(base+p,{method:'POST',headers:headers(token),body:JSON.stringify(body)});
  const results=await Promise.all([post('/auth/change-password',token1,{currentPassword:old,newPassword:next1}),post('/auth/change-password',token2,{currentPassword:old,newPassword:next2})]);assert.equal(results.filter(r=>r.status===200).length,1,JSON.stringify(results.map(r=>r.status)));
  const winner=results[0].status===200?token1:token2,loser=winner===token1?token2:token1,newPassword=winner===token1?next1:next2;
  const current=(await auth.findUserById(user))!;assert.equal(verifyPasswordForUser(newPassword,current),true);assert.equal(verifyPasswordForUser(old,current),false);
  assert.equal((await fetch(base+'/auth/me',{headers:headers(loser)})).status,401);assert.equal((await fetch(base+'/auth/me',{headers:headers(winner)})).status,200);
  await assert.rejects(createSession(snapshot,'127.0.0.1','fixture'),/AUTH_CREDENTIAL_STATE_CHANGED/);await assert.rejects(issueMfaChallenge(user,false,snapshot),/AUTH_CREDENTIAL_STATE_CHANGED/);
  const expired=(await createSession(current,'127.0.0.1','fixture')).token!;await db.query("UPDATE sessions SET expires_at=NOW()-interval '1 second' WHERE token_hash=$1",[hashSessionToken(expired)]);assert.equal((await fetch(base+'/auth/me',{headers:headers(expired)})).status,401);
  const idle=(await createSession(current,'127.0.0.1','fixture')).token!;await db.query("UPDATE sessions SET last_activity_at=NOW()-interval '2 hours' WHERE token_hash=$1",[hashSessionToken(idle)]);assert.equal((await fetch(base+'/auth/me',{headers:headers(idle)})).status,401);
  await db.query("UPDATE users SET status='suspended' WHERE id=$1",[user]);assert.equal((await fetch(base+'/auth/me',{headers:headers(winner)})).status,401);await assert.rejects(createSession(current,'127.0.0.1','fixture'),/AUTH_CREDENTIAL_STATE_CHANGED/);
  const firstSetup=(await createSession((await auth.findUserById(setup))!,'127.0.0.1','fixture')).token!;
  const start=await post('/auth/mfa/setup/start',firstSetup,{});assert.equal(start.status,200);const {secret}=await start.json();const code=totp(secret);
  const complete=await Promise.all([post('/auth/mfa/setup/verify',firstSetup,{code}),post('/auth/mfa/setup/verify',firstSetup,{code})]);assert.equal(complete.filter(r=>r.status===200).length,1,JSON.stringify(complete.map(r=>r.status)));
  const recovery=await complete.find(r=>r.status===200)!.json();assert.equal(recovery.mfaRecoveryCodes.length,8);assert.equal((await auth.findUserById(setup))!.mfaRecoveryCodeHashes.length,8);assert.equal((await post('/auth/mfa/setup/start',firstSetup,{})).status,409);
  const ordinary=(await createSession((await auth.findUserById(staff))!,'127.0.0.1','fixture')).token!;
  for(const p of ['/finance/metrics','/people/reports','/cms/careers/applicants','/system/integration-diagnostics','/audit-logs'])assert.equal((await fetch(base+p+'?private='+secretMarker,{headers:headers(ordinary)})).status,403,p);
  let audited:any[]=[];for(let attempt=0;attempt<20;attempt++){audited=(await db.query("SELECT details FROM audit_logs WHERE actor=$1 AND action='ACCESS_DENIED'",[staff])).rows;if(audited.length>=4)break;await new Promise(r=>setTimeout(r,50));}
  assert.ok(audited.length>=3);assert.equal(JSON.stringify(audited).includes(secretMarker),false);
  assert.ok(audited.some(r=>r.details.includes('GET /finance/metrics')));
  assert.equal(Number((await db.query("SELECT count(*) FROM audit_logs WHERE actor=$1 AND action='PASSWORD_CHANGED'",[user])).rows[0].count),1);
  assert.equal(Number((await db.query("SELECT count(*) FROM audit_logs WHERE actor=$1 AND action='MFA_ENABLED'",[setup])).rows[0].count),1);
 }finally{
  if(server)await new Promise<void>(r=>server!.close(()=>r()));await db.query('DELETE FROM sessions WHERE user_id=ANY($1)',[ids]);await db.query('DELETE FROM users WHERE id=ANY($1)',[ids]);await db.query("DELETE FROM security_rate_limits WHERE bucket_key LIKE 'public:192.0.2.11:%'");await closePostgresPool();
 }
});
