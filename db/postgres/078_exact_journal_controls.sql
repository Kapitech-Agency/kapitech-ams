BEGIN;
CREATE FUNCTION ams_guard_posted_journal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE total_debit numeric; total_credit numeric; invalid_count integer; line_count integer;
BEGIN
 IF TG_OP='UPDATE' AND OLD.record_type='journal-entry' AND OLD.status='posted' AND (
 NEW.status IS DISTINCT FROM OLD.status OR NEW.payload IS DISTINCT FROM OLD.payload OR NEW.archived_at IS DISTINCT FROM OLD.archived_at OR
 NEW.record_key IS DISTINCT FROM OLD.record_key OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.period_key IS DISTINCT FROM OLD.period_key) THEN
  RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='POSTED_JOURNAL_IMMUTABLE';
 END IF;
 IF NEW.record_type='journal-entry' AND NEW.status='posted' AND COALESCE(NEW.payload->>'exactJournalControl','false')='true' THEN
  IF jsonb_typeof(NEW.payload->'lines')<>'array' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='JOURNAL_LINES_REQUIRED'; END IF;
  SELECT COALESCE(sum((l->>'debit')::numeric),0),COALESCE(sum((l->>'credit')::numeric),0),count(*),
   count(*) FILTER(WHERE (l->>'debit') IS NULL OR (l->>'credit') IS NULL OR (l->>'debit')::numeric<0 OR (l->>'credit')::numeric<0
     OR round((l->>'debit')::numeric,2)<>(l->>'debit')::numeric OR round((l->>'credit')::numeric,2)<>(l->>'credit')::numeric
     OR ((l->>'debit')::numeric>0)=((l->>'credit')::numeric>0))
  INTO total_debit,total_credit,line_count,invalid_count FROM jsonb_array_elements(NEW.payload->'lines') l;
  IF line_count<2 OR invalid_count>0 OR total_debit<=0 OR total_debit<>total_credit OR
    total_debit IS DISTINCT FROM (NEW.payload->>'debitTotal')::numeric OR total_credit IS DISTINCT FROM (NEW.payload->>'creditTotal')::numeric OR
    NEW.created_by_user_id IS NULL OR NULLIF(NEW.payload->>'approvedByUserId','') IS NULL OR NEW.payload->>'approvedByUserId'=NEW.created_by_user_id THEN
    RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='JOURNAL_EXACT_BALANCE_OR_REVIEW_REQUIRED';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_finance_posted_journal BEFORE INSERT OR UPDATE ON finance_workbook_records FOR EACH ROW EXECUTE FUNCTION ams_guard_posted_journal();
REVOKE ALL ON FUNCTION ams_guard_posted_journal() FROM PUBLIC;
CREATE UNIQUE INDEX finance_journal_single_reversal ON finance_workbook_records ((payload->>'reversalOfJournalId')) WHERE record_type='journal-entry' AND archived_at IS NULL AND payload ? 'reversalOfJournalId';
COMMIT;
