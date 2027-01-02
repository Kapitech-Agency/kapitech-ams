BEGIN;
CREATE TABLE display_reference_snapshots (
 reference_date date PRIMARY KEY,
 rates jsonb NOT NULL CHECK(jsonb_typeof(rates)='object'),
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
 snapshot_sha256 text NOT NULL CHECK(snapshot_sha256 ~ '^[a-f0-9]{64}$'),
 reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
 recorded_at timestamptz NOT NULL DEFAULT NOW()
);
ALTER TABLE display_reference_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON display_reference_snapshots FROM PUBLIC;
COMMIT;
