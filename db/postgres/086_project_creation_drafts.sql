BEGIN;
CREATE TABLE project_creation_drafts (
  id text PRIMARY KEY,
  owner_user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','submitted')),
  project_id text UNIQUE REFERENCES projects(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CHECK((state='draft' AND project_id IS NULL) OR (state='submitted' AND project_id IS NOT NULL))
);
ALTER TABLE project_creation_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON project_creation_drafts FROM PUBLIC;
CREATE INDEX project_creation_drafts_owner_idx ON project_creation_drafts(owner_user_id,state,updated_at DESC);
COMMIT;
