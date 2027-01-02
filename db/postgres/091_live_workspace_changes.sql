BEGIN;
-- Commit-backed invalidation outbox. A transaction can only append one marker
-- per topic/audience; payloads contain no business records or identity details
-- other than the private routing key. No shared hot-row lock is added to writes.
CREATE TABLE ams_live_changes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 txid bigint NOT NULL DEFAULT txid_current(),
 audience text NOT NULL CHECK(length(audience) BETWEEN 2 AND 240),
 topic text NOT NULL CHECK(topic IN ('dashboard','projects','tasks','sales','inbox','clients','finance','people','documents','cms','settings','notifications')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(txid,audience,topic)
);
ALTER TABLE ams_live_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ams_live_changes FROM PUBLIC;
CREATE INDEX ams_live_changes_audience_idx ON ams_live_changes(audience,topic,id);
CREATE INDEX ams_live_changes_created_idx ON ams_live_changes(created_at);
CREATE FUNCTION ams_live_mark(a text,t text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF a IS NULL OR a='' OR a='u:' THEN RETURN; END IF;
 INSERT INTO public.ams_live_changes(audience,topic) VALUES(a,t) ON CONFLICT(txid,audience,topic) DO NOTHING;
END;$$;
REVOKE ALL ON FUNCTION ams_live_mark(text,text) FROM PUBLIC;
CREATE FUNCTION ams_live_project_members(p text,t text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r record; m text;
BEGIN
 IF p IS NULL OR p='' THEN RETURN; END IF;
 FOR r IN SELECT metadata FROM public.projects WHERE id=p LOOP
   PERFORM public.ams_live_mark('u:'||NULLIF(r.metadata->>'teamLeadUserId',''),t);
   IF jsonb_typeof(r.metadata->'teamMemberUserIds')='array' THEN
    FOR m IN SELECT jsonb_array_elements_text(r.metadata->'teamMemberUserIds') LOOP
     PERFORM public.ams_live_mark('u:'||NULLIF(m,''),t);
    END LOOP;
   END IF;
   IF jsonb_typeof(r.metadata->'resourceAllocations')='array' THEN
    FOR m IN SELECT value->>'memberId' FROM jsonb_array_elements(r.metadata->'resourceAllocations') LOOP
     PERFORM public.ams_live_mark('u:'||NULLIF(m,''),t);
    END LOOP;
   END IF;
 END LOOP;
 FOR m IN SELECT DISTINCT assignee_user_id FROM public.tasks WHERE project_id=p AND assignee_user_id IS NOT NULL LOOP
   PERFORM public.ams_live_mark('u:'||m,t);
 END LOOP;
END;$$;
REVOKE ALL ON FUNCTION ams_live_project_members(text,text) FROM PUBLIC;
CREATE FUNCTION ams_live_route_change() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE n jsonb; o jsonb; r jsonb; t text:=TG_ARGV[0]; route text:=TG_ARGV[1]; uid text; pid text; lid text; typ text; aid text;
BEGIN
 IF TG_OP='DELETE' THEN o=to_jsonb(OLD);n='{}'::jsonb; ELSIF TG_OP='INSERT' THEN n=to_jsonb(NEW);o='{}'::jsonb; ELSE n=to_jsonb(NEW);o=to_jsonb(OLD); IF n=o THEN RETURN NEW; END IF; END IF;
 -- Mark both old and new scopes so reassignment removes the stale view.
 FOREACH r IN ARRAY ARRAY[o,n] LOOP
  IF r='{}'::jsonb THEN CONTINUE; END IF;
  CASE route
   WHEN 'project' THEN
    PERFORM public.ams_live_mark('r:project',t);
    pid=COALESCE(r->>'project_id',CASE WHEN TG_TABLE_NAME='projects' THEN r->>'id' END);
    PERFORM public.ams_live_project_members(pid,t);
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'assignee_user_id',''),t);
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'actor_user_id',''),t);
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'owner_user_id',''),t);
    -- deleted/reassigned project's former members are no longer in the table.
    IF TG_TABLE_NAME='projects' THEN
      PERFORM public.ams_live_mark('u:'||NULLIF(r->'metadata'->>'teamLeadUserId',''),t);
      IF jsonb_typeof(r->'metadata'->'teamMemberUserIds')='array' THEN FOR uid IN SELECT jsonb_array_elements_text(r->'metadata'->'teamMemberUserIds') LOOP PERFORM public.ams_live_mark('u:'||NULLIF(uid,''),t);END LOOP;END IF;
      IF jsonb_typeof(r->'metadata'->'resourceAllocations')='array' THEN FOR uid IN SELECT value->>'memberId' FROM jsonb_array_elements(r->'metadata'->'resourceAllocations') LOOP PERFORM public.ams_live_mark('u:'||NULLIF(uid,''),t);END LOOP;END IF;
    END IF;
   WHEN 'personal-project' THEN
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'owner_user_id',''),t);
   WHEN 'lead' THEN
    typ=lower(COALESCE(r->'metadata'->>'type',''));
    IF typ IN ('application','applicant','career','job-application','job_application') OR typ LIKE '%applicant%' OR typ LIKE '%career%' THEN
      PERFORM public.ams_live_mark('r:applicants','cms');
    ELSE
      PERFORM public.ams_live_mark('r:sales',t);
      IF typ='inquiry' THEN PERFORM public.ams_live_mark('u:'||NULLIF(r->>'sales_owner_user_id',''),'sales'); END IF;
    END IF;
   WHEN 'sales' THEN
    PERFORM public.ams_live_mark('r:sales','sales');
    lid=COALESCE(r->>'lead_id',r->>'source_lead_id');
    IF TG_TABLE_NAME='crm_deals' THEN SELECT l.sales_owner_user_id INTO uid FROM public.leads l WHERE l.metadata->>'convertedDealId'=r->>'id' AND l.metadata->>'type'='inquiry' LIMIT 1;
    ELSIF TG_TABLE_NAME='proposal_items' THEN SELECT l.sales_owner_user_id INTO uid FROM public.proposals q JOIN public.leads l ON l.id=q.source_lead_id WHERE q.id=r->>'proposal_id' AND l.metadata->>'type'='inquiry';
    ELSE SELECT l.sales_owner_user_id INTO uid FROM public.leads l WHERE l.id=lid AND l.metadata->>'type'='inquiry'; END IF;
    PERFORM public.ams_live_mark('u:'||NULLIF(uid,''),'sales');
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'owner_user_id',''),'sales');
    IF TG_TABLE_NAME='proposals' OR TG_TABLE_NAME='proposal_items' THEN PERFORM public.ams_live_mark('r:finance','finance');PERFORM public.ams_live_mark('r:owner','dashboard'); END IF;
   WHEN 'client' THEN
    PERFORM public.ams_live_mark('r:sales','clients');
    FOR pid IN SELECT id FROM public.projects WHERE client_id=COALESCE(r->>'client_id',CASE WHEN TG_TABLE_NAME='clients' THEN r->>'id' END) LOOP PERFORM public.ams_live_project_members(pid,'clients'); END LOOP;
   WHEN 'finance' THEN
    PERFORM public.ams_live_mark('r:finance','finance');
    PERFORM public.ams_live_mark('r:owner','dashboard');
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'owner_user_id',''),'finance');
   WHEN 'finance-private' THEN
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'owner_user_id',''),'finance');
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'maker_id',''),'finance');
    IF TG_TABLE_NAME='finance_review_returns' THEN PERFORM public.ams_live_mark('r:finance','finance');PERFORM public.ams_live_mark('r:owner','dashboard'); END IF;
   WHEN 'people' THEN
    PERFORM public.ams_live_mark('r:people','people');
    PERFORM public.ams_live_mark('r:project','people');
    PERFORM public.ams_live_mark('u:'||NULLIF(COALESCE(r->>'assignee_id',r->>'user_id',r->>'member_id'),'') ,'people');
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'actor_user_id',''),'people');
   WHEN 'people-private' THEN
    PERFORM public.ams_live_mark('r:admin','people');
    IF TG_TABLE_NAME='people_operations_records' AND r->>'kind'='profile' THEN PERFORM public.ams_live_mark('r:people','people'); END IF;
   WHEN 'document' THEN
    IF TG_TABLE_NAME='documents' AND (lower(COALESCE(r->>'category',''))='recruitment' OR lower(COALESCE(r->>'type',''))='resume' OR COALESCE(r->>'id','') LIKE 'doc_public_resume_%' OR r->'metadata'->>'publicUploadType'='resume') THEN PERFORM public.ams_live_mark('r:applicants','documents'); CONTINUE; END IF;
    PERFORM public.ams_live_mark('r:docs','documents');
    PERFORM public.ams_live_mark('u:'||NULLIF(COALESCE(r->>'owner_user_id',r->>'user_id'),''),'documents');
    IF lower(COALESCE(r->>'related_entity',''))='project' THEN PERFORM public.ams_live_project_members(r->>'related_id','documents'); END IF;
    IF TG_TABLE_NAME='documents' THEN FOR uid IN SELECT user_id FROM public.document_access WHERE document_id=r->>'id' LOOP PERFORM public.ams_live_mark('u:'||uid,'documents');END LOOP; END IF;
   WHEN 'cms' THEN
    PERFORM public.ams_live_mark('r:cms','cms');
    IF TG_TABLE_NAME='cms_editorial_reviews' THEN PERFORM public.ams_live_mark('u:'||NULLIF(r->>'author_id',''),'cms');
    ELSIF TG_TABLE_NAME='cms_projects' THEN SELECT author_id INTO uid FROM public.cms_editorial_reviews WHERE kind='project' AND record_id=r->>'id'; PERFORM public.ams_live_mark('u:'||NULLIF(uid,''),'cms'); END IF;
   WHEN 'notification' THEN
    typ=lower(COALESCE(r->>'type','system'));uid=r->>'recipient_user_id';
    IF TG_OP='UPDATE' AND (n-'read'-'read_by')=(o-'read'-'read_by') THEN
      FOR aid IN SELECT value FROM jsonb_array_elements_text(COALESCE(n->'read_by','[]'::jsonb)) WHERE NOT (COALESCE(o->'read_by','[]'::jsonb) ? value) LOOP PERFORM public.ams_live_mark('u:'||aid,'notifications'); END LOOP; CONTINUE;
    END IF;
    IF uid IS NOT NULL AND uid<>'' THEN PERFORM public.ams_live_mark('u:'||uid,'notifications');
    ELSIF typ='recruitment' OR lower(COALESCE(r->>'title',''))='new job application' OR COALESCE(r->>'link_url','') LIKE '%/cms/careers?tab=applicants%' THEN PERFORM public.ams_live_mark('r:applicants','notifications');
    ELSIF typ='finance' THEN PERFORM public.ams_live_mark('r:finance','notifications');
    ELSIF typ='lead' THEN PERFORM public.ams_live_mark('r:sales','notifications');
    ELSIF typ='approval' THEN PERFORM public.ams_live_mark('r:owner','notifications');PERFORM public.ams_live_mark('r:project','notifications');
    ELSIF typ='recruitment' OR lower(COALESCE(r->>'title',''))='new job application' OR COALESCE(r->>'link_url','') LIKE '%/cms/careers?tab=applicants%' THEN PERFORM public.ams_live_mark('r:applicants','notifications');
    ELSIF typ='project' THEN PERFORM public.ams_live_mark('r:project','notifications');
    ELSE PERFORM public.ams_live_mark('r:all','notifications'); END IF;
   WHEN 'settings' THEN PERFORM public.ams_live_mark('r:admin','settings');
   WHEN 'account' THEN
    IF TG_OP='UPDATE' AND (n-'last_login'-'updated_at')=(o-'last_login'-'updated_at') THEN CONTINUE; END IF;
    PERFORM public.ams_live_mark('r:admin','settings');
    PERFORM public.ams_live_mark('r:people','people');
    PERFORM public.ams_live_mark('u:'||NULLIF(r->>'id',''),'settings');
  ELSE NULL;
  END CASE;
 END LOOP;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END;$$;
REVOKE ALL ON FUNCTION ams_live_route_change() FROM PUBLIC;
-- No events from sessions, login heartbeat or audit history (avoids a feedback loop).
DO $$
DECLARE spec text[]; a text[];
BEGIN
 FOREACH spec SLICE 1 IN ARRAY ARRAY[
  ['projects','projects','project'],['tasks','tasks','project'],['task_time_handoffs','tasks','project'],['project_creation_drafts','projects','personal-project'],
  ['project_delivery_reviews','projects','project'],['project_closure_reviews','projects','project'],
  ['leads','inbox','lead'],['inbox_follow_ups','sales','sales'],['inquiry_qualifications','sales','sales'],['crm_deals','sales','sales'],['sales_targets','sales','sales'],
  ['proposals','sales','sales'],['proposal_items','sales','sales'],
  ['clients','clients','client'],['client_contracts','clients','client'],['client_onboarding_records','clients','client'],['client_retainer_cycles','clients','client'],['client_service_policies','clients','client'],['client_service_requests','clients','client'],
  ['invoices','finance','finance'],['invoice_items','finance','finance'],['invoice_payments','finance','finance'],['expenses','finance','finance'],['finance_workbook_records','finance','finance'],
  ['finance_input_drafts','finance','finance-private'],['finance_review_returns','finance','finance-private'],['vendor_rate_agreements','finance','finance'],['vendor_project_engagements','people','people'],
  ['resource_allocation_directives','people','people'],['resource_work_schedules','people','people'],['timesheets','people','people'],['time_logs','people','people'],['people_operations_records','people','people-private'],['people_development_records','people','people-private'],
  ['documents','documents','document'],['document_access','documents','document'],
  ['cms_projects','cms','cms'],['cms_editorial_reviews','cms','cms'],['cms_services','cms','cms'],['cms_testimonials','cms','cms'],['cms_insights','cms','cms'],['cms_insight_categories','cms','cms'],['cms_insight_tags','cms','cms'],['cms_insight_authors','cms','cms'],['cms_settings','cms','cms'],
  ['notifications','notifications','notification'],['notification_settings','settings','settings'],['display_reference_snapshots','finance','finance'],['users','settings','account']
 ] LOOP
   EXECUTE format('CREATE TRIGGER ams_live_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.ams_live_route_change(%L,%L)',spec[1],spec[1],spec[2],spec[3]);
 END LOOP;
END;$$;
COMMIT;
