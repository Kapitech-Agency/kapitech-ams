import {getPostgresPool} from './postgres.ts';
import {decryptSecret,isEncryptedSecret} from './secret-crypto.ts';
export async function postgresMfaEvidence(){
 const {rows}=await getPostgresPool().query<{mfa_enabled:boolean;mfa_secret:string|null}>("SELECT mfa_enabled,mfa_secret FROM users WHERE status='active'");
 let enabledCount=0;
 for(const row of rows){
  if(!row.mfa_enabled||!isEncryptedSecret(row.mfa_secret))continue;
  try{const secret=decryptSecret(row.mfa_secret);if(secret&&/^[A-Z2-7]{16,128}$/.test(secret))enabledCount++;}catch{/* malformed or wrong-key evidence is not healthy */}
 }
 const complete=rows.length>0&&rows.length===enabledCount;
 return {activeUserCount:rows.length,enabledCount,coveragePercent:rows.length?Math.round(100*enabledCount/rows.length):0,complete,ready:complete};
}
