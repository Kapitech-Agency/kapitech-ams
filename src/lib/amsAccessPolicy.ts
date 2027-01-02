// Explicit Kapitech access profiles. Display labels are never authority.
export const ACCESS_LEVELS = ['Super Admin','Admin','Executive','Staff','Technical'] as const;
export type AccessLevel = typeof ACCESS_LEVELS[number];
const deny = {
  canViewFinancials:false, canManageInvoices:false, canApproveBudgets:false,
  canManageCrm:false, canManageProjects:false, canManageKanbanTasks:false,
  canManageClients:false, canManageVendors:false, canManageCmsContent:false,
  canAccessServerAndApi:false, canRunDataMigration:false,
  canViewSecurityAuditLogs:false, canManageAdminAccounts:false,
};
type Permissions = typeof deny;
type Division = 'Management'|'Engineering'|'Design'|'Finance'|'Operations';
type StakeholderType = 'Master'|'Executive'|'Project_Manager'|'Operations'|'IT_Technical';
const operational: Partial<Permissions> = {canViewFinancials:true,canManageCrm:true,canManageProjects:true,canManageKanbanTasks:true,canManageClients:true,canManageVendors:true,canManageCmsContent:true};
const assigned: Partial<Permissions> = {canManageProjects:true,canManageKanbanTasks:true};
function profile(accessLevel:AccessLevel, division:Division, stakeholderType:StakeholderType, grants:Partial<Permissions>){
 return {accessLevel,division,stakeholderType,permissions:{...deny,...grants}};
}
export const ACCESS_PROFILES = {
 'CEO':profile('Super Admin','Management','Master',Object.fromEntries(Object.keys(deny).map(k=>[k,true]))),
 'AMS Administration':profile('Super Admin','Management','Master',{...operational,canAccessServerAndApi:true,canRunDataMigration:true,canViewSecurityAuditLogs:true,canManageAdminAccounts:true}),
 'CTO':profile('Admin','Engineering','Executive',operational),
 'Executive Project':profile('Admin','Operations','Executive',operational),
 'Project Manager':profile('Executive','Operations','Project_Manager',{canManageCrm:true,canManageProjects:true,canManageKanbanTasks:true,canManageClients:true,canManageVendors:true}),
 'Associate Project Manager':profile('Executive','Operations','Operations',assigned),
 'Head of Finance':profile('Executive','Finance','Operations',{canViewFinancials:true,canManageInvoices:true,...assigned}),
 'Chief People Officer':profile('Executive','Operations','Operations',{}),
 // Scoped sales and CMS grants are explicitly checked by their own routes,
 // not by broad CRM/CMS permissions.
 'Sales Officer':profile('Staff','Operations','Operations',{}),
 'Creative Staff':profile('Staff','Design','Operations',assigned),
 'IT Development Staff':profile('Staff','Engineering','Operations',assigned),
 'Creative Director':profile('Executive','Design','Operations',assigned),
 'Designer':profile('Staff','Design','Operations',assigned),
 'Developer':profile('Staff','Engineering','Operations',assigned),
 'Systems Engineer':profile('Technical','Engineering','IT_Technical',{}),
} as const;
export type BusinessRole = keyof typeof ACCESS_PROFILES;
export function accessProfile(level:unknown, role:unknown){
 if(typeof role!=='string'||!Object.hasOwn(ACCESS_PROFILES,role))return undefined;
 const selected=ACCESS_PROFILES[role as BusinessRole];
 return selected.accessLevel===level?selected:undefined;
}
export function businessRolesForLevel(level:AccessLevel):BusinessRole[]{
 return (Object.keys(ACCESS_PROFILES) as BusinessRole[]).filter(role=>ACCESS_PROFILES[role].accessLevel===level);
}
export function displayAccessIdentity(user:{role:string;stakeholderType?:string;accessLevel?:AccessLevel;businessRole?:BusinessRole;id?:string}){
 if(user.accessLevel&&user.businessRole&&accessProfile(user.accessLevel,user.businessRole))return {level:user.accessLevel,role:user.businessRole,reviewRequired:false};
 if(user.id==='usr_root_admin')return {level:'Super Admin',role:'AMS Administration',reviewRequired:true};
 const roles:Record<string,string>={'Tier 1: Top Management / Sponsor':'Management','Stakeholder Executive':'Executive','Financial Officer':'Finance Officer','Tier 2: Project Manager (PM)':'Project Manager','Tier 3: Operational Staff':'Operational Staff','Teknisi IT / Systems Engineer':'Systems Engineer','Tier 4: Internal IT / System Administrator':'Systems Administrator'};
 const levels:Record<string,AccessLevel>={Master:'Super Admin',Executive:'Executive',Project_Manager:'Executive',Operations:'Staff',IT_Technical:'Technical'};
 return {level:levels[user.stakeholderType||'']||'Unclassified',role:roles[user.role]||user.role,reviewRequired:true};
}
