BEGIN;
-- Reconciliation existed in the API but the original workbook type constraint omitted it.
ALTER TABLE finance_workbook_records DROP CONSTRAINT finance_workbook_records_record_type_check;
ALTER TABLE finance_workbook_records ADD CONSTRAINT finance_workbook_records_record_type_check CHECK (record_type IN (
 'chart-of-accounts','cash-bank-opening','cash-bank-transaction','petty-cash-voucher','vendor-bill','vendor-bill-payment',
 'operational-budget','project-finance','team-fee','project-allocation','journal-entry','monthly-closing',
 'cash-reconciliation','balance-sheet-opening','monthly-closing-lock'
));
ALTER TABLE finance_workbook_records ADD CONSTRAINT finance_cash_evidence_review CHECK (
 record_type NOT IN ('cash-bank-opening','cash-reconciliation')
 OR COALESCE(payload->>'approvalRequired','false') <> 'true'
 OR status NOT IN ('active','verified')
 OR (
  created_by_user_id IS NOT NULL AND NULLIF(payload->>'approvedByUserId','') IS NOT NULL
  AND payload->>'approvedByUserId' <> created_by_user_id
  AND NULLIF(payload->>'approvedAt','') IS NOT NULL
  AND length(trim(COALESCE(payload->>'evidenceReference',payload->>'statementReference','')))>0
  AND (record_type <> 'cash-reconciliation' OR NULLIF(payload->>'ledgerSnapshot','') IS NOT NULL)
 ));
COMMIT;
