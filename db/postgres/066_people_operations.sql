CREATE TABLE people_operations_records (
 id TEXT PRIMARY KEY,
 kind TEXT NOT NULL CHECK(kind IN ('profile','onboarding','offboarding','employment_contract','leave')),
 member_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 owner_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
 status TEXT NOT NULL,
 start_date DATE NOT NULL,
 end_date DATE,
 data JSONB NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(data)='object'),
 created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reviewer_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
 version INT NOT NULL DEFAULT 1 CHECK(version>0),
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(end_date IS NULL OR end_date>=start_date),
 CHECK(kind<>'leave' OR end_date IS NOT NULL),
 CHECK((kind='profile' AND status IN ('active','on_leave','ended')) OR (kind IN ('onboarding','offboarding') AND status IN ('draft','in_progress','blocked','completed')) OR (kind='employment_contract' AND status IN ('draft','active','ended')) OR (kind='leave' AND status IN ('draft','pending_review','approved','rejected','cancelled'))),
 CHECK(kind<>'leave' OR status NOT IN ('approved','rejected') OR reviewer_id IS NOT NULL AND reviewer_id<>created_by AND reviewer_id<>member_id)
);
ALTER TABLE people_operations_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON people_operations_records FROM PUBLIC;
CREATE UNIQUE INDEX people_profile_identity ON people_operations_records(member_id) WHERE kind='profile';
CREATE INDEX people_ops_member_dates ON people_operations_records(member_id,kind,start_date,end_date);
