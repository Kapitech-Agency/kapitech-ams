import crypto from 'node:crypto';
/** Test-only encrypted logical archive, bound to an explicitly named isolated target.
 * Never used for production restores or automatically applied to an existing DB.
 */
export function assertSyntheticDatabaseUrl(value:string){
 const u=new URL(value);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||!/^\/[a-z0-9_]+_test$/.test(u.pathname))throw Error('SYNTHETIC_RECOVERY_TARGET_REQUIRED');
 return u;
}
export function sealRecoveryArchive(payload:unknown,key:Buffer,target:string){
 const u=assertSyntheticDatabaseUrl(target);
 if(key.length!==32)throw Error('INVALID_RECOVERY_KEY');
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from(u.pathname));
 const body=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final()]);
 return Buffer.concat([Buffer.from('KAPI-TEST-RECOVERY-V1:'),iv,cipher.getAuthTag(),body]);
}
export function openRecoveryArchive(bytes:Buffer,key:Buffer,target:string,hash:string){
 const u=assertSyntheticDatabaseUrl(target),prefix=Buffer.from('KAPI-TEST-RECOVERY-V1:');
 if(key.length!==32||bytes.length>64*1024*1024||!bytes.subarray(0,prefix.length).equals(prefix)||crypto.createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('RECOVERY_ARCHIVE_INTEGRITY_FAILED');
 const decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(prefix.length,prefix.length+12));decipher.setAuthTag(bytes.subarray(prefix.length+12,prefix.length+28));
 decipher.setAAD(Buffer.from(u.pathname));
 return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(prefix.length+28)),decipher.final()]).toString('utf8'));
}
