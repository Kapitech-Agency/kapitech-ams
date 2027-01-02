# Kapitech AMS Production Cutover

This runbook is the operational handoff for the AMS PostgreSQL production deployment. Repository: `Kapitech-Agency/kapitech-ams`. Production application URL: `https://ams.kapitech.id`. These are the documented target identifiers; verify the saved Hostinger application settings before deployment. This document does not prove the live hosting configuration.

## 1. Runtime

Production must run with:

- Node.js 22.x
- `NODE_ENV=production`
- `KAPITECH_DATA_SOURCE=postgres`
- `PORT=3000`
- `APP_URL=https://ams.kapitech.id`

The repository uses:

```text
Build: npm run build
Start: npm start
```

The production build creates `dist/server.cjs` and packages the versioned PostgreSQL migrations under `dist/db/postgres`.

## 2. Required production configuration

Set these values in the hosting environment. Never commit their real values.

### Database and encryption

```text
KAPITECH_POSTGRES_URL=<production PostgreSQL URL>
KAPITECH_POSTGRES_SSL=require
KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED=true
KAPITECH_DATA_ENCRYPTION_KEY=<32-byte key>
```

The server may keep the web shell available, but the production API is disabled with HTTP 503 while the PostgreSQL source/configuration is invalid or PostgreSQL is not ready. The production runtime validator also rejects missing/invalid required settings. Do not describe a reachable web shell as proof that the API or production data source is ready; verify the readiness endpoint.

### Initial Master administrator

Only for a fresh PostgreSQL database:

```text
ADMIN_INITIAL_USERNAME=<initial username>
ADMIN_INITIAL_EMAIL=<valid email>
ADMIN_INITIAL_PASSWORD=<temporary strong password>
```

The startup bootstrap creates the first Master administrator only when the `users` table is empty. It does not overwrite an existing password.

After first login, enable TOTP MFA for every active administrator before treating the cutover as complete.

### Durable private document storage

A production PostgreSQL cutover requires durable object storage:

```text
KAPITECH_DOCUMENT_STORAGE_PROVIDER=s3-compatible
KAPITECH_DOCUMENT_STORAGE_BUCKET=<bucket>
KAPITECH_DOCUMENT_STORAGE_ENDPOINT=https://<endpoint>
KAPITECH_DOCUMENT_STORAGE_REGION=<region>
KAPITECH_DOCUMENT_STORAGE_ACCESS_KEY_ID=<access-key>
KAPITECH_DOCUMENT_STORAGE_SECRET_ACCESS_KEY=<secret-key>
KAPITECH_DOCUMENT_STORAGE_SESSION_TOKEN=<optional>
```

Local filesystem storage is not considered durable production object storage.

### Backup and restore evidence

For the default exact-latest mode, publish the exact artifact identity used by the backup and restore rehearsal:

```text
KAPITECH_POSTGRES_BACKUP_PROVIDER=<provider>
KAPITECH_POSTGRES_BACKUP_LATEST_AT=<ISO-8601>
KAPITECH_POSTGRES_BACKUP_LATEST_SHA256=<64-hex SHA-256>
KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT=<ISO-8601>
KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256=<64-hex SHA-256>
KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE=<private reviewed evidence file>
KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256=<lowercase 64-hex SHA-256>
KAPITECH_POSTGRES_BACKUP_RPO_MINUTES=15
KAPITECH_POSTGRES_BACKUP_RTO_MINUTES=60
KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS=35
```

In the default exact-latest mode, the restore verification hash must match the latest backup hash. For the separately owner-approved rolling-weekly mode, follow [the rolling-weekly backup contract](postgres-backup-dr-runbook.md#owner-approved-rolling-weekly-production-mode). The runtime verifies the fresh archive and the distinct retained rehearsal archive independently, with the restore at most seven days old. The private evidence file and its independent hash are mandatory; timestamp publication alone is insufficient. Provider durability, actual freshness, restore chronology, measured RTO, retention and restored document/audit/session evidence are independently checked at runtime.

### Reconciliation signoff

Before cutover, publish the verified reconciliation evidence:

```text
KAPITECH_RELATIONAL_RECONCILIATION_VERIFIED_AT=<ISO-8601>
KAPITECH_RELATIONAL_RECONCILIATION_SOURCE_SHA256=<64-hex SHA-256>
```

The stored `migration_runs` record must match the explicit source mode, actual source hash, complete checks, and reviewed chronology. For the current native PostgreSQL source, follow [the native PostgreSQL reconciliation contract](AMS-NATIVE-POSTGRES-RECONCILIATION.md), setting `KAPITECH_RELATIONAL_RECONCILIATION_MODE=postgres-native`, `KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_FILE` and `KAPITECH_NATIVE_RECONCILIATION_EVIDENCE_SHA256` only after independently reviewed actual evidence. The default `encrypted-json` mode and `npm run db:reconcile` are solely for a genuine legacy JSON import. Never use them to fabricate native-source evidence.

## 3. Controlled cutover and DR commands

**This section is for a separately approved migration/cutover or backup-rehearsal procedure, not a routine redeploy checklist.** Do not run reconciliation/import commands against the live production database merely because they appear here. Confirm the intended source and target explicitly, use an isolated staging environment first, and follow the current change/release approval. `db:reconcile` compares the encrypted JSON source with PostgreSQL and records a migration-run report; use it only within an authorized migration/reconciliation plan, not as an everyday post-deployment command.

The exact candidate sequence, hold points and rollback decision tree for the existing live PostgreSQL deployment are in [the P5D operator runbook](AMS-P5D-CUTOVER-ROLLBACK-RUNBOOK-20270101.md). Do not run the example commands below as a single live script. Run only the applicable commands from the repository root:

```bash
npm ci
npm run db:migrate
npm run db:restore-rehearsal /path/to/postgres-backup.dump
# npm run db:reconcile  # only for an actual separately authorized encrypted JSON source
npm run validate:production-env
npm run build
npm start
```

Before running npm run db:restore-rehearsal, follow the isolated, literal-loopback cluster and empty rehearsal database contract, independently approved backup SHA-256, and confirmed isolation flag in AMS-RESTORE-REHEARSAL.md. Remote targets, production tunnels, plain SQL, symlinks and populated targets are refused. This utility validates the current release, not an unreviewed historical production snapshot. See `docs/AMS-RESTORE-REHEARSAL.md` for the exact source-backed checks; a rehearsal pass is not a substitute for business-data reconciliation or the complete readiness gate.

Run `npm run validate:production-env` after the production environment variables are configured and before the final build/start step. The preflight checks the required configuration shape, HTTPS requirements, encryption-key format, durable storage settings, backup/restore evidence file/path and hash configuration, restore chronology, DR policy bounds, reconciliation evidence format, and optional notification completeness. It cannot establish file authenticity, provider operation or actual backup freshness. It never prints secret values and does not replace the dynamic production-readiness endpoint.

## 4. Release gate

Do not declare the application production-ready until:

1. CI passes type-check, PostgreSQL migrations, security regression, PostgreSQL integration, dependency audit, production build, artifact verification, and HTTP smoke.
2. PostgreSQL backup and restore hashes are bound to the same backup artifact.
3. Reconciliation evidence is source-hash bound and signed off.
4. Durable document storage and object integrity verification are healthy.
5. All active users have MFA enabled.
6. The production readiness endpoint (`GET /api/system/production-readiness`) reports every gate as ready. Follow `docs/production-readiness-gate.md` and `docs/production-cutover-checklist.md`; documentation and CI alone do not establish live production readiness.

## 5. Hostinger handoff

The production source of truth is `main`. Do not develop, hotfix, or configure Hostinger to deploy from `production/hostinger`. If that legacy ref still exists, treat it as non-authoritative; do not assume it matches `main`. Verify the hosting application is configured to deploy from `main`.

For Hostinger Node.js Web Apps, configure:

- Repository: `Kapitech-Agency/kapitech-ams`
- Branch: `main`
- Node.js: 22.x
- Build command: `npm run build`
- Start command: `npm start`
- Output directory: `dist`
- Entry/runtime: `dist/server.cjs`
- Port: `3000` unless Hostinger injects another application port

The production build runner now limits Rayon worker creation to one thread by default, with an explicit `RAYON_NUM_THREADS` override available. This addresses the previously observed Hostinger `ThreadPoolBuildError: Resource temporarily unavailable` failure mode on constrained shared hosting.

Hostinger's current Node.js GitHub deployment flow follows the branch configured for the application. Configure Hostinger to track `main`, so every production deployment uses the same source of truth as GitHub. Do not point Hostinger at an older hardening branch or an arbitrary commit SHA.
