import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const read = (path: string) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('supplier bills and contract-linked payments retain their independent record sources and shared register controls', async () => {
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const view = source.slice(source.indexOf("case 'accounts-payable': {"), source.indexOf("case 'project-finance': {"));
  assert.match(view, /getRegisterRecords\('vendor-bill'\)/);
  assert.match(view, /getRegisterRecords\('vendor-bill-payment'\)/);
  assert.match(view, /scopeLabel="Bill dates"/);
  assert.match(view, /scopeLabel="Contract dates"/);
  assert.match(view, /rows=\{billsUnavailable \|\| paymentsUnavailable \? \[\] : scheduleRows\}/);
  assert.match(view, /registerRecordActions\('vendor-bill',record/);
  assert.match(view, /embeddedView="vendor-payments"/);
  assert.match(source, /stableDrawer=\{supplierEditor\}/);
  assert.match(source, /activeTab.key==='accounts-payable' && registerAddButton\('vendor-bill','New supplier bill'\)/);
});

test('expense and supplier-payment surfaces keep native record currency independent and source failures explicit', async () => {
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  assert.match(source, /recordCurrencyKey = billingWorkspace \? 'ams-billing-record-currency' : 'ams-expense-record-currency'/);
  assert.match(source, /scopeLabel="Expense dates"/);
  assert.match(source, /scopeLabel="Contract due dates"/);
  assert.match(source, /loading \|\| expenseSourceUnavailable \|\| vendorSourceUnavailable \? "—"/);
  assert.match(source, /openExpenseModal\} disabled=\{expenseSourceBlocked\}/);
  assert.match(source, /Record currency: \{currency\}/);
  assert.match(source, /id="finance-expense-date" value=\{expenseDate\} onChange=\{value => \{ setExpenseDirty\(true\)/);
  assert.match(source, /date: expenseDate,[\s\S]*?currency,\s*\n\s*projectId: expenseProjectId/);
  const vendors = await read('src/pages/admin/AdminVendors.tsx');
  assert.match(vendors, /embedded \? formatNativeAmount\(vendor.hourlyRate, vendor.currency/);
  assert.match(vendors, /embedded && supplierDirty/);
  assert.match(vendors, /Discard unsaved changes\?/);
});
