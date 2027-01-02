BEGIN;
CREATE UNIQUE INDEX documents_public_submission_attachment_unique ON documents ((metadata->>'publicSubmissionId'),(metadata->>'publicUploadType'))
WHERE metadata->>'publicUpload'='true' AND NULLIF(metadata->>'publicSubmissionId','') IS NOT NULL AND status<>'archived';
COMMIT;
