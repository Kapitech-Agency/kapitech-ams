import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import { SETTINGS_GROUPS, visibleSettingsGroups, worksheetHref, resolveSettingsWorksheet, searchSettings, settingsFieldSections, type SettingsCapabilities, type SettingsTabKey } from '../src/lib/settingsCatalog';
import { canAccessAmsRoute } from '../src/lib/amsNavigationAccess';
const admin:SettingsCapabilities={canAccessServer:true,canManageAdminAccounts:true,canViewAuditLogs:true,mfaSetupRequired:false};
test('ten settings groups and every worksheet have unique canonical deep links and meaningful layouts',()=>{
  const groups=visibleSettingsGroups(admin);
  assert.equal(groups.length,10);
  assert.deepEqual(groups.map(g=>g.key),['organization','master-data','modules','workflow','finance','documents','security','notifications','integrations','system']);
  assert.equal(groups.flatMap(g=>g.worksheets).length,51);
  const urls=new Set<string>();
  for(const group of groups) for(const worksheet of group.worksheets){
    const href=worksheetHref(group,worksheet);
    assert.ok(!urls.has(href),href);urls.add(href);
    const url=new URL(href,'https://ams.kapitech.local');
    assert.equal(url.pathname,'/admin/settings');
    assert.ok(canAccessAmsRoute('Admin',url.pathname,url.search));
    const tab=(url.searchParams.get('tab')??'overview') as SettingsTabKey;
    const match=resolveSettingsWorksheet(groups,url.searchParams,tab);
    assert.equal(match?.group.key,group.key,href);
    assert.equal(match?.worksheet.key,worksheet.key,href);
    if(worksheet.layout==='form'||worksheet.layout==='register')assert.ok((worksheet.fields?.length??0)>=4,worksheet.label);
    if(worksheet.layout==='register'||worksheet.layout==='history')assert.ok((worksheet.columns?.length??0)>=4,worksheet.label);
    if(worksheet.layout!=='existing')assert.ok(worksheet.scope,worksheet.label);
  }
});
test('preview search is permission scoped; an MFA enrollment can never resolve a configuration preview',()=>{
  const mfa=visibleSettingsGroups({...admin,mfaSetupRequired:true});
  assert.deepEqual(mfa.flatMap(g=>g.worksheets.map(w=>w.key)),['mfa']);
  assert.equal(resolveSettingsWorksheet(mfa,new URLSearchParams('tab=security&settingsGroup=security&worksheet=account-lifecycle'),'security')?.worksheet.key,'mfa');
  assert.deepEqual(searchSettings(mfa,'Exchange Rates'),[]);
  const audit=visibleSettingsGroups({canAccessServer:false,canManageAdminAccounts:false,canViewAuditLogs:true,mfaSetupRequired:false});
  assert.deepEqual(audit.flatMap(g=>g.worksheets.map(w=>w.key)),['audit']);
  assert.equal(resolveSettingsWorksheet(audit,new URLSearchParams('tab=audit&settingsGroup=organization&worksheet=company-profile'),'audit')?.worksheet.key,'audit');
  const noAccount=visibleSettingsGroups({...admin,canManageAdminAccounts:false});
  assert.deepEqual(noAccount.find(g=>g.key==='security')?.worksheets.map(w=>w.key),['mfa']);
  assert.ok(searchSettings(visibleSettingsGroups(admin),'exchange').some(r=>r.worksheet.key==='currency'));
  assert.ok(searchSettings(visibleSettingsGroups(admin),'start time').some(r=>r.worksheet.key==='business-calendar'));
});
test('legacy settings URLs retain their owners, no new route permission is introduced',()=>{
  const groups=visibleSettingsGroups(admin);
  for(const [query,tab,key] of [
    ['tab=overview','overview','status'],['tab=overview&system=migrations','overview','migrations'],['tab=audit','audit','audit'],['tab=profile','security','mfa'],['tab=rbac','security','roles'],['tab=integrations&integration=kopra-h2h','integrations','kopra-h2h']
  ] as const) assert.equal(resolveSettingsWorksheet(groups,new URLSearchParams(query),tab)?.worksheet.key,key);
});
test('configuration dispositions are read-only; notification configuration uses only the existing safe contract',async()=>{
  const code=await fs.readFile(new URL('../src/components/admin/SettingsConfigurationWorkspace.tsx',import.meta.url),'utf8');
  const previews=code.slice(code.indexOf('export const SettingsConfigurationWorkspace'),code.indexOf('type ChannelSettings'));
  assert.match(previews,/Policy not configured/);
  assert.match(previews,/api\.system\.effectiveSettings\(key\)/);
  assert.match(previews,/Current system rules/);
  assert.doesNotMatch(previews,/<input|<textarea|<CustomSelect|<Drawer|Save settings|localStorage|sessionStorage|api\.(?!system\.effectiveSettings)/);
  const channels=code.slice(code.indexOf('export function NotificationChannelsWorkspace'));
  assert.match(channels,/api.notifications.getSettings\(/);
  assert.match(channels,/if\(!authorized\|\|!draft\|\|!confirm\|\|saving\)return/);
  assert.match(channels,/api.notifications.updateSettings\(/);
  assert.doesNotMatch(channels,/telegramBotToken|type="password"|api\.notifications\.send/);
});

test('every settings form and register has intentional sections and retains every original field exactly once',()=>{
  const worksheets=SETTINGS_GROUPS.flatMap(g=>g.worksheets).filter(w=>w.fields?.length);
  assert.equal(worksheets.length,35);
  for(const worksheet of worksheets){
    const sections=settingsFieldSections(worksheet);
    assert.ok(sections.length>=2,worksheet.key);
    assert.ok(sections.every(section=>section.title&&section.description&&section.fields.length),worksheet.key);
    const all=sections.flatMap(section=>section.fields);
    assert.equal(all.length,worksheet.fields!.length,worksheet.key);
    assert.deepEqual(all.map(field=>field.label).sort(),worksheet.fields!.map(field=>field.label).sort(),worksheet.key);
  }
});
test('all Settings native text controls and right drawers use the same rounded, neutral-focus geometry',async()=>{
  const base=new URL('../src/',import.meta.url);
  const page=await fs.readFile(new URL('pages/admin/AdminSettings.tsx',base),'utf8');
  const workspace=await fs.readFile(new URL('components/admin/SettingsConfigurationWorkspace.tsx',base),'utf8');
  const style=await fs.readFile(new URL('pages/admin/AdminSettingsWorkspace.css',base),'utf8');
  for(const code of [page,workspace]){
    const controls=[...code.matchAll(/<(?:input|textarea)\b[\s\S]*?\/>/g)].map(match=>match[0]).filter(tag=>!/type="(?:checkbox|radio|hidden|file)"/.test(tag));
    assert.ok(controls.length>=4);
    assert.ok(controls.every(control=>control.includes('ams-control')));
  }
  assert.match(style,/border-radius:var\(--radius-control,8px\)/);
  assert.match(style,/input\.ams-control\s*\{[\s\S]*?height:40px; min-height:40px/);
  assert.match(style,/textarea\.ams-control\s*\{[\s\S]*?min-height:88px/);
  assert.match(await fs.readFile(new URL('index.css',base),'utf8'), /border-color:var\(--ams-focus-color\) !important;\s*outline:none !important; outline-offset:0 !important; box-shadow:none !important/);
  assert.match(page,/size="xl"\s+slug="settings-add-account-drawer"/);
  assert.match(page,/SettingsEditorSection title="Account identity"[\s\S]*?SettingsEditorSection title="Role & permissions"[\s\S]*?SettingsEditorSection title="Account security"/);
  assert.match(page,/CustomSelect stable withinDrawer aria-label="Access level"/);
  assert.match(page,/CustomSelect stable withinDrawer aria-label="Business role"/);
  assert.match(page,/SettingsEditorSection title="Event summary"[\s\S]*?SettingsEditorSection title="Actor & origin"[\s\S]*?SettingsEditorSection title="Recorded details"/);
  assert.doesNotMatch(workspace,/settings-preview-drawer-/);
  assert.match(workspace,/Configuration requirements/);
  assert.match(workspace,/SettingsEditorSection title="Email notifications"[\s\S]*?SettingsEditorSection title="Telegram notifications"/);
  assert.match(workspace,/settingsFieldSections\(worksheet\)/);
});
