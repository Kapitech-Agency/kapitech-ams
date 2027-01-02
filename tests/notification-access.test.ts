import assert from 'node:assert/strict';
import test from 'node:test';
import { canViewNotification, getHiddenNotificationTypes,getRecipientOnlyNotificationTypes } from '../server/notification-access.ts';

function user(overrides: Record<string, unknown> = {}): any {
  return {
    id: 'user-a',
    stakeholderType: 'Operations',
    status: 'active',
    permissions: {
      canViewFinancials: false,
      canManageInvoices: false,
      canApproveBudgets: false,
      canManageCrm: false,
      canManageProjects: false,
      canManageKanbanTasks: false,
      canManageClients: false,
      canManageVendors: false,
      canManageCmsContent: false,
      canAccessServerAndApi: false,
      canRunDataMigration: false,
      canViewSecurityAuditLogs: false,
      canManageAdminAccounts: false
    },
    ...overrides
  };
}

test('Notification visibility matches module permissions and recipients', () => {
  assert.equal(canViewNotification(user({ permissions: { ...user().permissions, canManageCrm: true } }), { type: 'lead' }), true);
  assert.equal(canViewNotification(user(), { type: 'lead' }), false);
  assert.equal(canViewNotification(user({ permissions: { ...user().permissions, canViewFinancials: true } }), { type: 'finance' }), true);
  assert.equal(canViewNotification(user(), { type: 'finance' }), false);
  assert.equal(canViewNotification(user({ permissions: { ...user().permissions, canManageProjects: true } }), { type: 'approval' }), true);
  assert.equal(canViewNotification(user(), { type: 'approval' }), false);
  assert.equal(canViewNotification(user(), { type: 'system' }), true);

  assert.equal(canViewNotification(user(), { type: 'system', recipientUserId: 'user-b' }), false);
  assert.equal(canViewNotification(user(), { type: 'system', recipientUserId: 'user-a' }), true);
  assert.equal(canViewNotification(user({ stakeholderType: 'Master' }), { type: 'finance' }), true);
});

test('Hidden notification type list drives the bulk-read exclusion set', () => {
  assert.deepEqual(getHiddenNotificationTypes(user()).sort(), ['approval','finance','lead','owner-approval','project','recruitment']);
  assert.deepEqual(
    getHiddenNotificationTypes(user({ permissions: { ...user().permissions, canManageCrm: true } })).sort(),
    ['approval','finance','owner-approval','project','recruitment']
  );
  assert.deepEqual(
    getHiddenNotificationTypes(user({ permissions: { ...user().permissions, canViewFinancials: true } })).sort(),
    ['approval','lead','owner-approval','project','recruitment']
  );
  assert.deepEqual(getHiddenNotificationTypes(user({ stakeholderType: 'Master' })), ['owner-approval']);
});

test('Assigned Sales and staff only receive recipient-bound activity notifications',()=>{const sales=user({accessLevel:'Staff',businessRole:'Sales Officer'});assert.equal(canViewNotification(sales,{type:'lead'}),false);assert.equal(canViewNotification(sales,{type:'lead',recipientUserId:'user-a'}),true);assert.ok(getRecipientOnlyNotificationTypes(sales).includes('lead'));assert.equal(canViewNotification(user({stakeholderType:'Master'}),{type:'approval',title:'Finance review required',recipientUserId:'user-a'}),false);});

test('Head of Finance secondary Sales notifications are assigned and active-only',()=>{
 const grant=user({accessLevel:'Executive',businessRole:'Head of Finance',permissions:{...user().permissions,canAccessAssignedSales:true,canViewFinancials:true}});
 assert.equal(canViewNotification(grant,{type:'lead',recipientUserId:'user-a'}),true);
 assert.equal(canViewNotification(grant,{type:'lead',recipientUserId:'user-b'}),false);
 assert.equal(canViewNotification(grant,{type:'lead'}),false);
 assert.ok(getRecipientOnlyNotificationTypes(grant).includes('lead'));
 assert.equal(canViewNotification({...grant,status:'suspended'},{type:'lead',recipientUserId:'user-a'}),false);
 assert.equal(canViewNotification({...grant,businessRole:'Chief People Officer'},{type:'lead',recipientUserId:'user-a'}),false);
 assert.equal(canViewNotification({...grant,permissions:{...grant.permissions,canAccessAssignedSales:false}},{type:'lead',recipientUserId:'user-a'}),false);
});
