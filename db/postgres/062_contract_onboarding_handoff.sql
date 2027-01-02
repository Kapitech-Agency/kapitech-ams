ALTER TABLE client_contracts ADD COLUMN source_proposal_id TEXT REFERENCES proposals(id) ON DELETE RESTRICT;
ALTER TABLE client_contracts ADD COLUMN workflow_version INTEGER NOT NULL DEFAULT 0 CHECK(workflow_version>=0);
ALTER TABLE client_contracts ADD COLUMN workflow_created_by TEXT REFERENCES users(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX client_contract_one_sow_per_proposal ON client_contracts(source_proposal_id) WHERE source_proposal_id IS NOT NULL;
CREATE TABLE client_contract_signoffs (
 contract_id TEXT PRIMARY KEY REFERENCES client_contracts(id) ON DELETE RESTRICT,
 document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
 storage_key TEXT NOT NULL REFERENCES document_file_objects(storage_key) ON DELETE RESTRICT,
 storage_version INTEGER NOT NULL CHECK(storage_version>=1),
 content_sha256 CHAR(64) NOT NULL,
 storage_sha256 CHAR(64) NOT NULL,
 reviewed_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 review_note TEXT NOT NULL CHECK(length(trim(review_note))>0)
);
ALTER TABLE client_contract_signoffs ENABLE ROW LEVEL SECURITY;
CREATE TABLE client_onboarding_records (
 contract_id TEXT PRIMARY KEY REFERENCES client_contracts(id) ON DELETE RESTRICT,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 contact_verified BOOLEAN NOT NULL,
 scope_verified BOOLEAN NOT NULL,
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 kickoff_date DATE NOT NULL,
 target_end_date DATE,
 internal_budget NUMERIC(18,2) NOT NULL CHECK(internal_budget>=0),
 budget_currency CHAR(3) NOT NULL DEFAULT 'IDR' CHECK(budget_currency='IDR'),
 review_note TEXT NOT NULL CHECK(length(trim(review_note))>0),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 status TEXT NOT NULL DEFAULT 'reviewed' CHECK(status IN ('reviewed','handed_off')),
 reviewed_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 project_id TEXT UNIQUE REFERENCES projects(id) ON DELETE RESTRICT,
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 CHECK(target_end_date IS NULL OR target_end_date>=kickoff_date),
 CHECK((status='reviewed' AND project_id IS NULL) OR (status='handed_off' AND project_id IS NOT NULL))
);
ALTER TABLE client_onboarding_records ENABLE ROW LEVEL SECURITY;
