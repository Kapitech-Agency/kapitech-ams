import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { applyPublicApiCors, isPublicApiRequest } from '../server/public-api-cors.ts';

const reads = ['/cms/public-settings', '/cms/services', '/cms/projects', '/cms/testimonials',
  '/cms/careers', '/cms/insight-authors', '/cms/insight-tags', '/cms/insights',
  '/cms/insights/sitemap.xml', '/cms/insights/synthetic-article', '/cms/insight-categories'];
const writes = ['/leads/submit', '/leads/resume-upload', '/leads/brief-upload'];

test('public CMS reads and public intake writes are explicitly method-bound', () => {
  for (const route of reads) {
    assert.equal(isPublicApiRequest(route, 'GET'), true, route);
    assert.equal(isPublicApiRequest(route, 'OPTIONS', 'GET'), true, route);
    for (const method of ['POST','PUT','PATCH','DELETE']) {
      assert.equal(isPublicApiRequest(route, method), false, route+' '+method);
      assert.equal(isPublicApiRequest(route, 'OPTIONS', method), false, route+' '+method);
    }
  }
  for (const route of writes) {
    assert.equal(isPublicApiRequest(route, 'POST'), true);
    assert.equal(isPublicApiRequest(route, 'OPTIONS', 'POST'), true);
    assert.equal(isPublicApiRequest(route, 'GET'), false);
    assert.equal(isPublicApiRequest(route, 'OPTIONS', 'GET'), false);
  }
  for (const route of ['/cms/careers/applicants','/cms/projects/source-options','/cms/settings',
    '/cms/insights/admin/private','/cms/insights/../settings','/documents/private/content','/system/production-readiness']) {
    assert.equal(isPublicApiRequest(route, 'GET'), false, route);
    assert.equal(isPublicApiRequest(route, 'OPTIONS','GET'), false, route);
  }
});

test('actual Express CORS middleware grants public methods only and preserves upload idempotency', async () => {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', isPublicApiRequest(req.path.slice(4),req.method,
      req.get('Access-Control-Request-Method')) ? 'cross-origin' : 'same-origin');
    next();
  });
  app.use('/api', applyPublicApiCors);
  // The next handler deliberately denies every request; CORS never substitutes for authorization.
  app.use((_req,res)=>res.status(401).end());
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>((resolve,reject)=>server.once('listening',resolve).once('error',reject));
  const base='http://127.0.0.1:'+ (server.address() as AddressInfo).port+'/api';
  const request=(route:string, method:string, origin='https://kapitech.id', preflight?:string) =>
    fetch(base+route,{method,headers:{Origin:origin,...(preflight?{'Access-Control-Request-Method':preflight}:{})}});
  try {
    for (const route of reads) {
      const pre=await request(route,'OPTIONS','https://kapitech.id','GET');
      assert.equal(pre.status,204,route);
      assert.equal(pre.headers.get('access-control-allow-origin'),'https://kapitech.id');
      assert.equal(pre.headers.get('access-control-allow-methods'),'GET, OPTIONS');
      assert.match(pre.headers.get('vary')||'',/Origin/i);
      assert.equal(pre.headers.get('access-control-allow-credentials'),null);
      const denied=await request(route,'OPTIONS','https://kapitech.id','POST');
      assert.equal(denied.status,401);
      assert.equal(denied.headers.get('access-control-allow-origin'),null);
      assert.equal(denied.headers.get('cross-origin-resource-policy'),'same-origin');
      const actual=await request(route,'POST');
      assert.equal(actual.status,401);
      assert.equal(actual.headers.get('access-control-allow-origin'),null);
    }
    for (const route of writes) {
      const pre=await request(route,'OPTIONS','https://kapitech.id','POST');
      assert.equal(pre.status,204);
      assert.equal(pre.headers.get('access-control-allow-methods'),'POST, OPTIONS');
      assert.match(pre.headers.get('access-control-allow-headers')||'',/X-Public-Submission-ID/);
      assert.match(pre.headers.get('access-control-allow-headers')||'',/X-Resume-Filename/);
    }
    const unauthorized=await request('/cms/careers','OPTIONS','https://kapitech.id.evil.example','GET');
    assert.equal(unauthorized.status,403);
    assert.equal(unauthorized.headers.get('access-control-allow-origin'),null);
    const privateResponse=await request('/cms/careers/applicants','GET');
    assert.equal(privateResponse.status,401);
    assert.equal(privateResponse.headers.get('access-control-allow-origin'),null);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
