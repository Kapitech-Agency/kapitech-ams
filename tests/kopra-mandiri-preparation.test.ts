import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {formatSnapTimestamp,assertSnapTimestamp,minifyJson,generateAsymmetricSignature,generateSymmetricSignature,generateExternalId,validateRelativeUrl,verifyWebhookSignature} from '../server/kopra/mandiriCrypto.ts';
import {MandiriHttpClient} from '../server/kopra/MandiriHttpClient.ts';
import {MandiriAuthService} from '../server/kopra/MandiriAuthService.ts';
import {mandiriReadiness,validateMandiriMockConfig,type MandiriMockConfig} from '../server/kopra/mandiri-config.ts';
import {MandiriTransportFailure,buildDisabledHttpsMandiriTransport,pendingHttpsOptions,makeGuardedHttpsExecutor,type MandiriTransport,type MandiriRequest} from '../server/kopra/mandiriTransport.ts';
import {classifyMandiriResponse} from '../server/kopra/mandiriResponse.ts';
import {exactIdr,statementWindow} from '../server/kopra/mandiriValidation.ts';
import type {MandiriAuditRecord} from '../server/kopra/mandiriAudit.ts';

import {mockConfig} from './helpers/kopra-fixture.ts';
const time=new Date('2026-12-31T01:30:00.999Z');
test('SNAP crypto matches formula, exact transmitted JSON, WIB timestamp and relative URL',()=>{
 const config=mockConfig(),ts=formatSnapTimestamp(time);assert.equal(ts,'2026-12-31T08:30:00+07:00');assert.equal(assertSnapTimestamp(ts),Date.parse('2026-12-31T01:30:00Z'));
 assert.throws(()=>assertSnapTimestamp('2026-02-30T08:30:00+07:00'));assert.throws(()=>assertSnapTimestamp('2026-12-31T08:30:00Z'));
 const body=minifyJson({b:1,a:'é',amount:{value:'10.00',currency:'IDR'}});assert.equal(body,'{"b":1,"a":"é","amount":{"value":"10.00","currency":"IDR"}}');
 assert.throws(()=>minifyJson({value:NaN}));assert.throws(()=>minifyJson({value:undefined}));assert.throws(()=>validateRelativeUrl('https://example.test/path'));assert.throws(()=>validateRelativeUrl('/mock/%2e%2e/path'));assert.throws(()=>validateRelativeUrl('//example.test/path'));
 const asym=generateAsymmetricSignature(config.clientId,ts,config.privateKey);
 assert.equal(crypto.verify('RSA-SHA256',Buffer.from(config.clientId+'|'+ts),crypto.createPublicKey(config.privateKey),Buffer.from(asym,'base64')),true);
 const expected=crypto.createHmac('sha512',config.clientSecret).update('POST:/mock/transfer?x=1:token:'+crypto.createHash('sha256').update(body).digest('hex')+':'+ts).digest('base64');
 assert.equal(generateSymmetricSignature('POST','/mock/transfer?x=1','token',body,ts,config.clientSecret),expected);
 assert.notEqual(generateSymmetricSignature('POST','/mock/transfer?x=1','token',body+' ',ts,config.clientSecret),expected);
 const ids=Array.from({length:200},()=>generateExternalId(time));assert.ok(ids.every(id=>/^20261231\d{24}$/.test(id)));assert.equal(new Set(ids).size,ids.length);
 assert.equal(exactIdr('12.34').minor,1234);assert.equal(exactIdr('0',true).minor,0);assert.throws(()=>exactIdr('12.345'));assert.throws(()=>exactIdr('1e3'));assert.throws(()=>statementWindow('2026-12-01','2027-01-01'));
});
test('disabled environment and TLS envelope cannot activate a provider',async()=>{
 const e=mandiriReadiness({MANDIRI_ENABLED:'true',MANDIRI_SANDBOX_CLIENT_SECRET:'hidden',MANDIRI_PRODUCTION_CLIENT_SECRET:'hidden2'});
 assert.equal(e.state,'disabled');assert.equal(e.networkEnabled,false);assert.equal(e.externalRequestsPerformed,false);assert.ok(!JSON.stringify(e).includes('hidden'));
 assert.throws(()=>validateMandiriMockConfig({...mockConfig(),environment:'production' as any}));
 const req:MandiriRequest={method:'POST',relativeUrl:'/mock/transfer',headers:{},body:'{}',timeoutMs:1500};
 const options=pendingHttpsOptions('https://example.test',req);assert.equal(options.minVersion,'TLSv1.2');assert.equal(options.rejectUnauthorized,true);assert.equal(options.followRedirects,false);
 assert.throws(()=>pendingHttpsOptions('http://example.test',req));assert.throws(()=>pendingHttpsOptions('https://u:p@example.test',req));
 await assert.rejects(()=>buildDisabledHttpsMandiriTransport('https://example.test').send(req),/NOT_ENABLED/);
 let called=false;const guarded=makeGuardedHttpsExecutor('https://example.test',(()=>{called=true;throw Error('socket should not be reached');}) as any);await assert.rejects(()=>guarded(req),/NOT_ENABLED/);assert.equal(called,false);
});
test('token single flight, safe expiration buffer and secret-free logs',async()=>{
 let now=new Date(time),authCount=0;const logs:MandiriAuditRecord[]=[];
 const config=mockConfig();
 const transport:MandiriTransport={environment:'mock',async send(req){authCount++;assert.equal(req.relativeUrl,'/mock/token');assert.equal(req.body,'{"grantType":"client_credentials"}');assert.ok(!('Authorization' in req.headers));return {httpStatus:200,body:{responseCode:'2007300',accessToken:'synthetic-opaque-access-token-'+authCount,expiresIn:900,clientSecret:'do-not-log-anything'}};}};
 const auth=new MandiriAuthService(config,transport,async r=>{logs.push(r);},()=>now);
 const tokens=await Promise.all(Array.from({length:20},()=>auth.getAccessToken()));assert.equal(authCount,1);assert.equal(new Set(tokens).size,1);
 now=new Date(time.getTime()+809_000);await auth.getAccessToken();assert.equal(authCount,1);
 now=new Date(time.getTime()+811_000);await auth.getAccessToken();assert.equal(authCount,2);
 const serialized=JSON.stringify(logs);for(const secret of [config.clientId,config.clientSecret,'synthetic-opaque-access-token-1','do-not-log-anything'])assert.ok(!serialized.includes(secret),secret);
});
test('transaction HTTP wrapper retries explicit token rejection once with identical ID/body; never retries duplicate or timeout',async()=>{
 const config=mockConfig(),requests:MandiriRequest[]=[],logs:MandiriAuditRecord[]=[];let tokens=0,attempts=0;
 const transport:MandiriTransport={environment:'mock',async send(req){requests.push(req);if(req.relativeUrl===config.tokenPath){tokens++;return {httpStatus:200,body:{accessToken:'mock-token-'+tokens,expiresIn:'900'}};}
 attempts++;return attempts===1?{httpStatus:401,body:{responseCode:'4017301'}}:{httpStatus:200,body:{responseCode:'2007300',referenceNo:'mock-ref',partnerReferenceNo:'ref-123456',amount:{value:'10.00',currency:'IDR'},accountNo:'0123456789',beneficiaryName:'PRIVATE synthetic name'}};}};
 const client=new MandiriHttpClient(config,transport,async r=>{logs.push(r);},()=>time);
 const ext=generateExternalId(time);const result=await client.request('transfer',{partnerReferenceNo:'ref-123456',amount:{value:'10.00',currency:'IDR'},beneficiaryAccount:'0123456789'},ext);assert.equal(result.classification.state,'SUCCESS');assert.equal(tokens,2);assert.equal(attempts,2);
 const transfer=requests.filter(r=>r.relativeUrl===config.endpoints.transfer.path);assert.equal(transfer[0].headers['X-EXTERNAL-ID'],transfer[1].headers['X-EXTERNAL-ID']);assert.equal(transfer[0].body,transfer[1].body);assert.notEqual(transfer[0].headers['Authorization'],transfer[1].headers['Authorization']);
 const sanitized=JSON.stringify(logs);for(const secret of [config.clientSecret,'mock-token-1','0123456789','PRIVATE synthetic name'])assert.ok(!sanitized.includes(secret));
 for(const [outcome,expected] of [['timeout','SUSPECT'],['duplicate','SUSPECT'],['validation','FAILED'],['insufficient','FAILED'],['pending','PENDING'],['invalid','SUSPECT']] as const){
  let sent=0;const m:MandiriTransport={environment:'mock',async send(req){if(req.relativeUrl===config.tokenPath)return {httpStatus:200,body:{accessToken:'mock-token',expiresIn:900}};sent++;if(outcome==='timeout')throw new MandiriTransportFailure('timeout');const cases={duplicate:[409,'4097300'],validation:[400,'4007302'],insufficient:[403,'4037314'],pending:[202,'2027300'],invalid:[200,'2007301']};const [httpStatus,responseCode]=cases[outcome as keyof typeof cases];return {httpStatus:Number(httpStatus),body:{responseCode}};}};
  const c=new MandiriHttpClient(config,m,async()=>{},()=>time),r=await c.request('transfer',{partnerReferenceNo:'ref-123456'},generateExternalId(time));assert.equal(r.classification.state,expected);assert.equal(sent,1);
 }
 assert.equal(classifyMandiriResponse(200,{responseCode:'2017300'}).state,'SUSPECT');
});
test('mock callback verifies exact bytes, freshness and signature in constant-time HMAC or RSA mode',()=>{
 const raw=Buffer.from('{"responseCode":"2007300"}'),ts=formatSnapTimestamp(time),secret=Buffer.alloc(32,7),signed=Buffer.concat([Buffer.from(ts+'|'),raw]),h=crypto.createHmac('sha512',secret).update(signed).digest('base64');
 assert.equal(verifyWebhookSignature(raw,ts,h,{kind:'mock-hmac-sha512',secret},time),true);
 assert.equal(verifyWebhookSignature(Buffer.from(raw.toString()+' '),ts,h,{kind:'mock-hmac-sha512',secret},time),false);
 assert.equal(verifyWebhookSignature(raw,ts,h,{kind:'mock-hmac-sha512',secret},new Date(time.getTime()+180000)),false);
 const config=mockConfig(),sig=crypto.sign('RSA-SHA256',signed,config.privateKey).toString('base64');assert.equal(verifyWebhookSignature(raw,ts,sig,{kind:'mock-rsa-sha256',publicKey:crypto.createPublicKey(config.privateKey)},time),true);
});

test('actual mock timeout is bounded and cannot resubmit transfer',async()=>{
 const config=mockConfig();let sent=0;
 const transport:MandiriTransport={environment:'mock',async send(req){if(req.relativeUrl===config.tokenPath)return {httpStatus:200,body:{accessToken:'mock-token',expiresIn:900}};sent++;return new Promise(()=>{});}};
 const client=new MandiriHttpClient(config,transport,async()=>{},()=>time);
 const result=await client.request('transfer',{amount:{value:'1.00',currency:'IDR'}},generateExternalId(time));assert.equal(result.classification.state,'SUSPECT');assert.equal(result.classification.reason,'timeout_check_status');assert.equal(sent,1);
});
