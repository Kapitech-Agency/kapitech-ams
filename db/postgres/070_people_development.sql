CREATE TABLE people_development_records (
 id TEXT PRIMARY KEY,
 kind TEXT NOT NULL CHECK(kind IN ('training','performance_review')),
 member_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 start_date DATE NOT NULL,end_date DATE NOT NULL CHECK(end_date>=start_date),
 status TEXT NOT NULL CHECK((kind='training' AND status IN ('draft','completed','cancelled')) OR (kind='performance_review' AND status IN ('draft','submitted','returned','final'))),
 data JSONB NOT NULL CHECK(jsonb_typeof(data)='object'),
 created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reviewer_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(kind<>'performance_review' OR status<>'final' OR reviewer_id IS NOT NULL AND reviewer_id<>created_by AND reviewer_id<>member_id)
);
ALTER TABLE people_development_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON people_development_records FROM PUBLIC;
CREATE UNIQUE INDEX people_training_unique ON people_development_records(member_id,start_date,lower(trim(data->>'title')),lower(trim(data->>'provider'))) WHERE kind='training';
CREATE UNIQUE INDEX people_performance_period_unique ON people_development_records(member_id,start_date,end_date) WHERE kind='performance_review';
CREATE FUNCTION ams_keep_people_development_final() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.status IN ('final','completed','cancelled') THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='PEOPLE_DEVELOPMENT_FINAL';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION ams_keep_people_development_final() FROM PUBLIC;
CREATE TRIGGER guard_people_development_final BEFORE UPDATE OR DELETE ON people_development_records FOR EACH ROW EXECUTE FUNCTION ams_keep_people_development_final();
