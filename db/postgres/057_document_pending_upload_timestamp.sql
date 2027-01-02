-- Pending metadata is not an uploaded file.
ALTER TABLE documents ALTER COLUMN uploaded_at DROP NOT NULL;
ALTER TABLE documents ALTER COLUMN uploaded_at DROP DEFAULT;
UPDATE documents SET uploaded_at=NULL WHERE status='pending_upload';
