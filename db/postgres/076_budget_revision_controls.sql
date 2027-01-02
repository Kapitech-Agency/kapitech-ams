BEGIN;
ALTER TABLE finance_workbook_records ADD CONSTRAINT finance_budget_revision_review CHECK (
 record_type<>'operational-budget' OR COALESCE(payload->>'reviewRequired','false')<>'true'
 OR (NULLIF(payload->>'submittedByUserId','') IS NOT NULL AND
     (status<>'approved' OR (
       NULLIF(payload->>'approvedByUserId','') IS NOT NULL
       AND payload->>'approvedByUserId'<>payload->>'submittedByUserId'
       AND payload->>'budgetAmount' IS NOT NULL
       AND NULLIF(payload->>'approvedAt','') IS NOT NULL
     )))
);
COMMIT;
