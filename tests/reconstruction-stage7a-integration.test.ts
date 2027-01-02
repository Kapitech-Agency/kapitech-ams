import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';

function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}

test('reconstructed Stage 7A: actual PostgreSQL MFA consumption, rollback and audit chain integrity',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 process.env.KAPITECH_DATA_ENCRYPTION_KEY ||=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {postgresAuditLogRepository:audit}=await import('../server/postgres-audit-log-repository.ts');
 const {issueMfaChallenge,completeMfaLogin,generateMfaSecret,hashMfaRecoveryCode,consumeMfaChallenge}=await import('../server/auth.ts');
 const {hashSessionToken}=await import('../server/db.ts');
 const pg=getPostgresPool(),id='reconstruction-mfa-'+crypto.randomUUID();
 const codes=Array.from({length:4},()=>crypto.randomBytes(8).toString('hex').toUpperCase());
 const complete=(challenge:string,code:string)=>completeMfaLogin(challenge,code,'127.0.0.1','isolated',u=>({action:'LOGIN_SUCCESS',actor:u.username,actorRole:u.role,actorUserId:u.id,details:'Synthetic MFA success',severity:'info'}));
 try {
  const {encryptSecret}=await import('../server/secret-crypto.ts');
  await pg.query(`INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,mfa_enabled,mfa_secret,mfa_recovery_code_hashes,division,status)
   VALUES($1,$1,$1,$2,'fixture','fixture','Fixture','Operations','{}',true,$3,$4,'Operations','active')`,[id,id+'@example.test',encryptSecret(generateMfaSecret()),JSON.stringify(codes.map(hashMfaRecoveryCode))]);
  await t.test('one challenge and one recovery code cannot authenticate twice',async()=>{
   const challenge=await issueMfaChallenge(id,false);
   const results=await Promise.all([complete(challenge,codes[0]),complete(challenge,codes[0])]);
   assert.deepEqual(results.map(r=>r.status).sort(),['expired','success']);
   const one=await issueMfaChallenge(id,false),two=await issueMfaChallenge(id,false);
   const separate=await Promise.all([complete(one,codes[1]),complete(two,codes[1])]);
   assert.deepEqual(separate.map(r=>r.status).sort(),['invalid','success']);
   assert.deepEqual((await auth.findUserById(id))?.mfaRecoveryCodeHashes,codes.slice(2).map(hashMfaRecoveryCode));
  });
  await t.test('failed atomic audit rolls back recovery consumption, challenge and session',async()=>{
   const challenge=await issueMfaChallenge(id,true);
   const before=(await pg.query("SELECT count(*)::int AS n FROM sessions WHERE user_id=$1 AND kind='session'",[id])).rows[0].n;
   const failure=t.mock.method(audit,'appendWithinTransaction',async()=>{throw Error('Synthetic audit failure');});
   try{await assert.rejects(complete(challenge,codes[2]),/Synthetic audit failure/);}finally{failure.mock.restore();}
   assert.ok(await auth.findSession(hashSessionToken(challenge)));
   assert.deepEqual((await auth.findUserById(id))?.mfaRecoveryCodeHashes,codes.slice(2).map(hashMfaRecoveryCode));
   assert.equal((await pg.query("SELECT count(*)::int AS n FROM sessions WHERE user_id=$1 AND kind='session'",[id])).rows[0].n,before);
   assert.equal((await complete(challenge,codes[2])).status,'success');
  });
  await t.test('one winner receives authenticated HTTP cookie; expiry and failed-attempt limit block challenge',async()=>{
   const challenge=await issueMfaChallenge(id,false);
   const express=(await import('express')).default,{apiRouter}=await import('../server/routes.ts');const app=express();app.use(express.json());app.use('/api',apiRouter);
   const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(server.listening)r();else{server.once('listening',r);server.once('error',j);}});
   try{
    const url='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api/auth/mfa/verify';
    const invoke=()=>fetch(url,{method:'POST',headers:{Cookie:'kapi_mfa_challenge='+challenge,'Content-Type':'application/json'},body:JSON.stringify({code:codes[3]})});
    const results=await Promise.all([invoke(),invoke()]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
    assert.equal(results.filter(r=>r.headers.getSetCookie().some(c=>c.startsWith('kapi_session='))).length,1);
   }finally{await new Promise<void>(r=>server.close(()=>r()));}
   let next=await issueMfaChallenge(id,false);
   for(let i=1;i<=5;i++){const r=await complete(next,'invalid');assert.equal(r.status,'invalid');if(r.status==='invalid')assert.equal(r.failedAttempts,i);}
   assert.equal((await complete(next,'invalid')).status,'expired');
   next=await issueMfaChallenge(id,false);await pg.query("UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE token_hash=$1",[hashSessionToken(next)]);assert.equal((await complete(next,'invalid')).status,'expired');
   next=await issueMfaChallenge(id,false);assert.equal((await Promise.all([consumeMfaChallenge(next),consumeMfaChallenge(next)])).filter(Boolean).length,1);
  });
  await t.test('valid CHAR-padded GENESIS and linked chain; deleted middle record or altered data is detected',async()=>{
   const entry=(details:string)=>({action:'SYNTHETIC_RECOVERY',actor:id,actorRole:'Fixture',details});
   await audit.append(entry('first'));const middle=await audit.append(entry('middle'));await audit.append(entry('last'));
   assert.equal((await audit.verifyChain()).valid,true);
   await pg.query('UPDATE audit_logs SET details=$2 WHERE id=$1',[middle.id,'altered']);assert.equal((await audit.verifyChain()).valid,false);
   await pg.query('UPDATE audit_logs SET details=$2 WHERE id=$1',[middle.id,'middle']);assert.equal((await audit.verifyChain()).valid,true);
   const deleted=(await pg.query('DELETE FROM audit_logs WHERE id=$1 RETURNING *',[middle.id])).rows[0];
   try{assert.equal((await audit.verifyChain()).valid,false);}finally{
    await pg.query('INSERT INTO audit_logs SELECT * FROM jsonb_populate_record(NULL::audit_logs,$1::jsonb)',[JSON.stringify(deleted)]);
   }
   assert.equal((await audit.verifyChain()).valid,true);
  });
 }finally{await pg.query('DELETE FROM sessions WHERE user_id=$1',[id]);await pg.query('DELETE FROM users WHERE id=$1',[id]);await closePostgresPool();}
});
