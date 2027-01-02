import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {normalizeNotifications,filterNotifications,markConfirmedNotificationsRead,notificationDateGroup,formatNotificationTime,notificationDestination} from '../src/lib/notificationPresentation';
const now=new Date('2026-12-30T01:00:00Z');
test('notification presentation uses authoritative per-user read flag, stable newest sorting and valid dates',()=>{
  const items=normalizeNotifications([
    {id:'older',title:'Older',type:'project',severity:'warning',createdAt:'2026-12-29T14:00:00Z',read:false,readAt:'2026-12-29T15:00:00Z'},
    {id:'recent',title:'Recent',type:'finance',severity:'critical',timestamp:'2026-12-30T00:59:00Z',read:true,isRead:false},
    {id:'undated',title:'Unknown',type:'unknown',createdAt:'bad',read:false},
    {id:'recent',title:'Duplicate'},
    {title:'No persisted identity'},
    null
  ]);
  assert.deepEqual(items.map(i=>i.id),['recent','older','undated']);
  assert.equal(items[0].isRead,true);
  assert.equal(items[1].isRead,false,'server current-user read overrides other fields');
  assert.equal(items[2].createdAt,null);
  assert.equal(items[2].category,'other');
  assert.equal(items[2].severity,'info');
  assert.deepEqual(filterNotifications(items,'unread').map(i=>i.id),['older','undated']);
  assert.deepEqual(filterNotifications(items,'priority').map(i=>i.id),['recent','older']);
  const acknowledged=markConfirmedNotificationsRead(items,['older']);
  assert.equal(acknowledged[1].isRead,true);
  assert.equal(items[1].isRead,false,'immutable read state before server confirmation');
  assert.equal(acknowledged[2].isRead,false);
});
test('date grouping uses WIB calendar boundaries, never a fabricated timestamp',()=>{
  assert.equal(notificationDateGroup('2026-12-29T17:01:00Z',now),'today');
  assert.equal(notificationDateGroup('2026-12-29T16:59:00Z',now),'yesterday');
  assert.equal(notificationDateGroup('2026-12-28T16:59:00Z',now),'earlier');
  assert.equal(notificationDateGroup('invalid',now),'undated');
  assert.equal(formatNotificationTime('2026-12-29T17:01:00Z','en',now),'00:01');
  assert.equal(formatNotificationTime(null,'id',now),'Tanggal tidak tercatat');
  assert.equal(formatNotificationTime('invalid','en',now),'Date not recorded');
});
test('only known authorized canonical internal destinations are actionable',()=>{
  assert.equal(notificationDestination('/admin/inbox','Admin'),'/admin/inbox');
  assert.equal(notificationDestination('/admin/inbox?view=client','Finance'),'/admin/inbox?view=client');
  assert.equal(notificationDestination('/admin/inbox','Creative'),null);
  assert.equal(notificationDestination('/admin/finance?tab=project-finance','PM'),'/admin/finance?tab=project-finance');
  assert.equal(notificationDestination('/admin/finance?tab=banking','PM'),null);
  for(const url of ['/admin/approvals','/admin/login','/admin/does-not-exist','/admin/team?preview=people-profiles','/admin/finance?action=create-invoice','/admin/projects?create=1','/admin/inbox?redirect=https://attacker.example','https://attacker.example/admin/inbox','//attacker.example/admin/inbox','/admin/../not-admin','/admin/\\attacker.example']) assert.equal(notificationDestination(url,'Admin'),null,url);
  assert.equal(notificationDestination('/admin/inbox',null),null);
});
test('center retains real API reads and mutations, reconciles failures, and provides filterable bounded feed',()=>{
  const component=readFileSync('src/components/admin/AdminNotificationCenter.tsx','utf8');
  const css=readFileSync('src/components/admin/AdminNotificationCenter.css','utf8');
  assert.match(component,/api\.notifications\.getAll\(\)/);
  assert.match(component,/normalizeNotifications\(res\.data\.notifications\)/);
  assert.match(component,/if \(result\.success\) \{setItems\(previous=>markConfirmedNotificationsRead\(previous,ids\)\)/);
  assert.match(component,/else setActionMessage\(t\('Read status could not be confirmed/);
  assert.match(component,/writingRef\.current = false;\s*setPending\(null\);\s*void refresh\(true\)/);
  assert.match(component,/error \? t\('No matching notifications in the last loaded feed/);
  assert.match(component,/filterNotifications\(items,filter\)/);
  assert.match(component,/filterOptions: .*NotificationFilter/);
  assert.match(component,/filtered\.slice\(0,limit\)/);
  assert.match(component,/setLimit\(value=>value\+PAGE_SIZE\)/);
  assert.match(component,/api\.notifications\.getAll\(nextCursor\)/);
  assert.match(component,/counts\?\.unread/);
  assert.match(component,/aria-labelledby="ams-notification-title"/);
  assert.match(component,/stableGeometry/);
  assert.match(component,/api\.notifications\.markAllRead\(\)/);
  assert.doesNotMatch(component,/kept locally for this session|sampleNotifications|dangerouslySetInnerHTML/);
  assert.match(css,/\.ams-notification-list\{\s*min-height:0;max-height:min\(58dvh,28rem\);overflow-y:auto/);
  assert.match(css,/\.ams-notification-center\{[\s\S]*?max-height:inherit/);
});
