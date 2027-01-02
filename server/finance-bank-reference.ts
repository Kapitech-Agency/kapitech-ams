/** Prevent a manually recorded movement from duplicating a native source settlement. */
export async function lockBankReference(client:any,reference:unknown):Promise<string>{
 const key=String(reference||'').trim().toLowerCase();
 if(!key)throw Error('BANK_REFERENCE_REQUIRED');
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['kapitech:bank-reference:'+key]);
 return key;
}
export async function rejectManualMovementCollision(client:any,reference:unknown):Promise<void>{
 const key=await lockBankReference(client,reference);
 const existing=await client.query("SELECT id FROM finance_workbook_records WHERE record_type='cash-bank-transaction' AND archived_at IS NULL AND lower(trim(payload->>'reference'))=$1 LIMIT 1",[key]);
 if(existing.rows[0])throw Error('BANK_REFERENCE_ALREADY_RECORDED_AS_MOVEMENT');
}
export async function rejectSourceSettlementCollision(client:any,key:string):Promise<void>{
 const found=await client.query(`SELECT id FROM invoice_payments WHERE lower(trim(reference))=$1
 UNION ALL SELECT id FROM finance_workbook_records WHERE record_type='vendor-bill-payment' AND archived_at IS NULL AND lower(trim(payload->>'reference'))=$1
 UNION ALL SELECT id FROM expenses e WHERE status='posted' AND archived_at IS NULL AND (
 lower(trim(e.metadata->>'paymentReference'))=$1 OR EXISTS(
 SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.metadata->'payments')='array' THEN e.metadata->'payments' ELSE '[]'::jsonb END) p WHERE lower(trim(p->>'reference'))=$1)) LIMIT 1`,[key]);
 if(found.rows[0])throw Error('BANK_REFERENCE_ALREADY_RECORDED_IN_SOURCE_REGISTER');
}
