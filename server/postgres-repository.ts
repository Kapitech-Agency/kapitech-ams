import type { PoolClient } from 'pg';
import type { StoredSession, StoredUser } from './db.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';
import { decryptSecret, encryptOptionalSecret, isEncryptedSecret } from './secret-crypto.ts';

type UserRow = {
  id: string; name: string; username: string; email: string; password_hash: string; salt: string;
  password_algorithm: string; role: string; access_level: StoredUser['accessLevel'] | null; business_role: StoredUser['businessRole'] | null; stakeholder_type: StoredUser['stakeholderType'];
  permissions: StoredUser['permissions']; mfa_enabled: boolean; mfa_secret: string | null;
  mfa_pending_secret: string | null; mfa_pending_secret_created_at: Date | string | null;
  mfa_recovery_code_hashes: string[]; division: StoredUser['division'];
  status: StoredUser['status']; last_login: Date | string | null; created_at: Date | string;
};

type SessionRow = {
  token_hash: string; user_id: string; created_at: Date | string; last_activity_at: Date | string;
  expires_at: Date | string; remember_me: boolean; ip: string | null; user_agent: string;
  kind: 'session' | 'mfa'; mfa_failed_attempts: number;
};

function iso(value: Date | string | null): string {
  if (value === null) return '';
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function nullableIso(value: Date | string | null): string | undefined {
  return value === null ? undefined : iso(value);
}

function mapUser(row: UserRow): StoredUser {
  return {
    id: row.id, name: row.name, username: row.username, email: row.email,
    passwordHash: row.password_hash, salt: row.salt,
    passwordAlgorithm: row.password_algorithm as StoredUser['passwordAlgorithm'],
    role: row.role, accessLevel: row.access_level || undefined, businessRole: row.business_role || undefined, stakeholderType: row.stakeholder_type, permissions: row.permissions,
    mfaEnabled: row.mfa_enabled, mfaSecret: decryptSecret(row.mfa_secret),
    mfaPendingSecret: decryptSecret(row.mfa_pending_secret),
    mfaPendingSecretCreatedAt: nullableIso(row.mfa_pending_secret_created_at),
    mfaRecoveryCodeHashes: Array.isArray(row.mfa_recovery_code_hashes) ? row.mfa_recovery_code_hashes : [],
    division: row.division, status: row.status,
    lastLogin: nullableIso(row.last_login) || '', createdAt: iso(row.created_at)
  };
}

function mapSession(row: SessionRow): StoredSession {
  return {
    tokenHash: row.token_hash, userId: row.user_id, createdAt: iso(row.created_at),
    lastActivityAt: iso(row.last_activity_at), expiresAt: new Date(row.expires_at).getTime(),
    rememberMe: row.remember_me, ip: row.ip ?? '', userAgent: row.user_agent,
    kind: row.kind, mfaFailedAttempts: row.mfa_failed_attempts
  };
}

async function withClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPostgresPool().connect();
  try { return await fn(client); } finally { client.release(); }
}

export type MfaLoginResult =
  | { status: 'expired' }
  | { status: 'invalid'; user: StoredUser; failedAttempts: number }
  | { status: 'success'; user: StoredUser; session: StoredSession };
const MFA_MAX_FAILURES = 5;
type CredentialSnapshot=Pick<StoredUser,'passwordHash'|'salt'|'passwordAlgorithm'|'mfaEnabled'|'mfaSecret'>;
function sameCredential(current:StoredUser,expected:CredentialSnapshot):boolean{
 return current.passwordHash===expected.passwordHash&&current.salt===expected.salt&&current.passwordAlgorithm===expected.passwordAlgorithm&&current.mfaEnabled===expected.mfaEnabled&&current.mfaSecret===expected.mfaSecret;
}


export class PostgresAuthRepository {
  async findUserById(id: string): Promise<StoredUser | null> {
    const result = await getPostgresPool().query<UserRow>(
      'SELECT * FROM users WHERE id = $1 LIMIT 1', [id]
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async findUserByIdentifier(identifier: string): Promise<StoredUser | null> {
    const result = await getPostgresPool().query<UserRow>(
      'SELECT * FROM users WHERE lower(username) = lower($1) OR lower(email) = lower($1) LIMIT 1', [identifier]
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async findUserByFirebaseUid(firebaseUid: string): Promise<StoredUser | null> {
    const result = await getPostgresPool().query<UserRow>(
      'SELECT * FROM users WHERE firebase_uid = $1 LIMIT 1', [firebaseUid]
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async linkFirebaseUid(userId: string, firebaseUid: string): Promise<boolean> {
    const result = await getPostgresPool().query(
      'UPDATE users SET firebase_uid = $2 WHERE id = $1 AND firebase_uid IS NULL RETURNING id',
      [userId, firebaseUid]
    );
    return result.rowCount === 1;
  }

  async findUserByUsername(username: string): Promise<StoredUser | null> {
    const result = await getPostgresPool().query<UserRow>(
      'SELECT * FROM users WHERE username = $1 LIMIT 1', [username]
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async findSession(tokenHash: string): Promise<StoredSession | null> {
    const result = await getPostgresPool().query<SessionRow>(
      'SELECT * FROM sessions WHERE token_hash = $1 LIMIT 1', [tokenHash]
    );
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  }

  /** A challenge is consumed only once, and never a normal session. */
  async consumeMfaChallenge(tokenHash: string, client?: PoolClient, userId?: string): Promise<StoredSession | null> {
    const result = await (client || getPostgresPool()).query<SessionRow>(
      `DELETE FROM sessions WHERE token_hash=$1 AND kind='mfa'
       AND expires_at > clock_timestamp() AND mfa_failed_attempts < $2
       AND ($3::text IS NULL OR user_id=$3) RETURNING *`,
      [tokenHash, MFA_MAX_FAILURES, userId || null]
    );
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  }

  /** Account lock serializes all challenges for one account, including recovery
   * codes. The challenge, factor consumption, new session and audit commit together. */
  async completeMfaLogin(input: {
    tokenHash: string; userId: string;
    verify: (user: StoredUser) => boolean;
    issue: (user: StoredUser, rememberMe: boolean) => StoredSession;
    audit: (user: StoredUser) => AuditEntry;
  }): Promise<MfaLoginResult> {
    return withPostgresTransaction(async client => {
      const users = await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE',[input.userId]);
      if (!users.rows[0]) return {status:'expired'};
      const user=mapUser(users.rows[0]);
      if(user.status!=='active'||!user.mfaEnabled||!user.mfaSecret)return {status:'expired'};
      const challenges=await client.query<SessionRow>(
        `SELECT * FROM sessions WHERE token_hash=$1 AND user_id=$2 AND kind='mfa'
         AND expires_at > clock_timestamp() AND mfa_failed_attempts < $3 FOR UPDATE`,
        [input.tokenHash,user.id,MFA_MAX_FAILURES]);
      if(!challenges.rows[0])return {status:'expired'};
      const challenge=mapSession(challenges.rows[0]);
      if(!input.verify(user)){
        const failedAttempts=(challenge.mfaFailedAttempts||0)+1;
        if(failedAttempts>=MFA_MAX_FAILURES)await client.query("DELETE FROM sessions WHERE token_hash=$1 AND kind='mfa'",[input.tokenHash]);
        else await client.query("UPDATE sessions SET mfa_failed_attempts=$2 WHERE token_hash=$1 AND kind='mfa'",[input.tokenHash,failedAttempts]);
        return {status:'invalid',user,failedAttempts};
      }
      const consumed=await this.consumeMfaChallenge(input.tokenHash,client,user.id);
      if(!consumed)return {status:'expired'};
      const session=input.issue(user,Boolean(consumed.rememberMe));
      user.lastLogin=session.createdAt;
      await client.query('UPDATE users SET last_login=$2,mfa_recovery_code_hashes=$3 WHERE id=$1',[user.id,user.lastLogin,JSON.stringify(user.mfaRecoveryCodeHashes||[])]);
      await client.query(`INSERT INTO sessions(token_hash,user_id,created_at,last_activity_at,expires_at,remember_me,ip,user_agent,kind,mfa_failed_attempts)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,'session',0)`,
        [session.tokenHash,session.userId,session.createdAt,session.lastActivityAt,new Date(session.expiresAt),session.rememberMe,session.ip||null,session.userAgent]);
      await client.query(`DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2 AND token_hash NOT IN (
        SELECT token_hash FROM sessions WHERE user_id=$1 AND token_hash<>$2 ORDER BY created_at DESC,token_hash DESC LIMIT 4)`,[user.id,session.tokenHash]);
      await postgresAuditLogRepository.appendWithinTransaction(client,input.audit(user));
      return {status:'success',user,session};
    });
  }

  /** Session issuance shares the account lock with credential and MFA changes. */
  async createSession(session: StoredSession,expected?:CredentialSnapshot): Promise<void> {
    await withPostgresTransaction(async client=>{
      const current=(await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE',[session.userId])).rows[0];
      if(!current||current.status!=='active'||(expected&&!sameCredential(mapUser(current),expected))||(session.kind==='mfa'&&!current.mfa_enabled))throw Error('AUTH_CREDENTIAL_STATE_CHANGED');
      await client.query(
        `INSERT INTO sessions
          (token_hash,user_id,created_at,last_activity_at,expires_at,remember_me,ip,user_agent,kind,mfa_failed_attempts)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [session.tokenHash, session.userId, session.createdAt, session.lastActivityAt,
         new Date(session.expiresAt), session.rememberMe, session.ip || null, session.userAgent,
         session.kind || 'session', session.mfaFailedAttempts || 0]
      );
      await client.query("DELETE FROM sessions WHERE user_id=$1 AND expires_at<=clock_timestamp()",[session.userId]);
      await client.query(`DELETE FROM sessions WHERE user_id=$1 AND kind=$3 AND token_hash<>$2 AND token_hash NOT IN
       (SELECT token_hash FROM sessions WHERE user_id=$1 AND kind=$3 AND token_hash<>$2 ORDER BY created_at DESC,token_hash DESC LIMIT 4)`,[session.userId,session.tokenHash,session.kind||'session']);
    });
  }

  async findActiveSessionUser(tokenHash:string,touch=true):Promise<StoredUser|null>{
    const result=await getPostgresPool().query<UserRow & {session_last_activity:Date}>(`SELECT u.*,s.last_activity_at AS session_last_activity FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.kind='session' AND s.expires_at>clock_timestamp()
       AND s.last_activity_at>clock_timestamp()-interval '1 hour' AND u.status='active'`,[tokenHash]);
    const row=result.rows[0];
    if(!row)return null;
    if(touch&&Date.now()-new Date(row.session_last_activity).getTime()>60_000){
      const touched=await getPostgresPool().query("UPDATE sessions SET last_activity_at=NOW() WHERE token_hash=$1 AND kind='session' AND expires_at>clock_timestamp() AND last_activity_at>clock_timestamp()-interval '1 hour'",[tokenHash]);
      if(touched.rowCount!==1)return null;
    }
    return mapUser(row);
  }

  async updateSessionActivity(tokenHash: string, lastActivityAt: string, expiresAt?: number): Promise<boolean> {
    const result = await getPostgresPool().query(
      expiresAt === undefined
        ? 'UPDATE sessions SET last_activity_at = $2 WHERE token_hash = $1'
        : 'UPDATE sessions SET last_activity_at = $2, expires_at = $3 WHERE token_hash = $1',
      expiresAt === undefined
        ? [tokenHash, lastActivityAt]
        : [tokenHash, lastActivityAt, new Date(expiresAt)]
    );
    return result.rowCount === 1;
  }

  async updateMfaFailedAttempts(tokenHash: string, attempts = 1): Promise<number> {
    // MFA failure tracking is security-sensitive: the increment and validity
    // check must happen in one SQL statement so concurrent attempts cannot
    // overwrite each other's counters or increment an expired/non-MFA session.
    const result = await getPostgresPool().query<{ mfa_failed_attempts: number }>(
      `UPDATE sessions
       SET mfa_failed_attempts = mfa_failed_attempts + GREATEST(1, $2)
       WHERE token_hash = $1
         AND kind = 'mfa'
         AND expires_at > NOW()
       RETURNING mfa_failed_attempts`,
      [tokenHash, Math.max(1, Math.floor(attempts))]
    );
    return result.rows[0] ? Number(result.rows[0].mfa_failed_attempts) : 0;
  }

  async pruneUserSessions(userId: string, maxSessions = 5): Promise<void> {
    await getPostgresPool().query(
      `DELETE FROM sessions
       WHERE user_id = $1
         AND token_hash NOT IN (
           SELECT token_hash FROM sessions
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT $2
         )`,
      [userId, maxSessions]
    );
  }

  async deleteSession(tokenHash: string): Promise<boolean> {
    const result = await getPostgresPool().query(
      'DELETE FROM sessions WHERE token_hash = $1', [tokenHash]
    );
    return result.rowCount === 1;
  }

  async revokeUserSessions(userId: string, exceptTokenHash?: string): Promise<number> {
    const result = await getPostgresPool().query(
      exceptTokenHash
        ? 'DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2'
        : 'DELETE FROM sessions WHERE user_id = $1',
      exceptTokenHash ? [userId, exceptTokenHash] : [userId]
    );
    return result.rowCount ?? 0;
  }

  async updateUserPassword(userId: string, passwordHash: string, salt: string, passwordAlgorithm: string, options?: { exceptTokenHash?: string; audit?: AuditEntry; expected?:CredentialSnapshot;requireActiveSessionHash?:string }): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const current=(await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE',[userId])).rows[0];
      if(!current||current.status!=='active'||!options?.expected||!sameCredential(mapUser(current),options.expected))return false;
      if(options.requireActiveSessionHash){
       const active=await client.query("SELECT 1 FROM sessions WHERE token_hash=$1 AND user_id=$2 AND kind='session' AND expires_at>clock_timestamp() AND last_activity_at>clock_timestamp()-interval '1 hour' FOR UPDATE",[options.requireActiveSessionHash,userId]);
       if(active.rowCount!==1)return false;
      }
      const result = await client.query(
        'UPDATE users SET password_hash = $2, salt = $3, password_algorithm = $4 WHERE id = $1',
        [userId, passwordHash, salt, passwordAlgorithm]
      );
      if (result.rowCount !== 1) return false;
      if (options?.exceptTokenHash !== undefined) {
        await client.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, options.exceptTokenHash]);
      }
      if (options?.audit) await postgresAuditLogRepository.appendWithinTransaction(client, options.audit);
      return true;
    });
  }

  async touchUserLastLogin(userId: string, lastLogin: string): Promise<boolean> {
    const result = await getPostgresPool().query(
      'UPDATE users SET last_login = $2 WHERE id = $1', [userId, lastLogin]
    );
    return result.rowCount === 1;
  }

  async updateUserMfa(userId: string, values: {
    mfaEnabled: boolean; mfaSecret: string | null; mfaPendingSecret?: string | null;
    mfaPendingSecretCreatedAt?: string | null; mfaRecoveryCodeHashes: string[];
  }, options?: { revokeAllSessions?: boolean; exceptTokenHash?: string; audit?: AuditEntry; verifyCurrent?: (user: StoredUser)=>boolean; requireActiveSessionHash?: string }): Promise<boolean> {
    return withPostgresTransaction(async client => {
      if(options?.verifyCurrent){
        const current=await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE',[userId]);
        if(!current.rows[0])return false;
        const user=mapUser(current.rows[0]);
        if(user.status!=='active'||!options.verifyCurrent(user)||!options.requireActiveSessionHash)return false;
        const active=await client.query(`SELECT token_hash FROM sessions WHERE token_hash=$1 AND user_id=$2 AND kind='session'
          AND expires_at>clock_timestamp() AND last_activity_at>clock_timestamp()-interval '1 hour' FOR UPDATE`,[options.requireActiveSessionHash,userId]);
        if(active.rowCount!==1)return false;
      }
      const result = await client.query(
        `UPDATE users SET
          mfa_enabled = $2, mfa_secret = $3, mfa_pending_secret = $4,
          mfa_pending_secret_created_at = $5, mfa_recovery_code_hashes = $6
         WHERE id = $1`,
        [userId, values.mfaEnabled, encryptOptionalSecret(values.mfaSecret), encryptOptionalSecret(values.mfaPendingSecret),
         values.mfaPendingSecretCreatedAt ?? null, JSON.stringify(values.mfaRecoveryCodeHashes)]
      );
      if (result.rowCount !== 1) return false;
      if (options?.revokeAllSessions) {
        await client.query(
          options.exceptTokenHash
            ? 'DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2'
            : 'DELETE FROM sessions WHERE user_id = $1',
          options.exceptTokenHash ? [userId, options.exceptTokenHash] : [userId]
        );
      }
      if (options?.audit) await postgresAuditLogRepository.appendWithinTransaction(client, options.audit);
      return true;
    });
  }

  async migrateLegacyMfaSecrets(): Promise<number> {
    const result = await getPostgresPool().query<{
      id: string;
      mfa_secret: string | null;
      mfa_pending_secret: string | null;
    }>('SELECT id, mfa_secret, mfa_pending_secret FROM users WHERE mfa_secret IS NOT NULL OR mfa_pending_secret IS NOT NULL');

    let migrated = 0;
    for (const row of result.rows) {
      const secretNeedsMigration = row.mfa_secret !== null && !isEncryptedSecret(row.mfa_secret);
      const pendingNeedsMigration = row.mfa_pending_secret !== null && !isEncryptedSecret(row.mfa_pending_secret);
      if (!secretNeedsMigration && !pendingNeedsMigration) continue;

      await getPostgresPool().query(
        'UPDATE users SET mfa_secret = CASE WHEN $2 AND mfa_secret IS NOT DISTINCT FROM $6 THEN $3 ELSE mfa_secret END, mfa_pending_secret = CASE WHEN $4 AND mfa_pending_secret IS NOT DISTINCT FROM $7 THEN $5 ELSE mfa_pending_secret END WHERE id = $1',
        [
          row.id,
          secretNeedsMigration,
          secretNeedsMigration ? encryptOptionalSecret(row.mfa_secret) : null,
          pendingNeedsMigration,
          pendingNeedsMigration ? encryptOptionalSecret(row.mfa_pending_secret) : null,
          row.mfa_secret,row.mfa_pending_secret
        ]
      );
      migrated += 1;
    }

    return migrated;
  }

  async listUsers(): Promise<StoredUser[]> {
    const result = await getPostgresPool().query<UserRow>('SELECT * FROM users ORDER BY created_at ASC');
    return result.rows.map(mapUser);
  }

  async deleteUser(userId: string, audit?: AuditEntry): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const result = await client.query(
        'DELETE FROM users WHERE id = $1 AND stakeholder_type <> $2 AND username <> $3 RETURNING id',
        [userId, 'Master', 'admin']
      );
      if (result.rowCount !== 1) return false;
      await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return true;
    });
  }

  async updateUserPolicy(userId: string, name: string, role: string, stakeholderType: string, permissions: StoredUser['permissions'], division: string, status: StoredUser['status'], audit?: AuditEntry, profile?: Pick<StoredUser,'accessLevel'|'businessRole'>, expected?: Pick<StoredUser,'name'|'role'|'status'|'accessLevel'|'businessRole'> & Partial<Pick<StoredUser,'permissions'>>): Promise<StoredUser | null> {
    return withPostgresTransaction(async client => {
      if(expected){const locked=(await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE',[userId])).rows[0];if(!locked||locked.name!==expected.name||locked.role!==expected.role||locked.status!==expected.status||(locked.access_level||undefined)!==expected.accessLevel||(locked.business_role||undefined)!==expected.businessRole||(expected.permissions!==undefined&&(locked.permissions?.canAccessAssignedSales===true)!==(expected.permissions?.canAccessAssignedSales===true)))return null;}
      const result = await client.query<UserRow>(
        `UPDATE users SET name=$2, role=$3, stakeholder_type=$4, permissions=$5, division=$6, status=$7, access_level=$8, business_role=$9 WHERE id=$1 AND stakeholder_type <> 'Master' RETURNING *`,
        [userId, name, role, stakeholderType, JSON.stringify(permissions), division, status, profile?.accessLevel || null, profile?.businessRole || null]
      );
      if (!result.rows[0]) return null;
      // Revoke all existing sessions on any policy edit, not just suspension.
      await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapUser(result.rows[0]);
    });
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await getPostgresPool().query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }

  async createUser(user: StoredUser, audit?: AuditEntry): Promise<void> {
    return withPostgresTransaction(async client => {
      await client.query(
        `INSERT INTO users
         (id,name,username,email,password_hash,salt,password_algorithm,role,stakeholder_type,permissions,
          mfa_enabled,mfa_secret,mfa_pending_secret,mfa_pending_secret_created_at,mfa_recovery_code_hashes,
          division,status,last_login,created_at,access_level,business_role)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [user.id,user.name,user.username,user.email,user.passwordHash,user.salt,user.passwordAlgorithm || 'pbkdf2-sha512',
         user.role,user.stakeholderType,JSON.stringify(user.permissions),user.mfaEnabled,encryptOptionalSecret(user.mfaSecret),
         encryptOptionalSecret(user.mfaPendingSecret),user.mfaPendingSecretCreatedAt || null,JSON.stringify(user.mfaRecoveryCodeHashes || []),
         user.division,user.status,user.lastLogin || null,user.createdAt,user.accessLevel || null,user.businessRole || null]
      );
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
    });
  }
}

export const postgresAuthRepository = new PostgresAuthRepository();
