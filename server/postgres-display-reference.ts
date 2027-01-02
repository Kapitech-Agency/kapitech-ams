import crypto from 'node:crypto';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import {referenceRateStatus,type ReferenceRateSnapshot,UNAVAILABLE_REFERENCE} from '../src/lib/displayExchangeRates.ts';
export const referenceDigest=(snapshot:ReferenceRateSnapshot)=>crypto.createHash('sha256').update(JSON.stringify([snapshot.date,Object.entries(snapshot.rates).sort(([a],[b])=>a.localeCompare(b)),snapshot.origin])).digest('hex');
/** Strict parser for the ECB daily reference XML subset. No DTD/entity processing, network, or arbitrary XML. */
export function parseReviewedEcbXml(xml:unknown,now=new Date()):ReferenceRateSnapshot{
 if(typeof xml!=='string'||xml.length>65536||/<!DOCTYPE|<!ENTITY|<!--|&/i.test(xml))throw Error('DISPLAY_REFERENCE_INVALID');
 const content=xml.trim().replace(/^<\?xml\s+version=['"]1\.0['"](?:\s+encoding=['"]UTF-8['"])?\s*\?>\s*/i,'');
 const envelope=content.match(/^<gesmes:Envelope\s+xmlns:gesmes=['"]http:\/\/www\.gesmes\.org\/xml\/2002-08-01['"]\s+xmlns=['"]http:\/\/www\.ecb\.int\/vocabulary\/2002-08-01\/eurofxref['"]\s*>\s*<gesmes:subject>Reference rates<\/gesmes:subject>\s*<gesmes:Sender>\s*<gesmes:name>European Central Bank<\/gesmes:name>\s*<\/gesmes:Sender>\s*<Cube>\s*<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]\s*>([\s\S]*?)<\/Cube>\s*<\/Cube>\s*<\/gesmes:Envelope>$/);
 if(!envelope)throw Error('DISPLAY_REFERENCE_INVALID');
 const rates:Record<string,number>={EUR:1};let rest=envelope[2].trim();
 while(rest){const item=rest.match(/^<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]\s*\/\s*>\s*/);
  if(!item||Object.hasOwn(rates,item[1])||Object.keys(rates).length>=128)throw Error('DISPLAY_REFERENCE_INVALID');
  rates[item[1]]=Number(item[2]);rest=rest.slice(item[0].length);
 }
 const snapshot:ReferenceRateSnapshot={date:envelope[1],rates,origin:'imported'};
 if(referenceRateStatus(snapshot,now)!=='available')throw Error('DISPLAY_REFERENCE_INVALID');
 return snapshot;
}
function fromRow(row:any):ReferenceRateSnapshot{
 if(!row)return UNAVAILABLE_REFERENCE;
 const snapshot:ReferenceRateSnapshot={date:String(row.reference_date),rates:row.rates,origin:'imported'};
 return referenceDigest(snapshot)===row.snapshot_sha256?snapshot:UNAVAILABLE_REFERENCE;
}
export async function readReviewedReference():Promise<ReferenceRateSnapshot>{
 const row=(await getPostgresPool().query("SELECT reference_date::text,rates,snapshot_sha256 FROM display_reference_snapshots ORDER BY reference_date DESC LIMIT 1")).rows[0];
 return fromRow(row);
}
export async function storeReviewedReference(xml:unknown,attested:unknown,audit:AuditEntry,now=new Date()):Promise<ReferenceRateSnapshot>{
 if(attested!==true||!audit.actorUserId)throw Error('DISPLAY_REFERENCE_INVALID');
 const snapshot=parseReviewedEcbXml(xml,now),digest=referenceDigest(snapshot),source=crypto.createHash('sha256').update(String(xml)).digest('hex');
 return withPostgresTransaction(async c=>{
  await c.query("SELECT pg_advisory_xact_lock(hashtext('workspace-display-reference'))");
  const latest=(await c.query("SELECT reference_date::text,rates,snapshot_sha256 FROM display_reference_snapshots ORDER BY reference_date DESC LIMIT 1 FOR UPDATE")).rows[0];
  if(latest&&String(latest.reference_date)>snapshot.date)throw Error('DISPLAY_REFERENCE_OLD');
  if(latest&&String(latest.reference_date)===snapshot.date){
   if(latest.snapshot_sha256!==digest||fromRow(latest)===UNAVAILABLE_REFERENCE)throw Error('DISPLAY_REFERENCE_CONFLICT');
   return fromRow(latest);
  }
  await c.query('INSERT INTO display_reference_snapshots(reference_date,rates,source_sha256,snapshot_sha256,reviewed_by) VALUES($1,$2,$3,$4,$5)',[snapshot.date,JSON.stringify(snapshot.rates),source,digest,audit.actorUserId]);
  await postgresAuditLogRepository.appendWithinTransaction(c,{...audit,action:'DISPLAY_REFERENCE_RECORDED',details:'Operator-reviewed daily ECB display reference stored for '+snapshot.date+'. No ledger changes.'});
  return snapshot;
 });
}
