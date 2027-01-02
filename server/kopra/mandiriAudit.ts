import type {MandiriRequest,MandiriResponse} from './mandiriTransport.ts';
import {hashBytes} from './mandiriCrypto.ts';
export type MandiriAuditRecord={externalId:string|null;operation:string;endpoint:string;httpMethod:string;requestHeaders:Record<string,string>;requestBody:unknown;requestSha256:string;responseStatus:number|null;responseCode:string|null;responseBody:unknown;responseSha256:string|null;durationMs:number;outcome:string};
export type MandiriAuditSink=(record:MandiriAuditRecord)=>Promise<void>;
const safeField=new Set(['grantType','responseCode','currency','amount','value','status','transactionStatus','startDate','endDate','transactionDate','page','pageSize','expiresIn','limit','availableBalance','ledgerBalance']);
const knownKeys=new Set([...safeField,'accountNo','sourceAccount','sourceAccountNo','beneficiaryAccount','beneficiaryAccountNo','beneficiaryBankCode','bankCode','rail','partnerReferenceNo','referenceNo','originalExternalId','responseMessage','accessToken','token','clientSecret','beneficiaryName','accountName','data','entries','balance','additionalInfo','amount','authorization','signature']);
const seenValue=(v:unknown)=>typeof v==='string'&&/^\d{1,36}(?:\.\d{1,2})?$/.test(v)?v:typeof v==='number'&&Number.isFinite(v)?v:'[redacted]';
export function maskAccount(value:string):string{return '****'+value.slice(-4);}
export function sanitizeMandiriPayload(value:unknown,depth=0):unknown{
 if(depth>12)return '[redacted]';
 if(Array.isArray(value))return value.slice(0,100).map(v=>sanitizeMandiriPayload(v,depth+1));
 if(!value||typeof value!=='object')return '[redacted]';
 const out:Record<string,unknown>={};
 for(const [key,child] of Object.entries(value as Record<string,unknown>).slice(0,100)){
  if(!knownKeys.has(key))continue;
  const lowered=key.toLowerCase();
  if(/token|secret|signature|authorization|clientkey|privatekey|password|credential|webhook|phone|email|name|address/i.test(key)){out[key]='[redacted]';continue;}
  if(/account(number|no)?$/i.test(key)&&typeof child==='string'&&/^\d{4,36}$/.test(child)){out[key]=maskAccount(child);continue;}
  if(child&&typeof child==='object'){out[key]=sanitizeMandiriPayload(child,depth+1);continue;}
  if(safeField.has(key)){
   if(lowered==='currency')out[key]=typeof child==='string'&&/^[A-Z]{3}$/.test(child)?child:'[redacted]';
   else if(lowered==='granttype')out[key]=child==='client_credentials'?child:'[redacted]';
   else if(/date$/i.test(key))out[key]=typeof child==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(child)?child:'[redacted]';
   else out[key]=seenValue(child);
  }else out[key]='[redacted]';
 }
 return out;
}
export function auditMandiriExchange(req:MandiriRequest,operation:string,externalId:string|null,response:MandiriResponse|null,duration:number,outcome:string):MandiriAuditRecord{
 const headers:Record<string,string>={};for(const [k,v] of Object.entries(req.headers)){headers[k]=['Content-Type','X-TIMESTAMP','X-EXTERNAL-ID'].includes(k)?v:'[redacted]';}
 let requestPayload:unknown={};try{requestPayload=req.body?JSON.parse(req.body):{};}catch{requestPayload={};}
 const raw=response?.body,code=raw&&typeof raw==='object'&&!Array.isArray(raw)?(raw as any).responseCode:null;
 const responseCode=typeof code==='string'&&/^\d{7}$/.test(code)?code:null;
 // Query values may contain private identifiers, so never persist raw query.
 return {externalId,operation,endpoint:req.relativeUrl.split('?')[0],httpMethod:req.method,requestHeaders:headers,requestBody:sanitizeMandiriPayload(requestPayload),requestSha256:hashBytes(req.body),responseStatus:response?.httpStatus??null,responseCode,responseBody:raw===undefined?{}:sanitizeMandiriPayload(raw),responseSha256:raw===undefined?null:hashBytes(JSON.stringify(raw)),durationMs:Math.max(0,Math.min(120000,Math.round(duration))),outcome};
}
