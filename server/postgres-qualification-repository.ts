import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
export const postgresQualificationRepository={
 async get(leadId:string){
  const r=await getPostgresPool().query("SELECT q.* FROM inquiry_qualifications q JOIN leads l ON l.id=q.lead_id WHERE q.lead_id=$1 AND COALESCE(l.metadata->>'type','inquiry') IN ('','inquiry')",[leadId]);return r.rows[0]||null;
 },
 async save(leadId:string,input:{decision:string;need:string;scope:string;nextStep:string;version:number},actorId:string,audit:AuditEntry,scopedOwnerId?:string){
  if(!['qualified','not_qualified'].includes(input.decision)||!input.need.trim()||!input.scope.trim()||!input.nextStep.trim()||!Number.isInteger(input.version)||input.version<0)throw Error('QUALIFICATION_INPUT_INVALID');
  return withPostgresTransaction(async db=>{
   const lead=(await db.query('SELECT * FROM leads WHERE id=$1 FOR UPDATE',[leadId])).rows[0];
   if(!lead||scopedOwnerId&&(lead.sales_owner_user_id!==scopedOwnerId||lead.metadata?.type!=='inquiry')||!['','inquiry'].includes(String(lead.metadata?.type||'').toLowerCase()))throw Error('QUALIFICATION_INQUIRY_INVALID');
   const existing=(await db.query('SELECT * FROM inquiry_qualifications WHERE lead_id=$1 FOR UPDATE',[leadId])).rows[0];
   if(Number(existing?.version||0)!==input.version)throw Error('QUALIFICATION_VERSION_CONFLICT');
   if((await db.query("SELECT 1 FROM proposals WHERE source_lead_id=$1 AND status<>'Draft' LIMIT 1",[leadId])).rowCount)throw Error('QUALIFICATION_HISTORY_LOCKED');
   const event={actorId,at:new Date().toISOString(),decision:input.decision,need:input.need,scope:input.scope,nextStep:input.nextStep};
   const result=await db.query(`INSERT INTO inquiry_qualifications(lead_id,decision,need,scope,next_step,qualified_by,history) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
    ON CONFLICT(lead_id) DO UPDATE SET decision=EXCLUDED.decision,need=EXCLUDED.need,scope=EXCLUDED.scope,next_step=EXCLUDED.next_step,qualified_by=EXCLUDED.qualified_by,qualified_at=NOW(),
    version=inquiry_qualifications.version+1,history=inquiry_qualifications.history||EXCLUDED.history RETURNING *`,[leadId,input.decision,input.need,input.scope,input.nextStep,actorId,JSON.stringify([event])]);
   await postgresAuditLogRepository.appendWithinTransaction(db,audit);return result.rows[0];
  });
 }
};
