import {assignedSalesOwnerSQL} from './scoped-sales-access.ts';
import {validateLeadPatch,lockCanonicalClientIdentity,sourceHistory} from './inquiry-controls.ts';
import {enqueueInternalNotification} from './postgres-notification-outbox.ts';
import {isClientInquiry,leadMatchesScope,type LeadScope} from './applicant-access.ts';
import {applicantDecisionPatch} from '../src/lib/applicantWorkflow.ts';
import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

type Row = Record<string, any>;
const iso = (v: Date | string): string => v instanceof Date ? v.toISOString() : new Date(v).toISOString();
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {};

function mapLead(row: Row): any {
  const metadata = obj(row.metadata);
  return {
    ...(metadata as Record<string, unknown>),
    id: row.id,
    fullName: row.full_name,
    email: row.email ?? '',
    company: row.company ?? '',
    phone: row.phone ?? '',
    message: row.message ?? '',
    status: row.status,
    salesOwnerUserId:row.sales_owner_user_id??null,
    source: row.source ?? '',
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function toMetadata(lead: any): Record<string, unknown> {
  const { id, fullName, email, company, phone, message, status, source, salesOwnerUserId, createdAt, updatedAt, ...metadata } = lead;
  return metadata;
}

export class PostgresLeadRepository {
  async list(scope:LeadScope='business'): Promise<any[]> {
    const result = await getPostgresPool().query("SELECT * FROM leads WHERE (lower(trim(COALESCE(metadata->>'type','')))='career')=$1 ORDER BY created_at DESC",[scope==='applicant']);
    return result.rows.map(mapLead);
  }

  async scopedSalesLeads(userId:string):Promise<any[]> {
    const {rows}=await getPostgresPool().query("SELECT * FROM leads WHERE sales_owner_user_id=$1 AND lower(trim(COALESCE(metadata->>'type','')))='inquiry' ORDER BY created_at DESC",[userId]);
    return rows.map(mapLead);
  }

  async createSalesProspect(input:{id:string;fullName:string;email:string;company:string;phone:string;message:string;ownerId:string|null},actorId:string,audit:AuditEntry,scoped:boolean,transaction?:PoolClient){
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify([input.fullName,input.email,input.company,input.phone,input.message,input.ownerId])).digest('hex');
    const operation=async(db:PoolClient)=>{
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['sales-prospect:'+input.id]);
      const prior=(await db.query("SELECT * FROM leads WHERE id=$1 FOR UPDATE",[input.id])).rows[0];
      if(prior){
       if(prior.metadata?.manualSalesRequestFingerprint!==fingerprint||prior.metadata?.manualSalesCreatorId!==actorId||scoped&&prior.sales_owner_user_id!==actorId)throw Error('SALES_PROSPECT_CONFLICT');
       return {lead:mapLead(prior),replayed:true};
      }
      if(scoped&&input.ownerId!==actorId)throw Error('SALES_OWNER_INVALID');
      if(input.ownerId&&!(await db.query(`SELECT 1 FROM users WHERE id=$1 AND status='active' AND ${assignedSalesOwnerSQL} FOR SHARE`,[input.ownerId])).rows[0])throw Error('SALES_OWNER_INVALID');
      // Serialize duplicate checks for identical contact + inquiry content while
      // allowing genuinely distinct projects sharing one email address.
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['sales-contact:'+input.email]);
      const duplicate=await db.query("SELECT 1 FROM leads WHERE lower(trim(email))=$1 AND lower(trim(message))=lower(trim($2)) AND lower(trim(COALESCE(metadata->>'type','')))='inquiry' LIMIT 1",[input.email,input.message]);
      if(duplicate.rowCount)throw Error('SALES_PROSPECT_DUPLICATE');
      const {rows}=await db.query("INSERT INTO leads(id,full_name,email,company,phone,message,status,source,metadata,sales_owner_user_id,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,'new','Manual prospect',$7::jsonb,$8,NOW(),NOW()) RETURNING *",[input.id,input.fullName,input.email,input.company,input.phone,input.message,JSON.stringify({type:'inquiry',priority:'normal',manualSalesCreatorId:actorId,manualSalesRequestFingerprint:fingerprint}),input.ownerId]);
      await postgresAuditLogRepository.appendWithinTransaction(db,audit);return {lead:mapLead(rows[0]),replayed:false};
    };
    return transaction?operation(transaction):withPostgresTransaction(operation);
  }

  async assignSalesOwner(id:string,ownerId:string,audit:AuditEntry):Promise<any|null>{
    return withPostgresTransaction(async db=>{
      const owner=(await db.query(`SELECT id FROM users WHERE id=$1 AND status='active' AND ${assignedSalesOwnerSQL} FOR SHARE`,[ownerId])).rows[0];
      if(!owner)throw Error('SALES_OWNER_INVALID');
      const {rows}=await db.query(`UPDATE leads SET sales_owner_user_id=$2,updated_at=NOW() WHERE id=$1 AND lower(trim(COALESCE(metadata->>'type','')))='inquiry' RETURNING *`,[id,ownerId]);
      if(!rows[0])return null;
      await postgresAuditLogRepository.appendWithinTransaction(db,audit);return mapLead(rows[0]);
    });
  }

  async scopedSalesUpdate(id:string,userId:string,patch:Record<string,unknown>,audit:AuditEntry):Promise<any|null>{
    return withPostgresTransaction(async db=>{
      const row=(await db.query("SELECT * FROM leads WHERE id=$1 AND sales_owner_user_id=$2 AND lower(trim(COALESCE(metadata->>'type','')))='inquiry' FOR UPDATE",[id,userId])).rows[0];
      if(!row)return null;
      const existing=mapLead(row);validateLeadPatch(existing,patch,'business');
      const next={...existing,...patch};
      const {rows}=await db.query("UPDATE leads SET status=$2,metadata=$3::jsonb,updated_at=NOW() WHERE id=$1 RETURNING *",[id,next.status,JSON.stringify(toMetadata(next))]);
      await postgresAuditLogRepository.appendWithinTransaction(db,audit);return mapLead(rows[0]);
    });
  }

  async findById(id: string, transaction?:PoolClient): Promise<any | null> {
    const result = await (transaction||getPostgresPool()).query('SELECT * FROM leads WHERE id = $1 LIMIT 1', [id]);
    return result.rows[0] ? mapLead(result.rows[0]) : null;
  }

  async create(lead: any, audit?: AuditEntry): Promise<any> {
    return withPostgresTransaction(async client => {
    if(audit?.action==='LEAD_SUBMISSION'){
      if(lead.type==='career'&&lead.positionId){
        const positions=(await client.query("SELECT value FROM cms_settings WHERE key='careerPositions' FOR SHARE")).rows[0]?.value;
        if(!Array.isArray(positions)||!positions.some(p=>p.id===lead.positionId&&p.isPublished===true))throw Error('PUBLIC_CAREER_POSITION_UNAVAILABLE');
      }
      for(const [url,kind] of [[lead.resumeUrl,'resume'],[lead.briefUrl,'project_brief']]){
        if(!url)continue;
        const match=String(url).match(/^\/api\/documents\/([^/]+)\/content$/);
        if(!match||!/^web_[A-Za-z0-9_-]{20,128}$/.test(String(lead.id))||kind==='resume'&&!['career','vendor'].includes(String(lead.type))||kind==='project_brief'&&lead.type!=='inquiry')throw Error('PUBLIC_ATTACHMENT_BINDING_INVALID');
        let docId='';try{docId=decodeURIComponent(match[1]);}catch{throw Error('PUBLIC_ATTACHMENT_BINDING_INVALID');}
        const doc=(await client.query("SELECT * FROM documents WHERE id=$1 FOR UPDATE",[docId])).rows[0];
        if(!doc||doc.status!=='ready'||doc.source_type!=='private_file'||doc.related_entity!=='Public Lead Upload'||doc.related_id||doc.metadata?.publicUpload!==true||doc.metadata?.publicSubmissionId!==lead.id||doc.metadata?.publicUploadType!==kind)throw Error('PUBLIC_ATTACHMENT_BINDING_INVALID');
        const proof=(await client.query("SELECT 1 FROM document_file_objects WHERE document_id=$1 AND storage_key=$2 AND storage_version=$3 AND content_sha256=$4 AND storage_sha256=$5 AND state='ready' FOR SHARE",[doc.id,doc.storage_key,doc.storage_version,doc.content_sha256,doc.storage_sha256])).rows[0];
        if(!proof)throw Error('PUBLIC_ATTACHMENT_BINDING_INVALID');
        await client.query("UPDATE documents SET related_entity='Lead',related_id=$2,updated_at=NOW() WHERE id=$1",[doc.id,lead.id]);
      }
    }
    const result = await client.query(
      `INSERT INTO leads
       (id,full_name,email,company,phone,message,status,source,metadata,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [lead.id, lead.fullName, lead.email || null, lead.company || null, lead.phone || null, lead.message || null,
       lead.status, lead.source || null, JSON.stringify(toMetadata(lead)), lead.createdAt, lead.updatedAt]
    );
    if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
    if(audit?.action==='LEAD_SUBMISSION'){
      const career=String(lead.type||'').toLowerCase()==='career';
      await enqueueInternalNotification(client,`lead.submitted:${lead.id}`,{
        title:career?'New job application':'New inbound lead',
        message:career?'Review the new application in Careers.':'Review the new submission in Inbox.',
        type:career?'recruitment':'lead',severity:'info',linkUrl:career?'/admin/cms/careers?tab=applicants':'/admin/inbox'
      });
    }
    return mapLead(result.rows[0]);
    });
  }

  async update(id: string, patch: Record<string, unknown>, audit?: AuditEntry,scope:LeadScope='business'): Promise<any | null> {
    return withPostgresTransaction(async client => {
      const current = await client.query('SELECT * FROM leads WHERE id = $1 FOR UPDATE', [id]);
      if (!current.rows[0]) return null;
      const existing = mapLead(current.rows[0]);
      if(!leadMatchesScope(existing,scope))return null;
      validateLeadPatch(existing,patch,scope);
      const updatedAt = new Date().toISOString();
      const changes = scope === 'applicant' ? applicantDecisionPatch(existing,patch,audit?.actorUserId,updatedAt) : patch;
      const next = { ...existing, ...changes, id, updatedAt };
      const result = await client.query(
        `UPDATE leads SET full_name=$2,email=$3,company=$4,phone=$5,message=$6,status=$7,source=$8,metadata=$9,updated_at=$10
         WHERE id=$1 RETURNING *`,
        [id, next.fullName, next.email || null, next.company || null, next.phone || null, next.message || null,
         next.status, next.source || null, JSON.stringify(toMetadata(next)), next.updatedAt]
      );
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return result.rows[0] ? mapLead(result.rows[0]) : null;
    });
  }


  async convertToClient(id: string, audit?: AuditEntry): Promise<{ lead: any; client: any; replayed: boolean; created: boolean } | null> {
    return withPostgresTransaction(async client => {
      const leadResult = await client.query('SELECT * FROM leads WHERE id = $1 FOR UPDATE', [id]);
      if (!leadResult.rows[0]) return null;
      const row = leadResult.rows[0];
      const lead = mapLead(row);
      if(!isClientInquiry(lead))throw Error('LEAD_INQUIRY_REQUIRED');
      const currentMetadata = obj(row.metadata);
      const linkedClientId = typeof currentMetadata.convertedClientId === 'string' ? currentMetadata.convertedClientId : '';

      const toClient = (clientRow: Row): any => {
        const metadata = obj(clientRow.metadata);
        const company = String(clientRow.company || '');
        const fallbackSlug = (company || String(clientRow.id || 'client'))
          .normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
          .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        return {
          ...metadata,
          id: String(clientRow.id),
          slug: typeof metadata.slug === 'string' && metadata.slug.trim() ? metadata.slug : fallbackSlug,
          name: String(clientRow.name || ''),
          company,
          email: String(clientRow.email || ''),
          phone: String(clientRow.phone || ''),
          industry: String(clientRow.industry || ''),
          status: String(clientRow.status || 'active'),
          notes: clientRow.notes == null ? '' : String(clientRow.notes),
          createdAt: iso(clientRow.created_at),
          updatedAt: iso(clientRow.updated_at)
        };
      };

      if (linkedClientId) {
        const linked = await client.query('SELECT * FROM clients WHERE id = $1 LIMIT 1', [linkedClientId]);
        if (!linked.rows[0]) throw new Error('LEAD_CONVERSION_LINK_BROKEN');
        return { lead, client: toClient(linked.rows[0]), replayed: true, created: false };
      }

      const normalizedEmail=String(lead.email||'').trim().toLowerCase();
      let clientRow:Row|undefined=await lockCanonicalClientIdentity(client,normalizedEmail,lead.company)||undefined;

      const now = new Date().toISOString();
      let created = false;
      if (!clientRow) {
        created = true;
        const clientId = 'cli_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
        const company = String(lead.company || lead.fullName || '').trim();
        const slug = (company || clientId).normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
          .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || clientId;
        const notes = 'Website inquiry reference: ' + String(lead.id) + (lead.source ? ' (' + String(lead.source) + ')' : '') + '.';
        const metadata = {
          slug,
          location: '',
          totalSpend: 0,
          projectsCount: 0,
          contactPersonRole: '',
          convertedFromLeadId: String(lead.id),
          leadSource: String(lead.source || ''),
          inquirySourceHistory:[{leadId:String(lead.id),source:String(lead.source||''),recordedAt:now}]
        };
        const inserted = await client.query(
          `INSERT INTO clients
            (id,name,company,email,phone,industry,status,notes,metadata,created_at,updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,'active',$7,$8::jsonb,$9,$9)
           RETURNING *`,
          [clientId, String(lead.fullName || 'Unknown contact'), company, normalizedEmail || null,
           String(lead.phone || ''), '', notes, JSON.stringify(metadata), now]
        );
        clientRow = inserted.rows[0];
      } else {
        const existingMeta = obj(clientRow.metadata);
        const metadata = sourceHistory(existingMeta,lead,now);
        const updated = await client.query(
          'UPDATE clients SET metadata = $2::jsonb, updated_at = $3 WHERE id = $1 RETURNING *',
          [clientRow.id, JSON.stringify(metadata), now]
        );
        clientRow = updated.rows[0];
      }

      const nextLeadMetadata = {
        ...currentMetadata,
        convertedClientId: String(clientRow.id),
        convertedAt: now,
        conversionType: created ? 'created-client' : 'linked-existing-client'
      };
      const updatedLead = await client.query(
        'UPDATE leads SET status = $2, metadata = $3::jsonb, updated_at = $4 WHERE id = $1 RETURNING *',
        [id, 'closed', JSON.stringify(nextLeadMetadata), now]
      );
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return {
        lead: updatedLead.rows[0] ? mapLead(updatedLead.rows[0]) : { ...lead, status: 'closed', ...nextLeadMetadata },
        client: toClient(clientRow),
        replayed: false,
        created
      };
    });
  }

  async delete(id: string, audit?: AuditEntry,scope:LeadScope='business'): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const current=await client.query('SELECT status,metadata FROM leads WHERE id = $1 FOR UPDATE',[id]);
      if(!current.rows[0]||!leadMatchesScope({type:current.rows[0].metadata?.type},scope))return false;
      if(current.rows[0].status==='closed')throw new Error('LEAD_IS_CLOSED');
      if((await client.query('SELECT 1 FROM inbox_follow_ups WHERE lead_id=$1 UNION ALL SELECT 1 FROM inquiry_qualifications WHERE lead_id=$1 LIMIT 1',[id])).rowCount)throw Error('LEAD_HAS_FOLLOWUPS');
      if((await client.query('SELECT 1 FROM client_service_requests WHERE lead_id=$1',[id])).rowCount)throw Error('LEAD_HAS_SERVICE_REQUEST');
      const result=await client.query('DELETE FROM leads WHERE id = $1',[id]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return result.rowCount===1;
    });
  }
}

export const postgresLeadRepository = new PostgresLeadRepository();
