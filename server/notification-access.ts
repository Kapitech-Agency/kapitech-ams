import {isFinanceApprovalOwner} from './finance-owner-authority.ts';
import {canManageProjectPortfolio} from './project-record-access.ts';
import {canManageApplicants,isRecruitmentNotification} from './applicant-access.ts';
import type { StoredUser } from './db.ts';

export type NotificationAccessRecord = {
  type?: unknown;
  title?:unknown;
  linkUrl?:unknown;
  recipientUserId?: unknown;
};

function hasPermission(user: StoredUser, permission: keyof StoredUser['permissions']): boolean {
  return user.stakeholderType === 'Master' || Boolean(user.permissions?.[permission]);
}

export function canViewNotification(user: StoredUser, notification: NotificationAccessRecord): boolean {
  const recipientUserId = notification.recipientUserId == null ? '' : String(notification.recipientUserId);
  if (recipientUserId && recipientUserId !== user.id) return false;

  if(isRecruitmentNotification(notification))return canManageApplicants(user);
  const type = String(notification.type || '').toLowerCase();
  if(String(notification.title||'')==='Finance review required')return Boolean(recipientUserId&&isFinanceApprovalOwner(user));
  switch (type) {
    case 'finance':
      return hasPermission(user, 'canViewFinancials') || hasPermission(user, 'canManageInvoices');
    case 'lead':
      return hasPermission(user, 'canManageCrm')||Boolean(recipientUserId&&user.accessLevel==='Staff'&&user.businessRole==='Sales Officer');
    case 'project':
      return canManageProjectPortfolio(user)||Boolean(recipientUserId&&(user.permissions?.canManageProjects||user.permissions?.canManageKanbanTasks||user.businessRole==='Chief People Officer'));
    case 'approval':
      return hasPermission(user, 'canApproveBudgets') || hasPermission(user, 'canManageProjects');
    default:
      return true;
  }
}

export function getHiddenNotificationTypes(user: StoredUser): string[] {
  const hidden: string[] = [];
  if (!hasPermission(user, 'canViewFinancials') && !hasPermission(user, 'canManageInvoices')) hidden.push('finance');
  if (!hasPermission(user, 'canManageCrm')&&user.businessRole!=='Sales Officer') hidden.push('lead');
  if (!canManageProjectPortfolio(user)&&!user.permissions?.canManageProjects&&!user.permissions?.canManageKanbanTasks&&user.businessRole!=='Chief People Officer')hidden.push('project');
  if(!isFinanceApprovalOwner(user))hidden.push('owner-approval');
  if (!hasPermission(user, 'canApproveBudgets') && !hasPermission(user, 'canManageProjects')) hidden.push('approval');
  if(!canManageApplicants(user))hidden.push('recruitment');
  return hidden;
}

export function getRecipientOnlyNotificationTypes(user:StoredUser):string[]{const types:string[]=[];if(user.businessRole==='Sales Officer')types.push('lead');if(!canManageProjectPortfolio(user))types.push('project');return types;}
