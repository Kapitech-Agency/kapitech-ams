import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import { once } from 'node:events';

function isolatedDb(): boolean {
  try {
    const url=new URL(process.env.KAPITECH_POSTGRES_URL||'');
    return ['127.0.0.1','localhost','::1','[::1]'].includes(url.hostname)
      && url.pathname.endsWith('_test') && process.env.NODE_ENV==='test'
      && process.env.MANDIRI_ENABLED==='false';
  } catch { return false; }
}
test('isolated real AMS runtime retains public-site CORS and denies private CMS writes',async t=>{
  if (!isolatedDb() || !fs.existsSync('dist/index.html')) {
    t.skip('Requires isolated localhost *_test PostgreSQL, bank disabled, and built UI');
    return;
  }
  const socket=net.createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=(socket.address() as net.AddressInfo).port;
  await new Promise<void>(resolve=>socket.close(()=>resolve()));
  const origin='https://kapitech.id';
  const app=spawn(process.execPath,['--import','tsx','server.ts'],{
    env:{...process.env,PORT:String(port),APP_URL:'http://127.0.0.1:'+port,
      KAPITECH_UAT_MODE:'isolated',KAPITECH_UAT_STATIC_BUILD:'1'},
    stdio:['ignore','ignore','ignore']
  });
  const base='http://127.0.0.1:'+port+'/api';
  try{
    let ready=false;
    for(let attempt=0;attempt<80;attempt++){
      try { const response=await fetch(base+'/health/ready',{signal:AbortSignal.timeout(1500)});ready=response.ok;await response.arrayBuffer(); } catch {}
      if(ready)break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    assert.equal(ready,true,'isolated AMS readiness');
    const request=(path:string,method='GET',preflight?:string,from=origin)=>
      fetch(base+path,{method,headers:{Origin:from,...(preflight?{'Access-Control-Request-Method':preflight}:{})}});
    const careers=await request('/cms/careers');assert.equal(careers.status,200);
    assert.equal(careers.headers.get('access-control-allow-origin'),origin);
    assert.equal(careers.headers.get('cross-origin-resource-policy'),'cross-origin');
    assert.equal((await careers.json()).success,true);
    for(const path of ['/cms/careers','/cms/projects','/cms/services','/cms/testimonials','/cms/insights']){
      const pre=await request(path,'OPTIONS','GET');assert.equal(pre.status,204,path);
      assert.equal(pre.headers.get('access-control-allow-methods'),'GET, OPTIONS');
      const denied=await request(path,'OPTIONS','POST');assert.equal(denied.headers.get('access-control-allow-origin'),null);
      assert.equal(denied.headers.get('cross-origin-resource-policy'),'same-origin');
      const write=await request(path,'POST');assert.equal(write.status,401,path);
      assert.equal(write.headers.get('access-control-allow-origin'),null);
      await write.arrayBuffer();
    }
    const applicant=await request('/cms/careers/applicants');assert.equal(applicant.status,401);
    assert.equal(applicant.headers.get('access-control-allow-origin'),null);
    const resume=await request('/leads/resume-upload','OPTIONS','POST');
    assert.equal(resume.status,204);assert.match(resume.headers.get('access-control-allow-headers')||'',/X-Public-Submission-ID/);
    const brief=await request('/leads/brief-upload','OPTIONS','POST');assert.equal(brief.status,204);
    assert.match(brief.headers.get('access-control-allow-headers')||'',/X-Project-Brief-Filename/);
    const invalid=await request('/cms/careers','OPTIONS','GET','https://untrusted.invalid');assert.equal(invalid.status,403);
    assert.equal(invalid.headers.get('access-control-allow-origin'),null);
    const staticDenied=await fetch('http://127.0.0.1:'+port+'/server.cjs');assert.equal(staticDenied.status,404);
  }finally{
    if(app.exitCode===null){
      const exited=once(app,'exit');app.kill('SIGTERM');
      await Promise.race([exited,new Promise(resolve=>setTimeout(resolve,12000).unref())]);
      if(app.exitCode===null&&app.signalCode===null)app.kill('SIGKILL');
    }
  }
});
