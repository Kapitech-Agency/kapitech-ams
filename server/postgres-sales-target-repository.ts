import {assignedSalesOwnerSQL} from './scoped-sales-access.ts';
import {recordedAcceptanceLateralSql} from './postgres-sales-acceptance-sql.ts';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import crypto from 'node:crypto';
type Metric='qualified_inquiry_count'|'accepted_quotation_count'|'accepted_quotation_value';
const metrics=['qualified_inquiry_count','accepted_quotation_count','accepted_quotation_value'];
export async function listSalesTargets(month:string,ownerId:string|null){
 // Period is in WIB, and credited to recorded qualification actor / quotation
 // creator, not a reassigned current owner or fictitious cash receipt.
 const {rows}=await getPostgresPool().query(`
 WITH accepted AS (
  SELECT p.workflow_created_by AS owner_id,p.currency,p.total,
   CASE WHEN isfinite(a.event_at) AND a.event_at<=now() THEN a.event_at END AS event_at
  FROM proposals p LEFT JOIN ${recordedAcceptanceLateralSql} a ON true
  WHERE p.status='Accepted' AND p.workflow_created_by IS NOT NULL
    AND ($2::text IS NULL OR p.workflow_created_by=$2)
 ), unknown_acceptance AS (
  SELECT owner_id,'accepted_quotation_count'::text metric,''::text currency FROM accepted WHERE event_at IS NULL
  UNION SELECT owner_id,'accepted_quotation_value',currency FROM accepted WHERE event_at IS NULL
 ), achievement AS (
   SELECT q.qualified_by AS owner_id,'qualified_inquiry_count'::text metric,''::text currency,count(*)::numeric actual
   FROM inquiry_qualifications q JOIN leads l ON l.id=q.lead_id
   WHERE q.decision='qualified' AND l.metadata->>'type'='inquiry'
     AND date_trunc('month',q.qualified_at AT TIME ZONE 'Asia/Jakarta')::date=$1::date
   GROUP BY q.qualified_by
   UNION ALL
   SELECT owner_id,'accepted_quotation_count','',count(*)::numeric FROM accepted
   WHERE date_trunc('month',event_at AT TIME ZONE 'Asia/Jakarta')::date=$1::date GROUP BY owner_id
   UNION ALL
   SELECT owner_id,'accepted_quotation_value',currency,sum(total) FROM accepted
   WHERE currency IN ('IDR','USD') AND date_trunc('month',event_at AT TIME ZONE 'Asia/Jakarta')::date=$1::date GROUP BY owner_id,currency
 )
 SELECT t.id,t.owner_user_id AS "ownerId",u.name AS "ownerName",to_char(t.month,'YYYY-MM') AS month,t.metric,t.currency,t.target,
 t.version,CASE WHEN EXISTS(SELECT 1 FROM unknown_acceptance x WHERE x.owner_id=t.owner_user_id AND x.metric=t.metric AND x.currency=t.currency) THEN NULL ELSE COALESCE(a.actual,0) END actual FROM sales_targets t JOIN users u ON u.id=t.owner_user_id
 LEFT JOIN achievement a ON a.owner_id=t.owner_user_id AND a.metric=t.metric AND a.currency=t.currency
 WHERE t.month=$1::date AND ($2::text IS NULL OR t.owner_user_id=$2)
 ORDER BY u.name,t.metric,t.currency
 `,[month+'-01',ownerId]);
 return rows;
}
export async function saveSalesTarget(input:{ownerId:string;month:string;metric:Metric;currency:string;target:string;version:number},actorId:string,audit:AuditEntry){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)||!metrics.includes(input.metric)||!/^\d{1,12}(?:\.\d{1,2})?$/.test(input.target)||Number(input.target)<=0||Number(input.target)>100000000000||!Number.isInteger(input.version)||input.version<0|| (input.metric==='accepted_quotation_value'?!['IDR','USD'].includes(input.currency):input.currency!==''||!Number.isInteger(Number(input.target))))throw Error('SALES_TARGET_INVALID');
 return withPostgresTransaction(async db=>{
   const valid=await db.query(`SELECT 1 FROM users WHERE id=$1 AND status='active' AND ${assignedSalesOwnerSQL} FOR SHARE`,[input.ownerId]);if(!valid.rowCount)throw Error('SALES_TARGET_OWNER_INVALID');
   await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['sales-target:'+JSON.stringify([input.ownerId,input.month,input.metric,input.currency])]);
   const prior=(await db.query("SELECT * FROM sales_targets WHERE owner_user_id=$1 AND month=$2::date AND metric=$3 AND currency=$4 FOR UPDATE",[input.ownerId,input.month+'-01',input.metric,input.currency])).rows[0];
   if(Number(prior?.version||0)!==input.version)throw Error('SALES_TARGET_VERSION_CONFLICT');
   const result=await db.query("INSERT INTO sales_targets(id,owner_user_id,month,metric,currency,target,recorded_by) VALUES($1,$2,$3::date,$4,$5,$6::numeric,$7) ON CONFLICT(owner_user_id,month,metric,currency) DO UPDATE SET target=EXCLUDED.target,recorded_by=EXCLUDED.recorded_by,version=sales_targets.version+1,updated_at=NOW() RETURNING id,version",[prior?.id||'target_'+crypto.randomUUID(),input.ownerId,input.month+'-01',input.metric,input.currency,input.target,actorId]);
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return result.rows[0];
 });
}
