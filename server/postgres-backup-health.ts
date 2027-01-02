import {readRestoreEvidence} from './backup-restore-evidence.ts';
import { getDataSourceMode } from './data-source.ts';
import {getRollingPostgresBackupHealth} from './postgres-rolling-backup-health.ts';

export type PostgresBackupHealth = {
  configured: boolean;
  provider: string;
  latestBackupAt: string | null;
  latestBackupSha256: string | null;
  latestBackupAgeMinutes: number | null;
  backupFresh: boolean;
  integrity: {
    valid: boolean;
    checkedAt: string;
    latestBackupAt: string | null;
    restoreVerifiedAt: string | null;
    restoreVerified: boolean;
    restoreBackupSha256: string | null;
    restoreMatchesLatestBackup: boolean;
    reason?: string;
    evidenceVerified?:boolean;
    restoreElapsedSeconds?:number|null;
    retentionEvidenceDays?:number|null;
    policyCompliant?:boolean;
    restorePolicy?:'weekly-restore';
    latestArchiveVerified?:boolean;
    retentionPolicyVerified?:boolean;
    retentionObservedDays?:number|null;
    retentionWindowObserved?:boolean;
  };
  rpoMinutes: number;
  rtoMinutes: number;
  retentionDays: number;
};

function readIsoEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function readPositiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name] || fallback);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function getPostgresBackupHealth(): PostgresBackupHealth {
  if (getDataSourceMode() !== 'postgres') {
    return {
      configured: false,
      provider: 'json-local',
      latestBackupAt: null,
      latestBackupSha256: null,
      latestBackupAgeMinutes: null,
      backupFresh: false,
      integrity: {
        valid: false,
        checkedAt: new Date().toISOString(),
        latestBackupAt: null,
        restoreVerifiedAt: null,
        restoreVerified: false,
        restoreBackupSha256: null,
        restoreMatchesLatestBackup: false,
        reason: 'PostgreSQL backup health is only applicable when KAPITECH_DATA_SOURCE=postgres.'
      },
      rpoMinutes: readPositiveInt('KAPITECH_POSTGRES_BACKUP_RPO_MINUTES', 15),
      rtoMinutes: readPositiveInt('KAPITECH_POSTGRES_BACKUP_RTO_MINUTES', 60),
      retentionDays: readPositiveInt('KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS', 35)
    };
  }

  if(process.env.KAPITECH_POSTGRES_BACKUP_POLICY==='weekly-restore')return getRollingPostgresBackupHealth();
  const provider = process.env.KAPITECH_POSTGRES_BACKUP_PROVIDER?.trim() || '';
  const latestBackupAt = readIsoEnv('KAPITECH_POSTGRES_BACKUP_LATEST_AT');
  const latestBackupSha256Raw = process.env.KAPITECH_POSTGRES_BACKUP_LATEST_SHA256?.trim().toLowerCase() || '';
  const latestBackupSha256 = /^[0-9a-f]{64}$/.test(latestBackupSha256Raw) ? latestBackupSha256Raw : null;
  const restoreVerifiedAt = readIsoEnv('KAPITECH_POSTGRES_BACKUP_RESTORE_VERIFIED_AT');
  const restoreBackupSha256Raw = process.env.KAPITECH_POSTGRES_BACKUP_RESTORE_BACKUP_SHA256?.trim().toLowerCase() || '';
  const restoreBackupSha256 = /^[0-9a-f]{64}$/.test(restoreBackupSha256Raw) ? restoreBackupSha256Raw : null;
  const now = Date.now();
  const latestBackupAtMs = latestBackupAt ? new Date(latestBackupAt).getTime() : null;
  const ageMs = latestBackupAtMs !== null && Number.isFinite(latestBackupAtMs)
    ? now - latestBackupAtMs
    : null;
  const rpoMinutes = readPositiveInt('KAPITECH_POSTGRES_BACKUP_RPO_MINUTES', 15);
  const rtoMinutes = readPositiveInt('KAPITECH_POSTGRES_BACKUP_RTO_MINUTES', 60);
  const retentionDays = readPositiveInt('KAPITECH_POSTGRES_BACKUP_RETENTION_DAYS', 35);
  const policyCompliant=rpoMinutes<=15&&rtoMinutes<=60&&retentionDays>=35;
  const backupFresh = ageMs !== null && ageMs >= 0 && ageMs <= Math.min(rpoMinutes,15) * 60 * 1000;
  const restoreVerifiedAtMs = restoreVerifiedAt ? new Date(restoreVerifiedAt).getTime() : null;
  const restoreMaxAgeMs = retentionDays * 24 * 60 * 60 * 1000;
  const restoreVerificationFresh = restoreVerifiedAtMs !== null
    && Number.isFinite(restoreVerifiedAtMs)
    && restoreVerifiedAtMs <= now
    && now - restoreVerifiedAtMs <= restoreMaxAgeMs;
  const restoreFollowsBackup = restoreVerifiedAtMs !== null && latestBackupAtMs !== null && restoreVerifiedAtMs >= latestBackupAtMs;
  const evidence=readRestoreEvidence({provider,backupSha256:latestBackupSha256||'',backupCreatedAt:latestBackupAt||'',restoreVerifiedAt:restoreVerifiedAt||'',now});
  const restoreVerified = restoreVerificationFresh && restoreFollowsBackup && evidence.valid && Number(evidence.elapsedSeconds)<=rtoMinutes*60 && Number(evidence.retentionDays)>=retentionDays && policyCompliant;
  const restoreMatchesLatestBackup = Boolean(
    latestBackupSha256 &&
    restoreBackupSha256 &&
    latestBackupSha256 === restoreBackupSha256
  );

  let reason: string | undefined;
  if (!provider) reason = 'No PostgreSQL backup provider is configured.';
  else if (!latestBackupAt) reason = 'Backup provider is configured but no successful backup timestamp is published.';
  else if (!latestBackupSha256) reason = 'The latest backup hash is missing or invalid.';
  else if (!backupFresh) reason = 'The latest reported PostgreSQL backup is outside the configured RPO.';
  else if (!restoreVerifiedAt) reason = 'A successful restore rehearsal has not been reported.';
  else if (!restoreVerificationFresh) reason = 'The latest restore rehearsal is outside the verified retention window.';
  else if (!restoreFollowsBackup) reason = 'The restore rehearsal predates the latest backup.';
  else if (!restoreBackupSha256) reason = 'The restore rehearsal is not bound to a backup SHA-256.';
  else if (!restoreMatchesLatestBackup) reason = 'The restore rehearsal was verified against a different backup than the latest reported backup.';
  else if(!policyCompliant)reason='Backup policy must meet RPO 15 minutes, RTO 60 minutes and 35 day retention.';
  else if(!evidence.valid)reason=evidence.reason;
  else if(!restoreVerified)reason='Reviewed restore measurements do not meet configured policy.';

  return {
    configured: Boolean(provider && latestBackupAt && latestBackupSha256 && backupFresh && restoreVerified && restoreMatchesLatestBackup),
    provider: provider || 'unconfigured',
    latestBackupAt,
    latestBackupSha256,
    latestBackupAgeMinutes: ageMs === null ? null : Math.round(ageMs / 60000),
    backupFresh,
    integrity: {
      valid: Boolean(
        provider &&
        latestBackupAt &&
        latestBackupSha256 &&
        backupFresh &&
        restoreVerified &&
        restoreBackupSha256 &&
        restoreMatchesLatestBackup
      ),
      checkedAt: new Date().toISOString(),
      latestBackupAt,
      restoreVerifiedAt,
      restoreVerified,
      restoreBackupSha256,
      restoreMatchesLatestBackup,
      evidenceVerified:evidence.valid,restoreElapsedSeconds:evidence.elapsedSeconds,retentionEvidenceDays:evidence.retentionDays,policyCompliant,
      ...(reason ? { reason } : {})
    },
    rpoMinutes,
    rtoMinutes,
    retentionDays
  };
}
