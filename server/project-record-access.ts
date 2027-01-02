import type {StoredUser} from './db.ts';
import {getPostgresPool} from './postgres.ts';
import {getDataSourceMode} from './data-source.ts';
import {getDatabase} from './db.ts';

export type ProjectRecordScope={all:boolean;userId:string;identities:readonly string[]};
type Identity={id:string;username?:string;name?:string;email?:string};
const key=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';
const identityKeys=(user:Identity)=>[user.id,user.username,user.email,user.name].map(key).filter(Boolean);
export function canManageProjectPortfolio(user:StoredUser|undefined):boolean{
 if(!user)return false;
 if(user.stakeholderType==='Master'||user.id==='usr_root_admin')return true;
 return Boolean(user.permissions?.canManageProjects)&&['Executive','Project_Manager'].includes(user.stakeholderType);
}
export function buildProjectRecordScope(user:StoredUser,directory:readonly Identity[]):ProjectRecordScope{
 const candidates=new Set(identityKeys(user));
 const identities=[...candidates].filter(candidate=>{
  const matching=[...new Set(directory.filter(row=>identityKeys(row).includes(candidate)).map(row=>row.id))];
  return matching.length===1&&matching[0]===user.id;
 });
 return {all:canManageProjectPortfolio(user),userId:user.id,identities};
}
export async function projectRecordScope(user:StoredUser):Promise<ProjectRecordScope>{
 if(canManageProjectPortfolio(user))return {all:true,userId:user.id,identities:[]};
 if(getDataSourceMode()==='postgres'){
  const candidates=identityKeys(user);
  const {rows}=await getPostgresPool().query<Identity>(`SELECT id,username,name,email FROM users WHERE
   lower(trim(id))=ANY($1::text[]) OR lower(trim(username))=ANY($1::text[]) OR lower(trim(name))=ANY($1::text[]) OR lower(trim(email))=ANY($1::text[])`,[candidates]);
  return buildProjectRecordScope(user,rows);
 }
 return buildProjectRecordScope(user,getDatabase().users||[]);
}
export function isTaskAssignedToScope(task:any,scope:ProjectRecordScope):boolean{
 if(!task||!scope.userId)return false;
 // Canonical explicit null never grants access through stale metadata.
 for(const field of ['assigneeUserId','assignee_user_id','assignedToId','assigneeId']){
  if(Object.hasOwn(task,field))return String(task[field]||'')===scope.userId;
 }
 return [task.assignedTo,task.assignee].some(v=>scope.identities.includes(key(v)));
}
export function isProjectMember(project:any,scope:ProjectRecordScope):boolean{
 if(!project)return false;
 if(Number(project.executionPlanVersion||0)>0||project.sourceContractId)return project.teamLeadUserId===scope.userId||project.teamMemberUserIds?.includes(scope.userId)||Array.isArray(project.resourceAllocations)&&project.resourceAllocations.some((r:any)=>r?.memberId===scope.userId);
 return [project.teamLead,project.owner,...(Array.isArray(project.teamMembers)?project.teamMembers:[])].some(v=>scope.identities.includes(key(v)))||
  Array.isArray(project.resourceAllocations)&&project.resourceAllocations.some((r:any)=>r?.memberId===scope.userId);
}
export function canReadProjectRecord(project:any,scope:ProjectRecordScope):boolean{
 return scope.all||isProjectMember(project,scope)||(Array.isArray(project?.tasks)&&project.tasks.some((t:any)=>isTaskAssignedToScope(t,scope)));
}
export function scopedTaskRecord(task:any):any{
 const {id,slug,title,description,projectId,projectName,assignee,assigneeUserId,assigneeName,assignedTo,reporter,priority,status,dueDate,estimatedHours,actualHours,createdAt,updatedAt}=task;
 return {id,slug,title,description,projectId,projectName,assignee,assigneeUserId,assigneeName,assignedTo,reporter,priority,status,dueDate,estimatedHours,actualHours,createdAt,updatedAt,
  dependencyIds:Array.isArray(task.dependencyIds)?task.dependencyIds:[],milestoneId:task.milestoneId,executionVersion:task.executionVersion,dependencyBlocked:Boolean(task.dependencyBlocked),
  tags:(Array.isArray(task.tags)?task.tags:[]).filter((tag:unknown)=>typeof tag==='string'),
  subtasks:(Array.isArray(task.subtasks)?task.subtasks:[]).map(({id,title,completed}:any)=>({id,title,completed}))};
}
export function scopedProjectRecord(project:any,scope:ProjectRecordScope):any{
 if(scope.all)return project;
 const {id,slug,name,title,clientCompany,serviceCategory,status,health,progressPercent,startDate,targetEndDate,teamLead,techStack,repositoryUrl,figmaUrl,liveStagingUrl,notes,createdAt,updatedAt}=project;
 return {id,slug,name,title,clientCompany,serviceCategory,status,health,progressPercent,startDate,targetEndDate,teamLead,
  teamMembers:(Array.isArray(project.teamMembers)?project.teamMembers:[]).filter((x:unknown)=>typeof x==='string'),
  techStack:(Array.isArray(techStack)?techStack:[]).filter((x:unknown)=>typeof x==='string'),repositoryUrl,figmaUrl,liveStagingUrl,notes,createdAt,updatedAt,budgetRestricted:true,
  tasks:(Array.isArray(project.tasks)?project.tasks:[]).filter((t:any)=>isTaskAssignedToScope(t,scope)).map(scopedTaskRecord),
  milestones:(Array.isArray(project.milestones)?project.milestones:[]).map(({id,title,dueDate,completed}:any)=>({id,title,dueDate,completed})),
  resourceAllocations:(Array.isArray(project.resourceAllocations)?project.resourceAllocations:[]).filter((r:any)=>r.memberId===scope.userId).map(({memberId,memberName,allocationPercent,startDate,endDate}:any)=>({memberId,memberName,allocationPercent,startDate,endDate}))};
}
export const filterProjectRecords=(projects:any[],scope:ProjectRecordScope)=>scope.all?projects:projects.filter(p=>canReadProjectRecord(p,scope)).map(p=>scopedProjectRecord(p,scope));
export const filterTaskRecords=(tasks:any[],scope:ProjectRecordScope)=>scope.all?tasks:tasks.filter(t=>isTaskAssignedToScope(t,scope)).map(scopedTaskRecord);
export const filterTimeLogRecords=(logs:any[],scope:ProjectRecordScope)=>scope.all?logs:logs.filter(l=>String(l?.userId||'')===scope.userId);

export function assertContributorProjectPatch(patch:Record<string,unknown>,scope:ProjectRecordScope){
 if(!scope.all&&Object.keys(patch).some(k=>!['status','health','progressPercent','notes','updatedAt'].includes(k)))throw Error('PROJECT_SCOPE_DENIED');
}
