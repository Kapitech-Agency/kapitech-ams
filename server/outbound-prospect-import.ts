import crypto from 'node:crypto';
import {assignedSalesOwnerSQL} from './scoped-sales-access.ts';
import {withPostgresTransaction,getPostgresPool} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';

export const OUTBOUND_BATCH_LIMIT=100;
type RowInput={sourceRow:number;sourceNumber:number;company:string;phone:string;email:string;contactRaw:string;region:string;industry:string;location:string;whatsapp:string;website:string;social:string;mapUrl:string;scale:string;outreachStatus:string;sourceOwner:string;priority:'high'|'normal'|'low';sourcePriority:string;source:string;recommendedService:string;ownerId:string|null};
type ImportBatch={sourceId:string;sourceTitle:string;rows:RowInput[]};
const limits={company:200,phone:80,email:254,contactRaw:160,region:120,industry:160,location:250,whatsapp:800,website:400,social:1000,mapUrl:1000,scale:80,outreachStatus:80,sourceOwner:160,source:120,recommendedService:500} as const;
const obj=(value:unknown):Record<string,unknown>=>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('OUTBOUND_IMPORT_INVALID');return value as Record<string,unknown>;};
const str=(v:unknown,max:number,required=false):string=>{if(v===undefined||v===null)v='';if(typeof v!=='string')throw Error('OUTBOUND_IMPORT_INVALID');const s=v.trim();if(s.length>max||required&&!s||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))throw Error('OUTBOUND_IMPORT_INVALID');return s;};
export const outboundCompanyKey=(value:unknown)=>String(value??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const emailKey=(value:unknown)=>String(value??'').trim().toLowerCase();
const phoneKey=(value:unknown)=>String(value??'').replace(/\D/g,'').replace(/^0/,'62');
const leadId=(sourceId:string,company:string)=>'lead_outbound_'+crypto.createHash('sha256').update(sourceId+'\0'+outboundCompanyKey(company)).digest('hex').slice(0,48);
export function normalizeOutboundImport(body:unknown):ImportBatch{
 const b=obj(body),sourceId=str(b.sourceId,150,true),sourceTitle=str(b.sourceTitle,180,true);
 if(!/^[A-Za-z0-9_-]{8,150}$/.test(sourceId)||!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>OUTBOUND_BATCH_LIMIT)throw Error('OUTBOUND_IMPORT_INVALID');
 const rows=b.rows.map((value):RowInput=>{
  const r=obj(value),fields=Object.fromEntries(Object.entries(limits).map(([k,n])=>[k,str(r[k],n,k==='company')])) as Record<keyof typeof limits,string>;
  const sourceRow=Number(r.sourceRow),sourceNumber=Number(r.sourceNumber);
  if(!Number.isInteger(sourceRow)||sourceRow<1||sourceRow>1000000||!Number.isInteger(sourceNumber)||sourceNumber<1||sourceNumber>1000000)throw Error('OUTBOUND_IMPORT_INVALID');
  const email=emailKey(fields.email),sourcePriority=str(r.priority,20,true).toLowerCase();
  if(email&&!/^\S+@\S+\.\S+$/.test(email))throw Error('OUTBOUND_IMPORT_INVALID');
  if(!['high','medium','normal','low'].includes(sourcePriority)||!['belum dihubungi','new'].includes(fields.outreachStatus.toLowerCase()))throw Error('OUTBOUND_IMPORT_INVALID');
  if(!email&&!fields.phone&&!fields.whatsapp&&!fields.mapUrl&&!fields.social)throw Error('OUTBOUND_IMPORT_INVALID');
  const ownerId=str(r.ownerId,120)||null;
  return {...fields,sourceRow,sourceNumber,email,sourcePriority,priority:sourcePriority==='medium'?'normal':sourcePriority as RowInput['priority'],ownerId};
 });
 if(new Set(rows.map(r=>r.sourceRow)).size!==rows.length||new Set(rows.map(r=>outboundCompanyKey(r.company))).size!==rows.length)throw Error('OUTBOUND_IMPORT_INVALID');
 return {sourceId,sourceTitle,rows};
}

function message(r:RowInput,sourceTitle:string){
 return [
  'Outbound prospect — not yet contacted. Source: '+sourceTitle+' (row '+r.sourceRow+').',
  ['Recommended service',r.recommendedService],['Industry',r.industry],['Region',r.region],['Location',r.location],
  ['Business scale',r.scale],['Website status',r.website],['Contact (source)',r.contactRaw],
  ['WhatsApp',r.whatsapp],['Social / platform',r.social],['Google Maps',r.mapUrl],['Original sales PIC',r.sourceOwner],
  ['Original priority',r.sourcePriority],['Outreach status',r.outreachStatus]
 ].map(v=>typeof v==='string'?v:v[1]?v[0]+': '+v[1]:'').filter(Boolean).join('\n');
}

export async function importOutboundProspects(batch:ImportBatch,actorId:string,audit:AuditEntry){
 const {sourceId,sourceTitle,rows}=batch;
 return withPostgresTransaction(async db=>{
  // All bulk batches serialize; regular prospect creation serializes on the
  // same contact key. No existing lead or client is ever updated.
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:ams:outbound-prospect-import',0))");
  for(const email of [...new Set(rows.map(r=>r.email).filter(Boolean))].sort())await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['sales-contact:'+email]);
  const ownerIds=[...new Set(rows.map(r=>r.ownerId).filter((v):v is string=>Boolean(v)))];
  if(ownerIds.length){const allowed=await db.query(`SELECT id FROM users WHERE id=ANY($1::text[]) AND status='active' AND ${assignedSalesOwnerSQL} FOR SHARE`,[ownerIds]);if(allowed.rowCount!==ownerIds.length)throw Error('OUTBOUND_IMPORT_OWNER_INVALID');}
  const existing=(await db.query("SELECT id,company,email,phone,metadata->>'type' AS type,metadata->'outboundImport'->>'sourceId' AS source_id FROM leads WHERE lower(trim(COALESCE(metadata->>'type','')))='inquiry' OR id=ANY($1::text[])",[rows.map(r=>leadId(sourceId,r.company))])).rows;
  const ids=new Map(existing.map(r=>[String(r.id),r])),companies=new Set(existing.map(r=>outboundCompanyKey(r.company)).filter(Boolean)),emails=new Set(existing.map(r=>emailKey(r.email)).filter(Boolean)),phones=new Set(existing.map(r=>phoneKey(r.phone)).filter(Boolean));
  const inserts:any[]=[];let alreadyImported=0,existingProspects=0;
  for(const r of rows){
   const id=leadId(sourceId,r.company),key=outboundCompanyKey(r.company),phone=phoneKey(r.phone),prior=ids.get(id);
   if(prior){if(prior.type==='inquiry'&&prior.source_id===sourceId)alreadyImported++;else existingProspects++;continue;}
   if(companies.has(key)||r.email&&emails.has(r.email)||phone&&phones.has(phone)){existingProspects++;continue;}
   companies.add(key);if(r.email)emails.add(r.email);if(phone)phones.add(phone);
   const summary=message(r,sourceTitle);if(summary.length>3000)throw Error('OUTBOUND_IMPORT_INVALID');
   const outboundImport={sourceId,sourceTitle,sourceRow:r.sourceRow,sourceNumber:r.sourceNumber,sourcePriority:r.sourcePriority,sourceOwner:r.sourceOwner,region:r.region,industry:r.industry,location:r.location,contactRaw:r.contactRaw,whatsapp:r.whatsapp,website:r.website,social:r.social,mapUrl:r.mapUrl,scale:r.scale,recommendedService:r.recommendedService,outreachStatus:r.outreachStatus,importedBy:actorId};
   inserts.push({id,full_name:r.company,email:r.email,company:r.company,phone:r.phone,message:summary,source:r.source||'Outbound prospect',owner_id:r.ownerId,service_category:r.recommendedService||null,metadata:{type:'inquiry',priority:r.priority,industry:r.industry,location:r.location,outboundImport}});
  }
  let inserted=0;
  if(inserts.length){
   const result=await db.query(`INSERT INTO leads(id,full_name,email,company,phone,message,source,service_category,status,metadata,sales_owner_user_id,created_at,updated_at)
    SELECT id,full_name,email,company,phone,message,source,service_category,'new',metadata,owner_id,NOW(),NOW()
    FROM jsonb_to_recordset($1::jsonb) AS x(id text,full_name text,email text,company text,phone text,message text,source text,service_category text,metadata jsonb,owner_id text)
    ON CONFLICT(id) DO NOTHING RETURNING id`,[JSON.stringify(inserts)]);
   inserted=result.rowCount||0;if(inserted!==inserts.length)throw Error('OUTBOUND_IMPORT_CONFLICT');
   await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,details:'Imported '+inserted+' new outbound prospects from source '+sourceId+'; '+alreadyImported+' already imported, '+existingProspects+' existing; source rows '+Math.min(...rows.map(r=>r.sourceRow))+'–'+Math.max(...rows.map(r=>r.sourceRow))+'. No client, deal, or outreach created.'});
  }
  return {received:rows.length,inserted,alreadyImported,existingProspects};
 });
}

export async function outboundImportStatus(sourceId:string){
 if(!/^[A-Za-z0-9_-]{8,150}$/.test(sourceId))throw Error('OUTBOUND_IMPORT_INVALID');
 const {rows}=await getPostgresPool().query(`SELECT count(*)::int AS count,count(*) FILTER(WHERE trim(email)<>'')::int AS "withEmail",count(*) FILTER(WHERE sales_owner_user_id IS NOT NULL)::int AS assigned FROM leads WHERE metadata->>'type'='inquiry' AND metadata->'outboundImport'->>'sourceId'=$1`,[sourceId]);
 return rows[0];
}
