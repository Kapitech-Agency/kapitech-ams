import type {PoolClient} from 'pg';
type Queryable=Pick<PoolClient,'query'>;

/** Authoritative catalogue proof for the dedicated AMS migration owner.
 * Never mutate provider-owned objects. Only owner-approved migrations run here.
 */
export async function inspectSchemaIsolation(client:Queryable){
 const {rows}=await client.query(`
 WITH own AS (SELECT oid FROM pg_roles WHERE rolname=current_user),
 guest AS (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')),
 relations AS (
  SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relowner=(SELECT oid FROM own) AND c.relkind IN ('r','p','v','m','f','S')
 ),
 exposed AS (
  SELECT 1 FROM relations c CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 'S'::"char" ELSE 'r'::"char" END,c.relowner))) a
    WHERE a.grantee=0 OR EXISTS(SELECT 1 FROM guest g WHERE a.grantee=g.oid OR (a.grantee<>0 AND pg_has_role(g.oid,a.grantee,'USAGE')))
  UNION ALL
  SELECT 1 FROM relations c JOIN pg_attribute col ON col.attrelid=c.oid CROSS JOIN LATERAL aclexplode(col.attacl) a
    WHERE col.attnum>0 AND NOT col.attisdropped AND (a.grantee=0 OR EXISTS(SELECT 1 FROM guest g WHERE a.grantee=g.oid OR (a.grantee<>0 AND pg_has_role(g.oid,a.grantee,'USAGE'))))
  UNION ALL
  SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
    WHERE n.nspname='public' AND p.proowner=(SELECT oid FROM own) AND (a.grantee=0 OR EXISTS(SELECT 1 FROM guest g WHERE a.grantee=g.oid OR (a.grantee<>0 AND pg_has_role(g.oid,a.grantee,'USAGE'))))
  UNION ALL
  SELECT 1 FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole=(SELECT oid FROM own) AND (d.defaclnamespace=0 OR d.defaclnamespace=(SELECT oid FROM pg_namespace WHERE nspname='public'))
      AND d.defaclobjtype IN ('r','S','f') AND (a.grantee=0 OR EXISTS(SELECT 1 FROM guest g WHERE a.grantee=g.oid OR (a.grantee<>0 AND pg_has_role(g.oid,a.grantee,'USAGE'))))
 ),
 policy_exposures AS (
   SELECT 1 FROM pg_policy p JOIN relations r ON r.oid=p.polrelid WHERE EXISTS (SELECT 1 FROM unnest(p.polroles) role_oid WHERE role_oid=0 OR role_oid IN (SELECT oid FROM guest))
 )
 SELECT count(*) FILTER (WHERE relkind IN ('r','p'))::int AS table_count,
 count(*) FILTER(WHERE relkind IN ('r','p') AND relrowsecurity)::int AS rls_count,
 (SELECT count(*)::int FROM exposed) AS exposed_grants,
 (SELECT count(*)::int FROM policy_exposures) AS exposed_policies,
 EXISTS(SELECT 1 FROM pg_default_acl d WHERE d.defaclrole=(SELECT oid FROM own) AND d.defaclnamespace=0 AND d.defaclobjtype='f'
   AND NOT EXISTS(SELECT 1 FROM aclexplode(d.defaclacl) a WHERE a.grantee=0)) AS function_default_hardened
 FROM relations
 `);
 const row=rows[0];
 const result={tableCount:Number(row.table_count),rlsCount:Number(row.rls_count),exposedGrants:Number(row.exposed_grants),exposedPolicies:Number(row.exposed_policies),functionDefaultHardened:row.function_default_hardened===true};
 return {...result,valid:result.tableCount>0&&result.tableCount===result.rlsCount&&result.exposedGrants===0&&result.exposedPolicies===0&&result.functionDefaultHardened};
}
export async function assertSchemaIsolation(client:Queryable){
 const status=await inspectSchemaIsolation(client);
 if(!status.valid)throw Error('AMS_SCHEMA_ISOLATION_FAILED');
}
