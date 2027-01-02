import https from 'node:https';
import {requireLiveMandiriTransport} from './mandiri-config.ts';
import {validateRelativeUrl} from './mandiriCrypto.ts';
export type MandiriRequest={method:'GET'|'POST';relativeUrl:string;headers:Readonly<Record<string,string>>;body:string;timeoutMs:number};
export type MandiriResponse={httpStatus:number;body:unknown};
export type MandiriTransport={readonly environment:'mock';send(request:MandiriRequest):Promise<MandiriResponse>};
export class MandiriTransportFailure extends Error{constructor(public readonly kind:'timeout'|'network'|'invalid_response'){super('KOPRA_'+kind.toUpperCase());}}
export function validateHttpsEndpoint(baseOrigin:string,path:string):URL{
 validateRelativeUrl(path);const base=new URL(baseOrigin);
 if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('KOPRA_HTTPS_ORIGIN_REQUIRED');
 const target=new URL(path,base);if(target.origin!==base.origin||target.protocol!=='https:')throw Error('KOPRA_HTTPS_ORIGIN_MISMATCH');return target;
}
// Preparation transport boundary: mock dependency only. Future real TLS
// transport must be FSD-reviewed, pin exact allowlisted origin, require TLS
// >=1.2 with certificate verification, refuse redirects, cap response bytes,
// and never adopt a provider URL from responses. No network implementation
// is mounted in this release.
export async function sendBoundedMock(transport:MandiriTransport,request:MandiriRequest):Promise<MandiriResponse>{
 if(transport.environment!=='mock')throw Error('KOPRA_LIVE_TRANSPORT_NOT_ENABLED');
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([transport.send(request),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new MandiriTransportFailure('timeout')),request.timeoutMs);})]);
  if(!Number.isInteger(result.httpStatus)||result.httpStatus<100||result.httpStatus>599)throw new MandiriTransportFailure('invalid_response');
  let serialized:string;try{serialized=JSON.stringify(result.body);}catch{throw new MandiriTransportFailure('invalid_response');}
  if(!serialized||Buffer.byteLength(serialized)>262144)throw new MandiriTransportFailure('invalid_response');
  return result;
 }finally{if(timer)clearTimeout(timer);}
}

// Configuration-only envelope for the later FSD implementation. All required
// TLS and timeout parameters are explicit, no live socket can be created here.
export type PendingHttpsOptions={url:URL;method:'GET'|'POST';minVersion:'TLSv1.2';rejectUnauthorized:true;timeoutMs:number;followRedirects:false;maxResponseBytes:number};
export function pendingHttpsOptions(origin:string,req:MandiriRequest):PendingHttpsOptions{
 if(!['GET','POST'].includes(req.method)||!Number.isInteger(req.timeoutMs)||req.timeoutMs<100||req.timeoutMs>30000)throw Error('KOPRA_TRANSPORT_OPTIONS_INVALID');
 return {url:validateHttpsEndpoint(origin,req.relativeUrl),method:req.method,minVersion:'TLSv1.2',rejectUnauthorized:true,timeoutMs:req.timeoutMs,followRedirects:false,maxResponseBytes:262144};
}

/** Future transport scaffold. Activation always fails in this release, even
 * if a caller supplies credentials or a URL. The prepared options are not an
 * authorization; a separate reviewed patch must wire and certify sockets. */
export function buildDisabledHttpsMandiriTransport(origin:string){
 return {environment:'disabled' as const,prepare:(req:MandiriRequest)=>pendingHttpsOptions(origin,req),send:async(_req:MandiriRequest):Promise<never>=>{throw Error('KOPRA_LIVE_TRANSPORT_NOT_ENABLED');}};
}

/** Prepared socket implementation, ABSOLUTELY disabled until a separate
 * reviewed release changes the gate. No environment setting enables it. */
export function makeGuardedHttpsExecutor(verifiedOrigin:string,requester:typeof https.request=https.request){
 return async (req:MandiriRequest):Promise<MandiriResponse>=>{
  const options=pendingHttpsOptions(verifiedOrigin,req);
  // This gate always throws before the first socket or DNS lookup.
  requireLiveMandiriTransport();
  return new Promise((resolve,reject)=>{
   const outbound=requester(options.url,{method:options.method,headers:{...req.headers,...(req.body?{'Content-Length':Buffer.byteLength(req.body)}:{})},minVersion:options.minVersion,rejectUnauthorized:true,timeout:options.timeoutMs},response=>{
    if(response.statusCode&&response.statusCode>=300&&response.statusCode<400){response.destroy();reject(new MandiriTransportFailure('invalid_response'));return;}
    let size=0;const chunks:Buffer[]=[];
    response.on('data',chunk=>{size+=chunk.length;if(size>options.maxResponseBytes){response.destroy();reject(new MandiriTransportFailure('invalid_response'));return;}chunks.push(Buffer.from(chunk));});
    response.on('end',()=>{try{resolve({httpStatus:response.statusCode||0,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))});}catch{reject(new MandiriTransportFailure('invalid_response'));}});
    response.on('error',()=>reject(new MandiriTransportFailure('network')));
   });
   const timer=setTimeout(()=>outbound.destroy(new MandiriTransportFailure('timeout')),options.timeoutMs);
   outbound.on('close',()=>clearTimeout(timer));outbound.on('error',err=>reject(err instanceof MandiriTransportFailure?err:new MandiriTransportFailure('network')));
   outbound.end(req.method==='GET'?'':req.body);
  });
 };
}
