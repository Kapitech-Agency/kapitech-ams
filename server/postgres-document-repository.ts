import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

type Row = Record<string, any>;

const iso = (value: any): string =>
  value == null ? new Date().toISOString() : value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const date = (value: any): string =>
  value == null ? '' : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

const mapDocument = (row: Row, accessUserIds: string[] = []): any => ({
  ...(row.metadata && typeof row.metadata === 'object' ? row.metadata : {}),
  id: row.id,
  name: row.name,
  title: row.title || row.name,
  type: row.type || 'Document',
  mimeType: row.mime_type || '',
  size: row.size || '0 B',
  sizeBytes: Number(row.size_bytes || 0),
  category: row.category || 'General',
  relatedEntity: row.related_entity || 'General',
  relatedId: row.related_id || '',
  owner: row.owner || '',
  ownerUserId: row.owner_user_id || undefined,
  accessUserIds,
  sourceType: row.source_type || 'external_link',
  status: row.status || 'external_link',
  uploadedDate: date(row.uploaded_date),
  uploadedAt: row.uploaded_at ? iso(row.uploaded_at) : undefined,
  externalUrl: row.external_url || undefined,
  url: row.external_url || undefined,
  storageKey: row.storage_key || undefined,
  contentSha256: row.content_sha256 || undefined,
  storageSha256: row.storage_sha256 || undefined,
  storageVersion: Number(row.storage_version || 1),
  storageProvider: row.storage_provider || undefined,
  integrityCheckedAt: row.integrity_checked_at ? iso(row.integrity_checked_at) : undefined,
  createdAt: iso(row.created_at),
  updatedAt: iso(row.updated_at)
});

export class PostgresDocumentRepository {
  async list(): Promise<any[]> {
    const pool = getPostgresPool();
    const [documents, access] = await Promise.all([
      pool.query("SELECT * FROM documents WHERE status<>'archived' ORDER BY created_at DESC"),
      pool.query('SELECT document_id, user_id FROM document_access')
    ]);
    const accessMap = new Map<string, string[]>();
    for (const row of access.rows) {
      const list = accessMap.get(row.document_id) || [];
      list.push(String(row.user_id));
      accessMap.set(row.document_id, list);
    }
    return documents.rows.map(row => mapDocument(row, accessMap.get(row.id) || []));
  }

  async findById(id: string): Promise<any | null> {
    const pool = getPostgresPool();
    const [document, access] = await Promise.all([
      pool.query("SELECT * FROM documents WHERE id = $1 AND status<>'archived'", [id]),
      pool.query('SELECT user_id FROM document_access WHERE document_id = $1', [id])
    ]);
    return document.rows[0] ? mapDocument(document.rows[0], access.rows.map(row => String(row.user_id))) : null;
  }

  async create(input: any, audit?: AuditEntry): Promise<any> {
    return withPostgresTransaction(async client => {
      const { rows } = await client.query(
        `INSERT INTO documents
          (id,name,title,type,mime_type,size,size_bytes,category,related_entity,related_id,owner,owner_user_id,source_type,status,uploaded_date,uploaded_at,external_url,storage_key,content_sha256,storage_sha256,storage_version,storage_provider,integrity_checked_at,created_at,updated_at,metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26::jsonb)
         RETURNING *`,
        [
          input.id,input.name,input.title,input.type,input.mimeType,input.size,input.sizeBytes,input.category,
          input.relatedEntity,input.relatedId,input.owner,input.ownerUserId || null,input.sourceType,input.status,
          input.uploadedDate || null,input.uploadedAt || null,input.url || input.externalUrl || null,input.storageKey || null,
          input.contentSha256 || null,input.storageSha256 || null,Number(input.storageVersion || 1),input.storageProvider || null,input.integrityCheckedAt || null,
          input.createdAt || new Date().toISOString(),input.updatedAt || new Date().toISOString(),
          JSON.stringify(input.metadata || {})
        ]
      );
      for (const userId of Array.isArray(input.accessUserIds) ? input.accessUserIds : []) {
        await client.query(
          'INSERT INTO document_access (document_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
          [input.id, userId]
        );
      }
      if(input.sourceType==='private_file'&&input.status==='ready'){
        await client.query(`INSERT INTO document_file_objects(storage_key,document_id,storage_version,state,content_sha256,storage_sha256,storage_provider,size_bytes,reserved_by,confirmed_at)
        VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,$9)`,[input.storageKey,input.id,Number(input.storageVersion||1),input.contentSha256,input.storageSha256,input.storageProvider,input.sizeBytes,input.ownerUserId||null,input.uploadedAt]);
      }
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapDocument(rows[0], Array.isArray(input.accessUserIds) ? input.accessUserIds : []);
    });
  }

  async versionIntegrity(){
    const pool=getPostgresPool();
    const [objects,inconsistent]=await Promise.all([
      pool.query("SELECT document_id,storage_key,storage_version,state,content_sha256,storage_sha256,storage_provider FROM document_file_objects ORDER BY document_id,storage_version"),
      pool.query(`SELECT d.id FROM documents d LEFT JOIN document_file_objects o ON o.document_id=d.id AND o.state='ready'
        WHERE d.source_type='private_file' AND d.status<>'archived' AND
        (d.status<>'ready' OR o.storage_key IS DISTINCT FROM d.storage_key OR o.storage_version IS DISTINCT FROM d.storage_version
        OR o.storage_sha256 IS DISTINCT FROM d.storage_sha256 OR o.content_sha256 IS DISTINCT FROM d.content_sha256)`)
    ]);
    return {objects:objects.rows.filter(r=>r.state==='ready'||r.state==='retired'),pending:objects.rows.filter(r=>r.state==='pending'||r.state==='failed').length,inconsistent:inconsistent.rows.map(r=>String(r.id))};
  }
  async reserveUpload(id:string, expectedVersion:number, storageKey:string, actor:string, evidence:{contentSha256:string;storageSha256:string;storageProvider:string;sizeBytes:number}, audit:AuditEntry):Promise<number>{
    return withPostgresTransaction(async client=>{
      const {rows}=await client.query("SELECT * FROM documents WHERE id=$1 AND status<>'archived' FOR UPDATE",[id]);
      const row=rows[0];
      if(!row||row.source_type!=='private_file')throw Error('DOCUMENT_NOT_FOUND');
      if((await client.query('SELECT 1 FROM vendor_agreement_signoffs WHERE document_id=$1 LIMIT 1',[id])).rowCount)throw Error('DOCUMENT_VENDOR_AGREEMENT_PINNED');
      if(Number(row.storage_version)!==expectedVersion)throw Error('DOCUMENT_VERSION_CONFLICT');
      if(row.status==='ready'){
        const active=await client.query("SELECT storage_key FROM document_file_objects WHERE document_id=$1 AND state='ready'",[id]);
        if(active.rows[0]?.storage_key!==row.storage_key)throw Error('DOCUMENT_INTEGRITY_REVIEW_REQUIRED');
      }
      const pending=await client.query("SELECT 1 FROM document_file_objects WHERE document_id=$1 AND state='pending'",[id]);
      if(pending.rowCount)throw Error('DOCUMENT_UPLOAD_PENDING');
      const version=expectedVersion+1;
      await client.query(`INSERT INTO document_file_objects(storage_key,document_id,storage_version,state,reserved_by,content_sha256,storage_sha256,storage_provider,size_bytes)
       VALUES($1,$2,$3,'pending',$4,$5,$6,$7,$8)`,[storageKey,id,version,actor,evidence.contentSha256,evidence.storageSha256,evidence.storageProvider,evidence.sizeBytes]);
      await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return version;
    });
  }
  async confirmUpload(id:string, expectedVersion:number, key:string, actor:string, patch:any,audit:AuditEntry):Promise<any>{
    return withPostgresTransaction(async client=>{
      const {rows}=await client.query("SELECT * FROM documents WHERE id=$1 AND status<>'archived' FOR UPDATE",[id]);
      const row=rows[0];
      if(!row||Number(row.storage_version)!==expectedVersion)throw Error('DOCUMENT_VERSION_CONFLICT');
      const attempt=await client.query("SELECT * FROM document_file_objects WHERE storage_key=$1 AND document_id=$2 AND storage_version=$3 AND reserved_by=$4 AND state='pending' FOR UPDATE",[key,id,expectedVersion+1,actor]);
      const object=attempt.rows[0];
      if(!object||object.content_sha256!==patch.contentSha256||object.storage_sha256!==patch.storageSha256||object.storage_provider!==patch.storageProvider||Number(object.size_bytes)!==patch.sizeBytes)throw Error('DOCUMENT_UPLOAD_RESERVATION_MISMATCH');
      await client.query("UPDATE document_file_objects SET state='retired',retired_at=NOW() WHERE document_id=$1 AND state='ready'",[id]);
      await client.query("UPDATE document_file_objects SET state='ready',confirmed_at=NOW() WHERE storage_key=$1",[key]);
      const updated=await client.query(`UPDATE documents SET mime_type=$2,type=$3,size_bytes=$4,size=$5,status='ready',
       storage_key=$6,storage_version=$7,content_sha256=$8,storage_sha256=$9,storage_provider=$10,integrity_checked_at=NOW(),
       uploaded_at=NOW(),uploaded_date=CURRENT_DATE,updated_at=NOW() WHERE id=$1 RETURNING *`,
       [id,patch.mimeType,patch.type,patch.sizeBytes,patch.size,key,expectedVersion+1,patch.contentSha256,patch.storageSha256,patch.storageProvider]);
      const access=await client.query('SELECT user_id FROM document_access WHERE document_id=$1',[id]);
      await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapDocument(updated.rows[0],access.rows.map(r=>String(r.user_id)));
    });
  }
  // A removed document is archived. Objects are preserved for retention/recovery.
  async delete(id: string, audit?: AuditEntry): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const current=await client.query("SELECT * FROM documents WHERE id=$1 AND status<>'archived' FOR UPDATE",[id]);
      if(!current.rows[0])return false;
      if((await client.query('SELECT 1 FROM vendor_agreement_signoffs WHERE document_id=$1 LIMIT 1',[id])).rowCount)throw Error('DOCUMENT_VENDOR_AGREEMENT_PINNED');
      const pending=await client.query("SELECT 1 FROM document_file_objects WHERE document_id=$1 AND state='pending'",[id]);
      if(pending.rowCount)throw Error('DOCUMENT_UPLOAD_PENDING');
      await client.query("UPDATE document_file_objects SET state='retired',retired_at=NOW() WHERE document_id=$1 AND state='ready'",[id]);
      await client.query("UPDATE documents SET status='archived',updated_at=NOW() WHERE id=$1",[id]);
      if(audit)await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return true;
    });
  }

}

export const postgresDocumentRepository = new PostgresDocumentRepository();
