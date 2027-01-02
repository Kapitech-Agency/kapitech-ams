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
  assert.match(s,/journalInspectionId\|\|registerSaving\|\|refreshing/);
  assert.match(s,/<CustomSelect stable withinDrawer value=\{String\(line.accountCode/);
});

test('account directory is date-independent and a failed custom source is not counted as empty',async()=>{
  const s=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const c=s.slice(s.indexOf("case 'chart-of-accounts': {"),s.indexOf("case 'revenue':"));
  assert.match(c,/accountsUnavailable\?'—':allCustomAccounts.length/);
  assert.match(c,/accountsUnavailable \? \[\] : allCustomAccounts/);
  assert.match(c,/slug="finance-accounts-search"/);
  assert.doesNotMatch(c,/AdminComponentPeriodControl|matchesDate/);
  assert.match(c,/Default accounts remain fixed/);
  assert.match(s,/useLiveRefresh\(\['finance','projects','clients'\]/);
});

test('accounting drawers use the canonical section/field grid and preserve all existing fields',async()=>{
  const s=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const editor=s.slice(s.indexOf('const renderRegisterEditor = () =>'),s.indexOf('const navigationRole'));
  assert.match(editor,/accountingEditor = \['chart-of-accounts','journal-entry','monthly-closing','balance-sheet-opening'\]/);
  assert.match(editor,/ams-drawer-form-section/);
  assert.match(editor,/ams-drawer-field-grid/);
  assert.match(editor,/\['code','name'\]/);
  assert.match(editor,/\['accountType','normalBalance'\]/);
  assert.match(editor,/\['description'\],\['description'\],true/);
  assert.match(editor,/\['date','reference','description','projectId'\]/);
  assert.match(editor,/\['period','status','checklistItem'\]/);
  assert.match(editor,/\['pic','date'\]/);
  assert.match(editor,/\['notes'\],\['notes'\],true/);
  assert.match(editor,/editor.type==='journal-entry'\?'Save draft'/);
  assert.match(editor,/stableDrawer=\{supplierEditor\}/);
  assert.match(editor,/stable=\{supplierEditor\}/);
  assert.match(editor,/submitRegisterForm\(event\)/);
  assert.match(editor,/registerEditorDirty/);
  assert.match(editor,/size="2xl"/);
  assert.match(editor,/journalLines\.length <= 2/);
  assert.match(editor,/journalLines\.length >= 100/);
  assert.match(editor,/ams-accounting-balance-status/);
  assert.match(editor,/const balanced = Math\.round\(debitTotal\*100\)===Math\.round\(creditTotal\*100\)/);
  const detail=s.slice(s.indexOf('{journalInspectionId && (() =>'),s.indexOf('{renderRegisterEditor()}'));
  assert.match(detail,/journal-details-summary/);
  assert.match(detail,/journal-details-lines/);
  assert.match(detail,/journal-details-source/);
  assert.match(detail,/ams-drawer-field-grid/);
  assert.match(detail,/record\.payload\.debitTotal/);
  assert.match(detail,/record\.payload\.creditTotal/);
  assert.doesNotMatch(detail,/submitRegisterForm|setPendingConfirmation|api\.finance/);
  const css=await read('src/pages/admin/AmsV2Shell.css');
  assert.match(css,/@container ams-drawer \(min-width:580px\)\{[\s\S]*?ams-accounting-journal-line\{grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\) minmax\(0,1fr\) auto;\}/);
  assert.match(css,/ams-accounting-field-full\{grid-column:1\/-1;\}/);
  assert.match(css,/ams-accounting-line-remove\{width:40px;min-width:40px;height:40px;min-height:40px;padding:0;\}/);
});
