BEGIN;
-- Document routing distinguishes explicit owner/ACL from legacy shared
-- project records, with master-only invalidation for private records.
CREATE FUNCTION ams_live_document_scope() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r jsonb; n jsonb:='{}'::jsonb; o jsonb:='{}'::jsonb; uid text;
BEGIN
 IF TG_OP<>'DELETE' THEN n=to_jsonb(NEW); END IF;
 IF TG_OP<>'INSERT' THEN o=to_jsonb(OLD); END IF;
 IF TG_OP='UPDATE' AND n=o THEN RETURN NEW; END IF;
 FOREACH r IN ARRAY ARRAY[o,n] LOOP
   IF r='{}'::jsonb THEN CONTINUE; END IF;
   PERFORM public.ams_live_mark('r:admin','documents');
   IF TG_TABLE_NAME='document_access' THEN
     PERFORM public.ams_live_mark('u:'||NULLIF(r->>'user_id',''),'documents');
     FOR uid IN SELECT owner_user_id FROM public.documents WHERE id=r->>'document_id' LOOP PERFORM public.ams_live_mark('u:'||NULLIF(uid,''),'documents');END LOOP;
     -- ACL changes can revoke or restore the previously shared project view.
     PERFORM public.ams_live_project_members((SELECT related_id FROM public.documents WHERE id=r->>'document_id' AND lower(related_entity)='project'),'documents');
     CONTINUE;
   END IF;
   IF lower(COALESCE(r->>'category',''))='recruitment' OR lower(COALESCE(r->>'type',''))='resume' OR COALESCE(r->>'id','') LIKE 'doc_public_resume_%' OR r->'metadata'->>'publicUploadType'='resume' THEN
     PERFORM public.ams_live_mark('r:applicants','documents');CONTINUE;
   END IF;
   PERFORM public.ams_live_mark('u:'||NULLIF(r->>'owner_user_id',''),'documents');
   FOR uid IN SELECT user_id FROM public.document_access WHERE document_id=r->>'id' LOOP PERFORM public.ams_live_mark('u:'||uid,'documents');END LOOP;
   IF COALESCE(r->>'owner_user_id','')='' AND NOT EXISTS(SELECT 1 FROM public.document_access WHERE document_id=r->>'id') THEN
      IF lower(COALESCE(r->>'related_entity',''))='project' THEN PERFORM public.ams_live_project_members(r->>'related_id','documents');END IF;
      PERFORM public.ams_live_mark('r:docs','documents');
   END IF;
 END LOOP;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END;$$;
REVOKE ALL ON FUNCTION ams_live_document_scope() FROM PUBLIC;
DROP TRIGGER ams_live_documents ON documents;
DROP TRIGGER ams_live_document_access ON document_access;
CREATE TRIGGER ams_live_documents AFTER INSERT OR UPDATE OR DELETE ON documents FOR EACH ROW EXECUTE FUNCTION ams_live_document_scope();
CREATE TRIGGER ams_live_document_access AFTER INSERT OR UPDATE OR DELETE ON document_access FOR EACH ROW EXECUTE FUNCTION ams_live_document_scope();
CREATE TRIGGER ams_live_vendors AFTER INSERT OR UPDATE OR DELETE ON vendors FOR EACH ROW EXECUTE FUNCTION ams_live_route_change('finance','finance');
CREATE TRIGGER ams_live_audit_records AFTER INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ams_live_route_change('settings','settings');
COMMIT;
