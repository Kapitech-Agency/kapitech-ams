CREATE TABLE timesheets (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 week_start DATE NOT NULL CHECK(EXTRACT(ISODOW FROM week_start)=1),
 status TEXT NOT NULL CHECK(status IN ('submitted','in_review','returned','approved','locked')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 reviewer_id TEXT REFERENCES users(id) ON DELETE RESTRICT CHECK(reviewer_id IS NULL OR reviewer_id<>user_id),
 snapshot JSONB NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(user_id,week_start)
);
ALTER TABLE timesheets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON timesheets FROM PUBLIC;
CREATE FUNCTION ams_timesheet_week_lock(member TEXT, week DATE) RETURNS VOID LANGUAGE SQL SET search_path=pg_catalog AS $$
 SELECT pg_advisory_xact_lock(hashtextextended('timesheet:'||member||':'||to_char(week,'YYYY-MM-DD'),8107382));
$$;
REVOKE ALL ON FUNCTION ams_timesheet_week_lock(TEXT,DATE) FROM PUBLIC;
CREATE FUNCTION ams_guard_timesheet_log() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE old_member TEXT; new_member TEXT; old_week DATE; new_week DATE; item RECORD;
BEGIN
 IF TG_OP<>'INSERT' THEN old_member=OLD.user_id;old_week=date_trunc('week',OLD.logged_at AT TIME ZONE 'Asia/Jakarta')::date;END IF;
 IF TG_OP<>'DELETE' THEN new_member=NEW.user_id;new_week=date_trunc('week',NEW.logged_at AT TIME ZONE 'Asia/Jakarta')::date;END IF;
 FOR item IN SELECT DISTINCT member,week FROM (VALUES(old_member,old_week),(new_member,new_week)) AS x(member,week) WHERE member IS NOT NULL AND week IS NOT NULL ORDER BY member,week LOOP
  PERFORM public.ams_timesheet_week_lock(item.member,item.week);
  IF EXISTS(SELECT 1 FROM public.timesheets WHERE user_id=item.member AND week_start=item.week AND status<>'returned') THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='TIMESHEET_PERIOD_PROTECTED';END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION ams_guard_timesheet_log() FROM PUBLIC;
CREATE TRIGGER guard_timesheet_log BEFORE INSERT OR UPDATE OR DELETE ON time_logs FOR EACH ROW EXECUTE FUNCTION ams_guard_timesheet_log();
