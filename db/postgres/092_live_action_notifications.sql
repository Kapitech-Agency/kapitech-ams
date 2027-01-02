BEGIN;
CREATE FUNCTION ams_enqueue_action_notice(k text,uid text,title text,message text,typ text,level text,dest text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e text;
BEGIN
 IF uid IS NULL OR uid='' OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=uid AND status='active') THEN RETURN; END IF;
 e='live:'||encode(sha256(convert_to(k||':'||uid,'UTF8')),'hex');
 INSERT INTO public.notification_outbox(event_key,notification_id,payload)
 VALUES(e,'notif_evt_'||encode(sha256(convert_to(e,'UTF8')),'hex'),jsonb_build_object('title',title,'message',message,'type',typ,'severity',level,'recipientUserId',uid,'linkUrl',dest))
 ON CONFLICT(event_key) DO NOTHING;
END;$$;
REVOKE ALL ON FUNCTION ams_enqueue_action_notice(text,text,text,text,text,text,text) FROM PUBLIC;
CREATE FUNCTION ams_action_notice_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE n jsonb:=to_jsonb(NEW); o jsonb:='{}'::jsonb; uid text; id text:=n->>'id'; path text;
BEGIN
 IF TG_OP='UPDATE' THEN o=to_jsonb(OLD); END IF;
 IF TG_TABLE_NAME='tasks' THEN
  uid=n->>'assignee_user_id';path='/admin/tasks?taskscope=my'||CASE WHEN id~'^[A-Za-z0-9_-]{1,180}$' THEN '&focusTask='||id ELSE '' END;
  IF n->>'status'<>'done' AND uid IS NOT NULL AND (TG_OP='INSERT' OR n->>'assignee_user_id' IS DISTINCT FROM o->>'assignee_user_id') THEN
   PERFORM public.ams_enqueue_action_notice('task-assign:'||id||':'||txid_current(),uid,'Task assigned','A task was assigned to you. Open your assigned work.','project','info',path);
  ELSIF n->>'status'<>'done' AND uid IS NOT NULL AND (n->>'due_date' IS DISTINCT FROM o->>'due_date' OR n->>'priority' IS DISTINCT FROM o->>'priority') THEN
   PERFORM public.ams_enqueue_action_notice('task-change:'||id||':'||txid_current(),uid,'Task priority or deadline changed','Check the updated priority and deadline in your assigned work.','project','warning',path);
  END IF;
 ELSIF TG_TABLE_NAME='resource_allocation_directives' AND TG_OP='INSERT' THEN
  PERFORM public.ams_enqueue_action_notice('allocation:'||id,n->>'assignee_id','Team allocation requested','A management allocation directive is ready for your action.','project','warning','/admin/team');
 ELSIF TG_TABLE_NAME='finance_review_returns' AND TG_OP='INSERT' THEN
  PERFORM public.ams_enqueue_action_notice('finance-return:'||(n->>'source_kind')||':'||(n->>'source_id')||':'||(n->>'source_version'),n->>'maker_id','Finance review returned','A record requires correction. Review your personal priorities for the reason.','finance','warning','/admin/dashboard');
 ELSIF TG_TABLE_NAME='expenses' AND n->>'status'='posted' AND o->>'status'='draft' AND n->>'approved_by_user_id' IS NOT NULL THEN
  PERFORM public.ams_enqueue_action_notice('expense-approved:'||id||':'||(n->>'version'),n->>'recorded_by_user_id','Finance review approved','Your expense review was approved. Check the recorded result.','finance','info','/admin/dashboard');
 ELSIF TG_TABLE_NAME='finance_workbook_records' AND n->'payload'->>'approvedByUserId' IS NOT NULL AND n->>'status' IS DISTINCT FROM o->>'status' AND n->>'status' IN ('posted','approved','active','verified','Done') THEN
  PERFORM public.ams_enqueue_action_notice('workbook-approved:'||id||':'||(n->>'version'),COALESCE(n->'payload'->>'submittedByUserId',n->>'created_by_user_id'),'Finance review approved','A Finance record was reviewed and approved. Check the recorded result.','finance','info','/admin/dashboard');
 ELSIF TG_TABLE_NAME='proposals' AND o->>'status'='Internal Review' AND n->>'status' IN ('Draft','Approved') THEN
  PERFORM public.ams_enqueue_action_notice('quote-review:'||id||':'||(n->>'workflow_version'),n->>'workflow_created_by',CASE WHEN n->>'status'='Approved' THEN 'Quotation approved' ELSE 'Quotation returned' END,'Review the quotation outcome and next action in your authorized Sales workspace.','lead',CASE WHEN n->>'status'='Draft' THEN 'warning' ELSE 'info' END,'/admin/sales?view=quotations');
 ELSIF TG_TABLE_NAME='vendor_rate_agreements' AND o->>'status'='review' AND n->>'status' IN ('draft','approved') THEN
  PERFORM public.ams_enqueue_action_notice('vendor-review:'||id||':'||(n->>'version'),n->>'author_id',CASE WHEN n->>'status'='approved' THEN 'Vendor agreement approved' ELSE 'Vendor agreement returned' END,'Review your recorded agreement outcome. Activation requires verified signed evidence.','finance',CASE WHEN n->>'status'='draft' THEN 'warning' ELSE 'info' END,'/admin/dashboard');
 END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION ams_action_notice_trigger() FROM PUBLIC;
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['tasks','resource_allocation_directives','finance_review_returns','expenses','finance_workbook_records','proposals','vendor_rate_agreements'] LOOP
  EXECUTE format('CREATE TRIGGER ams_notice_%I AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.ams_action_notice_trigger()',tbl,tbl);
 END LOOP;
END;$$;
COMMIT;
