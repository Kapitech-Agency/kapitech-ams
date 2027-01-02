import test from 'node:test';
import assert from 'node:assert/strict';
import {ACCESS_PROFILES,accessProfile,businessRolesForLevel,displayAccessIdentity} from '../src/lib/amsAccessPolicy.ts';
test('Kapitech profiles require the exact access level and business role pair',()=>{
 for(const [role,profile] of Object.entries(ACCESS_PROFILES)){
  assert.equal(accessProfile(profile.accessLevel,role),profile);
  assert.equal(accessProfile(profile.accessLevel==='Staff'?'Admin':'Staff',role),undefined);
 }
 assert.equal(accessProfile('Super Admin','__proto__'),undefined);
 assert.equal(accessProfile('Admin','Stakeholder Executive'),undefined);
 assert.deepEqual(businessRolesForLevel('Technical'),['Systems Engineer']);
});
test('operational administrators have read-only finance and no sensitive system permissions',()=>{
 for(const role of ['CTO','Executive Project'] as const){
  const p=ACCESS_PROFILES[role].permissions;
  assert.equal(p.canViewFinancials,true);assert.equal(p.canManageInvoices,false);
  assert.equal(p.canApproveBudgets,false);assert.equal(p.canManageAdminAccounts,false);
 }
 const f=ACCESS_PROFILES['Head of Finance'].permissions;
 assert.equal(f.canManageInvoices,true);assert.equal(f.canApproveBudgets,false);
 for(const role of ['Sales Officer','Creative Staff','IT Development Staff','Chief People Officer'] as const){
  const p=ACCESS_PROFILES[role].permissions;
  assert.equal(p.canViewFinancials,false);assert.equal(p.canManageInvoices,false);
  assert.equal(p.canApproveBudgets,false);assert.equal(p.canManageAdminAccounts,false);
 }
});
test('legacy identity display never represents an inferred canonical assignment',()=>{
 assert.deepEqual(displayAccessIdentity({id:'usr_root_admin',role:'Tier 1: Top Management / Sponsor',stakeholderType:'Master'}),{level:'Super Admin',role:'AMS Administration',reviewRequired:true});
 assert.equal(displayAccessIdentity({role:'CEO',stakeholderType:'Operations'}).reviewRequired,true);
 assert.equal(displayAccessIdentity({role:'CTO',accessLevel:'Admin',businessRole:'CTO'}).reviewRequired,false);
});

import {isFinanceApprovalOwner,mayRecordFinance} from '../server/finance-owner-authority.ts';
import type {StoredUser} from '../server/db.ts';
test('finance owner is bound by server identity, not role or master privilege',()=>{
 const owner={id:'fixture-ceo',status:'active',stakeholderType:'Master',accessLevel:'Super Admin',businessRole:'CEO'} as const;
 assert.equal(isFinanceApprovalOwner(owner,'fixture-ceo'),true);
 assert.equal(isFinanceApprovalOwner(owner,'wrong-id'),false);
 assert.equal(isFinanceApprovalOwner({...owner,status:'suspended'},'fixture-ceo'),false);
 assert.equal(isFinanceApprovalOwner({...owner,businessRole:'AMS Administration'},'fixture-ceo'),false);
 assert.equal(isFinanceApprovalOwner({...owner,accessLevel:undefined},'fixture-ceo'),false);
 for(const role of Object.keys(ACCESS_PROFILES) as Array<keyof typeof ACCESS_PROFILES>){
  const p=ACCESS_PROFILES[role];
  const user={...p,businessRole:role,status:'active',id:'fixture'} as StoredUser;
  assert.equal(mayRecordFinance(user),role==='Head of Finance');
 }
});

import {getAmsRole,canAccessAmsRoute,getNavigationGroupsForRole} from '../src/lib/amsNavigationAccess.ts';
test('explicit business roles get separated UI navigation without master inheritance',()=>{
 for(const role of ['CTO','Executive Project','Head of Finance','Chief People Officer','Sales Officer','Creative Staff','IT Development Staff','Systems Engineer'] as const){
  const p=ACCESS_PROFILES[role],nav=getAmsRole({...p,businessRole:role,role});
  assert.notEqual(nav,'Admin');
  assert.equal(canAccessAmsRoute(nav,'/admin/settings'),false);
  assert.equal(canAccessAmsRoute(nav,'/admin/finance'),['CTO','Executive Project','Head of Finance'].includes(role));
  for(const item of getNavigationGroupsForRole(nav).flatMap(g=>g.items)){const url=new URL(item.to,'https://example.test');assert.ok(canAccessAmsRoute(nav,url.pathname,url.search));}
 }
});
