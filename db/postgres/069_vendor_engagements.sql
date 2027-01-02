CREATE TABLE vendor_rate_agreements (
 id TEXT PRIMARY KEY,vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
 rate_type TEXT NOT NULL CHECK(rate_type IN ('hourly','daily','fixed','monthly_retainer')),
 rate NUMERIC(18,2) NOT NULL CHECK(rate>0),currency CHAR(3) NOT NULL CHECK(currency IN ('IDR','USD')),
 start_date DATE NOT NULL,end_date DATE,terms TEXT NOT NULL CHECK(length(trim(terms))>0),
 status TEXT NOT NULL CHECK(status IN ('draft','review','approved','active','ended')),
 version INT NOT NULL DEFAULT 1 CHECK(version>0),author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reviewer_id TEXT REFERENCES users(id) ON DELETE RESTRICT CHECK(reviewer_id IS NULL OR reviewer_id<>author_id),history JSONB NOT NULL DEFAULT '[]'::jsonb,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(end_date IS NULL OR end_date>=start_date)
);
CREATE TABLE vendor_agreement_signoffs (
 agreement_id TEXT PRIMARY KEY REFERENCES vendor_rate_agreements(id) ON DELETE RESTRICT,
 document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
 storage_key TEXT NOT NULL REFERENCES document_file_objects(storage_key) ON DELETE RESTRICT,
 storage_version INTEGER NOT NULL CHECK(storage_version>=1),content_sha256 CHAR(64) NOT NULL,storage_sha256 CHAR(64) NOT NULL,
 reviewed_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,review_note TEXT NOT NULL,reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE vendor_project_engagements (
 id TEXT PRIMARY KEY,vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
 agreement_id TEXT NOT NULL REFERENCES vendor_rate_agreements(id) ON DELETE RESTRICT,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 start_date DATE NOT NULL,end_date DATE NOT NULL CHECK(end_date>=start_date),scope TEXT NOT NULL CHECK(length(trim(scope))>0),
 status TEXT NOT NULL CHECK(status IN ('draft','active','pending_review','closed')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),history JSONB NOT NULL DEFAULT '[]'::jsonb,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE vendor_rate_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_agreement_signoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_project_engagements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vendor_rate_agreements,vendor_agreement_signoffs,vendor_project_engagements FROM PUBLIC;
CREATE INDEX vendor_engagement_project_state ON vendor_project_engagements(project_id,status);
CREATE FUNCTION ams_guard_vendor_signed_document() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.vendor_agreement_signoffs WHERE document_id=OLD.id) AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.storage_key IS DISTINCT FROM OLD.storage_key OR NEW.storage_version IS DISTINCT FROM OLD.storage_version OR NEW.related_entity IS DISTINCT FROM OLD.related_entity OR NEW.related_id IS DISTINCT FROM OLD.related_id OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256 OR NEW.storage_sha256 IS DISTINCT FROM OLD.storage_sha256) THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='DOCUMENT_VENDOR_AGREEMENT_PINNED';END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION ams_guard_vendor_signed_document() FROM PUBLIC;
CREATE TRIGGER guard_vendor_signed_document BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION ams_guard_vendor_signed_document();
