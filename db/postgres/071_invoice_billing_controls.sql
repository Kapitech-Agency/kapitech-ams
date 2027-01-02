ALTER TABLE invoice_payments ADD COLUMN receipt_reference_key TEXT;
CREATE UNIQUE INDEX invoice_new_receipt_reference_unique ON invoice_payments(invoice_id,receipt_reference_key) WHERE receipt_reference_key IS NOT NULL;
CREATE FUNCTION ams_guard_issued_invoice() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.status<>'draft' THEN
  IF NEW.status='draft' OR OLD.status='cancelled' AND NEW.status<>'cancelled' THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='ISSUED_INVOICE_IMMUTABLE';END IF;
  IF (NEW.invoice_number,NEW.proposal_id,NEW.client_id,NEW.type,NEW.subtotal,NEW.discount_percent,NEW.discount_amount,NEW.tax_percent,NEW.tax_amount,NEW.total,NEW.currency,NEW.issue_date) IS DISTINCT FROM (OLD.invoice_number,OLD.proposal_id,OLD.client_id,OLD.type,OLD.subtotal,OLD.discount_percent,OLD.discount_amount,OLD.tax_percent,OLD.tax_amount,OLD.total,OLD.currency,OLD.issue_date) THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='ISSUED_INVOICE_IMMUTABLE';END IF;
  IF NEW.project_id IS DISTINCT FROM OLD.project_id AND NOT (OLD.project_id IS NULL AND NEW.project_id IS NOT NULL AND OLD.proposal_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.proposals q JOIN public.projects p ON p.id=q.project_id WHERE q.id=OLD.proposal_id AND q.project_id=NEW.project_id AND q.client_id=OLD.client_id AND p.client_id=OLD.client_id)) THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='ISSUED_INVOICE_LINKAGE_IMMUTABLE';END IF;
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION ams_guard_issued_invoice() FROM PUBLIC;
CREATE TRIGGER guard_issued_invoice BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION ams_guard_issued_invoice();
CREATE FUNCTION ams_guard_issued_invoice_items() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE parent_id TEXT; parent_status TEXT;
BEGIN
 parent_id=CASE WHEN TG_OP='DELETE' THEN OLD.invoice_id ELSE NEW.invoice_id END;
 SELECT status INTO parent_status FROM public.invoices WHERE id=parent_id FOR UPDATE;
 IF parent_status IS NOT NULL AND parent_status<>'draft' THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='ISSUED_INVOICE_ITEMS_IMMUTABLE';END IF;
 IF TG_OP='UPDATE' AND NEW.invoice_id<>OLD.invoice_id THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='INVOICE_ITEM_PARENT_IMMUTABLE';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION ams_guard_issued_invoice_items() FROM PUBLIC;
CREATE TRIGGER guard_issued_invoice_items BEFORE INSERT OR UPDATE OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION ams_guard_issued_invoice_items();
