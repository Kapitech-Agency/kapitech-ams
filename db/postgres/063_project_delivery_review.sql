-- Durable version-bound delivery evidence and explicit closure. Each revision creates a new leaf.
CREATE TABLE project_delivery_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
 title TEXT NOT NULL CHECK(length(trim(title))>0),
 request_id TEXT NOT NULL,
 request_fingerprint CHAR(64) NOT NULL,
 supersedes_id TEXT UNIQUE REFERENCES project_delivery_reviews(id) ON DELETE RESTRICT,
 milestone_id TEXT,
 submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','qa_approved','revision_requested','sent','accepted')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 reviewer_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
 revision_task_id TEXT UNIQUE REFERENCES tasks(id) ON DELETE RESTRICT,
 review_note TEXT NOT NULL DEFAULT '',
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 UNIQUE(project_id,submitted_by,request_id),
 CHECK(reviewer_id IS NULL OR reviewer_id<>submitted_by),
 CHECK((status='revision_requested' AND revision_task_id IS NOT NULL) OR (status<>'revision_requested' AND revision_task_id IS NULL))
);
CREATE INDEX project_delivery_review_project ON project_delivery_reviews(project_id,submitted_at);
ALTER TABLE project_delivery_reviews ENABLE ROW LEVEL SECURITY;
CREATE TABLE project_delivery_evidence (
 delivery_id TEXT NOT NULL REFERENCES project_delivery_reviews(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL CHECK(kind IN ('submission','sent','acceptance')),
 document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
 storage_key TEXT NOT NULL REFERENCES document_file_objects(storage_key) ON DELETE RESTRICT,
 storage_version INTEGER NOT NULL CHECK(storage_version>=1),
 content_sha256 CHAR(64) NOT NULL,
 storage_sha256 CHAR(64) NOT NULL,
 recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 note TEXT NOT NULL CHECK(length(trim(note))>0),
 PRIMARY KEY(delivery_id,kind),
 UNIQUE(delivery_id,document_id,storage_version)
);
ALTER TABLE project_delivery_evidence ENABLE ROW LEVEL SECURITY;
CREATE TABLE project_closure_reviews (
 project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE RESTRICT,
 reviewed_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 review_note TEXT NOT NULL CHECK(length(trim(review_note))>0),
 accepted_delivery_ids JSONB NOT NULL CHECK(jsonb_typeof(accepted_delivery_ids)='array' AND jsonb_array_length(accepted_delivery_ids)>0),
 execution_plan_version INTEGER NOT NULL CHECK(execution_plan_version>=1)
);
ALTER TABLE project_closure_reviews ENABLE ROW LEVEL SECURITY;
