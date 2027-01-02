# PostgreSQL Backup Restore Rehearsal — Isolated Staging Only

**Purpose:** Verify a PostgreSQL backup can be restored into a dedicated, empty rehearsal database and that the restored database includes the required AMS tables and exactly matches the current repository's migration versions/checksums.

**Boundary:** This is a staging rehearsal utility, not a production restore command and not proof that the production backup provider or live environment is healthy. Do not point it at production.

## Preconditions

- Use an authorized, disposable PostgreSQL cluster on literal loopback 127.0.0.1, with an explicit non-default port and an empty database named ams_<identifier>_rehearsal_test. Never use an SSH tunnel, a production cluster or a shared database. Check the cluster identity and isolation outside the script.
- Set `KAPITECH_POSTGRES_REHEARSAL_URL` to the rehearsal database connection URL.
- Set KAPITECH_POSTGRES_REHEARSAL_ISOLATED_CLUSTER=confirmed only after confirming physical isolation, and KAPITECH_POSTGRES_REHEARSAL_EXPECTED_SHA256 from an independently approved artifact manifest. The tool rejects same production database names and same loopback cluster ports when the production URL is present. Never pass production credentials into the rehearsal shell.
- Supply a trusted PostgreSQL custom-format dump (starts with PGDMP). Plain SQL is not executed because psql meta-commands can escape the intended database connection. Provider-native physical snapshots require the provider’s separate isolated restore flow.
- Ensure a compatible pg_restore client is available. Pre-create necessary roles in the disposable cluster using the verified role inventory; ACLs are retained, object owner is the rehearsal role. Use protected, encrypted ephemeral disk with capacity for an extra private snapshot copy; the tool validates the copied bytes against the approved hash and deletes the copy after the run.
- Verify the backup artifact is from the intended authorized source; do not place real secrets or connection strings in documentation or logs.

## Run

Run from the repository root after the rehearsal environment variable is configured:

```bash
npm run db:restore-rehearsal /path/to/postgres-backup.dump
```

The script refuses an unconfirmed or non-loopback target, invalid artifact checksum, symlinks or plain SQL, and any non-system tables, views or sequences. It invokes pg_restore with single transaction and exit on error against the private verified snapshot. It preserves ACLs. It does not expose raw restore errors, passwords or data. It verifies the **current release** only; restoring the older pre-upgrade provider artifact requires a separate approved historical inventory check before upgrading the isolated restored copy. A checksum mismatch cannot be overwritten to make the gate green.

## What is verified

After restore, the script checks that:
- Required tables include migration/auth/audit, notification/outbox, Sales, Client, Project, Task, time tracking, Finance, private document version/access, draft/handover/returns and real-time transport sources. Exact migration history remains mandatory.
- The restored migration history has exactly the migration versions loaded by the current release.
- Every restored migration checksum matches the expected checksum loaded from the current repository.
- A compact result reports the backup SHA-256, byte size, format, sanitized target label, migration count, checksum-verification result, user count, and required-table names without logging the database payload or connection password.

A passing rehearsal does not by itself prove business-data reconciliation, financial correctness, document-object recovery, production configuration, backup-provider readiness, or successful live smoke tests. Follow the current operational references in `docs/README.md`, `docs/PRODUCTION-CUTOVER.md`, `docs/production-cutover-checklist.md`, `docs/production-readiness-gate.md`, `docs/postgres-backup-dr-runbook.md`, and `docs/private-document-vault.md`.

## Safety boundary

- Never run this rehearsal against the live PostgreSQL production database.
- Never weaken the production source guard or change production into JSON/development mode to simulate recovery.
- Keep the production backup artifact untouched; restore only to the isolated rehearsal target.
- Database restore and private document-object restore are separate concerns.
- If migration checksums differ, treat the rehearsal as failed and investigate the artifact/release mismatch rather than suppressing the check.

## Derived event triggers during a synthetic rehearsal

A standard schema-first/data/post-data PostgreSQL dump restores archived rows before reinstalling user triggers. The separate encrypted **synthetic logical snapshot** test creates a fresh migrated target first; its data-loading transaction disables only named derived live-invalidation and notification triggers while loading the archived rows, then restores every trigger to its original enabled state before committing. This avoids creating new notification/outbox/identity rows during a restore, while leaving business integrity, foreign-key and audit controls intact. The test verifies exact database rows and sequences plus immutable encrypted document objects. Never apply this exception to a running production database; a real provider restore/cutover requires its own reviewed plan.
