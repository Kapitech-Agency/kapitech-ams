#!/usr/bin/env node
/** Local-only UAT network fault proxy; never imported by server or production builds.
 * Direct API clients use the original UAT URL, the browser uses this proxy.
 * Change UAT-NETWORK-FAULT.json under the verified disposable UAT root.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
const root=fs.realpathSync(process.argv[2]||'.');
const tmp=fs.realpathSync(os.tmpdir());
assert.ok(path.dirname(root).toLowerCase()===tmp.toLowerCase()&&path.basename(root).startsWith('kapitech-ams-uat-'),'Only the isolated UAT directory is permitted');
assert.match(fs.readFileSync(path.join(root,'ISOLATED-UAT-MARKER'),'utf8'),/^KAPITECH-SYNTHETIC-UAT:[a-f0-9]+\s*$/);
const session=JSON.parse(fs.readFileSync(path.join(root,'SESSION.json'),'utf8'));
assert.equal(session.synthetic,true);assert.equal(session.productionReady,false);assert.equal(fs.realpathSync(session.root),root);
const target=new URL(session.url);assert.equal(target.protocol,'http:');assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='80');
const faultPath=path.join(root,'UAT-NETWORK-FAULT.json');
const allowedReads=new Set(['/api/dashboard/personal','/api/sales/workspace','/api/notifications']);
let fault={},faultVersion='',consumed=0,proxyOrigin='';
const activeStreams=new Set();
function refresh(){
 try{
  const raw=fs.readFileSync(faultPath,'utf8'),next=JSON.parse(raw);
  if(raw!==faultVersion){faultVersion=raw;fault=next;consumed=0;}
 }catch{fault={};faultVersion='';consumed=0;}
 if(fault.dropSse===true)for(const stream of activeStreams)stream.destroy();
}
const timer=setInterval(refresh,250);timer.unref();
const proxy=http.createServer((req,res)=>{
 refresh();
 if(!req.url?.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);res.end();return;}
 const route=new URL(req.url,target);if(route.origin!==target.origin){res.writeHead(400);res.end();return;}
 const sse=req.method==='GET'&&route.pathname==='/api/live/workspace';
 if(sse&&fault.dropSse===true){console.log(JSON.stringify({fault:'SSE unavailable',at:new Date().toISOString()}));req.socket.destroy();return;}
 if(req.method==='GET'&&allowedReads.has(route.pathname)&&route.pathname===fault.failRead?.path&&[429,503].includes(fault.failRead?.status)&&consumed<Math.min(3,Number(fault.failRead?.count)||0)){
  consumed++;console.log(JSON.stringify({fault:route.pathname,status:fault.failRead.status,count:consumed,at:new Date().toISOString()}));res.writeHead(fault.failRead.status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({success:false,error:'Synthetic UAT transient source failure'}));return;
 }
 const headers={...req.headers,host:target.host,connection:'close'};
 if(headers.origin===proxyOrigin)headers.origin=target.origin;
 if(typeof headers.referer==='string'&&headers.referer.startsWith(proxyOrigin+'/'))headers.referer=target.origin+headers.referer.slice(proxyOrigin.length);
 const upstream=http.request(route,{method:req.method,headers},incoming=>{
  res.writeHead(incoming.statusCode||502,incoming.headers);incoming.pipe(res);
  if(sse){activeStreams.add(res);console.log(JSON.stringify({stream:'connected',status:incoming.statusCode,at:new Date().toISOString()}));}
 });
 upstream.on('error',()=>{if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({success:false,error:'Synthetic upstream unavailable'}));}else res.destroy();});
 res.on('close',()=>{activeStreams.delete(res);upstream.destroy();});req.pipe(upstream);
});
proxy.listen(0,'127.0.0.1',()=>{proxyOrigin='http://127.0.0.1:'+proxy.address().port;console.log('UAT PROXY '+proxyOrigin+' -> '+target.origin);});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{for(const s of activeStreams)s.destroy();proxy.close(()=>process.exit(0));});
