CREATE TABLE notification_outbox (
 event_key TEXT PRIMARY KEY,
 notification_id TEXT NOT NULL UNIQUE,
 payload JSONB NOT NULL CHECK (jsonb_typeof(payload)='object'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 delivered_at TIMESTAMPTZ
);
CREATE INDEX notification_outbox_unprocessed ON notification_outbox(created_at,event_key) WHERE delivered_at IS NULL;
CREATE INDEX notifications_cursor_idx ON notifications(created_at DESC,id DESC);
