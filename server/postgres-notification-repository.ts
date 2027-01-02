import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

type Row = Record<string, any>;

const iso = (value: any): string =>
  value == null ? new Date().toISOString() : value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const parseReadBy = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(item => String(item)).filter(Boolean) : [];

const mapNotification = (row: Row): any => ({
  id: String(row.id),
  title: String(row.title || ''),
  message: String(row.message || ''),
  type: String(row.type || 'system'),
  severity: String(row.severity || 'info'),
  read: Boolean(row.read),
  readBy: parseReadBy(row.read_by),
  recipientUserId: row.recipient_user_id ? String(row.recipient_user_id) : undefined,
  linkUrl: row.link_url ? String(row.link_url) : '/admin/dashboard',
  timestamp: iso(row.created_at),
  createdAt: iso(row.created_at),
  metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {}
});

export class PostgresNotificationRepository {
  async list(): Promise<any[]> {
    const { rows } = await getPostgresPool().query(
      'SELECT * FROM notifications ORDER BY created_at DESC LIMIT 500'
    );
    return rows.map(mapNotification);
  }

  async listForUser(userId:string,hiddenTypes:string[],limit:number,cursor?:{createdAt:string;id:string},recipientOnlyTypes:string[]=[]){
    const {rows}=await getPostgresPool().query(`WITH visible AS MATERIALIZED (
      SELECT *,NOT(COALESCE(read_by,'[]'::jsonb) @> jsonb_build_array($1::text)) AS unread
      FROM notifications
      WHERE (recipient_user_id IS NULL OR recipient_user_id=$1)
        AND NOT(lower(COALESCE(type,'system'))=ANY($2::text[]))
        AND NOT(recipient_user_id IS NULL AND lower(COALESCE(type,'system'))=ANY($6::text[]))
        AND NOT('owner-approval'=ANY($2::text[]) AND title='Finance review required')
        AND NOT('recruitment'=ANY($2::text[]) AND (lower(trim(title))='new job application' OR COALESCE(link_url,'') LIKE '%/cms/careers?tab=applicants%'))
    ), page_rows AS (
      SELECT * FROM visible WHERE ($4::timestamptz IS NULL OR (created_at,id)<($4::timestamptz,$5::text))
      ORDER BY created_at DESC,id DESC LIMIT $3
    )
    SELECT (SELECT count(*)::int FROM visible) AS total,
           (SELECT count(*)::int FROM visible WHERE unread) AS unread,
           (SELECT count(*)::int FROM visible WHERE lower(COALESCE(severity,'info')) IN ('warning','danger','critical')) AS priority,
           COALESCE((SELECT jsonb_agg(to_jsonb(page_rows) ORDER BY created_at DESC,id DESC) FROM page_rows),'[]'::jsonb) AS page`,
      [userId,hiddenTypes,limit+1,cursor?.createdAt||null,cursor?.id||null,recipientOnlyTypes]);
    const data=rows[0], page=data.page as Row[],hasMore=page.length>limit;
    const current=page.slice(0,limit),last=current.at(-1);
    return {notifications:current.map(mapNotification),total:Number(data.total),unread:Number(data.unread),priority:Number(data.priority),
      nextCursor:hasMore&&last?{createdAt:String(last.created_at),id:String(last.id)}:null};
  }

  async create(input: {
    id: string;
    title: string;
    message: string;
    type: string;
    severity?: string;
    recipientUserId?: string;
    linkUrl?: string;
    metadata?: Record<string, unknown>;
  }): Promise<any> {
    const { rows } = await getPostgresPool().query(
      `INSERT INTO notifications
        (id, title, message, type, severity, read, read_by, recipient_user_id, link_url, created_at, metadata)
       VALUES ($1,$2,$3,$4,$5,FALSE,'[]'::jsonb,$6,$7,NOW(),$8::jsonb)
       RETURNING *`,
      [
        input.id,
        input.title,
        input.message,
        input.type,
        input.severity || 'info',
        input.recipientUserId || null,
        input.linkUrl || '/admin/dashboard',
        JSON.stringify(input.metadata || {})
      ]
    );
    return mapNotification(rows[0]);
  }

  async markRead(id: string, userId: string, audit?: AuditEntry): Promise<any | null> {
    return withPostgresTransaction(async client => {
      const { rows } = await client.query(
        `UPDATE notifications
         SET read_by = CASE
           WHEN read_by @> $2::jsonb THEN read_by
           ELSE read_by || $2::jsonb
         END,
         read = TRUE
         WHERE id = $1
           AND (recipient_user_id IS NULL OR recipient_user_id = $3)
         RETURNING *`,
        [id, JSON.stringify([userId]), userId]
      );
      if (!rows[0]) return null;
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapNotification(rows[0]);
    });
  }

  async markAllRead(userId: string, hiddenTypes: string[] = [], audit?: AuditEntry,recipientOnlyTypes:string[]=[]): Promise<number> {
    return withPostgresTransaction(async client => {
      const { rowCount } = await client.query(
        `UPDATE notifications
         SET read_by = (
           SELECT COALESCE(jsonb_agg(DISTINCT value), '[]'::jsonb)
           FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(read_by) = 'array' THEN read_by ELSE '[]'::jsonb END
             || $1::jsonb
           ) AS value
         ),
         read = TRUE
         WHERE (recipient_user_id IS NULL OR recipient_user_id = $2)
           AND NOT (lower(COALESCE(type,'system')) = ANY($3::text[]))
           AND NOT(recipient_user_id IS NULL AND lower(COALESCE(type,'system'))=ANY($4::text[]))
           AND NOT('owner-approval'=ANY($3::text[]) AND title='Finance review required')
           AND NOT ('recruitment'=ANY($3::text[]) AND (lower(type)='recruitment' OR lower(trim(title))='new job application' OR COALESCE(link_url,'') LIKE '%/cms/careers?tab=applicants%'))`,
        [JSON.stringify([userId]), userId, hiddenTypes,recipientOnlyTypes]
      );
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return rowCount || 0;
    });
  }

  async findById(id: string): Promise<any | null> {
    const { rows } = await getPostgresPool().query(
      'SELECT * FROM notifications WHERE id = $1',
      [id]
    );
    return rows[0] ? mapNotification(rows[0]) : null;
  }
}

export const postgresNotificationRepository = new PostgresNotificationRepository();
