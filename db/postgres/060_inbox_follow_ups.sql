CREATE TABLE inbox_follow_ups (
 id TEXT PRIMARY KEY,
 lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
 assignee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 scheduled_at TIMESTAMPTZ NOT NULL,
 note TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','completed','cancelled')),
 outcome TEXT,
 resolved_at TIMESTAMPTZ,
 resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 request_fingerprint CHAR(64) NOT NULL,
 CHECK((status='scheduled' AND resolved_at IS NULL AND outcome IS NULL) OR
 (status IN ('completed','cancelled') AND resolved_at IS NOT NULL AND length(trim(outcome))>0))
);
CREATE UNIQUE INDEX inbox_one_active_follow_up ON inbox_follow_ups(lead_id) WHERE status='scheduled';
CREATE INDEX inbox_follow_up_queue ON inbox_follow_ups(status,scheduled_at,id);
CREATE INDEX inbox_follow_up_assignee ON inbox_follow_ups(assignee_user_id,status,scheduled_at);
ALTER TABLE inbox_follow_ups ENABLE ROW LEVEL SECURITY;
