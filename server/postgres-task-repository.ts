import {createInlineTaskTime,replayInlineTaskTime} from './postgres-task-time-handoff.ts';
import {managedProject,taskWorkflowManaged,validateTaskGraph,makeTaskFingerprint,refreshProjectTaskProgress} from './project-execution-workflow.ts';
import {isProjectMember,isTaskAssignedToScope,type ProjectRecordScope} from './project-record-access.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

type Row = Record<string, any>;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {};
const iso = (v: Date | string): string => v instanceof Date ? v.toISOString() : new Date(v).toISOString();
const date = (v: unknown): string => v == null ? '' : v instanceof Date ? [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-') : String(v).slice(0, 10);

function mapTask(row: Row): Record<string, unknown> {
  const metadata = obj(row.metadata);
  return {
    ...metadata,
    executionVersion:Number(metadata.executionVersion||0)||(managedProject(row.project_metadata)?1:0),
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    projectId: row.project_id ?? '',
    projectName: String(metadata.projectName ?? ''),
    assignee: String(metadata.assignee ?? metadata.assignedTo ?? row.assignee_user_id ?? ''),
    assigneeUserId: typeof row.assignee_user_id === 'string' ? row.assignee_user_id : null,
    assigneeName: typeof row.assignee_display_name==='string' ? row.assignee_display_name : undefined,
    reporter: String(metadata.reporter ?? ''),
    priority: row.priority || 'medium',
    status: row.status,
    dueDate: date(row.due_date),
    estimatedHours: Number(metadata.estimatedHours ?? 0),
    actualHours: Number(metadata.actualHours ?? 0),
    tags: Array.isArray(metadata.tags) ? metadata.tags : [],
    subtasks: Array.isArray(metadata.subtasks) ? metadata.subtasks : [],
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

async function resolveAssigneeUserId(client: { query: (text: string, values?: unknown[]) => Promise<any> }, value: unknown): Promise<string | null> {
  const candidate = String(value ?? '').trim();
  if (!candidate) return null;
  const result = await client.query(
    'SELECT id FROM users WHERE status = $2 AND (id = $1 OR lower(username) = lower($1) OR lower(name) = lower($1)) ORDER BY (id=$1) DESC LIMIT 2',
    [candidate, 'active']
  );
  if (!result.rows[0]?.id || (result.rows.length>1&&String(result.rows[0].id)!==candidate)) throw new Error('ASSIGNEE_NOT_FOUND');
  return String(result.rows[0].id);
}

function taskMetadata(task: Record<string, unknown>): Record<string, unknown> {
  const {
    id, title, description, projectId, projectName, assignee, reporter, priority, status, dueDate,
    createdAt, updatedAt, estimatedHours, actualHours, tags, subtasks, ...rest
  } = task;
  return { ...rest, projectName, assignee, reporter, estimatedHours, actualHours, tags, subtasks };
}

export class PostgresTaskRepository {
  async list(): Promise<Record<string, unknown>[]> {
    const result = await getPostgresPool().query('SELECT t.*,p.metadata AS project_metadata,u.name AS assignee_display_name FROM tasks t LEFT JOIN projects p ON p.id=t.project_id LEFT JOIN users u ON u.id=t.assignee_user_id ORDER BY t.created_at DESC');
    const tasks=(result.rows as Row[]).map(mapTask);
    const byId=new Map(tasks.map(task=>[task.id,task]));
    return tasks.map(task=>({...task,dependencyBlocked:Array.isArray(task.dependencyIds)&&task.dependencyIds.some(id=>byId.get(id)?.status!=='done')}));

  }

  async findById(id: string): Promise<Record<string, unknown> | null> {
    const result = await getPostgresPool().query('SELECT t.*,u.name AS assignee_display_name FROM tasks t LEFT JOIN users u ON u.id=t.assignee_user_id WHERE t.id = $1 LIMIT 1', [id]);
    return result.rows[0] ? mapTask(result.rows[0]) : null;
  }

  async create(task: Record<string, unknown>, audit?: AuditEntry,scope?:ProjectRecordScope): Promise<Record<string, unknown>> {
    const now = typeof task.createdAt === 'string' ? task.createdAt : new Date().toISOString();
    const projectId = typeof task.projectId === 'string' && task.projectId ? task.projectId : null;
    return withPostgresTransaction(async client => {
      let projectContext:any=null;
      if (projectId) {
        const project = await client.query('SELECT * FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
        if (!project.rows[0]) throw new Error('Project not found.');
        const row=project.rows[0];projectContext={...row.metadata,status:row.status,startDate:date(row.start_date),targetEndDate:date(row.end_date)};

        if(scope&&!scope.all){
          const row=project.rows[0], metadata=row.metadata||{};
          const own=await client.query('SELECT id FROM tasks WHERE project_id=$1 AND assignee_user_id=$2 LIMIT 1 FOR SHARE',[projectId,scope.userId]);
          if(!own.rows[0]&&!isProjectMember({...metadata,teamLead:metadata.teamLead??row.owner},scope))throw Error('PROJECT_SCOPE_DENIED');
        }
      }
      const assigneeUserId = await resolveAssigneeUserId(client, task.assignee);
      if(scope&&!scope.all&&(!projectId||assigneeUserId!==scope.userId))throw Error('TASK_SCOPE_DENIED');
      const fingerprint=makeTaskFingerprint(task);
      if(task.requestId){
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[String(task.id)]);
        const existing=(await client.query('SELECT * FROM tasks WHERE id=$1 FOR UPDATE',[task.id])).rows[0];
        if(existing){if(existing.metadata?.creationFingerprint!==fingerprint)throw Error('TASK_REQUEST_CONFLICT');return mapTask(existing);}
      }
      if(managedProject(projectContext)&&['review','completed'].includes(projectContext.status))throw Error('TASK_PROJECT_REVIEW_LOCKED');
      if(projectContext&&taskWorkflowManaged(projectContext,task)){
        const tasks=(await client.query('SELECT * FROM tasks WHERE project_id=$1 FOR UPDATE',[projectId])).rows.map(mapTask);
        validateTaskGraph(projectContext,tasks,{...task,assigneeUserId});
      }else if(Number(task.executionVersion)>0){validateTaskGraph(null,[],{...task,assigneeUserId});}
      if(task.requestId)task.creationFingerprint=fingerprint;
      await client.query(
        `INSERT INTO tasks (id,project_id,title,description,status,priority,assignee_user_id,due_date,metadata,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          task.id, projectId, task.title, task.description || null, task.status, task.priority || 'medium',
          assigneeUserId, task.dueDate || null, JSON.stringify(taskMetadata(task)), now, task.updatedAt || now
        ]
      );
      if (projectId) {
        await refreshProjectTaskProgress(client,projectId);
      }
      const result = await client.query('SELECT * FROM tasks WHERE id = $1', [task.id]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapTask(result.rows[0]);
    });
  }

  async update(id: string, patch: Record<string, unknown>, audit?: AuditEntry,scope?:ProjectRecordScope,inline?:{required:boolean;input:unknown;actorId:string}): Promise<Record<string, unknown> | null> {
    return withPostgresTransaction(async client => {
      const currentSnapshot = await client.query('SELECT project_id, updated_at FROM tasks WHERE id = $1 LIMIT 1', [id]);
      if (!currentSnapshot.rows[0]) return null;
      const currentProjectId = currentSnapshot.rows[0].project_id ? String(currentSnapshot.rows[0].project_id) : null;
      const requestedProjectId = typeof patch.projectId === 'string' && patch.projectId ? patch.projectId : currentProjectId;
      const contexts=new Map<string,any>();
      const projectIds = Array.from(new Set([currentProjectId, requestedProjectId].filter((value): value is string => Boolean(value)))).sort();
      for (const projectId of projectIds) {
        const project = await client.query('SELECT * FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
        if (!project.rows[0]) throw new Error('Project not found.');
        const row=project.rows[0];contexts.set(projectId,{...row.metadata,status:row.status,startDate:date(row.start_date),targetEndDate:date(row.end_date)});
      }
      const currentResult = await client.query('SELECT * FROM tasks WHERE id = $1 FOR UPDATE', [id]);
      if (!currentResult.rows[0]) return null;
      const current = mapTask(currentResult.rows[0]);
      for(const context of contexts.values()){if(managedProject(context)&&['review','completed'].includes(context.status))throw Error('TASK_PROJECT_REVIEW_LOCKED');}
      if(scope&&!scope.all){
        if(!isTaskAssignedToScope(current,scope))return null;
        if(patch.projectId!==undefined&&String(patch.projectId||'')!==String(current.projectId||''))throw Error('TASK_MOVE_SCOPE_DENIED');
      }
      if(inline?.input&&await replayInlineTaskTime(client,id,inline.actorId,inline.input))return current;
      const handover=Boolean(currentProjectId&&current.status!=='review'&&current.status!=='done'&&(patch.status==='review'||patch.status==='done')&&currentResult.rows[0].assignee_user_id===inline?.actorId);
      if(inline?.required&&handover&&!inline.input)throw Error('TASK_TIME_ENTRY_REQUIRED');
      if(inline?.input&&!handover)throw Error('TASK_TIME_SCOPE_DENIED');
      if (patch.updatedAt && iso(currentResult.rows[0].updated_at) !== patch.updatedAt) {
        throw new Error('Task has been modified since it was loaded. Refresh and retry.');
      }
      const next: Record<string, unknown> = { ...current, ...patch, id, updatedAt: new Date(Math.max(Date.now(),Date.parse(String(current.updatedAt))+1)).toISOString() };
      const governed=taskWorkflowManaged(currentProjectId?contexts.get(currentProjectId):null,current)||patch.dependencyIds!==undefined||patch.milestoneId!==undefined;
      const projectId = typeof next.projectId === 'string' && next.projectId ? next.projectId : null;
      if (projectId && !projectIds.includes(projectId)) {
        const project = await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
        if (!project.rows[0]) throw new Error('Project not found.');
      }
      if (projectId !== (current.projectId ? String(current.projectId) : null)) {
        if(governed||managedProject(projectId?contexts.get(projectId):null)||current.dependencyIds&&Array.isArray(current.dependencyIds)&&current.dependencyIds.length)throw Error('TASK_PROJECT_MOVE_FORBIDDEN');
        const logs = await client.query('SELECT COUNT(*)::int AS count FROM time_logs WHERE task_id=$1',[id]);
        if (Number(logs.rows[0]?.count || 0) > 0) throw new Error('TASK_PROJECT_MOVE_FORBIDDEN');
      }
      const assigneeUserId = patch.assignee===undefined?currentResult.rows[0].assignee_user_id:await resolveAssigneeUserId(client,next.assignee);
      if(scope&&!scope.all&&assigneeUserId!==scope.userId)throw Error('TASK_SCOPE_DENIED');
      if(governed||managedProject(projectId?contexts.get(projectId):null)){
        const tasks=projectId?(await client.query('SELECT * FROM tasks WHERE project_id=$1 FOR UPDATE',[projectId])).rows.map(mapTask):[];
        validateTaskGraph(projectId?contexts.get(projectId):null,tasks,{...next,assigneeUserId},current);
      }
      if(inline?.input&&handover&&audit)await createInlineTaskTime(client,currentResult.rows[0],inline.actorId,inline.input,audit);
      await client.query(
        `UPDATE tasks
         SET project_id=$2,title=$3,description=$4,status=$5,priority=$6,assignee_user_id=$7,due_date=$8,metadata=$9,updated_at=$10
         WHERE id=$1`,
        [id, projectId, next.title, next.description || null, next.status, next.priority || 'medium',
         assigneeUserId, next.dueDate || null, JSON.stringify(taskMetadata(next)), next.updatedAt]
      );
      if (currentProjectId) {
        await refreshProjectTaskProgress(client,currentProjectId);
      }
      if (projectId && projectId !== currentProjectId) {
        await refreshProjectTaskProgress(client,projectId);
      }
      const result = await client.query('SELECT * FROM tasks WHERE id = $1', [id]);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapTask(result.rows[0]);
    });
  }

  async delete(id: string, audit?: AuditEntry,scope?:ProjectRecordScope): Promise<boolean> {
    return withPostgresTransaction(async client => {
      const snapshot = await client.query('SELECT project_id FROM tasks WHERE id=$1 LIMIT 1',[id]);
      if (!snapshot.rows[0]) return false;
      const projectId = snapshot.rows[0].project_id ? String(snapshot.rows[0].project_id) : null;
      if (projectId) {
        const project = await client.query('SELECT id,status,metadata FROM projects WHERE id=$1 FOR UPDATE',[projectId]);
        if (!project.rows[0]) return false;
        if(managedProject(project.rows[0].metadata)&&['review','completed'].includes(project.rows[0].status))throw Error('TASK_PROJECT_REVIEW_LOCKED');
      }
      const current = await client.query('SELECT id,project_id,assignee_user_id FROM tasks WHERE id=$1 FOR UPDATE',[id]);
      if (!current.rows[0]||(scope&&!scope.all&&current.rows[0].assignee_user_id!==scope.userId)) return false;
      if((await client.query('SELECT 1 FROM project_delivery_reviews WHERE revision_task_id=$1',[id])).rowCount)throw Error('TASK_DEPENDENCY_IN_USE');
      if(projectId){
        const linked=(await client.query("SELECT id FROM tasks WHERE project_id=$1 AND metadata->'dependencyIds' ? $2 LIMIT 1 FOR SHARE",[projectId,id])).rows[0];if(linked)throw Error('TASK_DEPENDENCY_IN_USE');
      }
      const references = await client.query('SELECT COUNT(*)::int AS count FROM time_logs WHERE task_id=$1',[id]);
      if (Number(references.rows[0]?.count || 0) > 0) {
        throw new Error('TASK_HAS_TIME_LOGS');
      }
      const result = await client.query('DELETE FROM tasks WHERE id=$1',[id]);
      if (result.rowCount === 1 && projectId) {
        await refreshProjectTaskProgress(client,projectId);
      }
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return result.rowCount === 1;
    });
  }
}

export const postgresTaskRepository = new PostgresTaskRepository();
