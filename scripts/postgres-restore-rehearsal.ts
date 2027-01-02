import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Client } from 'pg';
import { loadPostgresMigrations } from '../server/postgres-migrations.ts';
import {approvedRehearsalTarget,inspectRehearsalArtifact,snapshotRehearsalArtifact} from '../server/restore-rehearsal-guard.ts';

const execFileAsync = promisify(execFile);

const backupPathArg = process.argv[2];
if (!backupPathArg) {
  throw new Error('Usage: tsx scripts/postgres-restore-rehearsal.ts <postgres-backup-file>');
}

const backupPath = backupPathArg;
const targetUrlRaw = process.env.KAPITECH_POSTGRES_REHEARSAL_URL?.trim();
if (!targetUrlRaw) {
  throw new Error('KAPITECH_POSTGRES_REHEARSAL_URL is required.');
}

// A verified source artifact and explicit local disposable target are mandatory.
if(process.env.KAPITECH_POSTGRES_REHEARSAL_ISOLATED_CLUSTER !== 'confirmed')
  throw new Error('Confirm a dedicated isolated loopback cluster; production tunnels are prohibited.');
const targetUrl=approvedRehearsalTarget(targetUrlRaw,process.env.KAPITECH_POSTGRES_URL);
const expectedSha=process.env.KAPITECH_POSTGRES_REHEARSAL_EXPECTED_SHA256?.trim()||'';
const artifact=await snapshotRehearsalArtifact(backupPath,expectedSha);
const {backupSha256,backupBytes}=artifact;
try {

function postgresCliEnv(): NodeJS.ProcessEnv {
  const url = new URL(targetUrlRaw);
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:process.env.TEMP,TMP:process.env.TMP,
    LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH,
    LANG:process.env.LANG,
    PGCONNECT_TIMEOUT: '5',
    PGSSLMODE: 'disable',
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, '')),
  };
  return env;
}

function safeTargetLabel(): string {
  return targetUrl.hostname + (targetUrl.port ? ':' + targetUrl.port : '') + targetUrl.pathname;
}

async function queryTarget<T extends Record<string, unknown>>(sql: string): Promise<T[]> {
  const client = new Client({ connectionString: targetUrlRaw, connectionTimeoutMillis:5000 });
  await client.connect();
  try {
    const result = await client.query<T>(sql);
    return result.rows;
  } finally {
    await client.end();
  }
}

const before = await queryTarget<{ count: string }>(
  "SELECT COUNT(*)::bigint AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_%' AND c.relkind IN ('r','p','v','m','f','S')"
);
if (Number(before[0]?.count || 0) !== 0) {
  throw new Error('Restore rehearsal target must be an empty PostgreSQL database.');
}

const env = postgresCliEnv();
const cliArgs = ['--no-owner','--exit-on-error','--single-transaction','--dbname='+env.PGDATABASE,artifact.snapshotPath];
const started=Date.now();
try{await execFileAsync('pg_restore',cliArgs,{env,maxBuffer:8*1024*1024,timeout:60*60*1000});}
catch{throw Error('PostgreSQL restore utility failed; inspect protected local diagnostics. No production evidence is issued.');}
const elapsedSeconds=(Date.now()-started)/1000;
const artifactAfter=await inspectRehearsalArtifact(artifact.snapshotPath,expectedSha);
if(artifactAfter.backupBytes!==backupBytes)throw Error('Backup changed during rehearsal.');

const requiredTables = ['schema_migrations','users','sessions','migration_runs','audit_logs','notification_settings','notifications','notification_outbox','notification_delivery_attempts','leads','clients','crm_deals','proposals','projects','tasks','time_logs','timesheets','invoices','invoice_items','invoice_payments','expenses','finance_workbook_records','documents','document_file_objects','document_access','resource_allocation_directives','sales_targets','project_creation_drafts','task_time_handoffs','finance_input_drafts','commercial_creation_drafts','user_personal_profiles','case_study_project_sources','finance_review_returns','ams_live_changes','mandiri_account_mappings','mandiri_transactions','mandiri_api_logs','mandiri_callback_events','mandiri_statement_entries'];
const tableRows = await queryTarget<{ table_name: string }>(
  "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
);
const tableNames = new Set(tableRows.map(row => String(row.table_name)));
const missingTables = requiredTables.filter(table => !tableNames.has(table));
if (missingTables.length) {
  throw new Error('Restored PostgreSQL database is missing required tables: ' + missingTables.join(', '));
}

const [migrationRows, migrationHistory, userRows] = await Promise.all([
  queryTarget<{ count: string }>('SELECT COUNT(*)::bigint AS count FROM schema_migrations'),
  queryTarget<{ version: string; checksum: string }>('SELECT version, checksum FROM schema_migrations ORDER BY version'),
  queryTarget<{ count: string }>('SELECT COUNT(*)::bigint AS count FROM users')
]);

const expectedMigrations = await loadPostgresMigrations();
const restoredByVersion = new Map(
  migrationHistory.map(row => [String(row.version), String(row.checksum || '').toLowerCase()])
);
const migrationChecksumsVerified =
  migrationHistory.length === expectedMigrations.length &&
  expectedMigrations.every(migration => restoredByVersion.get(migration.version) === migration.checksum);

if (!migrationChecksumsVerified) {
  throw new Error('Restored PostgreSQL migration history does not match the deployed migration versions/checksums.');
}

const result = {
  status: 'verified',
  restoredAt: new Date().toISOString(),
  backupSha256,
  backupBytes,
  format: 'custom',
  elapsedSeconds,
  evidenceScope: 'isolated schema and migration parity only; not production recovery approval',
  target: safeTargetLabel(),
  migrationCount: Number(migrationRows[0]?.count || 0),
  migrationChecksumsVerified,
  userCount: Number(userRows[0]?.count || 0),
  requiredTablesVerified: requiredTables
};

console.log(JSON.stringify(result, null, 2));

} finally { await artifact.cleanup(); }
