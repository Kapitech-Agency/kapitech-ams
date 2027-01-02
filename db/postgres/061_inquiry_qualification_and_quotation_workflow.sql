CREATE TABLE inquiry_qualifications (
 lead_id TEXT PRIMARY KEY REFERENCES leads(id) ON DELETE RESTRICT,
 decision TEXT NOT NULL CHECK(decision IN ('qualified','not_qualified')),
 need TEXT NOT NULL CHECK(length(trim(need))>0),
 scope TEXT NOT NULL CHECK(length(trim(scope))>0),
 next_step TEXT NOT NULL CHECK(length(trim(next_step))>0),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 qualified_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 qualified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array')
);
ALTER TABLE inquiry_qualifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposals
 ADD COLUMN workflow_version INTEGER NOT NULL DEFAULT 0 CHECK(workflow_version>=0),
 ADD COLUMN workflow_created_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
 ADD COLUMN source_lead_id TEXT REFERENCES leads(id) ON DELETE RESTRICT,
 ADD COLUMN workflow_reviewed_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
 ADD COLUMN recorded_sent_reference TEXT,
 ADD COLUMN customer_outcome_reference TEXT,
 ADD COLUMN workflow_history JSONB NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN request_fingerprint CHAR(64);
CREATE INDEX proposals_source_lead_idx ON proposals(source_lead_id);
ALTER TABLE proposals ADD CONSTRAINT quotation_workflow_evidence_check CHECK(
 workflow_version=0 OR (
  workflow_created_by IS NOT NULL AND
  (status NOT IN ('Approved','Sent','Accepted','Rejected') OR workflow_reviewed_by IS NOT NULL) AND
  (status NOT IN ('Sent','Accepted','Rejected') OR (recorded_sent_reference IS NOT NULL AND length(trim(recorded_sent_reference))>0)) AND
  (status NOT IN ('Accepted','Rejected') OR (customer_outcome_reference IS NOT NULL AND length(trim(customer_outcome_reference))>0))
 )
);
