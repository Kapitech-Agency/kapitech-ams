BEGIN;
CREATE TABLE finance_input_drafts (
 id text PRIMARY KEY,
 owner_user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('invoice','expense','workbook:chart-of-accounts','workbook:cash-bank-opening','workbook:cash-bank-transaction','workbook:petty-cash-voucher','workbook:vendor-bill','workbook:vendor-bill-payment','workbook:operational-budget','workbook:project-finance','workbook:team-fee','workbook:project-allocation','workbook:journal-entry','workbook:monthly-closing','workbook:cash-reconciliation','workbook:balance-sheet-opening')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','consumed')),
 consumed_ref text,
 created_at timestamptz NOT NULL DEFAULT NOW(),
 updated_at timestamptz NOT NULL DEFAULT NOW(),
 CHECK((state='draft' AND consumed_ref IS NULL) OR (state='consumed' AND consumed_ref IS NOT NULL))
);
ALTER TABLE finance_input_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_input_drafts FROM PUBLIC;
CREATE INDEX finance_input_drafts_owner_kind_idx ON finance_input_drafts(owner_user_id,kind,state,updated_at DESC);
COMMIT;
