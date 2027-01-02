BEGIN;
ALTER TABLE expenses ADD COLUMN approval_workflow_required boolean NOT NULL DEFAULT false,
 ADD COLUMN approved_by_user_id text REFERENCES users(id) ON DELETE RESTRICT,
 ADD COLUMN approved_at timestamptz,
 ADD COLUMN evidence_reference text;
ALTER TABLE expenses ADD CONSTRAINT expenses_independent_review CHECK (
 NOT approval_workflow_required OR status <> 'posted' OR
 (recorded_by_user_id IS NOT NULL AND approved_by_user_id IS NOT NULL AND
  approved_by_user_id <> recorded_by_user_id AND approved_at IS NOT NULL AND
  evidence_reference IS NOT NULL AND length(trim(evidence_reference))>0));
COMMIT;
