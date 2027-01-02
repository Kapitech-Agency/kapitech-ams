BEGIN;
ALTER TABLE finance_workbook_records ADD CONSTRAINT finance_vendor_bill_independent_review CHECK (
 record_type <> 'vendor-bill' OR COALESCE(payload->>'approvalRequired','false') <> 'true'
 OR status <> 'open' OR (
  created_by_user_id IS NOT NULL AND NULLIF(payload->>'approvedByUserId','') IS NOT NULL
  AND payload->>'approvedByUserId' <> created_by_user_id
  AND NULLIF(payload->>'approvedAt','') IS NOT NULL
  AND length(trim(COALESCE(payload->>'evidenceReference','')))>0
  AND payload->>'approvalState'='approved'
 ));
COMMIT;
