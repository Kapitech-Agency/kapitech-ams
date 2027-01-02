BEGIN;
ALTER TABLE leads ADD COLUMN sales_owner_user_id text REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX leads_sales_owner_user_idx ON leads(sales_owner_user_id) WHERE sales_owner_user_id IS NOT NULL;
-- Existing free-text assignedTo is not a verified identity; do not implicitly grant access.
COMMIT;
