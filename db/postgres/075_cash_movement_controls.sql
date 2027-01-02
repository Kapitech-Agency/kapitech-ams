BEGIN;
ALTER TABLE finance_workbook_records ADD CONSTRAINT finance_petty_cash_review_control CHECK (
 record_type <> 'petty-cash-voucher' OR COALESCE(payload->>'approvalRequired','false') <> 'true'
 OR status NOT IN ('approved','posted')
 OR (created_by_user_id IS NOT NULL AND NULLIF(payload->>'approvedByUserId','') IS NOT NULL
  AND payload->>'approvedByUserId' <> created_by_user_id
  AND length(trim(COALESCE(payload->>'evidenceReference','')))>0
  AND (status <> 'posted' OR NULLIF(payload->>'movementId','') IS NOT NULL))
);
CREATE UNIQUE INDEX finance_cash_voucher_movement_unique ON finance_workbook_records ((payload->>'voucherId'))
WHERE record_type='cash-bank-transaction' AND payload ? 'voucherId' AND archived_at IS NULL;
COMMIT;
