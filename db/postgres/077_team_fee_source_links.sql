BEGIN;
CREATE UNIQUE INDEX finance_team_fee_expense_unique ON finance_workbook_records ((payload->>'linkedExpenseId'))
WHERE record_type='team-fee' AND NULLIF(payload->>'linkedExpenseId','') IS NOT NULL AND archived_at IS NULL;
ALTER TABLE finance_workbook_records ADD CONSTRAINT finance_team_fee_paid_source_check CHECK (
 record_type<>'team-fee' OR COALESCE(payload->>'sourceLinkRequired','false')<>'true'
 OR (NULLIF(payload->>'memberUserId','') IS NOT NULL AND (status<>'paid' OR NULLIF(payload->>'linkedExpenseId','') IS NOT NULL))
);
COMMIT;
