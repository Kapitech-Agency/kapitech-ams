import {formatSnapTimestamp,generateAsymmetricSignature,minifyJson} from './mandiriCrypto.ts';
import type {MandiriMockConfig} from './mandiri-config.ts';
import {sendBoundedMock,type MandiriRequest,type MandiriTransport,type MandiriResponse} from './mandiriTransport.ts';
import {auditMandiriExchange,type MandiriAuditSink} from './mandiriAudit.ts';
type CachedToken={token:string;validUntil:number};
export class MandiriAuthService {
 private cache:CachedToken|null=null;private pending:Promise<string>|null=null;
 constructor(private readonly config:MandiriMockConfig,private readonly transport:MandiriTransport,private readonly audit:MandiriAuditSink,private readonly clock=()=>new Date()){}
 async getAccessToken():Promise<string>{
  if(this.cache&&this.cache.validUntil>this.clock().getTime())return this.cache.token;
  if(this.pending)return this.pending;
  this.pending=this.fetchToken().finally(()=>{this.pending=null;});
  return this.pending;
 }
 invalidate(rejectedToken:string){if(this.cache?.token===rejectedToken)this.cache=null;}
 private async fetchToken():Promise<string>{
  const timestamp=formatSnapTimestamp(this.clock()),start=this.clock().getTime();
  const req:MandiriRequest={method:'POST',relativeUrl:this.config.tokenPath,timeoutMs:this.config.timeoutMs,body:minifyJson({grantType:'client_credentials'}),headers:{'Content-Type':'application/json','X-CLIENT-KEY':this.config.clientId,'X-TIMESTAMP':timestamp,'X-SIGNATURE':generateAsymmetricSignature(this.config.clientId,timestamp,this.config.privateKey)}};
  let res:MandiriResponse|null=null;
  try{res=await sendBoundedMock(this.transport,req);const body=res.body as any,token=body?.accessToken,ttl=Number(body?.expiresIn);
   if(res.httpStatus!==200||typeof token!=='string'||token.length<1||token.length>8192||/[\x00-\x20]/.test(token)||!Number.isSafeInteger(ttl)||ttl<1||ttl>86400)throw Error('KOPRA_ACCESS_TOKEN_INVALID');
   await this.audit(auditMandiriExchange(req,'token',null,res,this.clock().getTime()-start,'authenticated'));
   this.cache={token,validUntil:this.clock().getTime()+Math.max(0,ttl-this.config.tokenRefreshBufferSeconds)*1000};
   return token;
  }catch{await this.audit(auditMandiriExchange(req,'token',null,res,this.clock().getTime()-start,'authentication_failed'));throw Error('KOPRA_AUTHENTICATION_FAILED');}
 }
}
