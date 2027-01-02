# PostgreSQL Backup & Disaster Recovery Runbook

## Production contract

When `KAPITECH_DATA_SOURCE=postgres`, the AMS does **not** create or download local JSON database backups. PostgreSQL backups must be handled by a durable backup provider or an operations scheduler outside the application runtime.

This avoids assuming that `pg_dump`, local disk persistence, or backup storage is available in serverless/container deployments.

## Required environment contract

Configure:

- `KAPITECH_POSTGRES_BACKUP_PROVIDER` — provider/service name.
- `KAPITECH_POSTGRES_BACKUP_LATEST_AT` — ISO-8601 timestamp of the latest successful backup.
- `KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT` — ISO-8601 timestamp of the latest successful restore rehearsal.
- KAPITECH_POSTGRES_BACKUP_LATEST_SHA256 and KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256 — identical SHA-256 identifiers for the latest backup and rehearsed artifact.
- KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE and KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256 — protected, independently reviewed evidence file and hash with measured recovery times, retention, exact row/table/migration/object/audit/schema checks and old-session revocation. Synthetic evidence must never be relabelled production.
- `KAPITECH_POSTGRES_BACKUP_RPO_MINUTES` — maximum accepted backup age; default 15.
- `KAPITECH_POSTGRES_BACKUP_RTO_MINUTES` — recovery objective; default 60.
- `KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS` — retention target; default 35.

The legacy exact-latest mode requires provider, freshness, identical latest-artifact hash, validated review evidence and policy compliance. The default RPO 15 minutes, RTO 60 minutes and retention 35 days are upper/lower bounds, not proof. An automated operational pipeline must keep evidence current as backups advance; a single successful rehearsal of an older artifact does not satisfy the latest-artifact gate. The private document object store and decryption key recovery require separate protected backup and verification.

## Owner-approved rolling-weekly production mode

Approved by Kapitech's owner on 2 January 2027 (Asia/Jakarta). The legacy exact-latest gate remains the default when no policy is specified. For the approved Hostinger scheduler and Supabase PostgreSQL 17 deployment set:

- KAPITECH_POSTGRES_BACKUP_POLICY=weekly-restore
- KAPITECH_POSTGRES_BACKUP_PROVIDER=hostinger-native-pg17
- KAPITECH_POSTGRES_BACKUP_RUNTIME_DIR=/absolute/private/backup-runtime (never a public web directory)
- KAPITECH_POSTGRES_BACKUP_SOURCE_ID=<bound Supabase project identity>
- KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_FILE=<runtime-dir>/reviewed-restore.json
- KAPITECH_POSTGRES_BACKUP_RESTORE_EVIDENCE_SHA256=<independently reviewed file SHA-256>

The former static latest timestamp, latest hash and restore timestamp/hash variables are not required in this explicit mode. The cron worker creates a native encrypted snapshot every ten minutes independently of the AMS process, verifies its bytes, and atomically writes latest-backup.json. The runtime recomputes the SHA-256 of the actual retained current archive, validates the source, time and encrypted header, and fails closed for a later failure receipt or backup older than 15 minutes. It independently validates the protected reviewed restore report and exact retained rehearsal archive (both checksum-bound); the selected archive and completed rehearsal must both be within seven days, and the full service recovery must be within 60 minutes. The evidence must prove original row digests, migration inventory, isolation, audit chain, encryption-key and MFA recovery, private document objects and revoked old sessions, a healthy isolated AMS and anonymous denial of the protected endpoint. Never restore to the live database. Rehearse again immediately after a migration change; a migration count change invalidates earlier weekly evidence.

The global default ACL restrictions in reviewed migration 059 must be reconstructed separately, because a schema-filtered native dump can omit database-global defaults; verify all existing row digests before this reconstruction, then verify schema isolation and audit chain. All provider roles in the recovery cluster are NOLOGIN. Restore the actual backup and document objects into an isolated encrypted environment, preserve the exact report, measure elapsed full-service recovery, remove transient decrypted archive files, stop the test database, and record the review. If documents exist, verify every encrypted object against the archive inventory and actually recover the intended bytes before generating review evidence. A failed or incomplete rehearsal is never eligible as evidence.

Retain snapshots for at least 35 days. The current scheduler intentionally performs no automatic deletion; track quota and fullness daily. Retention policy configuration is not the same as having observed 35 days of uninterrupted retained history. Show the observed history separately, never fabricate past coverage. Keep an independently stored encrypted copy of the exact rehearsal archive and protected recovery key under owner custody. The private backup location is in a separate failure domain from the primary PostgreSQL provider, but a simultaneous failure of both providers is not proven.

Each week: download the recent encrypted snapshot and corresponding trusted receipt; confirm SHA-256 and size, execute the isolated recovery with the owner's locally entered recovery key, and review the aggregate version 2 JSON proof. Upload the reviewed evidence privately as reviewed-restore.json and publish its SHA-256 through the configured environment. Keep the previous review and encrypted artifacts as rollback evidence. If any check fails, leave the readiness gate false, investigate, then re-run. Do not set an artificial restore timestamp or disable MFA.

## Recommended operational policy

- Continuous/WAL-capable recovery where supported by the managed PostgreSQL provider.
- Daily full recovery point plus provider-native point-in-time recovery.
- Encrypted backups using provider-managed encryption and KMS/key-management controls.
- Retain at least 35 days online unless the agency's contractual/compliance requirements require longer.
- For the explicit rolling-weekly mode, perform a full restore rehearsal at least every seven days and after major schema migrations; legacy mode retains its stricter exact-latest gate.
- Keep restore verification separate from backup creation; a successful backup alone does not prove recoverability.
- Store backup copies in a separate failure domain from the primary database.
- Restrict backup/restore access to infrastructure administrators and audit all restore operations.

## RPO / RTO

The application defaults are **RPO 15 minutes** and **RTO 60 minutes**. These are operational targets, not proof that the infrastructure currently achieves them. The provider and restore rehearsal must demonstrate the target before production cutover.

For the repository's isolated staging restore test, see [`AMS-RESTORE-REHEARSAL.md`](AMS-RESTORE-REHEARSAL.md). It must target a dedicated empty PostgreSQL database and must never be run against production. Passing it does not prove that the actual backup provider, reconciliation, document objects, or live release is ready.

## Cutover gate

Do not switch production to PostgreSQL solely because migrations and application tests pass. The cutover remains blocked until:

1. Data reconciliation is complete.
2. PostgreSQL backup provider is configured.
3. Latest backup is inside the RPO.
4. Restore rehearsal succeeds.
5. Restore timestamp is published through `KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT`.
6. The AMS `/system/security/status` endpoint reports the backup as configured, fresh, and restore-verified.
7. A disaster-recovery owner and escalation path are documented.

## Important

The AMS intentionally does not claim to have created a real PostgreSQL backup from the application process. The environment contract reports the state of the actual infrastructure backup system. This prevents a false-positive "backup healthy" status when the runtime has no durable backup capability.
