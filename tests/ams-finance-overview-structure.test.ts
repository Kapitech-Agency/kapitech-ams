import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');

test('Finance Executive Summary separates selected-period measures from current receivable balances', async () => {
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const start = source.indexOf('const renderSummary = (dashboard: boolean) =>');
  const end = source.indexOf('const openVendorContractEditor', start);
  assert.ok(start >= 0 && end > start, 'Finance summary renderer must remain bounded');
  const summary = source.slice(start, end);
  assert.ok(summary.includes("data-ams-feature-slug={dashboard ? 'finance-dashboard-workspace' : 'finance-executive-summary-workspace'}"));
  assert.ok(summary.includes('Reporting period: {dashboardPeriodLabel}'));
  assert.ok(summary.includes('expensesRecordedInPeriod'));
  assert.ok(summary.includes('getInvoiceDate(invoice) >= dashboardRange.startDate && getInvoiceDate(invoice) <= dashboardRange.endDate'));
  assert.ok(summary.includes("value: !dashboardRange || (invoiceSourceError && idrInvoices.length === 0) ? 'Unavailable' : formatDisplayMoney(billedInPeriod)"));
  assert.ok(summary.includes('clientPaymentsInPeriod'));
  assert.ok(summary.includes('getPaymentRows(invoice)'));
  assert.ok(summary.includes("const expensesInPeriod = dashboardRange"));
  assert.ok(summary.includes("id: 'receivable-snapshot'"));
  assert.ok(summary.includes("label: 'Current outstanding receivables'"));
  assert.ok(summary.includes('Current IDR invoice balances; this is a snapshot, not a period movement.'));
  assert.ok(summary.includes('IDR issued invoices by invoice date for the selected period.'));
  assert.ok(summary.includes('IDR expense records by expense date for the selected period; not posted expense-account activity.'));
});

test('Finance Executive Summary highlights overdue invoices using the existing Finance invoice status rules', async () => {
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const summary = source.slice(source.indexOf('const renderSummary = (dashboard: boolean) =>'), source.indexOf('const openVendorContractEditor'));
  assert.ok(source.includes("import { getEffectiveInvoiceStatus, normalizeFinanceExpense, normalizeFinanceInvoice } from '../../lib/financeStore'"));
  assert.ok(summary.includes("getEffectiveInvoiceStatus(invoice) === 'overdue' && getInvoiceOutstanding(invoice) > 0"));
  assert.ok(summary.includes('title="Items needing attention · overdue invoices"'));
  assert.ok(summary.includes('This exception queue is independent of the selected invoice issue-date period.'));
  const periodContext = summary.indexOf('data-ams-feature-slug="finance-executive-summary-period"');
  const exceptionQueue = summary.indexOf('title="Items needing attention · overdue invoices"');
  const metricStrip = summary.indexOf('<AdminMetricStrip metrics={metrics}');
  const figureDefinitions = summary.indexOf('data-ams-feature-slug="finance-executive-summary-definitions"');
  const recentRegister = summary.indexOf('title="Recent invoice register"');
  assert.ok(periodContext >= 0 && metricStrip > periodContext && exceptionQueue > metricStrip && recentRegister > exceptionQueue && figureDefinitions > recentRegister,
    'Executive Summary should show period context, glance metrics, actionable receivables and the recent register before definitions.');
  assert.ok(summary.includes("formatMoney(getInvoiceOutstanding(invoice), invoice.currency)"));
  assert.ok(summary.includes('const overdueInvoiceRows: TableRow[] = overdueInvoices.map((invoice) => ({'), 'The complete overdue queue should be paginated by FinanceDataTable instead of silently truncating at a fixed row count.');
  assert.ok(summary.includes("navigate('/admin/finance?tab=accounts-receivable')"));
  assert.ok(summary.includes('Invoice source refresh failed. Overdue rows use the last loaded invoice records and may be stale.'));
  assert.ok(summary.includes('Overdue invoice exceptions unavailable because the invoice source did not load.'));
  assert.ok(summary.includes('No overdue invoice balances in the current invoice source.'));
  assert.ok(summary.includes('ams-finance-taskly-lanes'));
  assert.ok(summary.includes('!hasRecordedMovement || !dashboardRange || invoiceSourceError || expenseSourceError'));
  assert.ok(summary.includes('title="Receivables attention"'));
});

test('Finance Executive Summary keeps cash movement and posted profit semantically separate', async () => {
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const summary = source.slice(source.indexOf('const renderSummary = (dashboard: boolean) =>'), source.indexOf('const openVendorContractEditor'));
  assert.ok(summary.includes('Recorded cash movement is shown in Dashboard comparison.'));
  assert.ok(summary.includes('not the same as client payments'));
  assert.ok(summary.includes('not a substitute for posted General Ledger profit or bank reconciliation'));
  assert.ok(summary.includes('title="Selected vs previous period"'));
  assert.ok(summary.includes('Net movement is a proxy and is not a reconciled closing cash balance.'));
});

test('Shared trend preserves the empty plot without representing missing data as zero', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { TrendChart } = await import('../src/components/charts/DashboardCharts');
  const props = {
    primaryLabel: 'Recorded payments',
    ariaLabel: 'Recorded payments by date',
    data: [{ label: 'Jan', primary: 0 }, { label: 'Feb', primary: 0 }],
  };

  for (const data of [[], props.data]) {
    const empty = renderToStaticMarkup(createElement(TrendChart, { ...props, data, emptyState: 'No records' }));
    assert.match(empty, /<svg/);
    assert.match(empty, /<line/);
    assert.match(empty, /No records/);
    assert.doesNotMatch(empty, /ams-trend-chart__primary-line|<table|data-ams-chart-axis/);
  }

  const recordedZero = renderToStaticMarkup(createElement(TrendChart, props));
  assert.match(recordedZero, /ams-trend-chart__primary-line/);
  assert.match(recordedZero, /<table/);
});

test('Trend labels are selectively displayed at fixed CSS text size without dropping exact values', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { TrendChart, trendTickIndexes } = await import('../src/components/charts/DashboardCharts');
  assert.deepEqual(trendTickIndexes(31, 5), [0, 8, 15, 23, 30]);
  assert.deepEqual(trendTickIndexes(31, 2), [0,30]);
  assert.deepEqual(trendTickIndexes(1, 4), [0]);
  const data = Array.from({length:31},(_,i)=>({label:'Jan '+(i+1),primary:i}));
  const html = renderToStaticMarkup(createElement(TrendChart,{data,primaryLabel:'Payments',ariaLabel:'Payments by date',presentation:'maven'}));
  const axis = html.slice(html.indexOf('data-ams-chart-axis="html"'),html.indexOf('pointer-events-none absolute inset-x-3'));
  assert.match(axis,/Jan 1<\/span>/);
  assert.match(axis,/Jan 31<\/span>/);
  assert.ok((axis.match(/Jan [0-9]+/g)||[]).length < 10);
  assert.match(html,/<table/);
  assert.ok(data.every(row=>html.includes(row.label)));
});


test('Finance record controls sit within their owning ledger ahead of the records', async () => {
  const source = await read('src/pages/admin/AdminInvoicing.tsx');
  for (const [panel, filter] of [
    ['finance-records-section', 'finance-records-section-filters'],
    ['finance-invoice-ledger','finance-invoice-ledger-filters']
  ]) {
    const panelStart = source.indexOf('slug="' + panel + '" featureSlug="' + panel + '"');
    const filterStart = source.indexOf('slug="' + filter + '"', panelStart);
    const records = source.indexOf('<AdminDataTableShell embedded>', panelStart);
    assert.ok(panelStart >= 0 && filterStart > panelStart && records > filterStart, panel);
  }
  const expenses = source.indexOf('slug="finance-income-expenses-ledger-filters"');
  const ledger = source.indexOf('slug="finance-income-expenses-ledger" featureSlug="finance-income-expenses-ledger"');
  assert.ok(expenses >= 0 && ledger > expenses && source.indexOf('<AdminDataTableShell embedded>', ledger) > ledger);
});

test('Month-end checklist visualization is based on existing completed controls, not readiness scoring', async () => {
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const branch = source.slice(source.indexOf("case 'monthly-closing':"), source.indexOf("case 'project-allocation':"));
  assert.match(branch, /max=\{WORKBOOK_CLOSING_ITEMS.length\} value=\{completed\}/);
  assert.match(branch, /Checklist completion is not final close readiness/);
  assert.match(branch, /disabled=\{closingUnavailable\|\|locked\|\|completed!==WORKBOOK_CLOSING_ITEMS.length\|\|registerSaving\}/);
});

test('V2 Finance overview uses compact real metric labels and source-aware next actions', async()=>{
  const source=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const summary=source.slice(source.indexOf('const renderSummary = (dashboard: boolean) =>'),source.indexOf('const openVendorContractEditor'));
  assert.match(summary,/By invoice issue date/);
  assert.match(summary,/By recorded payment date/);
  assert.match(summary,/Current balance · all periods/);
  assert.match(summary,/dashboardRange && !invoiceSourceError && !expenseSourceError && !hasRecordedMovement/);
  assert.match(summary,/ams-v2-finance-next-actions/);
  assert.match(summary,/emptyAction=\{!invoiceSourceError/);
  assert.match(summary,/Metric definitions &amp; reporting basis/);
  const ledger=await read('src/pages/admin/AdminInvoicing.tsx');
  assert.match(ledger,/quotationLoading \|\| quotationError \|\| quotations.length>0/);
  assert.match(ledger,/invoiceSourceBlocked \|\| invoices.length>0 \|\| Boolean\(clientContextId\)/);
  assert.match(ledger,/slug="finance-income-expenses-ledger-filters"/);
  assert.match(ledger,/!quotationLoading && !quotationError && quotations.length===0 && canManageProposals/);
  assert.match(ledger,/canManageInvoices && <DashboardControl onClick=\{openExpenseModal\} disabled=\{expenseSourceBlocked\}/);
  assert.match(ledger,/!invoiceSourceBlocked && embeddedReceivablesOnly && invoices.length===0/);
});

test('Finance V2 audit fixes narrow template selectors and keeps warning notes visible', async()=>{
  const finance=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const billing=await read('src/pages/admin/AdminInvoicing.tsx');
  assert.match(finance,/if\(tone==='info'\) return <details/);
  assert.match(finance,/return <AdminModuleNotice tone=\{tone\}/);
  assert.match(finance,/recentInvoices.length > 0 \|\| invoiceSourceError \|\| !dashboardRange \|\| hasRecordedMovement/);
  assert.equal((billing.match(/ams-v2-finance-template-layout/g)||[]).length,2);
  assert.doesNotMatch(billing,/Demo mode keeps the record local/);
  assert.match(billing,/No client invoices are recorded yet/);
  assert.ok(finance.includes('to="/admin/projects?projects=all"'));
});

test('Desktop Finance Overview cards grow to the taller card and pin actions to their shared bottom edge', async () => {
  const styles = await read('src/pages/admin/AmsV2Shell.css');
  const normalized=styles.replace(/\r\n/g,'\n');
  const desktop = normalized.slice(normalized.indexOf('@media(min-width:1100px){\n  .ams-shell.ams-v2 .ams-finance-workspace .ams-finance-taskly-lanes'), normalized.indexOf('.ams-shell.ams-v2 .ams-finance-workspace .ams-data-table-shell--embedded'));
  assert.match(desktop, /grid-template-columns:minmax\(0,1\.9fr\) minmax\(0,1fr\);align-items:stretch/);
  assert.match(desktop, /ams-finance-taskly-lanes>\.ams-shared-panel\{display:flex;flex-direction:column/);
  assert.match(desktop, /ams-admin-panel-header\+div\{flex:1;display:flex;flex-direction:column/);
  assert.match(desktop, /ams-v2-finance-next-actions\{margin-top:auto/);
});
