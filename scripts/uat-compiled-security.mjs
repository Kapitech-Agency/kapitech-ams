/** Actual compiled Node server, isolated fixture DB with verified TLS. Never a production target. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {Client} from 'pg';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const publicRoutes=new Set(['POST /auth/login','POST /auth/firebase-login','POST /auth/mfa/verify','POST /leads/submit','POST /leads/resume-upload','POST /leads/brief-upload','GET /cms/services','GET /cms/projects','GET /cms/testimonials','GET /cms/careers','GET /cms/public-settings','GET /cms/insights','GET /cms/insights/sitemap.xml','GET /cms/insights/:slug','GET /cms/insight-categories','GET /cms/insight-authors','GET /cms/insight-tags']);
export async function compiledSecurityCheck({root,env,url,cwd,exec}){
 assert.equal(env.NODE_ENV,'test');assert.equal(env.KAPITECH_UAT_MODE,'isolated');
 assert.equal(path.dirname(await fs.realpath(root)),await fs.realpath(os.tmpdir()));
 assert.match(path.basename(root),/^kapitech-ams-uat-/);
 assert.match(await fs.readFile(path.join(root,'ISOLATED-UAT-MARKER'),'utf8'),/^KAPITECH-SYNTHETIC-UAT:[a-f0-9]+\n$/);
 const base=new URL(url),db=new URL(env.KAPITECH_POSTGRES_URL);
 assert.equal(base.hostname,'127.0.0.1');assert.equal(db.hostname,'127.0.0.1');assert.match(db.pathname,/^\/ams_uat_[a-f0-9]+_test$/);assert.ok(db.port&&db.port!=='5432');assert.equal(env.KAPITECH_POSTGRES_SSL,'require');assert.equal(env.KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED,'true');
 async function http(route,init={}){return fetch(url+route,{...init,headers:{'X-Forwarded-Proto':'https',...init.headers},redirect:'manual'});}
 const loginPage=await http('/admin/login');assert.equal(loginPage.status,200);
 assert.equal(loginPage.headers.get('x-frame-options'),'DENY');assert.equal(loginPage.headers.get('x-content-type-options'),'nosniff');assert.equal(loginPage.headers.get('x-powered-by'),null);
 assert.match(loginPage.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(loginPage.headers.get('strict-transport-security'),/max-age=63072000/);
 assert.match(loginPage.headers.get('x-robots-tag'),/noindex/);assert.equal(sha(Buffer.from(await loginPage.arrayBuffer())),sha(await fs.readFile(path.join(cwd,'dist/index.html'))));
 const readiness=await http('/api/health/ready');assert.equal(readiness.status,200);assert.equal((await readiness.json()).services.dataSource,'postgres');
 const tls=new Client({connectionString:env.KAPITECH_POSTGRES_URL});await tls.connect();
 try{
  const {rows}=await tls.query("SELECT s.ssl,s.version FROM pg_stat_activity a JOIN pg_stat_ssl s ON s.pid=a.pid WHERE a.application_name='kapitech-ams' AND a.datname=current_database()");
  assert.ok(rows.length>0);assert.ok(rows.every(x=>x.ssl&&/^TLSv1\.[23]$/.test(x.version)));
 }finally{await tls.end();}
 const unauthorized=await http('/api/system/production-readiness');assert.equal(unauthorized.status,401);assert.equal(unauthorized.headers.get('cache-control'),'no-store');
 const unknown=await http('/api/unknown-fixture-route');assert.equal(unknown.status,404);assert.match(unknown.headers.get('content-type'),/application\/json/);
 // Exact complete migration inventory, not a sample. Neither GET nor HEAD reveals any bytes.
 const migrations=(await fs.readdir(path.join(cwd,'dist/db/postgres'))).filter(x=>x.endsWith('.sql'));assert.equal(migrations.length,97);
 for(const name of migrations){
  const route='/db/postgres/'+name;
  assert.equal((await http(route,{method:'HEAD'})).status,404,route);
  const result=await http(route);assert.equal(result.status,404,route);assert.equal((await result.arrayBuffer()).byteLength,0,route);
 }
 const forbidden=['/server.cjs','/%73erver.cjs','/server%2Ecjs','/SERVER.CJS','/db','/db/','/%64b/postgres/'+migrations[0],'/db%2Fpostgres%2F'+migrations[0],'/assets/%2e%2e/server.cjs','/fonts/%2e%2e/db/postgres/'+migrations[0],'/assets/index.js.map','/assets/index.js%2emap','/assets/%2e%2e%2fserver.cjs'];
 for(const route of forbidden){const r=await http(route);assert.equal(r.status,404,route);await r.arrayBuffer();}
 // All actual JS/CSS/image/font assets used by the approved visual build survive.
 let assets=0;
 for(const dir of ['assets','fonts'])for(const name of await fs.readdir(path.join(cwd,'dist',dir))){
  assert.ok((await fs.stat(path.join(cwd,'dist',dir,name))).isFile());
  const r=await http('/'+dir+'/'+encodeURIComponent(name));assert.equal(r.status,200,dir+'/'+name);
  const body=Buffer.from(await r.arrayBuffer());assert.equal(sha(body),sha(await fs.readFile(path.join(cwd,'dist',dir,name))));assets++;
 }
 const image=await http('/white.png');assert.equal(image.status,200);assert.equal(sha(Buffer.from(await image.arrayBuffer())),sha(await fs.readFile(path.join(cwd,'dist/white.png'))));
 // Derive method inventory from actual Express router, then exercise the compiled server.
 const script=`import {apiRouter} from './server/routes.ts'; console.log(JSON.stringify(apiRouter.stack.flatMap(layer=>layer.route?Object.keys(layer.route.methods).filter(m=>layer.route.methods[m]).map(m=>({method:m.toUpperCase(),path:layer.route.path})):[])))`;
 const {stdout}=await exec(process.execPath,['--import','tsx','--input-type=module','-e',script],{cwd,env,timeout:30000,maxBuffer:4*1024*1024});
 const routes=JSON.parse(stdout.trim().split('\n').at(-1)).filter(r=>typeof r.path==='string'&&!publicRoutes.has(r.method+' '+r.path));assert.ok(routes.length>=229);
 for(const r of routes){
  const result=await http('/api'+r.path.replace(/:[A-Za-z0-9_]+/g,'synthetic-release-fixture'),{method:r.method,headers:{'Content-Type':'application/json'},...(['GET','HEAD'].includes(r.method)?{}:{body:'{}'})});
  assert.equal(result.status,401,r.method+' '+r.path);await result.arrayBuffer();
 }
 const allow=await http('/api/cms/projects',{method:'OPTIONS',headers:{Origin:'https://kapitech.id','Access-Control-Request-Method':'GET'}});
 assert.equal(allow.status,204);assert.equal(allow.headers.get('access-control-allow-origin'),'https://kapitech.id');
 assert.equal((await http('/api/cms/projects',{method:'OPTIONS',headers:{Origin:'https://not-authorized.example.test','Access-Control-Request-Method':'GET'}})).status,403);
 // Actual production runtime cookie flags, MFA and strict fail-closed readiness.
 const accountFile=JSON.parse(await fs.readFile(path.join(root,'UAT-ACCOUNTS.json'),'utf8'));assert.equal(accountFile.synthetic,true);
 const ceo=accountFile.accounts.find(a=>a.username==='uat-ceo');assert.ok(ceo);
 const cookies=new Map();
 async function req(method,p,body,extra={}){
  const res=await http('/api'+p,{method,headers:{Origin:url.replace('http:','https:'),'Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'X-CSRF-Token':decodeURIComponent(cookies.get('kapi_csrf')||''),...extra},...(body?{body:JSON.stringify(body)}:{})});
  const set=res.headers.getSetCookie();for(const line of set){const pair=line.split(';')[0],i=pair.indexOf('=');cookies.set(pair.slice(0,i),pair.slice(i+1));}
  return {status:res.status,body:await res.json(),set};
 }
 const signed=await req('POST','/auth/login',{identifier:ceo.username,password:ceo.password});assert.equal(signed.status,200);assert.equal(signed.body.requiresMfa,true);
 const challenge=signed.set.find(x=>x.startsWith('kapi_mfa_challenge='));assert.ok(challenge);assert.match(challenge,/HttpOnly/i);assert.match(challenge,/Secure/i);assert.match(challenge,/SameSite=Strict/i);
 assert.equal((await req('GET','/system/production-readiness')).status,401);
 const mfa=await req('POST','/auth/mfa/verify',{code:ceo.recoveryCodes[7]});assert.equal(mfa.status,200);
 const cookie=mfa.set.find(x=>x.startsWith('kapi_session='));assert.ok(cookie);assert.match(cookie,/HttpOnly/i);assert.match(cookie,/Secure/i);assert.match(cookie,/SameSite=Strict/i);
 const denied=await req('GET','/system/production-readiness');assert.equal(denied.status,409);assert.equal(denied.body.productionReady,false);assert.equal(denied.body.gates.migrations,true);assert.equal(denied.body.gates.schemaIsolation,true);assert.equal(denied.body.gates.backupDr,false);assert.equal(denied.body.gates.documentStorage,false);
 assert.equal((await req('GET','/finance/approval-center')).status,200);
 assert.equal((await req('GET','/integrations/kopra/preparation')).body.networkEnabled,false);
 // A real authenticated cross-site unsafe request must fail, irrespective of CSRF token validity.
 const csrf=await req('POST','/auth/logout',{}, {Origin:'https://not-authorized.example.test'});assert.equal(csrf.status,403);
 assert.equal((await req('GET','/auth/me')).status,200);
 const loggedOut=await req('POST','/auth/logout',{});assert.equal(loggedOut.status,200);assert.equal((await req('GET','/auth/me')).status,401);
 console.log(JSON.stringify({status:'compiled-security-verified',synthetic:true,productionReady:false,verifiedDatabaseTLS:true,privateMethodsDenied:routes.length,migrationsGetHeadDenied:migrations.length,encodedAndTraversalDenied:forbidden.length,publicStaticAssetsByteIdentical:assets+1,secureCookie:true,csp:true,hstsThroughTestProxy:true,publicCors:true,csrfCrossOriginDenied:true,logoutRevoked:true,strictReadinessStatus:denied.status,gateResults:denied.body.gates}));
}
