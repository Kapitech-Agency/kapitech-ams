-- Preserve immutable private objects and serialize upload attempts.
CREATE TABLE document_file_objects (
  storage_key TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  storage_version INTEGER NOT NULL CHECK (storage_version >= 1),
  state TEXT NOT NULL CHECK (state IN ('pending','ready','retired','failed')),
  content_sha256 TEXT,
  storage_sha256 TEXT,
  storage_provider TEXT,
  size_bytes BIGINT,
  reserved_by TEXT,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  retired_at TIMESTAMPTZ,
  CONSTRAINT document_object_hashes CHECK (state NOT IN ('ready','retired') OR (content_sha256 ~ '^[a-f0-9]{64}$' AND storage_sha256 ~ '^[a-f0-9]{64}$'))
);
CREATE UNIQUE INDEX document_one_pending_upload ON document_file_objects(document_id) WHERE state='pending';
CREATE UNIQUE INDEX document_one_ready_object ON document_file_objects(document_id) WHERE state='ready';
CREATE UNIQUE INDEX document_committed_version ON document_file_objects(document_id,storage_version) WHERE state IN ('ready','retired');
INSERT INTO document_file_objects(storage_key,document_id,storage_version,state,content_sha256,storage_sha256,storage_provider,size_bytes,reserved_by,reserved_at,confirmed_at)
SELECT storage_key,id,storage_version,'ready',content_sha256,storage_sha256,storage_provider,size_bytes,owner_user_id,COALESCE(created_at,NOW()),uploaded_at
FROM documents WHERE source_type='private_file' AND status='ready' AND storage_key IS NOT NULL
AND content_sha256 ~ '^[a-f0-9]{64}$' AND storage_sha256 ~ '^[a-f0-9]{64}$';
