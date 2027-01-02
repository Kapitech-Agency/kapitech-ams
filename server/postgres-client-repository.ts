import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import {lockCanonicalClientIdentity,normalizeIdentity} from './inquiry-controls.ts';
import { createClientSlug, type AgencyClient } from '../src/lib/clientStore.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';
import { appendSystemClientInteractionWithinTransaction } from './postgres-client-interaction-repository.ts';

type ClientRow = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
  status: string;
  notes: string | null;
  metadata: Record<string, unknown>;
  created_at: Date | string;
  updated_at: Date | string;
};

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function normalizeStatus(status: string): AgencyClient['status'] {
  if (status === 'completed' || status === 'lead' || status === 'inactive') return status;
  if (status === 'on_hold') return 'inactive';
  return status === 'prospect' ? 'lead' : 'active';
}

function mapClient(row: ClientRow): AgencyClient {
  const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  return {
    ...(metadata as Partial<AgencyClient>),
    id: row.id,
    slug: typeof metadata.slug === 'string' && metadata.slug.trim()
      ? metadata.slug.trim()
      : createClientSlug(row.company ?? '', row.id),
    name: row.name,
    company: row.company ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    industry: row.industry ?? '',
    location: typeof metadata.location === 'string' ? metadata.location : '',
    totalSpend: typeof metadata.totalSpend === 'number' ? metadata.totalSpend : 0,
    projectsCount: typeof metadata.projectsCount === 'number' ? metadata.projectsCount : 0,
    contactPersonRole: typeof metadata.contactPersonRole === 'string' ? metadata.contactPersonRole : '',
    status: normalizeStatus(row.status),
    notes: row.notes ?? undefined,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function toMetadata(client: AgencyClient): Record<string, unknown> {
  const { id, name, company, email, phone, industry, status, notes, createdAt, updatedAt, ...metadata } = client;
  return metadata;
}

export class PostgresClientRepository {
  async list(): Promise<AgencyClient[]> {
    const result = await getPostgresPool().query<ClientRow>('SELECT * FROM clients ORDER BY created_at DESC');
    return result.rows.map(mapClient);
  }

  async findById(id: string, transaction?:PoolClient): Promise<AgencyClient | null> {
    const result = await (transaction||getPostgresPool()).query<ClientRow>('SELECT * FROM clients WHERE id = $1 LIMIT 1', [id]);
    return result.rows[0] ? mapClient(result.rows[0]) : null;
  }

  async create(client: AgencyClient, audit?: AuditEntry, transaction?:PoolClient): Promise<AgencyClient> {
    const operation=async(db:PoolClient)=>{
    // The shared conversion lock serializes manual creation and inquiry conversions for each identity.
    if(client.email){if(await lockCanonicalClientIdentity(db,client.email,client.company))throw Error('CLIENT_IDENTITY_CONFLICT');}
    else if(client.company){const company=normalizeIdentity(client.company);await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5612047))',['client-identity:company:'+company]);
     if((await db.query("SELECT id FROM clients WHERE lower(regexp_replace(trim(COALESCE(company,'')),'[[:space:]]+',' ','g'))=$1 LIMIT 1 FOR UPDATE",[company])).rowCount)throw Error('CLIENT_IDENTITY_CONFLICT');}
    const result = await db.query<ClientRow>(
      `INSERT INTO clients
       (id,name,company,email,phone,industry,status,notes,metadata,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [client.id, client.name, client.company || null, client.email || null, client.phone || null,
       client.industry || null, normalizeStatus(String(client.status)), client.notes || null, JSON.stringify(toMetadata(client)),
       client.createdAt, client.updatedAt]
    );
    if (audit) await postgresAuditLogRepository.appendWithinTransaction(db, audit);
    return mapClient(result.rows[0]);
    };
    return transaction?operation(transaction):withPostgresTransaction(operation);
  }

  async update(id: string, patch: Partial<AgencyClient>, audit?: AuditEntry, actor?: { userId?: string; name?: string }): Promise<AgencyClient | null> {
    const client = await getPostgresPool().connect();
    try {
      await client.query('BEGIN');
      // Acquire canonical identity locks before locking the row, as create/conversion do.
      const observed = await client.query<ClientRow>('SELECT * FROM clients WHERE id = $1', [id]);
      if (!observed.rows[0]) { await client.query('ROLLBACK'); return null; }
      const previous = observed.rows[0];
      const email = normalizeIdentity(patch.email === undefined ? previous.email : patch.email);
      const company = normalizeIdentity(patch.company === undefined ? previous.company : patch.company);
      const identityChanged = email !== normalizeIdentity(previous.email) || company !== normalizeIdentity(previous.company);
      if (identityChanged) {
        for (const key of [...(email ? ['email:'+email] : []), ...(company ? ['company:'+company] : [])].sort()) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5612047))',['client-identity:'+key]);
        const conflict = await client.query("SELECT id FROM clients WHERE id<>$1 AND (($2<>'' AND lower(trim(COALESCE(email,'')))=$2) OR ($3<>'' AND lower(regexp_replace(trim(COALESCE(company,'')),'[[:space:]]+',' ','g'))=$3)) LIMIT 1", [id,email,company]);
        if (conflict.rowCount) throw Error('CLIENT_IDENTITY_CONFLICT');
      }
      const current = await client.query<ClientRow>('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [id]);
      if (current.rows[0] && (patch.email !== undefined || patch.company !== undefined) && (normalizeIdentity(current.rows[0].email) !== normalizeIdentity(previous.email) || normalizeIdentity(current.rows[0].company) !== normalizeIdentity(previous.company))) throw Error('CLIENT_IDENTITY_CONFLICT');
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const row = current.rows[0];
      const currentClient = mapClient(row);
      const { totalSpend: _ignoredTotalSpend, projectsCount: _ignoredProjectsCount, ...editablePatch } = patch as any;
      const next = { ...currentClient, ...editablePatch, id, updatedAt: new Date().toISOString(),
        totalSpend: currentClient.totalSpend,
        projectsCount: currentClient.projectsCount
      };
      const result = await client.query<ClientRow>(
        `UPDATE clients SET name=$2,company=$3,email=$4,phone=$5,industry=$6,status=$7,notes=$8,metadata=$9,updated_at=$10
         WHERE id=$1 RETURNING *`,
        [id, next.name, next.company || null, next.email || null, next.phone || null, next.industry || null,
         normalizeStatus(String(next.status)), next.notes || null, JSON.stringify(toMetadata(next)), next.updatedAt]
      );
      const normalizedPreviousStatus = normalizeStatus(String(currentClient.status));
      const normalizedNextStatus = normalizeStatus(String(next.status));
      if (normalizedPreviousStatus !== normalizedNextStatus) {
        const occurredAt = String(next.updatedAt || new Date().toISOString());
        const onboardingCompleted = normalizedPreviousStatus === 'lead' && normalizedNextStatus === 'active';
        await appendSystemClientInteractionWithinTransaction(client, {
          id: 'interaction_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex'),
          clientId: id,
          type: 'note',
          sourceType: 'system',
          systemAction: 'client_status_changed',
          sourceReferenceId: 'client-status:' + id + ':' + occurredAt,
          subject: onboardingCompleted ? 'Client onboarding moved to Active' : 'Client status changed to ' + normalizedNextStatus.replace(/_/g, ' '),
          summary: 'Client status changed from ' + normalizedPreviousStatus.replace(/_/g, ' ') + ' to ' + normalizedNextStatus.replace(/_/g, ' ') + '.',
          contactName: String(next.name || next.company || ''),
          outcome: onboardingCompleted ? 'Onboarding is complete; account status is Active.' : '',
          nextStep: '',
          occurredAt,
          createdByUserId: actor?.userId || audit?.actorUserId || '',
          createdByName: actor?.name || audit?.actor || 'AMS system',
          createdAt: occurredAt
        });
      }
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      await client.query('COMMIT');
      return result.rows[0] ? mapClient(result.rows[0]) : null;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async delete(id: string, audit?: AuditEntry): Promise<boolean> {
    const client = await getPostgresPool().connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query('SELECT id FROM clients WHERE id=$1 FOR UPDATE',[id]);
      if (!locked.rows[0]) { await client.query('ROLLBACK'); return false; }
      const references = await client.query(
        `SELECT
          (SELECT COUNT(*)::int FROM projects WHERE client_id=$1) AS projects,
          (SELECT COUNT(*)::int FROM crm_deals WHERE client_id=$1) AS deals,
          (SELECT COUNT(*)::int FROM proposals WHERE client_id=$1) AS proposals,
          (SELECT COUNT(*)::int FROM invoices WHERE client_id=$1) AS invoices,
          (SELECT COUNT(*)::int FROM client_interactions WHERE client_id=$1) AS interactions`,
        [id]
      );
      if (Object.values(references.rows[0] || {}).some(v=>Number(v)>0)) {
        await client.query('ROLLBACK');
        throw new Error('CLIENT_HAS_BUSINESS_RECORDS');
      }
      const result=await client.query('DELETE FROM clients WHERE id=$1',[id]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      await client.query('COMMIT');
      return result.rowCount===1;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch {}
      throw error;
    } finally {
      client.release();
    }
  }
}

export const postgresClientRepository = new PostgresClientRepository();
