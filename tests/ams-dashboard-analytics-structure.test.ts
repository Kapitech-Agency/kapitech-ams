import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');

test('Dashboard Analytics uses a dedicated readable analytical grid without nested selector tabs', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const styles = await read('src/components/admin/GlobalExecutiveDashboard.css');
  const start = source.indexOf('const AnalyticsView: React.FC');
  const end = source.indexOf('type DashboardCalendarPeriodFilterProps', start);
  assert.ok(start >= 0 && end > start, 'AnalyticsView should be identifiable.');
  const analytics = source.slice(start, end);
  const rowOne = analytics.indexOf('aria-label="Financial and delivery analysis"');
  const financial = analytics.indexOf('data-ams-feature-slug="dashboard-analytics-financial-report"');
  const receivables = analytics.indexOf('data-ams-feature-slug="dashboard-analytics-receivables-report"');
  const rowTwo = analytics.indexOf('aria-label="Sales and receivables analysis"');
  const projects = analytics.indexOf('data-ams-feature-slug="dashboard-analytics-project-status-report"');
  const inquiry = analytics.indexOf('data-ams-feature-slug="dashboard-analytics-inquiry-pipeline-report"');
  assert.ok(rowOne >= 0 && financial > rowOne && projects > financial && rowTwo > projects && receivables > rowTwo && inquiry > receivables,
    'Analytics provides financial/delivery analysis, contextual sales/receivables, and then detailed inquiry charts.');
  assert.match(analytics, /className="min-w-0" data-ams-feature-slug="dashboard-analytics-financial-report"/);
  assert.match(analytics, /className="min-w-0" data-ams-feature-slug="dashboard-analytics-receivables-report"/);
  assert.match(analytics, /className="min-w-0" data-ams-feature-slug="dashboard-analytics-project-status-report"/);
  assert.match(analytics, /className="min-w-0" data-ams-feature-slug="dashboard-analytics-inquiry-pipeline-report"/);
  assert.equal(analytics.includes('data-ams-feature-slug="dashboard-analytics-controls"'), false);
  assert.equal(analytics.includes('aria-label="Analytics report"'), false);
  assert.equal(source.includes('DASHBOARD_ANALYTICS_REPORT_OPTIONS'), false);
  assert.equal(analytics.includes('setReport('), false);
  assert.match(analytics, /title="Outstanding receivables"\s+className="h-full ams-overview-panel"/,
    'Receivables keeps shared panel styling.');
  assert.doesNotMatch(styles, /\.ams-overview-card-row\[aria-label="Financial movement and receivables"\] > section\[data-ams-feature-slug="dashboard-analytics-receivables-report"\] \.ams-overview-panel\s*\{\s*height:\s*auto;/,
    'Avoid legacy per-card forced sizing.');
  assert.ok(analytics.includes('<DashboardCardAction to="/admin/finance?tab=executive-summary"'));
  assert.match(styles, /grid-template-areas:"financial financial" "receivables status" "pipeline pipeline"/);
  assert.ok(styles.includes('.ams-dashboard-analytics-workspace > .ams-overview-card-row'));
  assert.ok(analytics.includes('data-ams-feature-slug="dashboard-analytics-inquiry-pipeline-report"'));
  assert.equal(analytics.includes('dashboard-analytics-kpis'), false);
});

test('Dashboard Analytics financial movement exposes exact values, date windows, and definitions', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const analytics = source.slice(source.indexOf('const AnalyticsView: React.FC'), source.indexOf('type DashboardCalendarPeriodFilterProps'));
  assert.ok(source.includes('startDate: spec.start, endDate: spec.end'), 'Trend buckets need date boundaries for exact-value inspection');
  assert.ok(analytics.includes('aria-label="Exact invoice and expense values by period"'));
  assert.ok(analytics.includes('Selected period total'));
  assert.ok(analytics.includes('Invoices issued · {currency}'));
  assert.ok(analytics.includes('Expenses recorded · {currency}'));
  assert.ok(analytics.includes('Difference · not profit'));
  assert.ok(analytics.includes('Invoice buckets use issue date'));
  assert.ok(analytics.includes('Expense buckets use recorded date'));
  assert.ok(analytics.includes('The difference is an arithmetic comparison, not posted profit'));
  assert.ok(analytics.includes('!financialDataAvailable'));
  assert.ok(analytics.includes('inCurrencyIssuedInvoices.length === 0'));
  assert.ok(analytics.includes('!financialRecordsReturned'));
  assert.ok(analytics.includes('financialTrendHasRecords'));
  assert.ok(analytics.includes('financialTrendHasRecords'));
  assert.ok(analytics.includes('financialTrendEmptyTitle'));
  assert.ok(analytics.includes('financialTrendEmptyDescription'));
  assert.ok(analytics.includes('data={financialChartRows}'));
  assert.ok(analytics.includes('presentation="maven"'));
  assert.ok(analytics.includes('showDataTable={false}'));
  assert.ok(analytics.includes('ams-finance-chart-stage'));
  assert.ok(analytics.includes('className="ams-finance-chart-empty-state"'));
  assert.ok(analytics.includes('View exact period values · {currency}'));
  assert.ok(analytics.includes('tertiary: undefined'));
  assert.ok(analytics.includes('const inCurrencyExpenseRows = expenseRows.filter((row) => String(row.currency || \'IDR\').toUpperCase() === currency)'));
  assert.ok(analytics.includes('const inCurrencyExpenses = inCurrencyExpenseRows.filter(isDashboardExpenseEligible)'));
  assert.ok(analytics.includes('const financialRecordsReturned = inCurrencyIssuedInvoices.length > 0 || inCurrencyExpenses.length > 0'));
  assert.ok(analytics.includes('const selectedCurrencyFinancialRowsReturned = inCurrencyInvoices.length > 0 || inCurrencyExpenseRows.length > 0'));
  assert.ok(analytics.includes('const financialSourceRecordsReturned = invoiceRows.length > 0 || expenseRows.length > 0'));
  assert.ok(analytics.includes('No financial records in selected currency'));
  assert.ok(analytics.includes('selectedCurrencyFinancialRowsReturned'));
  assert.ok(analytics.includes('financialTrendHasRecords'));
  assert.ok(analytics.includes('const receivableInvoices = inCurrencyIssuedInvoices'));
  assert.ok(analytics.includes('const receivables = receivableInvoices.reduce((sum, invoice) => sum + getInvoiceOutstanding(invoice), 0)'));
  assert.ok(analytics.includes('const openInvoiceCount = receivableInvoices.filter((invoice) => getInvoiceOutstanding(invoice) > 0).length'));
  assert.ok(analytics.includes('No issued invoices in selected currency'));
});

test('Dashboard Analytics distinguishes balance and status snapshots from period trends', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const analytics = source.slice(source.indexOf('const AnalyticsView: React.FC'), source.indexOf('type DashboardCalendarPeriodFilterProps'));
  assert.ok(analytics.includes('Current status distribution'));
  assert.ok(analytics.includes('This current snapshot is not filtered by the selected financial trend period'));
  assert.ok(analytics.includes('not trends for the selected financial period'));
  assert.ok(analytics.includes('to="/admin/finance?tab=executive-summary"'));
  assert.ok(analytics.includes('to="/admin/finance?tab=accounts-receivable"'));
  assert.ok(analytics.includes('to="/admin/projects"'));
});


test('Dashboard Analytics reuses the approved Overview empty-state and unavailable-state components', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const styles = await read('src/components/admin/GlobalExecutiveDashboard.css');
  const start = source.indexOf('const AnalyticsView: React.FC');
  const end = source.indexOf('type DashboardCalendarPeriodFilterProps', start);
  assert.ok(start >= 0 && end > start, 'AnalyticsView should be identifiable.');
  const analytics = source.slice(start, end);

  assert.ok((analytics.match(/<DashboardEmptyState\b/g) || []).length >= 7,
    'Other no-record conditions use DashboardEmptyState; the main trend uses Overview’s chart overlay pattern.');
  assert.ok((analytics.match(/<DashboardUnavailable\b[\s\S]*?\/>/g) || []).every((tag) => /\bcompact\b/.test(tag)),
    'Loading or unavailable sources should use the compact status-row presentation from Overview.');
  assert.doesNotMatch(analytics, /rounded-control border border-line bg-bg px-4 py-5/,
    'Avoid one-off bordered empty boxes in Analytics.');
  assert.doesNotMatch(analytics, /flex min-h-32 flex-col items-center justify-center rounded-control border border-line bg-panel/,
    'Avoid a custom oversized centered empty state for the inquiry trend.');
  assert.ok(analytics.includes('className="ams-finance-chart-empty-state"'));
  assert.ok(analytics.includes('financialTrendEmptyTitle'));
  assert.match(analytics, /eyebrow="RECEIVABLES"/);
  assert.match(analytics, /eyebrow="PROJECT STATUS"/);
  assert.match(analytics, /eyebrow="INQUIRY PIPELINE"/);
  assert.match(analytics, /eyebrow="REQUESTED SERVICES"/);
  assert.ok(styles.includes('.ams-dashboard-empty--compact'),
    'Analytics relies on the existing Overview empty-state styles rather than a new Analytics style.');
});


test('TrendChart keeps its data table by default while Analytics uses one collapsed exact-value table', async () => {
  const chartSource = await read('src/components/charts/DashboardCharts.tsx');
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const analytics = source.slice(source.indexOf('const AnalyticsView: React.FC'), source.indexOf('type DashboardCalendarPeriodFilterProps'));
  assert.match(chartSource, /showDataTable\?: boolean/);
  assert.match(chartSource, /showDataTable = true/);
  assert.match(chartSource, /\{showDataTable && !emptyState \? \(/);
  assert.ok(analytics.includes('showDataTable={false}'));
  assert.match(analytics, /<details className="mt-3 rounded-control border border-line bg-bg px-3 py-2" data-ams-feature-slug="dashboard-analytics-exact-values">/);
});


test('Analytics financial chart has an independent calendar filter and remains visual-first', async () => {
  const source = await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const styles = await read('src/components/admin/GlobalExecutiveDashboard.css');
  const start = source.indexOf('const AnalyticsView: React.FC');
  const end = source.indexOf('type DashboardCalendarPeriodFilterProps', start);
  const analytics = source.slice(start, end);

  assert.match(analytics, /const \[financialPeriodMode, setFinancialPeriodMode\] = useState<ReportingPeriodMode>\('month'\)/);
  assert.match(analytics, /const \[financialPeriodValue, setFinancialPeriodValue\] = useState\(\(\) => getCurrentDashboardPeriodValue\('month'\)\)/);
  assert.ok(analytics.includes('ariaLabel="Financial movement reporting period"'));
  assert.ok(analytics.includes('caption="Period"'));
  assert.ok(analytics.includes('options={financialPeriodOptions}'));
  assert.ok(analytics.includes('buildFinancialTrendForReportingPeriod(financialPeriodMode, financialPeriodValue, inCurrencyInvoices, inCurrencyExpenses)'));
  assert.ok(analytics.includes('buildInquiryVolumeTrend(\n    inquiryRecords,\n    reportPeriodMode,\n    reportPeriodValue,\n    reportPeriodEnabled,\n    reportPeriodLabel'));
  assert.ok(analytics.includes('data={financialChartRows}'));
  assert.ok(analytics.includes('className="ams-finance-chart-empty-state"'));
  assert.ok(analytics.includes('showDataTable={false}'));
  assert.match(styles, /\.ams-dashboard-analytics-financial-actions > \.ams-card-period-controls/);
  assert.match(styles, /\.ams-dashboard-analytics-financial-chart \.ams-trend-chart__plot/);
});

test('Analytics dedicates full-width charts and the inquiry period control scopes the volume only', async () => {
  const source=await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  const css=await read('src/components/admin/GlobalExecutiveDashboard.css');
  const analytics=source.slice(source.indexOf('const AnalyticsView:'),source.indexOf('type DashboardCalendarPeriodFilterProps'));
  assert.match(css,/grid-template-areas:"financial financial" "receivables status" "pipeline pipeline"/);
  assert.match(css,/grid-template-areas:"metrics metrics" "volume status" "services services" "source source"/);
  assert.match(analytics,/ariaLabel="Inquiry volume reporting period"/);
  assert.match(analytics,/setInquiryPeriodOverride\(null\)/);
  assert.match(analytics,/buildInquiryVolumeTrend\(inquiryRecords, inquiryPeriodMode, inquiryPeriodValue, true, inquiryPeriodScope\)/);
  assert.match(analytics,/axisFormat=\{\(count\) => Number.isInteger\(count\) \? String\(count\) : ''\}/);
  assert.match(analytics,/const inquiryRecords = inquiryRows.filter\(\(record\) => record.type === 'inquiry'\)/);
});

test('Requested-service visualization shows share of actual inquiry records rather than scaling every equal count to 100%', async () => {
  const source=await read('src/components/admin/GlobalExecutiveDashboard.tsx');
  assert.match(source,/const width = \(group.count \/ Math.max\(1, inquiryRecords.length\)\) \* 100/);
  assert.match(source,/\{group.count\} \/ \{inquiryRecords.length\}/);
  assert.match(source,/inquiryVolumeTrend.data.every\(point => point.primary === 0\)/);
  assert.match(source,/No new inquiries in this period. Current inquiry counts remain unchanged/);
  assert.match(source,/<details className="ams-dashboard-inquiry-source/);
});
