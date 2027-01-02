CREATE TABLE resource_work_schedules (
 member_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 effective_date DATE NOT NULL,
 weekday_minutes INTEGER[] NOT NULL CHECK(cardinality(weekday_minutes)=7 AND array_position(weekday_minutes,NULL) IS NULL AND 0<=ALL(weekday_minutes) AND 1440>=ALL(weekday_minutes)),
 note TEXT NOT NULL CHECK(length(trim(note))>0),
 created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(member_id,effective_date)
);
ALTER TABLE resource_work_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON resource_work_schedules FROM PUBLIC;
