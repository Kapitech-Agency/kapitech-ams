import {formatSnapTimestamp,generateSymmetricSignature,minifyJson,validateExternalId} from './mandiriCrypto.ts';
import {validateMandiriMockConfig,type MandiriMockConfig,type MandiriOperation} from './mandiri-config.ts';
import {auditMandiriExchange,type MandiriAuditSink} from './mandiriAudit.ts';
import {MandiriAuthService} from './MandiriAuthService.ts';
import {classifyMandiriResponse,transportUncertain,type Classification} from './mandiriResponse.ts';
import {sendBoundedMock,MandiriTransportFailure,type MandiriRequest,type MandiriTransport,type MandiriResponse} from './mandiriTransport.ts';
export type MandiriResult={classification:Classification;body:unknown;attempts:number};
export class MandiriHttpClient {
 private readonly auth:MandiriAuthService;
 constructor(private readonly config:MandiriMockConfig,private readonly transport:MandiriTransport,private readonly audit:MandiriAuditSink,private readonly clock=()=>new Date()){
  validateMandiriMockConfig(config);if(transport.environment!=='mock')throw Error('KOPRA_LIVE_TRANSPORT_NOT_ENABLED');this.auth=new MandiriAuthService(config,transport,audit,clock);
 }
 async request(operation:MandiriOperation,payload:Record<string,unknown>|undefined,externalId:string):Promise<MandiriResult>{
  validateExternalId(externalId);const endpoint=this.config.endpoints[operation];
  if(!endpoint||endpoint.method==='GET'&&payload!==undefined)throw Error('KOPRA_ENDPOINT_PAYLOAD_INVALID');
  const body=endpoint.method==='GET'?(this.config.emptyGetBody==='empty'?'':'{}'):minifyJson(payload||{});
  let token=await this.auth.getAccessToken();
  for(let attempt=1;attempt<=2;attempt++){
   const timestamp=formatSnapTimestamp(this.clock()),start=this.clock().getTime();
   const req:MandiriRequest={method:endpoint.method,relativeUrl:endpoint.path,timeoutMs:this.config.timeoutMs,body,headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,'X-TIMESTAMP':timestamp,'X-SIGNATURE':generateSymmetricSignature(endpoint.method,endpoint.path,token,body,timestamp,this.config.clientSecret),'X-PARTNER-ID':this.config.partnerId,'X-EXTERNAL-ID':externalId,'CHANNEL-ID':this.config.channelId}};
   let res:MandiriResponse;
   try{res=await sendBoundedMock(this.transport,req);}
   catch(error){const c=transportUncertain(error instanceof MandiriTransportFailure?error.kind:'network');await this.audit(auditMandiriExchange(req,operation,externalId,null,this.clock().getTime()-start,c.reason));return {classification:c,body:null,attempts:attempt};}
   const c=classifyMandiriResponse(res.httpStatus,res.body);
   await this.audit(auditMandiriExchange(req,operation,externalId,res,this.clock().getTime()-start,c.reason));
   // Only an explicit token rejection in the mock contract permits the same
   // request once. NEVER retry network/timeout/duplicate with a fresh ID.
   if(c.refreshToken&&attempt===1){this.auth.invalidate(token);try{token=await this.auth.getAccessToken();}catch{return {classification:c,body:null,attempts:attempt};}continue;}
   return {classification:c,body:res.body,attempts:attempt};
  }
  throw Error('KOPRA_ATTEMPT_LIMIT');
 }
}
