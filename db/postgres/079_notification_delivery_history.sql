BEGIN;
ALTER TABLE notification_outbox ADD COLUMN delivery_status text NOT NULL DEFAULT 'pending'
 CHECK(delivery_status IN ('pending','retry_scheduled','delivered','failed','uncertain','reviewed')),
 ADD COLUMN attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 5),
 ADD COLUMN next_attempt_at timestamptz,
 ADD COLUMN last_error_code text,
 ADD COLUMN reviewed_at timestamptz,
 ADD COLUMN reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
 ADD COLUMN review_note text;
UPDATE notification_outbox SET delivery_status='delivered' WHERE delivered_at IS NOT NULL;
CREATE TABLE notification_delivery_attempts (
 event_key text NOT NULL REFERENCES notification_outbox(event_key) ON DELETE CASCADE,
 attempt_no integer NOT NULL CHECK(attempt_no BETWEEN 1 AND 5),
 outcome text NOT NULL CHECK(outcome IN ('delivered','retry_scheduled','failed','uncertain')),
 error_code text,
 attempted_at timestamptz NOT NULL DEFAULT NOW(),
 PRIMARY KEY(event_key,attempt_no)
);
CREATE INDEX notification_outbox_delivery_due ON notification_outbox(next_attempt_at,created_at) WHERE delivery_status IN ('pending','retry_scheduled');
ALTER TABLE notification_delivery_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notification_delivery_attempts FROM PUBLIC;
COMMIT;
