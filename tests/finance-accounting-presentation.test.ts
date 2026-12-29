import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const read=(path:string)=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('accounting exposes a single closing month, actual checklist fields and authoritative validation',async()=>{
  const s=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const c=s.slice(s.indexOf("case 'monthly-closing': {"),s.indexOf("case 'project-allocation': {"));
  assert.match(c,/stable matchAnchorWidth required/);
  assert.match(c,/closingUnavailable\?'Unavailable':locked\?'Closed':'Open'/);
  assert.match(c,/record\?\.payload\.pic/);
  assert.match(c,/record\?\.payload\.date/);
  assert.match(c,/record\?\.payload\.notes/);
  assert.match(c,/disabled=\{closingUnavailable\|\|locked\|\|completed!==WORKBOOK_CLOSING_ITEMS\.length\|\|registerSaving\}/);
  assert.match(c,/financeBankingUrl\('reconciliation'\)/);
  assert.match(c,/The server performs the final checks/);
});

test('journal review uses complete paginated source queue, scope-specific controls and no assumed FX',async()=>{
  const s=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const j=s.slice(s.indexOf("case 'journal': {"),s.indexOf("case 'annual-summary': {"));
  assert.match(j,/buildFinanceSourceJournalDrafts/);
  assert.doesNotMatch(j,/\.slice\(0,50\)/);
  assert.match(j,/sourceQueueUnavailable\?\[\]:journalSources/);
  assert.match(j,/row\.skipped\?'—':formatMoney\(row\.amount\)/);
  assert.match(j,/scopeLabel="Source dates" matchDesktopWidth/);
  assert.match(j,/scopeLabel="Journal dates" matchDesktopWidth/);
  assert.match(j,/canManageFinanceRecords && !sourceQueueUnavailable/);
  assert.match(j,/setJournalInspectionId\(record.id\)/);
  const drawer=s.slice(s.indexOf('{journalInspectionId && (() =>'),s.indexOf('{renderRegisterEditor()}'));
  assert.match(drawer,/record\.payload\.lines/);
  assert.match(drawer,/record\.payload\.sourceId/);
  assert.match(drawer,/Read-only saved journal lines/);
  assert.doesNotMatch(drawer,/api\.finance|setPendingConfirmation|openRegisterForm/);
  assert.match(s,/!journalInspectionId && !registerSaving && !refreshing/);
  assert.match(s,/<CustomSelect stable value=\{String\(line.accountCode/);
});

test('account directory is date-independent and a failed custom source is not counted as empty',async()=>{
  const s=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const c=s.slice(s.indexOf("case 'chart-of-accounts': {"),s.indexOf("case 'revenue':"));
  assert.match(c,/accountsUnavailable\?'—':allCustomAccounts.length/);
  assert.match(c,/accountsUnavailable \? \[\] : allCustomAccounts/);
  assert.match(c,/slug="finance-accounts-search"/);
  assert.doesNotMatch(c,/AdminComponentPeriodControl|matchesDate/);
  assert.match(c,/Default accounts remain fixed/);
  assert.match(s,/activeGroup.key !== 'accounting'/);
});
