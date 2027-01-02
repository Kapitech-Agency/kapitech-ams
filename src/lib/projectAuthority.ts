export type PortfolioIdentity={id?:string;stakeholderType?:string;permissions?:{canManageProjects?:boolean;canManageKanbanTasks?:boolean}};
export function hasProjectPortfolioAuthority(user:PortfolioIdentity|null|undefined):boolean {
 if(!user)return false;
 if(user.stakeholderType==='Master'||user.id==='usr_root_admin')return true;
 return Boolean(user.permissions?.canManageProjects)&&['Executive','Project_Manager'].includes(String(user.stakeholderType));
}
export function canRemoveProjectTask(user:PortfolioIdentity|null|undefined):boolean {
 return hasProjectPortfolioAuthority(user)&&Boolean(user?.stakeholderType==='Master'||user?.id==='usr_root_admin'||user?.permissions?.canManageKanbanTasks);
}
