BEGIN;
CREATE TABLE resource_allocation_directives (
 id text PRIMARY KEY,
 project_id text NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
 requester_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 assignee_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 expected_project_version timestamptz NOT NULL,
 allocations jsonb NOT NULL CHECK(jsonb_typeof(allocations)='array'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','executed')),
 executed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT NOW(),
 CHECK(requester_id<>assignee_id),
 CHECK((status='pending' AND executed_at IS NULL) OR (status='executed' AND executed_at IS NOT NULL))
);
CREATE INDEX resource_allocation_directives_assignee_idx ON resource_allocation_directives(assignee_id,status,created_at);
ALTER TABLE resource_allocation_directives ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON resource_allocation_directives FROM PUBLIC;
COMMIT;
