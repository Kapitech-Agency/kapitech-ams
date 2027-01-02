import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const read = (path: string) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Client Billing owns its register period and currency controls without changing global display preferences', async () => {
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  const workspace = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  assert.match(source, /FinanceWorksheetSections label="Quotation workspace" controls=\{billingControls\}/);
  assert.match(source, /FinanceWorksheetSections label="Client billing workspace" controls=\{billingControls\}/);
  assert.match(source, /aria-label="Transaction currency" value=\{currency\} onChange=\{selectBillingRecordCurrency\}/);
  assert.match(source, /recordCurrencyKey = billingWorkspace \? 'ams-billing-record-currency'/);
  assert.match(source, /sessionStorage\.setItem\(recordCurrencyKey, next\)/);
  assert.match(source, /if \(localRecordCurrency\) return;\s*const handleCurrencyChange/);
  assert.match(workspace, /activeGroup\.key !== 'receivables' && activeGroup\.key !== 'reports' && !\['expenses','accounts-payable','vendors'/);
  assert.match(source, /scopeLabel=\{isProposalWorkspace \? 'Created dates' : section === 'review' \? 'Retainer issue dates' : 'Invoice issue dates'\}/);
});

test('Quotation form retains native document currency through preview and existing save payload; no unused starting amount', async () => {
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  assert.match(source, /const \[quotationCurrency, setQuotationCurrency\] = useState<CurrencyCode>\(currency\)/);
  assert.match(source, /setQuotationCurrency\(quotation\.currency\)/);
  assert.match(source, /const printQuotationDraft = \(\) => \{[\s\S]*?currency: quotationCurrency,/);
  assert.match(source, /const saveQuotation = async[\s\S]*?currency: quotationCurrency,/);
  assert.match(source, /aria-label="Quotation currency" value=\{quotationCurrency\}/);
  assert.doesNotMatch(source, /finance-quotation-amount|quotationAmount/);
  assert.match(source, /formatNativeAmount\(quotationPreviewTotals\.total, quotationCurrency, false\)/);
  assert.match(source, /api\.proposals\.update\(editingQuotation\.id, payload\)/);
  assert.match(source, /api\.proposals\.create\(payload\)/);
});

test('Billing review distinguishes unavailable, zero and no denominator; Billing drawers use scoped stable focus', async () => {
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  const review = source.slice(source.indexOf('const invoiceSummary ='), source.indexOf('const trendUnavailable'));
  assert.doesNotMatch(review, /sparkline=/);
  assert.match(review, /ytdInvoiced>0/);
  assert.match(source, /const billingMetricValue = \(value: number\) => billingMetricsUnavailable \? '—'/);
  assert.match(source, /No billed retainer value/);
  assert.match(source, /No tax provision recorded/);
  assert.match(source, /<DropdownPortal open anchorRef=\{quotationActionAnchor\}/);
  assert.match(source, /useLiveRefresh\(\['finance','sales','clients','projects'\]/);
  for (const form of ['quotation','invoice','payment']) assert.match(source, new RegExp('id="finance-' + form + '-form"[\\s\\S]{0,350}className="ams-billing-editor'));
  const css = await read('src/pages/admin/AmsV2Shell.css');
  assert.match(await read('src/index.css'), /border-color:var\(--ams-focus-color\) !important;\s*outline:none !important; outline-offset:0 !important; box-shadow:none !important/);
});

test('Invoice refresh is failure-specific and Expense register refresh is automatic', async () => {
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  const invoice = source.slice(source.indexOf('<FinanceWorksheetSections label="Client billing workspace"'), source.indexOf('slug="finance-invoice-ledger"'));
  assert.match(invoice, /invoiceSourceUnavailable && <DashboardControl[^>]*[\s\S]*?Retry invoices/);
  const expenses = source.slice(source.indexOf("financeView === 'income-expenses' ? ("), source.indexOf('slug="finance-income-expenses-ledger"'));
  assert.doesNotMatch(expenses, /refreshing \? 'Refreshing' : 'Refresh'/);
  assert.doesNotMatch(expenses, /Retry invoices/);
});
