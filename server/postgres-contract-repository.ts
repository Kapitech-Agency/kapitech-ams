import crypto from 'node:crypto';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';
import { appendSystemClientInteractionWithinTransaction } from './postgres-client-interaction-repository.ts';

type Row = Record<string, any>;

const iso = (value: any): string =>
  value == null ? new Date().toISOString() : value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const date = (value: any): string =>
  value == null ? '' : value instanceof Date ? [value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-') : String(value).slice(0, 10);

const mapContract = (row: Row): any => ({
  ...(row.data && typeof row.data === 'object' ? row.data : {}),
  id: String(row.id),
  contractNumber: String(row.contract_number),
  clientId: row.client_id ? String(row.client_id) : '',
  projectId: row.project_id ? String(row.project_id) : '',
  status: String(row.status),
  contractType: String(row.contract_type),
  currency: row.currency === 'USD' ? 'USD' : 'IDR',
  contractValue: Number(row.contract_value || 0),
  startDate: date(row.start_date),
  endDate: date(row.end_date),
  renewalDate: date(row.renewal_date),
  documentUrl: String(row.document_url || ''),
  createdAt: iso(row.created_at),
  updatedAt: iso(row.updated_at),
  workflowVersion:Number(row.workflow_version||0),sourceProposalId:row.source_proposal_id||'',workflowCreatedBy:row.workflow_created_by||'',renewalOfId:row.renewal_of_id||''
});

async function recordContractSystemActivity(
  db: import('pg').PoolClient,
  contract: any,
  systemAction: string,
  sourceReferenceId: string,
  subject: string,
  summary: string,
  actor?: AuditEntry
): Promise<void> {
  const linkedClientId = String(contract.clientId || '').trim();
  let clientId = linkedClientId;
  if (clientId) {
    const linked = await db.query('SELECT id FROM clients WHERE id=$1 LIMIT 1', [clientId]);
    if (!linked.rows[0]) clientId = '';
  }
  if (!clientId) {
    const clientName = String(contract.clientName || '').trim();
    if (!clientName) return;
    const matches = await db.query(
      "SELECT id FROM clients WHERE NULLIF(BTRIM(company),'') IS NOT NULL AND LOWER(BTRIM(company))=LOWER(BTRIM($1)) ORDER BY created_at ASC LIMIT 2",
      [clientName]
    );
    if (matches.rows.length !== 1) return;
    clientId = String(matches.rows[0].id);
  }

  const occurredAt = String(contract.updatedAt || contract.createdAt || new Date().toISOString());
  await appendSystemClientInteractionWithinTransaction(db, {
    id: 'interaction_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex'),
    clientId,
    type: 'note',
    sourceType: 'system',
    systemAction,
    sourceReferenceId,
    subject: subject.slice(0, 160),
    summary: summary.slice(0, 4000),
    contactName: String(contract.clientName || ''),
    outcome: '',
    nextStep: '',
    occurredAt,
    createdByUserId: actor?.actorUserId || '',
    createdByName: actor?.actor || 'AMS system',
    createdAt: occurredAt
  });
}

export class PostgresContractRepository {
  async list(): Promise<any[]> {
    const pool = getPostgresPool();
    const result = await pool.query('SELECT * FROM client_contracts ORDER BY updated_at DESC, created_at DESC');
    return result.rows.map(mapContract);
  }

  async findById(id: string): Promise<any | null> {
    const pool = getPostgresPool();
    const result = await pool.query('SELECT * FROM client_contracts WHERE id = $1 LIMIT 1', [id]);
    return result.rows[0] ? mapContract(result.rows[0]) : null;
  }

  async create(contract: any, audit?: AuditEntry): Promise<any> {
    return withPostgresTransaction(async client => {
      if(contract.status!=='draft')throw Error('CONTRACT_DRAFT_CREATION_REQUIRED');
      if(!contract.clientId||!audit?.actorUserId)throw Error('CONTRACT_CLIENT_REQUIRED');
      const linked=(await client.query('SELECT id FROM clients WHERE id=$1 FOR SHARE',[contract.clientId])).rows[0];if(!linked)throw Error('CONTRACT_CLIENT_REQUIRED');
      if(contract.projectId){const project=(await client.query('SELECT client_id FROM projects WHERE id=$1 FOR SHARE',[contract.projectId])).rows[0];if(!project||project.client_id!==contract.clientId)throw Error('CONTRACT_CLIENT_PROJECT_MISMATCH');}
      const result = await client.query(
        `INSERT INTO client_contracts
          (id, contract_number, client_id, project_id, status, contract_type, currency, contract_value,
           start_date, end_date, renewal_date, document_url, data, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15)
         RETURNING *`,
        [
          contract.id, contract.contractNumber, contract.clientId || null, contract.projectId || null,
          contract.status, contract.contractType, contract.currency, contract.contractValue,
          contract.startDate || null, contract.endDate || null, contract.renewalDate || null,
          contract.documentUrl || null, JSON.stringify(contract),
          contract.createdAt || new Date().toISOString(), contract.updatedAt || new Date().toISOString()
        ]
      );
      const workflow=await client.query('UPDATE client_contracts SET workflow_version=1,workflow_created_by=$2 WHERE id=$1 RETURNING *',[contract.id,audit?.actorUserId]);
      const created = mapContract(workflow.rows[0]);
      await recordContractSystemActivity(
        client,
        created,
        'client_contract_created',
        'contract-created:' + created.id,
        'Contract created: ' + String(created.contractNumber || created.id),
        'Contract ' + String(created.contractNumber || created.id) + ' was created for ' + String(created.clientName || 'this client') + ' with initial status ' + String(created.status).replace(/_/g, ' ') + '.',
        audit
      );
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return created;
    });
  }

  async update(id: string, patch: Record<string, unknown>, audit?: AuditEntry): Promise<any | null> {
    return withPostgresTransaction(async client => {
      const existing = await client.query('SELECT * FROM client_contracts WHERE id = $1 FOR UPDATE', [id]);
      if (!existing.rows[0]) return null;
      const current = mapContract(existing.rows[0]);
      if(patch.expectedVersion!==undefined&&Number(patch.expectedVersion)!==current.workflowVersion)throw Error('CONTRACT_VERSION_OR_STATUS_CONFLICT');
      const target=String(patch.status||current.status);
      const transitions:Record<string,string[]>={draft:['in_review'],in_review:['draft','sent'],sent:[],signed:['active'],active:['completed','expired','terminated']};
      if(target!==current.status){if(target==='signed')throw Error('CONTRACT_SIGNOFF_REQUIRED');if(!(transitions[current.status]||[]).includes(target))throw Error('CONTRACT_VERSION_OR_STATUS_CONFLICT');}
      else if(!['draft','in_review'].includes(current.status))throw Error('CONTRACT_TERMS_LOCKED');
      if(current.sourceProposalId){
        const protectedFields=['clientId','clientName','title','contractType','contractValue','currency','scope','deliverables','paymentTerms','projectId'];
        if(protectedFields.some(key=>patch[key]!==undefined&&JSON.stringify(patch[key])!==JSON.stringify(current[key])))throw Error('CONTRACT_QUOTATION_TERMS_LOCKED');
      }
      if(current.renewalOfId){
        const protectedFields=['clientId','clientName','projectId','contractType'];
        if(protectedFields.some(key=>patch[key]!==undefined&&JSON.stringify(patch[key])!==JSON.stringify(current[key])))throw Error('CONTRACT_RENEWAL_LINK_LOCKED');
        const prior=(await client.query("SELECT to_char(end_date,'YYYY-MM-DD') AS end_date FROM client_contracts WHERE id=$1 FOR SHARE",[current.renewalOfId])).rows[0];
        if(!prior?.end_date||String(patch.startDate??current.startDate)<=prior.end_date)throw Error('CONTRACT_RENEWAL_DATE_OVERLAP');
      }
      const {expectedVersion:_version,...editable}=patch;
      const next = { ...current, ...editable, id, updatedAt: new Date().toISOString() };
      if(!next.clientId||!(await client.query('SELECT id FROM clients WHERE id=$1 FOR SHARE',[next.clientId])).rowCount)throw Error('CONTRACT_CLIENT_REQUIRED');
      if(next.projectId&&!(await client.query('SELECT id FROM projects WHERE id=$1 AND client_id=$2 FOR SHARE',[next.projectId,next.clientId])).rowCount)throw Error('CONTRACT_PROJECT_CLIENT_MISMATCH');
      const result = await client.query(
        `UPDATE client_contracts SET
          client_id=$2, project_id=$3, status=$4, contract_type=$5, currency=$6, contract_value=$7,
          start_date=$8, end_date=$9, renewal_date=$10, document_url=$11, data=$12::jsonb, updated_at=$13, workflow_version=workflow_version+1
         WHERE id=$1 RETURNING *`,
        [
          id, next.clientId || null, next.projectId || null, next.status, next.contractType,
          next.currency, next.contractValue, next.startDate || null, next.endDate || null,
          next.renewalDate || null, next.documentUrl || null, JSON.stringify(next), next.updatedAt
        ]
      );
      const updated = mapContract(result.rows[0]);
      if (String(current.status) !== String(updated.status)) {
        await recordContractSystemActivity(
          client,
          updated,
          'client_contract_status_changed',
          'contract-status:' + id + ':' + updated.updatedAt,
          'Contract status changed: ' + String(updated.contractNumber || id),
          'Contract ' + String(updated.contractNumber || id) + ' moved from ' + String(current.status).replace(/_/g, ' ') + ' to ' + String(updated.status).replace(/_/g, ' ') + '.' + (String((patch as any).statusNote || '').trim() ? ' Note: ' + String((patch as any).statusNote).trim() : ''),
          audit
        );
      }
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return updated;
    });
  }

  async delete(id: string, audit?: AuditEntry): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const row=(await client.query('SELECT status,source_proposal_id,renewal_of_id FROM client_contracts WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)return false;if(row.status!=='draft'||row.source_proposal_id||row.renewal_of_id)throw Error('CONTRACT_HISTORY_LOCKED');
      const result = await client.query('DELETE FROM client_contracts WHERE id = $1', [id]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return (result.rowCount || 0) > 0;
    });
  }
}

export const postgresContractRepository = new PostgresContractRepository();
