import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import {canReadProjectRecord,type ProjectRecordScope} from './project-record-access.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';
import {recordDraftEdit,readEditorial,assertEditorialDelete,legacyEditorialStage,EditorialConflict,lockCareerPositions} from './postgres-cms-editorial.ts';
import {normalizeCareerPosition} from './career-content.ts';

type CmsKind = 'service' | 'project' | 'testimonial';

const tableFor = (kind: CmsKind): string => ({
  service: 'cms_services',
  project: 'cms_projects',
  testimonial: 'cms_testimonials'
}[kind]);

const mapRow = (kind: CmsKind, row: any): any => ({
  ...(row.data && typeof row.data === 'object' ? row.data : {}),
  id: row.id,
  ...(kind === 'service' ? { name: row.name || row.data?.name || row.data?.title, slug: row.slug || row.data?.slug, description: row.description || row.data?.description } : {}),
  ...(kind === 'project' ? { name: row.name || row.data?.name || row.data?.title, slug: row.slug || row.data?.slug, description: row.description || row.data?.description } : {}),
  ...(kind === 'testimonial' ? { name: row.name || row.data?.name || row.data?.author, company: row.company || row.data?.company, quote: row.quote || row.data?.quote } : {}),
  createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
  updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString()
});

export class PostgresCmsRepository {
  async list(kind: CmsKind): Promise<any[]> {
    const { rows } = await getPostgresPool().query(`SELECT * FROM ${tableFor(kind)} ORDER BY created_at DESC`);
    return rows.map(row => mapRow(kind, row));
  }

  async findById(kind: CmsKind, id: string): Promise<any | null> {
    const { rows } = await getPostgresPool().query(`SELECT * FROM ${tableFor(kind)} WHERE id=$1`, [id]);
    return rows[0] ? mapRow(kind, rows[0]) : null;
  }

  async create(kind: CmsKind, input: any, audit?: AuditEntry): Promise<any> {
    return withPostgresTransaction(client=>this.createWithinTransaction(client,kind,input,audit));
  }
  private async createWithinTransaction(client:PoolClient,kind:CmsKind,input:any,audit?:AuditEntry):Promise<any>{
      input={...input,isPublished:false};
      const table = tableFor(kind);
      const now = input.createdAt || new Date().toISOString();
      const name = input.name || input.title || input.author || '';
      const description = input.description || input.desc || '';
      const company = input.company || '';
      const quote = input.quote || '';
      const { rows } = kind === 'testimonial'
        ? await client.query(
          `INSERT INTO cms_testimonials (id,name,company,quote,data,created_at,updated_at)
           VALUES ($1,$2,$3,$4,$5::jsonb,$6,$6) RETURNING *`,
          [input.id,name,company,quote,JSON.stringify(input),now]
        )
        : await client.query(
        `INSERT INTO ${table} (id,name,slug,description,company,quote,data,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$8)
         RETURNING *`,
        [input.id,name,input.slug || null,description,company,quote,JSON.stringify(input),now]
      );
      await recordDraftEdit(client,kind,input.id,'draft',audit);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapRow(kind, rows[0]);
  }
  async createFromAgencyProject(projectId:string,scope:ProjectRecordScope,authorOnly:boolean,audit:AuditEntry){
    return withPostgresTransaction(async db=>{
      const project=(await db.query('SELECT * FROM projects WHERE id=$1 FOR UPDATE',[projectId])).rows[0];
      if(!project)throw Error('CMS_SOURCE_PROJECT_NOT_FOUND');
      const tasks=(await db.query('SELECT assignee_user_id AS "assigneeUserId" FROM tasks WHERE project_id=$1 FOR SHARE',[projectId])).rows;
      if(!canReadProjectRecord({...project.metadata,teamLead:project.metadata?.teamLead||project.owner,tasks},scope))throw Error('CMS_SOURCE_PROJECT_NOT_FOUND');
      const linked=(await db.query('SELECT c.* FROM case_study_project_sources s JOIN cms_projects c ON c.id=s.case_study_id WHERE s.project_id=$1 FOR SHARE OF s,c',[projectId])).rows[0];
      if(linked){
       if(authorOnly){const state=await readEditorial(db,'project',linked.id,legacyEditorialStage('project',mapRow('project',linked)));if(state.author_id!==audit.actorUserId)throw Error('CMS_SOURCE_PROJECT_ALREADY_LINKED');}
       return {project:mapRow('project',linked),replayed:true};
      }
      const client=project.client_id?(await db.query('SELECT name,company FROM clients WHERE id=$1 FOR SHARE',[project.client_id])).rows[0]:null;
      const title=String(project.name||'Untitled case study').slice(0,240),suffix=crypto.randomBytes(8).toString('hex'),slug=(title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,140)||'case-study')+'-'+suffix;
      const input={id:'proj_cms_'+suffix,title,slug,client:String(client?.company||client?.name||'').slice(0,160),year:project.start_date?String(project.start_date instanceof Date?project.start_date.getFullYear():String(project.start_date).slice(0,4)):'',pillar:project.metadata?.serviceCategory==='Creative'?'Visual Experience':'Innovation Development',industry:'',service:'',isPublished:false,featured:false,image:'',gallery:[],desc:'',descId:'',challenge:'',challengeId:'',solution:'',solutionId:'',execution:'',executionId:'',outcome:'',outcomeId:'',deliverables:[],technologies:[],impact:[]};
      const created=await this.createWithinTransaction(db,'project',input,audit);
      await db.query('INSERT INTO case_study_project_sources(project_id,case_study_id,created_by) VALUES($1,$2,$3)',[projectId,created.id,audit.actorUserId]);
      return {project:created,replayed:false};
    });
  }

  async update(kind: CmsKind, id: string, patch: any, audit?: AuditEntry, authorOnly=false): Promise<any | null> {
    return withPostgresTransaction(async client => {
      const currentResult = await client.query(`SELECT * FROM ${tableFor(kind)} WHERE id=$1 FOR UPDATE`, [id]);
      if (!currentResult.rows[0]) return null;
      const current = mapRow(kind, currentResult.rows[0]);
      if(authorOnly){const state=await readEditorial(client,kind,id,legacyEditorialStage(kind,current));if(kind!=='project'||!audit?.actorUserId||state.author_id!==audit.actorUserId)return null;}
      await recordDraftEdit(client,kind,id,legacyEditorialStage(kind,current),audit);
      const merged = { ...current, ...patch, isPublished:false, updatedAt: new Date().toISOString() };
      const table = tableFor(kind);
      const name = kind === 'testimonial'
        ? (patch.author ?? patch.name ?? merged.author ?? merged.name ?? '')
        : (patch.title ?? patch.name ?? merged.name ?? merged.title ?? '');
      if (kind === 'testimonial') { merged.name = name; merged.author = name; }
      else { merged.name = name; if (merged.title !== undefined) merged.title = name; }
      const description = merged.description || merged.desc || '';
      const company = merged.company || '';
      const quote = merged.quote || '';
      const { rows } = kind === 'testimonial'
        ? await client.query(
          `UPDATE cms_testimonials SET name=$2,company=$3,quote=$4,data=$5::jsonb,updated_at=$6
           WHERE id=$1 RETURNING *`,
          [id,name,company,quote,JSON.stringify(merged),merged.updatedAt]
        )
        : await client.query(
        `UPDATE ${table}
         SET name=$2,slug=$3,description=$4,company=$5,quote=$6,data=$7::jsonb,updated_at=$8
         WHERE id=$1 RETURNING *`,
        [id,name,merged.slug || null,description,company,quote,JSON.stringify(merged),merged.updatedAt]
      );
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return rows[0] ? mapRow(kind, rows[0]) : null;
    });
  }

  async delete(kind: CmsKind, id: string, audit?: AuditEntry): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const existing=(await client.query(`SELECT * FROM ${tableFor(kind)} WHERE id=$1 FOR UPDATE`,[id])).rows[0];
      if(!existing)return false;
      await assertEditorialDelete(client,kind,id,legacyEditorialStage(kind,mapRow(kind,existing)));
      const { rowCount } = await client.query(`DELETE FROM ${tableFor(kind)} WHERE id=$1`, [id]);
      if (rowCount !== 1) return false;
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return true;
    });
  }

  async getSettings(): Promise<Record<string, any>> {
    const { rows } = await getPostgresPool().query('SELECT key,value,updated_at FROM cms_settings ORDER BY key');
    const settings: Record<string, any> = {};
    for (const row of rows) settings[row.key] = row.value;
    if (rows[0]?.updated_at) settings.updatedAt = rows[0].updated_at instanceof Date ? rows[0].updated_at.toISOString() : new Date(rows[0].updated_at).toISOString();
    return settings;
  }

  async updateSettings(patch: Record<string, any>, audit?: AuditEntry): Promise<Record<string, any>> {
    return withPostgresTransaction(async client => {
      const currentResult = await client.query('SELECT key,value,updated_at FROM cms_settings ORDER BY key');
      const current: Record<string, any> = {};
      for (const row of currentResult.rows) current[row.key] = row.value;
      if (currentResult.rows[0]?.updated_at) {
        current.updatedAt = currentResult.rows[0].updated_at instanceof Date
          ? currentResult.rows[0].updated_at.toISOString()
          : new Date(currentResult.rows[0].updated_at).toISOString();
      }
      const merged = { ...current, ...patch, updatedAt: new Date().toISOString() };
      for (const [key, value] of Object.entries(patch)) {
        if (key === 'updatedAt') continue;
        await client.query(
          `INSERT INTO cms_settings (key,value,updated_at) VALUES ($1,$2::jsonb,NOW())
           ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`,
          [key, JSON.stringify(value)]
        );
      }
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return merged;
    });
  }

  async updateCareerPositions(expected:any[],next:any[],audit:AuditEntry):Promise<void>{
   await withPostgresTransaction(async client=>{
    const current=(await lockCareerPositions(client)).map(item=>normalizeCareerPosition(item));
    if(JSON.stringify(current)!==JSON.stringify(expected))throw new EditorialConflict('Career records changed; refresh before saving.');
    const changed=next.filter(item=>JSON.stringify(current.find(x=>x.id===item.id))!==JSON.stringify(item));
    for(const item of changed){const previous=current.find(x=>x.id===item.id);await recordDraftEdit(client,'career',item.id,previous?legacyEditorialStage('career',previous):'draft',audit);item.isPublished=false;}
    for(const previous of current.filter(item=>!next.some(x=>x.id===item.id)))await assertEditorialDelete(client,'career',previous.id,legacyEditorialStage('career',previous));
    await client.query("UPDATE cms_settings SET value=$1::jsonb,updated_at=NOW() WHERE key='careerPositions'",[JSON.stringify(next)]);
    await postgresAuditLogRepository.appendWithinTransaction(client,audit);
   });
  }
}

export const postgresCmsRepository = new PostgresCmsRepository();
