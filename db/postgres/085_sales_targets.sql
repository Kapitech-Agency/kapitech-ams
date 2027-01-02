BEGIN;
CREATE TABLE sales_targets (
  id text PRIMARY KEY,
  owner_user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  month date NOT NULL CHECK(EXTRACT(day FROM month)=1),
  metric text NOT NULL CHECK(metric IN ('qualified_inquiry_count','accepted_quotation_count','accepted_quotation_value')),
  currency text NOT NULL CHECK(currency IN ('','IDR','USD')),
  target numeric(20,2) NOT NULL CHECK(target>0 AND target<=100000000000),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  recorded_by text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CHECK((metric='accepted_quotation_value' AND currency IN ('IDR','USD')) OR
        (metric<>'accepted_quotation_value' AND currency='' AND target=trunc(target))),
  UNIQUE(owner_user_id,month,metric,currency)
);
ALTER TABLE sales_targets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sales_targets FROM PUBLIC;
CREATE INDEX sales_targets_month_owner_idx ON sales_targets(month,owner_user_id);
COMMIT;
