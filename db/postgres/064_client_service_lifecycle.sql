ALTER TABLE client_contracts ADD COLUMN renewal_of_id TEXT REFERENCES client_contracts(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX client_contract_single_renewal ON client_contracts(renewal_of_id) WHERE renewal_of_id IS NOT NULL;
CREATE TABLE client_retainer_cycles (
 id TEXT PRIMARY KEY,
 contract_id TEXT NOT NULL REFERENCES client_contracts(id) ON DELETE RESTRICT,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
 cycle_start DATE NOT NULL,
 cycle_end DATE NOT NULL,
 included_minutes INTEGER NOT NULL CHECK(included_minutes>0),
 cycle_type TEXT NOT NULL CHECK(cycle_type IN ('monthly','quarterly','annual','custom')),
 note TEXT NOT NULL CHECK(length(trim(note))>0),
 created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(cycle_end>=cycle_start),
 UNIQUE(contract_id,project_id,cycle_start,cycle_end)
);
ALTER TABLE client_retainer_cycles ENABLE ROW LEVEL SECURITY;
CREATE INDEX client_retainer_cycle_project ON client_retainer_cycles(project_id,cycle_start,cycle_end);
CREATE TABLE client_service_policies (
 contract_id TEXT PRIMARY KEY REFERENCES client_contracts(id) ON DELETE RESTRICT,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 response_minutes INTEGER NOT NULL CHECK(response_minutes>0),
 resolution_minutes INTEGER NOT NULL CHECK(resolution_minutes>=response_minutes),
 policy_type TEXT NOT NULL DEFAULT 'continuous' CHECK(policy_type='continuous'),
 note TEXT NOT NULL CHECK(length(trim(note))>0),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE client_service_policies ENABLE ROW LEVEL SECURITY;
CREATE TABLE client_service_requests (
 id TEXT PRIMARY KEY,
 lead_id TEXT NOT NULL UNIQUE REFERENCES leads(id) ON DELETE RESTRICT,
 contract_id TEXT NOT NULL REFERENCES client_contracts(id) ON DELETE RESTRICT,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 project_id TEXT REFERENCES projects(id) ON DELETE RESTRICT,
 request_type TEXT NOT NULL CHECK(request_type IN ('client_request','project_support')),
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 priority TEXT NOT NULL CHECK(priority IN ('low','normal','high','urgent')),
 received_at TIMESTAMPTZ NOT NULL,
 response_due_at TIMESTAMPTZ NOT NULL,
 resolution_due_at TIMESTAMPTZ NOT NULL,
 responded_at TIMESTAMPTZ,
 resolved_at TIMESTAMPTZ,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','responded','resolved')),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 history JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(history)='array'),
 created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(request_type<>'project_support' OR project_id IS NOT NULL),
 CHECK(response_due_at>=received_at AND resolution_due_at>=response_due_at),
 CHECK(responded_at IS NULL OR responded_at>=received_at),
 CHECK(resolved_at IS NULL OR responded_at IS NOT NULL AND resolved_at>=responded_at),
 CHECK((status='open' AND responded_at IS NULL AND resolved_at IS NULL) OR (status='responded' AND responded_at IS NOT NULL AND resolved_at IS NULL) OR (status='resolved' AND responded_at IS NOT NULL AND resolved_at IS NOT NULL))
);
ALTER TABLE client_service_requests ENABLE ROW LEVEL SECURITY;
CREATE INDEX client_service_requests_client ON client_service_requests(client_id,received_at DESC);
