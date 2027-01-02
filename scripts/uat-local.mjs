#!/usr/bin/env node
/** Launch the existing AMS candidate in a fresh private loopback test cluster.
 * Never uses a real database, credentials, .env, deploy or external provider.
 * Execute from repository root: node scripts/uat-local.mjs
 * Requires Node 22, npm ci, PostgreSQL 17 binaries (PG_TEST_BIN_DIR).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import net from 'node:net';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const exec=promisify(execFile);
const cwd=process.cwd(),win=process.platform==='win32',compiled=process.argv.includes('--compiled-runtime');
if(compiled&&win)throw Error('Compiled production TLS rehearsal currently requires Linux and OpenSSL.');
if(process.argv.includes('--compiled-security')!==compiled||compiled&&process.argv.includes('--recovery-smoke'))throw Error('Use --compiled-runtime --compiled-security together, separately from the cold recovery drill.');
const bin=process.env.PG_TEST_BIN_DIR;
if(!bin||!/^22\./.test(process.versions.node))throw Error('UAT requires Node.js 22 and PG_TEST_BIN_DIR pointing to PostgreSQL 17 binaries.');
try{await fs.access(path.join(cwd,'.env'));throw Error('Remove or isolate .env before UAT; no real configuration may be loaded.');}catch(e){if(e.code!=='ENOENT')throw e;}
try{await fs.access(path.join(cwd,'dist','index.html'));}catch{throw Error('Build the approved UAT frontend with npm run build before starting the isolated cluster.');}
const pg=path.resolve(bin),pgExe=(name)=>path.join(pg,name+(win?'.exe':''));
for(const name of ['initdb','postgres','pg_ctl'])await fs.access(pgExe(name));
const root=await fs.mkdtemp(path.join(os.tmpdir(),'kapitech-ams-uat-'));
const id=crypto.randomBytes(6).toString('hex'),dbName='ams_uat_'+id+'_test',password=crypto.randomBytes(24).toString('hex');
const passwordFile=path.join(root,'pg-password'),data=path.join(root,'app'),cluster=path.join(root,'pg');
await fs.writeFile(path.join(root,'ISOLATED-UAT-MARKER'),'KAPITECH-SYNTHETIC-UAT:'+id+'\n',{mode:0o600});
await fs.writeFile(passwordFile,password+'\n',{mode:0o600});await fs.mkdir(data,{mode:0o700});
async function port(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r);});const p=s.address().port;await new Promise(r=>s.close(r));return p;}
const pgport=await port(),appport=await port(),url='http://127.0.0.1:'+appport;
const env={PATH:process.env.PATH,HOME:root,USERPROFILE:root,SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:root,TMP:root,LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH,LANG:process.env.LANG,
 NODE_ENV:'test',APP_URL:url,PORT:String(appport),KAPITECH_UAT_MODE:'isolated',KAPITECH_UAT_STATIC_BUILD:'1',KAPITECH_UAT_ROOT:root,KAPITECH_DATA_DIR:data,KAPITECH_DATA_SOURCE:'postgres',
 KAPITECH_POSTGRES_URL:'postgresql://postgres:'+password+'@127.0.0.1:'+pgport+'/'+dbName,KAPITECH_POSTGRES_SSL:'disable',KAPITECH_DOCUMENT_STORAGE_PROVIDER:'local',
 KAPITECH_DATA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),KAPITECH_FINANCE_APPROVAL_OWNER_ID:'uat-'+id,
 MANDIRI_ENABLED:'false',MANDIRI_ENVIRONMENT:'disabled',KAPITECH_UAT_KPI_FIXTURES:process.argv.includes('--kpi-fixtures')?'1':'0',KAPITECH_UAT_ALLOCATION_FIXTURES:process.argv.includes('--allocation-fixtures')?'1':'0',KAPITECH_UAT_REMAINING_FIXTURES:process.argv.includes('--remaining-fixtures')?'1':'0'};
let postgresStarted=false,app,stopping=false,activeCluster=cluster;
async function pgControl(args){
 if(!win)return exec(pgExe('pg_ctl'),args,{cwd,env,timeout:45000});
 return new Promise((resolve,reject)=>{const child=spawn(pgExe('pg_ctl'),args,{cwd,env,stdio:'ignore',windowsHide:true});const timer=setTimeout(()=>{child.kill();reject(Error('Isolated pg_ctl timeout'));},45000);child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Isolated pg_ctl exited '+code))})});
}
async function assertPrivateUatRoot(){const actual=await fs.realpath(root),parent=await fs.realpath(os.tmpdir());if(path.dirname(actual).toLowerCase()!==parent.toLowerCase()||!path.basename(actual).startsWith('kapitech-ams-uat-')||await fs.readFile(path.join(root,'ISOLATED-UAT-MARKER'),'utf8')!=='KAPITECH-SYNTHETIC-UAT:'+id+'\n')throw Error('Refusing cleanup outside synthetic UAT root');}
// A fresh private test CA and leaf are used only by this isolated child.
async function prepareTestTls(){
 if(!compiled)return '';
 await assertPrivateUatRoot();
 const dir=path.join(root,'tls');await fs.mkdir(dir,{mode:0o700});
 const caKey=path.join(dir,'ca.key'),ca=path.join(dir,'ca.crt'),serverKey=path.join(cluster,'server.key'),csr=path.join(dir,'server.csr'),serverCert=path.join(cluster,'server.crt'),ext=path.join(dir,'server.ext');
 const run=async args=>exec('openssl',args,{cwd,env,timeout:15000,maxBuffer:1024*1024});
 await run(['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','2','-subj','/CN=Isolated AMS test CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign','-keyout',caKey,'-out',ca]);
 await run(['req','-newkey','rsa:2048','-nodes','-sha256','-subj','/CN=127.0.0.1','-keyout',serverKey,'-out',csr]);
 await fs.writeFile(ext,'subjectAltName=IP:127.0.0.1,DNS:localhost\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n',{mode:0o600});
 await run(['x509','-req','-in',csr,'-CA',ca,'-CAkey',caKey,'-CAcreateserial','-days','2','-sha256','-extfile',ext,'-out',serverCert]);
 await fs.chmod(serverKey,0o600);await fs.chmod(caKey,0o600);
 env.KAPITECH_POSTGRES_SSL='require';env.KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED='true';env.NODE_EXTRA_CA_CERTS=ca;
 return ' -c ssl=on -c ssl_cert_file=server.crt -c ssl_key_file=server.key';
}
const log=await fs.open(path.join(root,'ams.log'),'a',0o600);
async function stopApp(){
 if(app&&app.exitCode===null&&app.signalCode===null){
  const child=app;await new Promise(resolve=>{const timer=setTimeout(()=>child.kill('SIGKILL'),3500);child.once('exit',()=>{clearTimeout(timer);resolve();});child.kill('SIGTERM');});
 }
}
async function stopCluster(){
 if(postgresStarted){await assertPrivateUatRoot();try{await fs.access(path.join(activeCluster,'postmaster.pid'));await pgControl(['-D',activeCluster,'-m','fast','-w','-t','30','stop']);}catch(e){if(e.code!=='ENOENT')throw e;}postgresStarted=false;}
}
async function stop(){
 if(stopping)return;stopping=true;
 await stopApp();await stopCluster();
 await log.close().catch(()=>{});
 console.log('UAT stopped. Private synthetic data retained at:',root);
}
function wait(ms){return new Promise(r=>setTimeout(r,ms));}
async function smoke(recoveryIndex=7,selectedOverride){
 const {accounts}=JSON.parse(await fs.readFile(path.join(root,'UAT-ACCOUNTS.json'),'utf8'));
 assert.equal(accounts.length,11);
 const selected=selectedOverride|| (process.argv.includes('--smoke-technical')?['uat-technical']:['uat-ceo','uat-admin','uat-exec','uat-cto','uat-finance','uat-people','uat-sales','uat-sales2','uat-creative','uat-it']);
 let passed=0;
 for(const username of selected){
  const account=accounts.find(x=>x.username===username),cookies=new Map();
  async function req(route,body){
   const res=await fetch(url+'/api'+route,{method:body?'POST':'GET',headers:{Origin:url,'Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'X-CSRF-Token':decodeURIComponent(cookies.get('kapi_csrf')||'')},...(body?{body:JSON.stringify(body)}:{})});
   for(const line of res.headers.getSetCookie()){const nameValue=line.split(';')[0];const i=nameValue.indexOf('=');cookies.set(nameValue.slice(0,i),nameValue.slice(i+1));}
   return {status:res.status,body:await res.json()};
  }
  const signin=await req('/auth/login',{identifier:account.username,password:account.password});
  assert.equal(signin.status,200);assert.equal(signin.body.requiresMfa,true);
  const mfa=await req('/auth/mfa/verify',{code:account.recoveryCodes[recoveryIndex]});
  assert.equal(mfa.status,200);assert.equal(mfa.body.user.businessRole,account.role);
  const me=await req('/auth/me');assert.equal(me.status,200);assert.equal(me.body.user.mfaEnabled,true);
  const personal=await req('/dashboard/personal');assert.equal(personal.status,200);
  const approval=await req('/finance/approval-center');assert.equal(approval.status,username==='uat-ceo'?200:403);
  if(username.startsWith('uat-sales')){
   const leads=await req('/sales/leads');assert.equal(leads.status,200);assert.equal(leads.body.leads.length,1);
   assert.match(JSON.stringify(leads.body.leads),new RegExp('UAT prospect for '+(username==='uat-sales2'?'sales2':'sales')+'"'));
   const wrong=await req('/system/integration-diagnostics');assert.equal(wrong.status,403);
  }
  if(username==='uat-technical'){assert.equal((await req('/system/integration-diagnostics')).status,200);for(const route of ['/finance/invoices','/sales/workspace','/projects','/system/security/status','/auth/users'])assert.equal((await req(route)).status,403);}
  if(username==='uat-ceo'){const kopra=await req('/integrations/kopra/preparation');assert.equal(kopra.status,200);assert.equal(kopra.body.networkEnabled,false);}
  passed++;
 }
 console.log(JSON.stringify({status:'UAT-smoke-verified',syntheticAccounts:accounts.length,loginAndMfaScenarios:passed,ownerOnlyApproval:true,salesScope:true,kopraDisabled:true,productionReady:false}));
}

async function recoverySmoke(){
 if(win)throw Error('Cloud physical recovery drill requires Linux and tar; the Windows UAT launcher is unchanged.');
 await assertPrivateUatRoot();
 const {runCloudRecoveryDrill}=await import('./uat-cloud-recovery-drill.mjs');
 await runCloudRecoveryDrill({root,cluster,data,env,url,cwd,exec,stopApp,stopCluster,pgControl,appLogFd:log.fd,
  launchRecovered:async (newCluster,newData)=>{
   activeCluster=newCluster;env.KAPITECH_DATA_DIR=newData;postgresStarted=true;
   await pgControl(['-D',activeCluster,'-l',path.join(root,'postgres-recovered.log'),'-o','-h 127.0.0.1 -p '+pgport+" -c unix_socket_directories=''","-w","-t","30","start"]);
  },
  startApp:async()=>{
   app=spawn(process.execPath,process.argv.includes('--compiled-runtime')?['dist/server.cjs']:['--import','tsx','server.ts'],{env,cwd,stdio:['ignore',log.fd,log.fd]});
   for(let i=0;i<120;i++){if(app.exitCode!==null)break;try{const res=await fetch(url+'/api/health/ready');if(res.ok)return;}catch{}await wait(500);}
   throw Error('Recovered UAT app did not become ready.');
  },smoke:()=>smoke(5,['uat-finance','uat-sales'])
 });
}
try{
 const {stdout:version}=await exec(pgExe('postgres'),['--version'],{env,cwd,timeout:5000});
 if(!/\b17\./.test(version))throw Error('PostgreSQL 17 is required.');
 await exec(pgExe('initdb'),['-D',cluster,'--no-locale','--encoding=UTF8','--auth=scram-sha-256','-U','postgres','--pwfile='+passwordFile],{env,cwd,timeout:60000});
 await fs.unlink(passwordFile);
 const tlsOptions=await prepareTestTls();
 postgresStarted=true;await pgControl(['-D',cluster,'-l',path.join(root,'postgres.log'),'-o','-h 127.0.0.1 -p '+pgport+(win?'':" -c unix_socket_directories=''")+tlsOptions,'-w','-t','30','start']);
 const {Client}=await import('pg');const c=new Client({connectionString:env.KAPITECH_POSTGRES_URL.replace('/'+dbName,'/postgres')});
 await c.connect();try{await c.query('CREATE DATABASE "'+dbName+'"');}finally{await c.end();}
 await exec(process.execPath,['--import','tsx','scripts/postgres-migrate.ts'],{env,cwd,timeout:60000,maxBuffer:4*1024*1024});
 await exec(process.execPath,['--import','tsx','scripts/uat-seed.ts'],{env,cwd,timeout:60000});
 app=spawn(process.execPath,process.argv.includes('--compiled-runtime')?['dist/server.cjs']:['--import','tsx','server.ts'],{env,cwd,stdio:['ignore',log.fd,log.fd]});
 let ready=false;
 for(let i=0;i<120;i++){if(app.exitCode!==null)break;try{const res=await fetch(url+'/api/health/ready');if(res.ok){ready=true;break;}}catch{}await wait(500);}
 if(!ready)throw Error('UAT app did not become ready. Check private local logs.');
 await fs.writeFile(path.join(root,'SESSION.json'),JSON.stringify({url,root,synthetic:true,productionReady:false},null,2),{mode:0o600});
 console.log('UAT READY '+url);console.log('Synthetic accounts (private file): '+path.join(root,'UAT-ACCOUNTS.json'));
 console.log('Keep this terminal open; Ctrl+C stops UAT. Never enter production information.');
 if(process.argv.includes('--compiled-security')){assert.ok(compiled);await (await import('./uat-compiled-security.mjs')).compiledSecurityCheck({root,env,url,cwd,exec});await stop();await assertPrivateUatRoot();await fs.rm(root,{recursive:true,force:true});process.exit(0);}
 if(process.argv.includes('--recovery-smoke')||process.argv.includes('--smoke')||process.argv.includes('--smoke-technical')){if(process.argv.includes('--recovery-smoke'))await recoverySmoke();else await smoke();await stop();await assertPrivateUatRoot();await fs.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:300});process.exit(0);}
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,async()=>{await stop();process.exit(0);});
 await new Promise((resolve)=>app.once('exit',resolve));await stop();
}catch(e){await stop();throw e;}
