import crypto from 'node:crypto';

export function formatSnapTimestamp(date=new Date()):string{
 if(!Number.isFinite(date.getTime()))throw Error('KOPRA_TIMESTAMP_INVALID');
 return new Date(date.getTime()+7*3600_000).toISOString().slice(0,19)+'+07:00';
}
export function assertSnapTimestamp(value:string):number{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/.test(value))throw Error('KOPRA_TIMESTAMP_INVALID');
 const t=Date.parse(value);if(!Number.isFinite(t)||formatSnapTimestamp(new Date(t))!==value)throw Error('KOPRA_TIMESTAMP_INVALID');return t;
}
export function minifyJson(value:unknown):string{
 const visit=(x:unknown,depth=0):void=>{
  if(depth>20)throw Error('KOPRA_JSON_INVALID');
  if(x===null||typeof x==='string'||typeof x==='boolean')return;
  if(typeof x==='number'){if(!Number.isFinite(x)||!Number.isSafeInteger(x)&&Math.abs(x)>Number.MAX_SAFE_INTEGER)throw Error('KOPRA_JSON_INVALID');return;}
  if(Array.isArray(x)){if(x.length>10000)throw Error('KOPRA_JSON_INVALID');for(const item of x)visit(item,depth+1);return;}
  if(typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype){for(const [k,v] of Object.entries(x as Record<string,unknown>)){if(['__proto__','constructor','prototype'].includes(k))throw Error('KOPRA_JSON_INVALID');visit(v,depth+1);}return;}
  throw Error('KOPRA_JSON_INVALID');
 };
 visit(value);const serialized=JSON.stringify(value);if(Buffer.byteLength(serialized)>262144)throw Error('KOPRA_BODY_TOO_LARGE');return serialized;
}
export function validateRelativeUrl(value:string):string{
 if(!/^\/[A-Za-z0-9/_~.%-]+(?:\?[^#\s]*)?$/.test(value)||value.startsWith('//')||value.includes('\\')||value.length>2048)throw Error('KOPRA_ENDPOINT_INVALID');
 const path=value.split('?')[0];for(const segment of path.split('/')){let d='';try{d=decodeURIComponent(segment);}catch{throw Error('KOPRA_ENDPOINT_INVALID');}if(d==='.'||d==='..'||/[\\/\x00-\x20\x7f]/.test(d))throw Error('KOPRA_ENDPOINT_INVALID');}
 return value;
}
export function generateAsymmetricSignature(clientKey:string,timestamp:string,privateKey:string|crypto.KeyObject):string{
 assertSnapTimestamp(timestamp);if(!clientKey||/[|\x00-\x20]/.test(clientKey))throw Error('KOPRA_CLIENT_KEY_INVALID');
 const key=typeof privateKey==='string'?crypto.createPrivateKey(privateKey):privateKey;
 if(key.asymmetricKeyType!=='rsa'||(key.asymmetricKeyDetails?.modulusLength||0)<2048)throw Error('KOPRA_RSA_KEY_INVALID');
 return crypto.sign('RSA-SHA256',Buffer.from(clientKey+'|'+timestamp,'utf8'),{key,padding:crypto.constants.RSA_PKCS1_PADDING}).toString('base64');
}
export function generateSymmetricSignature(method:string,relativeUrl:string,token:string,bodyBytes:string,timestamp:string,secret:string|Buffer):string{
 assertSnapTimestamp(timestamp);validateRelativeUrl(relativeUrl);
 if(!['GET','POST'].includes(method)||!token||/[\x00-\x20]/.test(token)||!secret.length)throw Error('KOPRA_SIGNATURE_INPUT_INVALID');
 const hashedBody=crypto.createHash('sha256').update(bodyBytes,'utf8').digest('hex');
 const input=[method,relativeUrl,token,hashedBody,timestamp].join(':');
 return crypto.createHmac('sha512',secret).update(input,'utf8').digest('base64');
}
export function generateExternalId(date=new Date()):string{
 // WIB calendar prefix + 24 cryptographically random decimal digits.
 // Persistent UNIQUE constraint remains the final collision guard.
 const day=formatSnapTimestamp(date).slice(0,10).replaceAll('-','');
 const digits=Array.from({length:24},()=>crypto.randomInt(0,10)).join('');
 return day+digits;
}
export function validateExternalId(value:string):string{if(!/^\d{12,36}$/.test(value))throw Error('KOPRA_EXTERNAL_ID_INVALID');return value;}
export function hashBytes(value:Buffer|string){return crypto.createHash('sha256').update(value).digest('hex');}
export type CallbackScheme={kind:'mock-rsa-sha256';publicKey:crypto.KeyObject}|{kind:'mock-hmac-sha512';secret:Buffer};
// The bank-specific callback canonical string is NOT supplied by the guide.
// This explicitly mock-only format verifies exact bytes, not guessed FSD.
export function verifyWebhookSignature(raw:Buffer,timestamp:string,signature:string,scheme:CallbackScheme,now=new Date(),skewSeconds=120):boolean{
 try{
  const at=assertSnapTimestamp(timestamp);if(!Number.isInteger(skewSeconds)||skewSeconds<1||skewSeconds>300||Math.abs(now.getTime()-at)>skewSeconds*1000)return false;
  if(raw.length>262144||!signature||!/^[A-Za-z0-9+/]+={0,2}$/.test(signature))return false;
  const signed=Buffer.concat([Buffer.from(timestamp+'|','utf8'),raw]),sig=Buffer.from(signature,'base64');
  if(sig.toString('base64')!==signature)return false;
  if(scheme.kind==='mock-rsa-sha256')return scheme.publicKey.asymmetricKeyType==='rsa'&&crypto.verify('RSA-SHA256',signed,{key:scheme.publicKey,padding:crypto.constants.RSA_PKCS1_PADDING},sig);
  if(scheme.kind!=='mock-hmac-sha512'||scheme.secret.length<32)return false;
  const expected=crypto.createHmac('sha512',scheme.secret).update(signed).digest();
  return expected.length===sig.length&&crypto.timingSafeEqual(expected,sig);
 }catch{return false;}
}
