BEGIN;
CREATE TABLE commercial_creation_drafts (
 id text PRIMARY KEY CHECK(id ~ '^cdr_[A-Za-z0-9_-]{16,90}$'),
 owner_user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('prospect','client')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','consumed')),
 consumed_ref text,
 created_at timestamptz NOT NULL DEFAULT NOW(),
 updated_at timestamptz NOT NULL DEFAULT NOW(),
 CHECK((state='draft' AND consumed_ref IS NULL) OR (state='consumed' AND consumed_ref IS NOT NULL))
);
ALTER TABLE commercial_creation_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_creation_drafts FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE 'REVOKE ALL ON commercial_creation_drafts FROM anon'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE 'REVOKE ALL ON commercial_creation_drafts FROM authenticated'; END IF;
END $$;
CREATE INDEX commercial_creation_drafts_owner_idx ON commercial_creation_drafts(owner_user_id,kind,state,updated_at DESC);
COMMIT;
