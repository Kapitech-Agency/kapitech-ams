import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const read = (path: string) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('supplier bills and contract-linked payments retain their independent record sources and shared register controls', async () => {
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const view = source.slice(source.indexOf("case 'accounts-payable': {"), source.indexOf("case 'project-finance': {"));
  assert.match(view, /getRegisterRecords\('vendor-bill'\)/);
  assert.match(view, /getRegisterRecords\('vendor-bill-payment'\)/);
  assert.match(view, /slug="finance-supplier-bills-search"[^\n]*actions=\{<AdminComponentPeriodControl scopeLabel="Bill dates" matchDesktopWidth \/>\}/);
  assert.match(view, /slug="finance-supplier-contract-search"[^\n]*actions=\{<AdminComponentPeriodControl scopeLabel="Contract dates" matchDesktopWidth \/>\}/);
  assert.match(view, /rows=\{billsUnavailable \|\| paymentsUnavailable \? \[\] : scheduleRows\}/);
  assert.match(view, /label="Supplier obligations" showLabel=\{false\}/);
  assert.match(view, /label="Supplier workspace" showLabel=\{false\}/);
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
  assert.match(vendors, /formatNativeAmount\(vendor.hourlyRate, vendor.currency/);
  assert.match(vendors, /if \(supplierDirty\) setDiscardSupplier\(true\)/);
  assert.match(vendors, /Discard unsaved changes\?/);
});


test('spending worksheet search and register share the same full-width edge and spacing tokens', async () => {
  const toolbar = await read('src/components/admin/AdminFilterToolbar.tsx');
  assert.match(toolbar, /\{\(hasFilters \|\| p.actions\) && <div (?:ref=\{controlsRef\} )?className="ams-filter-toolbar-controls"/);
  const vendors = await read('src/pages/admin/AdminVendors.tsx');
  const embedded = vendors.indexOf('{embedded && directoryFilters}');
  const register = vendors.indexOf('<VendorDirectorySurface embedded=');
  assert.ok(embedded > 0 && register > embedded && vendors.indexOf('{!embedded && directoryFilters}') < register);
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  for (const register of ['finance-income-expenses-ledger', 'finance-vendor-payments-ledger']) {
    assert.ok(source.indexOf('slug="' + register + '-filters"') < source.indexOf('slug="' + register + '" featureSlug='));
  }
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(css, /ams-finance-spend-workspace \.ams-filter-toolbar\{padding:0;margin:0 0 var\(--ams-v2-grid-gap\);gap:var\(--ams-v2-content-gap\)/);
  assert.match(css, /ams-finance-spend-workspace \.ams-filter-toolbar-search\{height:var\(--dashboard-control-height,36px\)/);
  assert.match(css, /ams-finance-spend-editor\{gap:var\(--ams-space-16,16px\)/);
});
