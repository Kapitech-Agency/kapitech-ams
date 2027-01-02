import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
const fields=['fullName','email','company','phone','services','budget','message','source','type','portfolioUrl','rateCard','specialty','positionTitle','experienceYears','tools','resumeUrl','linkedinUrl','availability','location','industry','ndaRequested','briefUrl','attribution'] as const;
function canonical(v:unknown):unknown{
 if(Array.isArray(v))return v.map(canonical);
 if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)]));
 return v??null;
}
export function submissionFingerprint(lead:any){
 return crypto.createHash('sha256').update(JSON.stringify(canonical(Object.fromEntries([...fields.map(k=>[k,lead[k]??null]),...(lead.positionId?[['positionId',lead.positionId]]:[])])))).digest('hex');
}
export function sameSubmission(existing:any,proposed:any){
 // Legacy records lack immutable original payload evidence; do not reveal
 // existing submissions or infer identity from edited business fields.
 return /^[a-f0-9]{64}$/.test(String(existing?.submissionFingerprint||''))&&existing.submissionFingerprint===submissionFingerprint(proposed);
}
export const normalizeIdentity=(v:unknown)=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
export const businessLeadStatuses=new Set(['new','in-review','in_review','contacted','closed']);
export const applicantLeadStatuses=new Set(['new','screening','shortlisted','interview','hired','rejected','withdrawn']);
export function validateLeadPatch(existing:any,patch:any,scope:'business'|'applicant'){
 if(patch.type!==undefined&&String(patch.type||'').toLowerCase()!==String(existing.type||'').toLowerCase())throw Error('LEAD_TYPE_IMMUTABLE');
 if(patch.status!==undefined&&!(scope==='applicant'?applicantLeadStatuses:businessLeadStatuses).has(String(patch.status)))throw Error('INVALID_LEAD_STATUS');
 if(existing.convertedClientId&&patch.status!==undefined&&patch.status!=='closed')throw Error('LEAD_CONVERTED_HISTORY');
}
export function sourceHistory(metadata:any,lead:any,at:string){
 const entries=Array.isArray(metadata?.inquirySourceHistory)?metadata.inquirySourceHistory.filter((x:any)=>x&&typeof x.leadId==='string'):[];
 const priorId=String(metadata?.convertedFromLeadId||'');
 if(priorId&&!entries.some((x:any)=>x.leadId===priorId))entries.push({leadId:priorId,source:String(metadata.leadSource||''),recordedAt:null});
 if(!entries.some((x:any)=>x.leadId===String(lead.id)))entries.push({leadId:String(lead.id),source:String(lead.source||''),recordedAt:at});
 return {...metadata,convertedFromLeadId:priorId||String(lead.id),leadSource:priorId?String(metadata.leadSource||''):String(lead.source||''),inquirySourceHistory:entries};
}
export function chooseClientIdentity(rows:any[],email:string,company:string){
 const matches=rows.filter(r=>normalizeIdentity(r.email)===email&&email);
 const companyMatches=rows.filter(r=>normalizeIdentity(r.company??r.companyName)===company&&company);
 if(matches.length>1||companyMatches.length>1)throw Error('CLIENT_IDENTITY_CONFLICT');
 if(matches[0]&&company&&normalizeIdentity(matches[0].company??matches[0].companyName)&&normalizeIdentity(matches[0].company??matches[0].companyName)!==company)throw Error('CLIENT_IDENTITY_CONFLICT');
 if(companyMatches[0]&&normalizeIdentity(companyMatches[0].email)!==email)throw Error('CLIENT_IDENTITY_CONFLICT');
 if(matches[0]&&companyMatches[0]&&matches[0].id!==companyMatches[0].id)throw Error('CLIENT_IDENTITY_CONFLICT');
 return matches[0]||companyMatches[0]||null;
}
/** Stable shared advisory keys serialize legacy and canonical conversions. */
export async function lockCanonicalClientIdentity(db:Pick<PoolClient,'query'>,emailRaw:unknown,companyRaw:unknown){
 const email=normalizeIdentity(emailRaw),company=normalizeIdentity(companyRaw);
 if(!email)throw Error('CLIENT_IDENTITY_REQUIRED');
 for(const key of ['email:'+email,...(company?['company:'+company]:[])].sort())await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 5612047))',['client-identity:'+key]);
 const {rows}=await db.query(`SELECT * FROM clients WHERE lower(trim(COALESCE(email,'')))=$1 OR
 ($2<>'' AND lower(regexp_replace(trim(COALESCE(company,'')),'[[:space:]]+',' ','g'))=$2) ORDER BY id FOR UPDATE`,[email,company]);
 return chooseClientIdentity(rows,email,company);
}
