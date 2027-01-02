BEGIN;
-- Deliberately MOCK ONLY in this release. Official FSD/TSD, bank UAT and
-- approved activation must precede any migration that permits non-mock rows.
CREATE TABLE mandiri_account_mappings (
 id text PRIMARY KEY,
 environment text NOT NULL CHECK(environment='mock'),
 account_fingerprint char(64) NOT NULL UNIQUE CHECK(account_fingerprint~'^[0-9a-f]{64}$'),
 account_mask text NOT NULL CHECK(account_mask~'^\*{4}[0-9]{4}$'),
 account_encrypted bytea NOT NULL,
 gl_account_code text NOT NULL CHECK(gl_account_code~'^[0-9]{4}$'),
 currency char(3) NOT NULL CHECK(currency='IDR'),
 created_by text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE TABLE mandiri_transactions (
 id text PRIMARY KEY,
 environment text NOT NULL DEFAULT 'mock' CHECK(environment='mock'),
 external_id text NOT NULL UNIQUE CHECK(external_id~'^[0-9]{12,36}$'),
 partner_reference_no text NOT NULL UNIQUE CHECK(partner_reference_no~'^[A-Za-z0-9_-]{8,64}$'),
 request_fingerprint char(64) NOT NULL CHECK(request_fingerprint~'^[0-9a-f]{64}$'),
 reference_no text,
 transaction_type text NOT NULL CHECK(transaction_type='transfer'),
 transfer_rail text NOT NULL CHECK(transfer_rail IN ('intrabank','interbank','skn','rtgs','bi-fast')),
 account_mapping_id text NOT NULL REFERENCES mandiri_account_mappings(id) ON DELETE RESTRICT,
 source_account text NOT NULL CHECK(source_account~'^\*{4}[0-9]{4}$'),
 beneficiary_account text NOT NULL CHECK(beneficiary_account~'^\*{4}[0-9]{4}$'),
 beneficiary_bank_code text,
 amount_minor numeric(18,0) NOT NULL CHECK(amount_minor>0),
 amount numeric(20,2) GENERATED ALWAYS AS (amount_minor/100) STORED,
 currency char(3) NOT NULL CHECK(currency='IDR'),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SUCCESS','FAILED','SUSPECT')),
 submission_state text NOT NULL DEFAULT 'not_sent' CHECK(submission_state IN ('not_sent','sending','recorded')),
 approval_state text NOT NULL DEFAULT 'draft' CHECK(approval_state IN ('draft','approved')),
 finance_source_type text NOT NULL CHECK(finance_source_type IN ('expense','vendor-bill')),
 finance_source_id text NOT NULL,
 finance_source_version integer NOT NULL CHECK(finance_source_version>0),
 maker_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 approved_by text REFERENCES users(id) ON DELETE RESTRICT,
 approved_at timestamptz,
 approval_reason text,
 submitted_at timestamptz,
 request_payload_encrypted bytea NOT NULL,
 bank_response_code text CHECK(bank_response_code IS NULL OR bank_response_code~'^[0-9]{7}$'),
 raw_callback bytea,
 review_required boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT NOW(),
 updated_at timestamptz NOT NULL DEFAULT NOW(),
 CHECK((approval_state='draft' AND approved_by IS NULL AND approved_at IS NULL) OR (approval_state='approved' AND approved_by IS NOT NULL AND approved_by<>maker_id AND approved_at IS NOT NULL AND length(trim(approval_reason))>0)),
 CHECK(submission_state='not_sent' OR approval_state='approved' AND submitted_at IS NOT NULL),
 CHECK(submission_state='not_sent' OR status IN ('PENDING','SUCCESS','FAILED','SUSPECT')),
 CHECK(status='PENDING' OR submission_state='recorded')
);
CREATE UNIQUE INDEX mandiri_source_active_idx ON mandiri_transactions(finance_source_type,finance_source_id) WHERE status IN ('PENDING','SUSPECT','SUCCESS');
CREATE UNIQUE INDEX mandiri_bank_reference_idx ON mandiri_transactions(reference_no) WHERE reference_no IS NOT NULL;
CREATE TABLE mandiri_api_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 environment text NOT NULL DEFAULT 'mock' CHECK(environment='mock'),
 external_id text CHECK(external_id IS NULL OR external_id~'^[0-9]{12,36}$'),
 operation text NOT NULL CHECK(operation IN ('token','balance','statement','beneficiary','transfer','status')),
 endpoint text NOT NULL CHECK(left(endpoint,1)='/' AND position('?' in endpoint)=0),
 http_method text NOT NULL CHECK(http_method IN ('GET','POST')),
 request_headers jsonb NOT NULL CHECK(jsonb_typeof(request_headers)='object'),
 request_body jsonb NOT NULL,
 request_sha256 char(64) NOT NULL CHECK(request_sha256~'^[0-9a-f]{64}$'),
 response_status integer CHECK(response_status BETWEEN 100 AND 599),
 response_code text CHECK(response_code IS NULL OR response_code~'^[0-9]{7}$'),
 response_message text NOT NULL,
 response_body jsonb NOT NULL,
 response_sha256 char(64) CHECK(response_sha256 IS NULL OR response_sha256~'^[0-9a-f]{64}$'),
 duration_ms integer NOT NULL CHECK(duration_ms BETWEEN 0 AND 120000),
 created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX mandiri_api_logs_external_idx ON mandiri_api_logs(external_id,created_at DESC);
CREATE TABLE mandiri_callback_events (
 id text PRIMARY KEY,
 environment text NOT NULL CHECK(environment='mock'),
 transaction_id text NOT NULL REFERENCES mandiri_transactions(id) ON DELETE RESTRICT,
 body_sha256 char(64) NOT NULL CHECK(body_sha256~'^[0-9a-f]{64}$'),
 raw_payload_encrypted bytea NOT NULL,
 signed_timestamp timestamptz NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('applied','same_state','conflict')),
 created_at timestamptz NOT NULL DEFAULT NOW(),
 UNIQUE(transaction_id,body_sha256)
);
CREATE TABLE mandiri_statement_entries (
 id text PRIMARY KEY,
 environment text NOT NULL CHECK(environment='mock'),
 account_mapping_id text NOT NULL REFERENCES mandiri_account_mappings(id) ON DELETE RESTRICT,
 bank_reference_no text NOT NULL,
 statement_date date NOT NULL,
 direction text NOT NULL CHECK(direction IN ('in','out')),
 amount_minor numeric(18,0) NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL CHECK(currency='IDR'),
 entry_fingerprint char(64) NOT NULL CHECK(entry_fingerprint~'^[0-9a-f]{64}$'),
 reconcile_state text NOT NULL DEFAULT 'unmatched' CHECK(reconcile_state IN ('unmatched','candidate','conflict')),
 matched_source_type text,
 matched_source_id text,
 created_at timestamptz NOT NULL DEFAULT NOW(),
 UNIQUE(account_mapping_id,bank_reference_no)
);
ALTER TABLE mandiri_account_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE mandiri_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE mandiri_api_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE mandiri_callback_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE mandiri_statement_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mandiri_account_mappings,mandiri_transactions,mandiri_api_logs,mandiri_callback_events,mandiri_statement_entries FROM PUBLIC;
REVOKE ALL ON SEQUENCE mandiri_api_logs_id_seq FROM PUBLIC;
COMMIT;
