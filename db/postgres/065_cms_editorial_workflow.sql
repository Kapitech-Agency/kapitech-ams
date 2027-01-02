CREATE TABLE cms_editorial_reviews (
 kind TEXT NOT NULL CHECK(kind IN ('service','project','testimonial','insight','career')),
 record_id TEXT NOT NULL,
 stage TEXT NOT NULL CHECK(stage IN ('draft','review','approved','published','archived')),
 author_id TEXT,
 editor_id TEXT,
 submitter_id TEXT,
 reviewer_id TEXT,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 PRIMARY KEY(kind,record_id)
);
ALTER TABLE cms_editorial_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cms_editorial_reviews FROM PUBLIC;
