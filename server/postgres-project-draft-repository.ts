import type {PoolClient} from 'pg';
import type {AgencyProject,ProjectResourceAllocation} from '../src/lib/projectStore.ts';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';
import {resolveActiveIdentity} from './project-execution-workflow.ts';
import crypto from 'node:crypto';
const text=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';
const day=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const link=(raw:unknown)=>{const v=text(raw,1000);if(!v)return '';try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?v:'';}catch{return '';}};
export type ProjectDraftPayload={
 name:string;clientId:string;serviceCategory:string;scope:string;deliverables:string;startDate:string;targetEndDate:string;teamLeadUserId:string;budget:string;resourceNeeds:string;
 milestones:{id:string;title:string;dueDate:string;completed:false}[];techStack:string;repositoryUrl:string;figmaUrl:string;liveStagingUrl:string;
 peopleOfficerId:string;allocations:ProjectResourceAllocation[];
};
export function normalizeProjectCreationDraft(raw:any):ProjectDraftPayload{
 const r=raw&&typeof raw==='object'?raw:{};
 return {name:text(r.name,200),clientId:text(r.clientId,120),serviceCategory:text(r.serviceCategory,120),scope:text(r.scope,4000),deliverables:text(r.deliverables,4000),
 startDate:text(r.startDate,10),targetEndDate:text(r.targetEndDate,10),teamLeadUserId:text(r.teamLeadUserId,120),budget:text(r.budget,40),resourceNeeds:text(r.resourceNeeds,3000),
 milestones:Array.isArray(r.milestones)?r.milestones.slice(0,50).map((m:any)=>({id:text(m?.id,120),title:text(m?.title,200),dueDate:text(m?.dueDate,10),completed:false})):[],
 techStack:text(r.techStack,1200),repositoryUrl:link(r.repositoryUrl),figmaUrl:link(r.figmaUrl),liveStagingUrl:link(r.liveStagingUrl),peopleOfficerId:text(r.peopleOfficerId,120),
 allocations:Array.isArray(r.allocations)?r.allocations.slice(0,50).map((a:any)=>({memberId:text(a?.memberId,120),memberName:'',allocationPercent:Number(a?.allocationPercent),startDate:text(a?.startDate,10),endDate:text(a?.endDate,10)})):[]};
}
export async function saveProjectCreationDraft(id:string,ownerId:string,version:number,raw:unknown,audit:AuditEntry){
 if(!/^pdr_[A-Za-z0-9_-]{16,100}$/.test(id)||!Number.isInteger(version)||version<0)throw Error('PROJECT_DRAFT_INPUT_INVALID');
 const payload=normalizeProjectCreationDraft(raw);
 return withPostgresTransaction(async db=>{
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['project-draft:'+id]);
  const old=(await db.query('SELECT * FROM project_creation_drafts WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(old&&old.owner_user_id!==ownerId)throw Error('PROJECT_DRAFT_NOT_FOUND');
  if(old?.state==='submitted')throw Error('PROJECT_DRAFT_SUBMITTED');
  if(Number(old?.version||0)!==version){
    if(old&&version===0&&JSON.stringify(normalizeProjectCreationDraft(old.payload))===JSON.stringify(payload))return old;
    throw Error('PROJECT_DRAFT_VERSION_CONFLICT');
  }
  const {rows}=await db.query("INSERT INTO project_creation_drafts(id,owner_user_id,payload) VALUES($1,$2,$3::jsonb) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,version=project_creation_drafts.version+1,updated_at=NOW() RETURNING *",[id,ownerId,JSON.stringify(payload)]);
  await postgresAuditLogRepository.appendWithinTransaction(db,audit);return rows[0];
 });
}
export async function listProjectCreationDrafts(ownerId:string){
 const {rows}=await getPostgresPool().query("SELECT id,version,payload,updated_at FROM project_creation_drafts WHERE owner_user_id=$1 AND state='draft' ORDER BY updated_at DESC,id LIMIT 200",[ownerId]);return rows;
}
export async function buildProjectFromDraft(db:PoolClient,id:string,p:ProjectDraftPayload):Promise<AgencyProject>{
 if(!p.name||!p.clientId||!p.serviceCategory||!p.scope||!p.deliverables||!p.teamLeadUserId||!day(p.startDate)||!day(p.targetEndDate)||p.targetEndDate<p.startDate||!/^\d{1,12}(?:\.\d{1,2})?$/.test(p.budget)||Number(p.budget)>100000000000)throw Error('PROJECT_DRAFT_REQUIRED_FIELDS');
 const client=(await db.query('SELECT id,name,company,email FROM clients WHERE id=$1 FOR SHARE',[p.clientId])).rows[0];
 const owner=await resolveActiveIdentity(db,p.teamLeadUserId);
 if(!client||!owner||owner.id!==p.teamLeadUserId)throw Error('PROJECT_DRAFT_SOURCE_INVALID');
 const now=new Date().toISOString();
 return {...{id,name:p.name,clientId:client.id,clientName:client.name,clientCompany:client.company||client.name,clientEmail:client.email||'',serviceCategory:p.serviceCategory,status:'planning' as const,budget:Number(p.budget),progressPercent:0,startDate:p.startDate,targetEndDate:p.targetEndDate,teamLead:owner.name,teamLeadUserId:owner.id,teamMemberUserIds:[],teamMembers:[],resourceAllocations:[],executionPlanVersion:1,techStack:p.techStack.split(',').map(x=>x.trim()).filter(Boolean).slice(0,50),milestones:p.milestones,tasks:[],repositoryUrl:p.repositoryUrl||undefined,figmaUrl:p.figmaUrl||undefined,liveStagingUrl:p.liveStagingUrl||undefined,notes:'Scope: '+p.scope+'\nDeliverables: '+p.deliverables+(p.resourceNeeds?'\nResource needs: '+p.resourceNeeds:''),createdAt:now,updatedAt:now},draftCreationId:id.replace(/^proj_/,'')} as AgencyProject;
}
export async function issueDraftAllocationDirective(db:PoolClient,project:AgencyProject,p:ProjectDraftPayload,actor:string,audit:AuditEntry){
 if(!p.peopleOfficerId&&!p.allocations.length)return null;
 if(!p.peopleOfficerId||!p.allocations.length)throw Error('PROJECT_DRAFT_ALLOCATION_REQUIRED');
 const allowed=(await db.query("SELECT id FROM users WHERE id=$1 AND status='active' AND ((access_level='Admin' AND business_role='Executive Project') OR (access_level='Super Admin' AND business_role='CEO')) FOR SHARE",[actor])).rows[0];
 const people=(await db.query("SELECT id FROM users WHERE id=$1 AND status='active' AND access_level='Executive' AND business_role='Chief People Officer' FOR SHARE",[p.peopleOfficerId])).rows[0];
 if(!allowed||!people)throw Error('PROJECT_DRAFT_DIRECTIVE_DENIED');
 const allocations:ProjectResourceAllocation[]=[];
 for(const a of p.allocations){const user=await resolveActiveIdentity(db,a.memberId);if(!user||user.id!==a.memberId||!Number.isFinite(a.allocationPercent)||a.allocationPercent<=0||a.allocationPercent>100||!day(a.startDate)||!day(a.endDate)||a.startDate<project.startDate||a.endDate>project.targetEndDate||a.endDate<a.startDate)throw Error('PROJECT_DRAFT_ALLOCATION_INVALID');allocations.push({...a,memberName:user.name});}
 const id='directive_'+crypto.randomUUID();
 await db.query('INSERT INTO resource_allocation_directives(id,project_id,requester_id,assignee_id,expected_project_version,allocations) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[id,project.id,actor,p.peopleOfficerId,project.updatedAt,JSON.stringify(allocations)]);
 await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'RESOURCE_DIRECTIVE_CREATED',details:'Project allocation directive issued with draft submission.'});return id;
}
