BEGIN;
CREATE FUNCTION ams_live_delivery_notice() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE n jsonb:=to_jsonb(NEW); o jsonb:='{}'::jsonb; uid text; lead_id text; pid text; ref text; target text; note text; status text;
BEGIN
 IF TG_OP='UPDATE' THEN o=to_jsonb(OLD); END IF;
 IF TG_TABLE_NAME='projects' THEN
  pid=n->>'id';uid=n->'metadata'->>'teamLeadUserId';status=n->>'status';
  target='/admin/projects?projects=sprint'||CASE WHEN pid~'^[A-Za-z0-9_-]{1,180}$' THEN '&project='||pid ELSE '' END;
  IF uid IS NOT NULL AND (TG_OP='INSERT' OR uid IS DISTINCT FROM o->'metadata'->>'teamLeadUserId') THEN
   PERFORM public.ams_enqueue_action_notice('project-owner:'||pid||':'||txid_current(),uid,'Project assigned','A project is assigned to you. Review its planning and delivery requirements.','project','info',target);
  END IF;
  IF status IN ('review','on_hold') AND status IS DISTINCT FROM o->>'status' THEN
   PERFORM public.ams_enqueue_action_notice('project-state:'||pid||':'||txid_current(),uid,CASE WHEN status='review' THEN 'Project ready for review' ELSE 'Project placed on hold' END,'Review the project status and next authorized action.','project','warning',target);
  END IF;
  IF lower(COALESCE(n->'metadata'->>'health','')) IN ('at risk','at_risk','critical','blocked') AND (n->'metadata'->>'health') IS DISTINCT FROM (o->'metadata'->>'health') THEN
   PERFORM public.ams_enqueue_action_notice('project-health:'||pid||':'||txid_current(),uid,'Project needs attention','A recorded project risk or blocker needs your supervision.','project','warning',target);
  END IF;
 ELSE
  pid=n->>'project_id';ref=n->>'id';status=n->>'status';
  target='/admin/projects?projects=sprint'||CASE WHEN pid~'^[A-Za-z0-9_-]{1,180}$' THEN '&project='||pid ELSE '' END;
  SELECT metadata->>'teamLeadUserId' INTO lead_id FROM public.projects WHERE id=pid;
  IF TG_OP='INSERT' AND status='submitted' AND lead_id IS DISTINCT FROM n->>'submitted_by' THEN
   PERFORM public.ams_enqueue_action_notice('delivery-submitted:'||ref,lead_id,'Deliverable review requested','A submitted deliverable needs project review.','project','warning',target);
  ELSIF TG_OP='UPDATE' AND status IS DISTINCT FROM o->>'status' AND status IN ('qa_approved','revision_requested','accepted') THEN
   PERFORM public.ams_enqueue_action_notice('delivery-outcome:'||ref||':'||(n->>'version'),n->>'submitted_by',CASE WHEN status='revision_requested' THEN 'Deliverable revision requested' WHEN status='qa_approved' THEN 'Deliverable review approved' ELSE 'Client acceptance recorded' END,'Review the recorded delivery outcome and next action.','project',CASE WHEN status='revision_requested' THEN 'warning' ELSE 'info' END,target);
  END IF;
 END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION ams_live_delivery_notice() FROM PUBLIC;
CREATE TRIGGER ams_live_notice_projects AFTER INSERT OR UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION ams_live_delivery_notice();
CREATE TRIGGER ams_live_notice_delivery AFTER INSERT OR UPDATE ON project_delivery_reviews FOR EACH ROW EXECUTE FUNCTION ams_live_delivery_notice();
COMMIT;
