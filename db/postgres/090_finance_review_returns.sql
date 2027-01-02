BEGIN;
CREATE TABLE finance_review_returns (
  source_kind text NOT NULL CHECK(source_kind IN ('expense','petty-cash-voucher','journal-entry','monthly-closing','vendor-bill','cash-bank-opening','cash-reconciliation','operational-budget')),
  source_id text NOT NULL,
  source_version integer NOT NULL CHECK(source_version>0),
  maker_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reviewer_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  returned_at timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY(source_kind,source_id,source_version),
  CHECK(maker_id<>reviewer_id)
);
ALTER TABLE finance_review_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_review_returns FROM PUBLIC;
CREATE INDEX finance_review_returns_maker_idx ON finance_review_returns(maker_id,returned_at DESC);
COMMIT;
