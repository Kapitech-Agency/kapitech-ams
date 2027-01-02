-- The AMS server uses the migration owner. Neither PostgreSQL PUBLIC nor
-- optional PostgREST guest identities may read or mutate owner-created objects.
DO $hardening$
DECLARE
  object RECORD;
  col RECORD;
  role_name TEXT;
  grantee_sql TEXT;
BEGIN
  FOR role_name IN SELECT unnest(ARRAY['PUBLIC','anon','authenticated']) LOOP
    IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
    grantee_sql := CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
    FOR object IN SELECT c.oid, c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) AND c.relkind IN ('r','p','v','m','f','S')
    LOOP
      IF object.relkind='S' THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %s',object.relname,grantee_sql);
      ELSE
        IF object.relkind IN ('r','p') THEN EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',object.relname); END IF;
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %s',object.relname,grantee_sql);
        FOR col IN SELECT attname FROM pg_attribute WHERE attrelid=object.oid AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL LOOP
          EXECUTE format('REVOKE ALL PRIVILEGES (%I) ON TABLE public.%I FROM %s',col.attname,object.relname,grantee_sql);
        END LOOP;
      END IF;
    END LOOP;
    FOR object IN SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) AND p.prokind IN ('f','p','w','a')
    LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON ROUTINE public.%I(%s) FROM %s',object.proname,object.args,grantee_sql);
    END LOOP;
    -- Both global and schema-specific ACLs are revoked. A schema-scoped REVOKE
    -- cannot cancel the implicit global PUBLIC EXECUTE on new functions.
    EXECUTE format('ALTER DEFAULT PRIVILEGES REVOKE ALL PRIVILEGES ON TABLES FROM %s',grantee_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES REVOKE ALL PRIVILEGES ON SEQUENCES FROM %s',grantee_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES REVOKE ALL PRIVILEGES ON FUNCTIONS FROM %s',grantee_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL PRIVILEGES ON TABLES FROM %s',grantee_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL PRIVILEGES ON SEQUENCES FROM %s',grantee_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL PRIVILEGES ON FUNCTIONS FROM %s',grantee_sql);
  END LOOP;
END
$hardening$;
