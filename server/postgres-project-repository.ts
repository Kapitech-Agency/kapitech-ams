import {buildProjectFromDraft,issueDraftAllocationDirective,normalizeProjectCreationDraft} from './postgres-project-draft-repository.ts';
import type {PoolClient} from 'pg';
import {assertContributorProjectPatch,isProjectMember,type ProjectRecordScope} from './project-record-access.ts';
import {validTaskPriority,managedProject,projectPlanKeys,taskProgress,validateProjectPlan,validateTaskGraph,resolveActiveIdentity} from './project-execution-workflow.ts';
import type { AgencyProject, ProjectTask } from '../src/lib/projectStore.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import {portfolioLock,assertPortfolioAllocation,released} from './postgres-resource-capacity.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

type Row = Record<string, any>;
const iso = (v: Date | string): string => v instanceof Date ? v.toISOString() : new Date(v).toISOString();
const date = (v: unknown): string => v == null ? '' : v instanceof Date ? [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-') : String(v).slice(0, 10);
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {};

export class ProjectConcurrencyError extends Error {
  constructor() { super('Project has been modified since it was loaded. Refresh and retry.'); this.name = 'ProjectConcurrencyError'; }
}

function mapTask(row: Row): ProjectTask {
  const metadata = obj(row.metadata);
  return {
    ...(metadata as Partial<ProjectTask>),
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    status: row.status as ProjectTask['status'],
    priority: (row.priority || 'medium') as ProjectTask['priority'],
    assignedTo: String(metadata.assignedTo ?? row.assignee_user_id ?? ''),
    assigneeUserId:typeof row.assignee_user_id==='string'?row.assignee_user_id:null,
    dueDate: date(row.due_date),
    createdAt: iso(row.created_at),updatedAt:iso(row.updated_at)
  };
}

function mapProject(row: Row, tasks: ProjectTask[]): AgencyProject {
  const metadata = obj(row.metadata);
  return {
    ...(metadata as Partial<AgencyProject>),
    id: row.id,
    name: row.name,
    clientId: row.client_id ?? (metadata.clientId ? String(metadata.clientId) : undefined),
    clientName: String(row.linked_client_name ?? metadata.clientName ?? ''),
    clientCompany: String(row.linked_client_company ?? row.linked_client_name ?? metadata.clientCompany ?? ''),
    clientEmail: String(metadata.clientEmail ?? ''),
    crmLeadId: metadata.crmLeadId ? String(metadata.crmLeadId) : undefined,
    serviceCategory: String(metadata.serviceCategory ?? ''),
    status: row.status as AgencyProject['status'],
    budget: Number(row.budget || 0),
    progressPercent: Number(metadata.progressPercent ?? 0),
    startDate: date(row.start_date),
    targetEndDate: date(row.end_date),
    teamLead: String(metadata.teamLead ?? row.owner ?? ''),
    teamMembers: Array.isArray(metadata.teamMembers) ? metadata.teamMembers as string[] : [],
    techStack: Array.isArray(metadata.techStack) ? metadata.techStack as string[] : [],
    milestones: Array.isArray(metadata.milestones) ? metadata.milestones as AgencyProject['milestones'] : [],
    tasks:tasks.map(task=>({...task,executionVersion:Number(task.executionVersion||0)||(managedProject(metadata)?1:0),dependencyBlocked:Boolean(task.dependencyIds?.some(id=>tasks.find(t=>t.id===id)?.status!=='done'))})),
    repositoryUrl: typeof metadata.repositoryUrl === 'string' ? metadata.repositoryUrl : undefined,
    figmaUrl: typeof metadata.figmaUrl === 'string' ? metadata.figmaUrl : undefined,
    liveStagingUrl: typeof metadata.liveStagingUrl === 'string' ? metadata.liveStagingUrl : undefined,
    notes: typeof row.description === 'string' ? row.description : undefined,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function projectMetadata(project: AgencyProject): Record<string, unknown> {
  const { id, name, clientId, clientName, clientCompany, clientEmail, crmLeadId, serviceCategory, status, budget, startDate, targetEndDate, teamLead, teamMembers, techStack, milestones, tasks, repositoryUrl, figmaUrl, liveStagingUrl, notes, createdAt, updatedAt, progressPercent, ...rest } = project;
  return { ...rest, clientId, clientName, clientCompany, clientEmail, crmLeadId, serviceCategory, progressPercent, teamLead, teamMembers, techStack, milestones, repositoryUrl, figmaUrl, liveStagingUrl };
}

async function resolveAssigneeUserId(client: { query: (text: string, values?: unknown[]) => Promise<any> }, value: unknown): Promise<string | null> {
  const candidate = String(value ?? '').trim();
  if (!candidate) return null;
  try{return (await resolveActiveIdentity(client,candidate))?.id||null;}catch{throw new Error('ASSIGNEE_NOT_FOUND');}
}

function taskMetadata(task: ProjectTask): Record<string, unknown> {
  const { id, title, description, status, priority, assignedTo, dueDate, createdAt, ...metadata } = task;
  return metadata;
}

export class PostgresProjectRepository {
  async list(): Promise<AgencyProject[]> {
    const pool = getPostgresPool();
    const [projects, tasks] = await Promise.all([
      pool.query(`SELECT p.*,c.name AS linked_client_name,NULLIF(c.company,'') AS linked_client_company FROM projects p LEFT JOIN clients c ON c.id=p.client_id ORDER BY p.created_at DESC`),
      pool.query('SELECT * FROM tasks ORDER BY created_at ASC')
    ]);
    const grouped = new Map<string, ProjectTask[]>();
    for (const row of tasks.rows as Row[]) {
      if (!row.project_id) continue;
      const list = grouped.get(row.project_id) ?? [];
      list.push(mapTask(row));
      grouped.set(row.project_id, list);
    }
    return (projects.rows as Row[]).map(row => mapProject(row, grouped.get(row.id) ?? []));
  }

  async findById(id: string): Promise<AgencyProject | null> {
    const pool = getPostgresPool();
    const [project, tasks] = await Promise.all([
      pool.query(`SELECT p.*,c.name AS linked_client_name,NULLIF(c.company,'') AS linked_client_company FROM projects p LEFT JOIN clients c ON c.id=p.client_id WHERE p.id=$1 LIMIT 1`, [id]),
      pool.query('SELECT * FROM tasks WHERE project_id = $1 ORDER BY created_at ASC', [id])
    ]);
    return project.rows[0] ? mapProject(project.rows[0], (tasks.rows as Row[]).map(mapTask)) : null;
  }

  async create(project: AgencyProject, audit?: AuditEntry): Promise<AgencyProject> {
    return withPostgresTransaction(client=>this.createWithinTransaction(client,project,audit));
  }

  private async createWithinTransaction(client:PoolClient,project:AgencyProject,audit?:AuditEntry):Promise<AgencyProject>{
      await portfolioLock(client);
      if (project.clientId) {
        const linkedClient = await client.query('SELECT id FROM clients WHERE id = $1 FOR SHARE', [project.clientId]);
        if (!linkedClient.rows[0]) throw new Error('Client not found.');
      }
      if(managedProject(project)){
        if(project.status!=='planning')throw Error('PROJECT_CREATION_PLANNING_REQUIRED');
        if(project.tasks.length)throw Error('PROJECT_TASKS_REQUIRE_TASK_WORKFLOW');
        await validateProjectPlan(client,project,[],false);project.progressPercent=0;
      }
      await assertPortfolioAllocation(client,project);
      await client.query(
        `INSERT INTO projects (id,client_id,name,description,status,owner,budget,start_date,end_date,metadata,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [project.id, project.clientId || null, project.name, project.notes || null, project.status, project.teamLead || null, project.budget,
         project.startDate || null, project.targetEndDate || null, JSON.stringify(projectMetadata(project)), project.createdAt, project.updatedAt]
      );
      for (const task of project.tasks || []) await this.insertTask(client, project.id, task);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return project;
  }
  async submitCreationDraft(id:string,ownerId:string,version:number,audit:AuditEntry){
    return withPostgresTransaction(async client=>{
      const draft=(await client.query('SELECT * FROM project_creation_drafts WHERE id=$1 AND owner_user_id=$2 FOR UPDATE',[id,ownerId])).rows[0];
      if(!draft)throw Error('PROJECT_DRAFT_NOT_FOUND');
      if(draft.state==='submitted'){
        if(draft.version!==version+1)throw Error('PROJECT_DRAFT_VERSION_CONFLICT');
        const row=(await client.query('SELECT * FROM projects WHERE id=$1',[draft.project_id])).rows[0];
        if(!row)throw Error('PROJECT_DRAFT_SOURCE_INVALID');
        const tasks=(await client.query('SELECT * FROM tasks WHERE project_id=$1 ORDER BY created_at',[row.id])).rows.map(mapTask);
        return {project:mapProject(row,tasks),replayed:true};
      }
      if(draft.version!==version)throw Error('PROJECT_DRAFT_VERSION_CONFLICT');
      const p=normalizeProjectCreationDraft(draft.payload),project=await buildProjectFromDraft(client,'proj_'+id,p);
      await this.createWithinTransaction(client,project,{...audit,action:'PROJECT_CREATED',details:'Created planning project using guided draft.'});
      const directiveId=await issueDraftAllocationDirective(client,project,p,ownerId,audit);
      await client.query("UPDATE project_creation_drafts SET state='submitted',project_id=$2,version=version+1,updated_at=NOW() WHERE id=$1",[id,project.id]);
      return {project,directiveId,replayed:false};
    });
  }

  async update(id: string, patch: Partial<AgencyProject>, audit?: AuditEntry,scope?:ProjectRecordScope,directiveId?:string): Promise<AgencyProject | null> {
    return withPostgresTransaction(async client => {
      await portfolioLock(client);
      const currentResult = await client.query('SELECT * FROM projects WHERE id = $1 FOR UPDATE', [id]);
      if (!currentResult.rows[0]) return null;
      const current = currentResult.rows[0] as Row;
      if(directiveId){
        const actor=audit?.actorUserId;
        if(!actor)throw Error('PROJECT_DIRECTIVE_DENIED');
        const user=(await client.query("SELECT id FROM users WHERE id=$1 AND status='active' AND access_level='Executive' AND business_role='Chief People Officer' FOR SHARE",[actor])).rows[0];
        const directive=(await client.query("SELECT * FROM resource_allocation_directives WHERE id=$1 AND project_id=$2 AND assignee_id=$3 FOR UPDATE",[directiveId,id,actor])).rows[0];
        if(!user||!directive)throw Error('PROJECT_DIRECTIVE_DENIED');
        if(directive.status!=='pending')throw Error('PROJECT_DIRECTIVE_ALREADY_EXECUTED');
        patch={resourceAllocations:directive.allocations,updatedAt:iso(directive.expected_project_version)};
      }
      if (patch.updatedAt && iso(current.updated_at) !== patch.updatedAt) throw new ProjectConcurrencyError();
      const tasksResult = await client.query('SELECT * FROM tasks WHERE project_id = $1 ORDER BY created_at ASC FOR UPDATE', [id]);
      const currentProject = mapProject(current, (tasksResult.rows as Row[]).map(mapTask));
      if(scope&&!scope.all){if(!isProjectMember(currentProject,scope))return null;assertContributorProjectPatch(patch as Record<string,unknown>,scope);}
      const next = { ...currentProject, ...patch, id, updatedAt: new Date(Math.max(Date.now(),Date.parse(currentProject.updatedAt)+1)).toISOString() };
      const planChanged=projectPlanKeys.some(k=>patch[k]!==undefined&&JSON.stringify(patch[k])!==JSON.stringify(currentProject[k]));
      const activate=currentProject.status!=='in_progress'&&next.status==='in_progress';
      const governed=managedProject(currentProject)||activate||planChanged;
      if(governed||currentProject.tasks.some(t=>Number(t.executionVersion)>0||Boolean(t.dependencyIds?.length))){
        if(patch.tasks!==undefined){const keys=(t:ProjectTask)=>JSON.stringify([t.id,t.title,t.status,t.priority,t.assignedTo,t.dueDate,t.description,t.dependencyIds,t.milestoneId,t.subtasks]);if(JSON.stringify(patch.tasks.map(keys))!==JSON.stringify(currentProject.tasks.map(keys)))throw Error('PROJECT_TASKS_REQUIRE_TASK_WORKFLOW');delete patch.tasks;next.tasks=currentProject.tasks;}
      }
      if(governed){
        if(['review','completed'].includes(currentProject.status)&&Object.entries(patch).some(([key,value])=>key!=='updatedAt'&&JSON.stringify(value)!==JSON.stringify((currentProject as any)[key])))throw Error('PROJECT_REVIEW_LOCKED');
        if(patch.teamLead!==undefined&&patch.teamLead!==currentProject.teamLead&&patch.teamLeadUserId===undefined)next.teamLeadUserId=null;
        if(next.status==='completed'&&currentProject.status!=='completed')throw Error('PROJECT_CLOSURE_REVIEW_REQUIRED');
        if(next.status==='review'&&currentProject.status!=='review'&&(!currentProject.tasks.length||currentProject.tasks.some(t=>t.status!=='done')||!currentProject.milestones.length||currentProject.milestones.some(m=>!m.completed)))throw Error('PROJECT_TASKS_INCOMPLETE');
        if(currentProject.status==='planning'&& !['planning','in_progress','on_hold'].includes(next.status))throw Error('PROJECT_STATUS_TRANSITION_INVALID');
        if(activate&&scope&&!scope.all)throw Error('PROJECT_SCOPE_DENIED');
        if(planChanged||activate||!currentProject.executionPlanVersion){
          await validateProjectPlan(client,next,currentProject.tasks,activate||['in_progress','review'].includes(next.status));
          next.executionPlanVersion=Number(currentProject.executionPlanVersion||0)+1;
        }
        next.progressPercent=taskProgress(currentProject.tasks);
      }
      if (next.clientId) {
        const linkedClient = await client.query('SELECT id FROM clients WHERE id = $1 FOR SHARE', [next.clientId]);
        if (!linkedClient.rows[0]) throw new Error('Client not found.');
      }
      if(planChanged||released(currentProject.status)&&!released(next.status))await assertPortfolioAllocation(client,next);
      const currentClientId = current.client_id ? String(current.client_id) : null;
      const nextClientId = next.clientId ? String(next.clientId) : null;
      if (currentClientId !== nextClientId) {
        if(currentProject.sourceContractId)throw Error('PROJECT_CLIENT_IMMUTABLE');
        const linkedBusiness = await client.query(
          'SELECT (SELECT COUNT(*)::int FROM proposals WHERE project_id=$1) + (SELECT COUNT(*)::int FROM invoices WHERE project_id=$1) AS count',
          [id]
        );
        if (Number(linkedBusiness.rows[0]?.count || 0) > 0) throw new Error('PROJECT_CLIENT_IMMUTABLE');
      }
      await client.query(
        `UPDATE projects SET client_id=$2,name=$3,description=$4,status=$5,owner=$6,budget=$7,start_date=$8,end_date=$9,metadata=$10,updated_at=$11 WHERE id=$1`,
        [id, next.clientId || null, next.name, next.notes || null, next.status, next.teamLead || null, next.budget, next.startDate || null,
         next.targetEndDate || null, JSON.stringify(projectMetadata(next)), next.updatedAt]
      );
      if (patch.tasks !== undefined) {
        const incoming = Array.isArray(next.tasks) ? next.tasks : [];
        const incomingIds = new Set(incoming.map(task => String(task.id)).filter(Boolean));
        if (incomingIds.size !== incoming.length) throw new Error('DUPLICATE_TASK_ID');
        const existingById = new Map((tasksResult.rows as Row[]).map(row => [String(row.id), row]));
        // Never delete-and-recreate tasks: historical time logs reference task IDs.
        for (const task of incoming) {
          const taskStatus = String(task.status || 'todo');
          const taskPriority = String(task.priority || 'medium');
          if (!['todo','in_progress','review','done'].includes(taskStatus)) throw new Error('INVALID_TASK_STATUS');
          if (!validTaskPriority(taskPriority)) throw new Error('INVALID_TASK_PRIORITY');
          const taskId = String(task.id || '');
          if (!taskId) throw new Error('TASK_ID_REQUIRED');
          const existingTask = existingById.get(taskId);
          if (existingTask) {
            const mapped = mapTask(existingTask);
            const merged = { ...mapped, ...task, id: taskId };
            const assigneeUserId = await resolveAssigneeUserId(client, merged.assignedTo);
            await client.query(
              `UPDATE tasks SET title=$2,description=$3,status=$4,priority=$5,assignee_user_id=$6,due_date=$7,metadata=$8,updated_at=$9 WHERE id=$1 AND project_id=$10`,
              [taskId, merged.title, merged.description || null, merged.status, merged.priority || 'medium',
               assigneeUserId, merged.dueDate || null, JSON.stringify({ ...taskMetadata(merged), assignedTo: merged.assignedTo || '' }),
               new Date().toISOString(), id]
            );
          } else {
            await this.insertTask(client, id, task);
          }
        }
        for (const row of tasksResult.rows as Row[]) {
          const taskId = String(row.id);
          if (!incomingIds.has(taskId)) {
            const logs = await client.query('SELECT COUNT(*)::int AS count FROM time_logs WHERE task_id=$1', [taskId]);
            if (Number(logs.rows[0]?.count || 0) > 0) throw new Error('TASK_HAS_TIME_LOGS');
            await client.query('DELETE FROM tasks WHERE id=$1 AND project_id=$2', [taskId, id]);
          }
        }
      }
      const refreshed = await client.query('SELECT * FROM projects WHERE id = $1', [id]);
      const refreshedTasks = await client.query('SELECT * FROM tasks WHERE project_id = $1 ORDER BY created_at ASC', [id]);
      const result = mapProject(refreshed.rows[0], (refreshedTasks.rows as Row[]).map(mapTask));
      if(directiveId)await client.query("UPDATE resource_allocation_directives SET status='executed',executed_at=NOW() WHERE id=$1",[directiveId]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return result;
    });
  }

  async delete(id: string, audit?: AuditEntry): Promise<boolean> {
    const client = await getPostgresPool().connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query('SELECT id,status,metadata FROM projects WHERE id=$1 FOR UPDATE',[id]);
      if (!locked.rows[0]) { await client.query('ROLLBACK'); return false; }
      if(managedProject(locked.rows[0].metadata)&&['review','completed'].includes(locked.rows[0].status))throw Error('PROJECT_REVIEW_LOCKED');
      const references = await client.query(
        `SELECT
          (SELECT COUNT(*)::int FROM proposals WHERE project_id=$1) AS proposals,
          (SELECT COUNT(*)::int FROM invoices WHERE project_id=$1) AS invoices,
          (SELECT COUNT(*)::int FROM tasks WHERE project_id=$1) AS tasks,
          (SELECT COUNT(*)::int FROM time_logs WHERE project_id=$1) AS time_logs`,
        [id]
      );
      if (Object.values(references.rows[0] || {}).some(v=>Number(v)>0)) {
        await client.query('ROLLBACK');
        throw new Error('PROJECT_HAS_BUSINESS_RECORDS');
      }
      const result=await client.query('DELETE FROM projects WHERE id=$1',[id]);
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

  private async insertTask(client: { query: (text: string, values?: unknown[]) => Promise<any> }, projectId: string, task: ProjectTask): Promise<void> {
    const assigneeUserId = await resolveAssigneeUserId(client, task.assignedTo);
    await client.query(
      `INSERT INTO tasks (id,project_id,title,description,status,priority,assignee_user_id,due_date,metadata,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [task.id, projectId, task.title, task.description || null, task.status, task.priority || 'medium', assigneeUserId, task.dueDate || null,
       JSON.stringify({ ...taskMetadata(task), assignedTo: task.assignedTo || '' }), task.createdAt, task.createdAt]
    );
  }
}

export const postgresProjectRepository = new PostgresProjectRepository();
