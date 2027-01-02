BEGIN;
CREATE TABLE case_study_project_sources (
  project_id text PRIMARY KEY REFERENCES projects(id) ON DELETE RESTRICT,
  case_study_id text NOT NULL UNIQUE REFERENCES cms_projects(id) ON DELETE CASCADE,
  created_by text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT NOW()
);
ALTER TABLE case_study_project_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON case_study_project_sources FROM PUBLIC;
COMMIT;
