/** Cloud Linux-only, encrypted cold-snapshot full-service *synthetic* drill.
 * Uses only a fresh cluster/application launched by uat-local.mjs. Not a production
 * backup method, provider evidence, or substitute for an actual native pg_dump. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {Client} from 'pg';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const quote=v=>'"'+v.replaceAll('"','""')+'"';
const magic=Buffer.from('KAPI-UAT-COLD-V1:');
function encrypt(payload,key){
 const nonce=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,nonce);
 cipher.setAAD(magic);const body=Buffer.concat([cipher.update(payload),cipher.final()]);
 return Buffer.concat([magic,nonce,cipher.getAuthTag(),body]);
}
function decrypt(bytes,key,digest){
 assert.equal(sha(bytes),digest);assert.ok(bytes.subarray(0,magic.length).equals(magic));
 const d=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(magic.length,magic.length+12));
 d.setAAD(magic);d.setAuthTag(bytes.subarray(magic.length+12,magic.length+28));
 return Buffer.concat([d.update(bytes.subarray(magic.length+28)),d.final()]);
}
async function connect(url,fn){
 const c=new Client({connectionString:url,connectionTimeoutMillis:5000});await c.connect();
 try{return await fn(c);}finally{await c.end();}
}
async function snapshot(c){
 const tables=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
 const out={};
 for(const {tablename} of tables){
  const rows=(await c.query('SELECT to_jsonb(t)::text AS row FROM public.'+quote(tablename)+' t ORDER BY to_jsonb(t)::text')).rows;
  out[tablename]={rows:rows.length,sha:sha(JSON.stringify(rows))};
 }
 const seq={};for(const {sequencename} of (await c.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename")).rows){
  seq[sequencename]=(await c.query('SELECT last_value::text,is_called FROM public.'+quote(sequencename))).rows[0];
 }
 return {tables:out,sequences:seq};
}
export async function runCloudRecoveryDrill(ctx){
 const {root,cluster,data,env,url,cwd,exec,stopApp,stopCluster,launchRecovered,startApp,smoke}=ctx;
 assert.equal(process.platform,'linux');assert.equal(env.NODE_ENV,'test');assert.equal(env.KAPITECH_UAT_MODE,'isolated');
 assert.equal(env.KAPITECH_UAT_ROOT,root);assert.equal(await fs.realpath(root),root);
 assert.equal(path.dirname(root),await fs.realpath(os.tmpdir()));assert.match(path.basename(root),/^kapitech-ams-uat-/);
 assert.match(await fs.readFile(path.join(root,'ISOLATED-UAT-MARKER'),'utf8'),/^KAPITECH-SYNTHETIC-UAT:[a-f0-9]+\n$/);
 assert.equal(cluster,path.join(root,'pg'));assert.equal(data,path.join(root,'app'));
 for(const item of [cluster,data]){assert.equal(await fs.realpath(item),item);assert.ok((await fs.stat(item)).isDirectory());}
 const db=new URL(env.KAPITECH_POSTGRES_URL),appUrl=new URL(url);
 for(const u of [db,appUrl]){assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port);assert.notEqual(u.port,'5432');}
 assert.match(db.pathname,/^\/ams_uat_[a-f0-9]+_test$/);assert.equal(env.MANDIRI_ENABLED,'false');
 assert.equal(env.KAPITECH_DOCUMENT_STORAGE_PROVIDER,'local');
 const a=JSON.parse(await fs.readFile(path.join(root,'UAT-ACCOUNTS.json'),'utf8'));assert.equal(a.synthetic,true);
 async function login(username,index){
  const account=a.accounts.find(x=>x.username===username);assert.ok(account);
  const cookies=new Map();async function req(method,route,body,extra={}){
   const binary=Buffer.isBuffer(body);
   const res=await fetch(url+'/api'+route,{method,headers:{Origin:url,'Content-Type':binary?'application/pdf':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'X-CSRF-Token':decodeURIComponent(cookies.get('kapi_csrf')||''),...extra},...(body===undefined?{}:{body:binary?body:JSON.stringify(body)})});
   for(const line of res.headers.getSetCookie()){const pair=line.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1));}
   return {status:res.status,headers:res.headers,value:(res.headers.get('content-type')||'').includes('application/json')?await res.json():Buffer.from(await res.arrayBuffer())};
  }
  let r=await req('POST','/auth/login',{identifier:account.username,password:account.password});assert.equal(r.status,200);assert.equal(r.value.requiresMfa,true);
  r=await req('POST','/auth/mfa/verify',{code:account.recoveryCodes[index]});assert.equal(r.status,200);assert.equal(r.value.user.businessRole,account.role);return req;
 }
 // Establish realistic task/finance/document state via the supported API and fixtures.
 async function verifyCatalog(){
  const check=`import {getPostgresPool,closePostgresPool} from './server/postgres.ts';
import {inspectSchemaIsolation} from './server/postgres-schema-isolation.ts';
import {postgresAuditLogRepository} from './server/postgres-audit-log-repository.ts';
try{const schema=await inspectSchemaIsolation(getPostgresPool());const audit=await postgresAuditLogRepository.verifyChain();if(!schema.valid||!audit.valid)throw Error('Synthetic catalog or audit invalid');console.log(JSON.stringify({tables:schema.tableCount,rls:schema.rlsCount,auditChecked:audit.checked}));}finally{await closePostgresPool();}`;
  const {stdout}=await exec(process.execPath,['--import','tsx','--input-type=module','-e',check],{cwd,env,timeout:30000});
  return JSON.parse(stdout.trim().split('\n').at(-1));
 }
 const {stdout:fixture}=await exec(process.execPath,['scripts/uat-p3c-functional.mjs',root],{cwd,env:{...env,TMPDIR:os.tmpdir(),TEMP:os.tmpdir(),TMP:os.tmpdir()},timeout:60000});
 const doc=JSON.parse(fixture).document;
 const ceo=await login('uat-ceo',6);
 const original=await ceo('GET','/documents/'+doc.id+'/content');assert.equal(original.status,200);assert.equal(sha(original.value),doc.contentSha256);
 const approvals=await ceo('GET','/finance/approval-center');assert.equal(approvals.status,200);
 const financeHash=sha(JSON.stringify(approvals.value));
 const invoiceScope=await ceo('GET','/finance/invoices');assert.equal(invoiceScope.status,200);
 const kopra=await ceo('GET','/integrations/kopra/preparation');assert.equal(kopra.status,200);assert.equal(kopra.value.networkEnabled,false);
 // Stop writes; verify intact catalog and vault before shutting down the DB.
 await stopApp();
 const sourceCatalog=await verifyCatalog();
 const source=await connect(env.KAPITECH_POSTGRES_URL,async c=>{
  const result=await snapshot(c);
  const objects=(await c.query('SELECT storage_key,storage_sha256 FROM document_file_objects WHERE storage_key IS NOT NULL AND storage_sha256 IS NOT NULL ORDER BY storage_key')).rows;
  assert.ok(objects.length>=1);
  for(const o of objects){assert.match(o.storage_key,/^[a-f0-9]{64}$/);const b=await fs.readFile(path.join(data,'private-documents',o.storage_key+'.enc'));assert.equal(sha(b),o.storage_sha256);}
  return {result,objects};
 });
 await stopCluster();
 const backupStarted=performance.now(),archiveDir=path.join(root,'independent-media');await fs.mkdir(archiveDir,{mode:0o700});
 // Cold cluster physical snapshot is only portable to same PostgreSQL build/platform.
 // Tar stdout remains in process memory; disk media holds only authenticated ciphertext.
 const tar=(await exec('tar',['-C',root,'-czf','-','pg','app'],{cwd,encoding:'buffer',maxBuffer:96*1024*1024,timeout:60000,env})).stdout;
 const key=crypto.randomBytes(32);const encoded=encrypt(tar,key),digest=sha(encoded);
 const media=path.join(archiveDir,'snapshot.kapi');await fs.writeFile(media,encoded,{mode:0o600,flag:'wx'});
 tar.fill(0);encoded.fill(0);
 const fromMedia=await fs.readFile(media);assert.equal(sha(fromMedia),digest);
 assert.throws(()=>decrypt(fromMedia,crypto.randomBytes(32),digest));
 const modified=Buffer.from(fromMedia);modified[modified.length-1]^=1;assert.throws(()=>decrypt(modified,key,digest));
 const backupSeconds=(performance.now()-backupStarted)/1000;
 // No healthy source process; use a fresh directory and verify archive after receipt.
 const recoveryStarted=performance.now();
 const restore=path.join(root,'recovered');await fs.mkdir(restore,{mode:0o700});
 const decoded=decrypt(fromMedia,key,digest);key.fill(0);
 // The archive was constructed from this exact guarded root and verified ciphertext.
 const plain=path.join(restore,'restore.tar.gz');
 try{
  await fs.writeFile(plain,decoded,{mode:0o600,flag:'wx'});decoded.fill(0);
  await exec('tar',['-C',restore,'-xzf',plain,'--no-same-owner'],{cwd,env,timeout:60000});
 }finally{await fs.rm(plain,{force:true});}
 const restoredCluster=path.join(restore,'pg'),restoredData=path.join(restore,'app');
 for(const dir of [restoredCluster,restoredData])assert.equal(await fs.realpath(dir),dir);
 await launchRecovered(restoredCluster,restoredData);
 const restoredCatalog=await verifyCatalog();assert.deepEqual(restoredCatalog,sourceCatalog);
 const revoked=await connect(env.KAPITECH_POSTGRES_URL,async c=>{
  const parity=await snapshot(c);assert.deepEqual(parity,source.result);
  for(const o of source.objects)assert.equal(sha(await fs.readFile(path.join(restoredData,'private-documents',o.storage_key+'.enc'))),o.storage_sha256);
  const count=(await c.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n;assert.ok(count>0);await c.query('DELETE FROM sessions');
  assert.equal((await c.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n,0);return count;
 });
 await startApp();
 const loginHtml=await fetch(url+'/admin/login');assert.equal(loginHtml.status,200);
 assert.equal((await ceo('GET','/auth/me')).status,401); // original saved session is not accepted
 const newCeo=await login('uat-ceo',4);const approved=await newCeo('GET','/finance/approval-center');assert.equal(approved.status,200);
 // Record payload (not time_varying envelope) parity was already proven for every DB table.
 assert.equal(sha(JSON.stringify(approved.value)),financeHash);
 assert.equal((await newCeo('GET','/dashboard/personal')).status,200);
 const recoveredKopra=await newCeo('GET','/integrations/kopra/preparation');assert.equal(recoveredKopra.status,200);assert.equal(recoveredKopra.value.networkEnabled,false);
 const download=await newCeo('GET','/documents/'+doc.id+'/content');assert.equal(download.status,200);
 assert.deepEqual(download.value,original.value);assert.equal(download.headers.get('cache-control'),'private, no-store');
 for(const account of ['uat-it','uat-creative']){
  const req=await login(account,4);assert.equal((await req('GET','/documents/'+doc.id+'/content')).status,403);
  assert.equal((await req('GET','/dashboard/personal')).status,200);assert.equal((await req('GET','/finance/approval-center')).status,403);
 }
 // Five source sign-ins consumed half of the persistent 10/15m allowance.
 // Verify five fresh recovered sign-ins, then prove the restored rate bucket still rejects the next one.
 await smoke();
 const blockedAccount=a.accounts.find(x=>x.username==='uat-people');
 const throttled=await fetch(url+'/api/auth/login',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify({identifier:blockedAccount.username,password:blockedAccount.password})});
 assert.equal(throttled.status,429);
 const totalSeconds=(performance.now()-recoveryStarted)/1000;assert.ok(totalSeconds<3600);
 console.log(JSON.stringify({status:'cold-snapshot-full-service-recovered',synthetic:true,productionReady:false,archiveSha256:digest,encryptedBytes:fromMedia.length,coldBackupSeconds:backupSeconds,recoveredServiceSeconds:totalSeconds,tableCount:Object.keys(source.result.tables).length,rowCount:Object.values(source.result.tables).reduce((n,x)=>n+x.rows,0),sequenceCount:Object.keys(source.result.sequences).length,migrationCount:source.result.tables.schema_migrations.rows,documentObjects:source.objects.length,exactTableAndSequenceParity:true,auditChainRecordsVerified:restoredCatalog.auditChecked,rlsProtectedTables:restoredCatalog.rls,oldSessionsRevoked:revoked,oldSessionRejected:true,freshRoleSmoke:true,freshRoleLoginAndMfaCount:5,persistentLoginRateLimitVerified:true,financeApprovalPayloadIdentical:true,restoredPrivateDownloadByteIdentical:true,unrelatedPrivateDownloadDenied:2,wrongKeyAndTamperingRejected:true,sameVersionColdSnapshot:true,actualProductionRpoRtoVerified:false}));
}
