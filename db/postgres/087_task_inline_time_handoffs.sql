BEGIN;
CREATE TABLE task_time_handoffs (
  id text PRIMARY KEY,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE RESTRICT,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  actor_user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  previous_task_updated_at timestamptz NOT NULL,
  request_fingerprint char(64) NOT NULL,
  resolution_fingerprint char(64),
  work_date date NOT NULL,
  state text NOT NULL CHECK(state IN ('deferred','recorded')),
  time_log_id text UNIQUE REFERENCES time_logs(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  UNIQUE(task_id,actor_user_id,previous_task_updated_at)
);
ALTER TABLE task_time_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON task_time_handoffs FROM PUBLIC;
CREATE INDEX task_time_handoffs_actor_idx ON task_time_handoffs(actor_user_id,state,updated_at);
COMMIT;
