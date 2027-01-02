// Canonical accepted quotation evidence. SQL fragment uses static proposal alias p only.
// Never cast an arbitrary legacy timestamp or use a server timezone for undated evidence.
export const recordedAcceptanceLateralSql = `LATERAL (
  -- A malformed or undated acceptance must not be silently interpreted as zero.
  SELECT CASE WHEN count(*)>0 AND count(*)=count(event_at) THEN max(event_at) END AS event_at
  FROM (
    SELECT CASE WHEN e->>'at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$'
       AND pg_input_is_valid(e->>'at','timestamp with time zone')
       THEN (e->>'at')::timestamptz END AS event_at
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p.workflow_history)='array' THEN p.workflow_history ELSE '[]'::jsonb END)e
    WHERE e->>'action'='accept'
  ) validated
 )`;
