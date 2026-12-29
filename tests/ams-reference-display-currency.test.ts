import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PUBLISHED_REFERENCE, referenceRateStatus, convertReferenceAmount, referenceEquivalent, parseForeignInquiryBudget, type ReferenceRateSnapshot } from '../src/lib/displayExchangeRates';
const fresh = new Date('2026-12-30T04:00:00Z');
const stale = new Date('2027-01-07T00:00:00Z');
test('ECB reference triangulates currency amounts without changing native inputs', () => {
  const original = { currency:'GBP', amount: 1000 };
  const expected = 1000 / 0.83415 * 19694.42;
  assert.equal(convertReferenceAmount(original.amount,original.currency,'IDR',PUBLISHED_REFERENCE,fresh),expected);
  assert.equal(convertReferenceAmount(19694.42,'IDR','USD',PUBLISHED_REFERENCE,fresh),1.0662);
  assert.equal(referenceEquivalent(1000,'GBP','IDR',PUBLISHED_REFERENCE,'id-ID',fresh), '≈ IDR '+Math.round(expected).toLocaleString('id-ID'));
  assert.deepEqual(original,{ currency:'GBP', amount:1000 });
  assert.equal(convertReferenceAmount(-19694.42,'IDR','USD',PUBLISHED_REFERENCE,fresh),-1.0662);
  assert.equal(convertReferenceAmount(0,'IDR','USD',PUBLISHED_REFERENCE,fresh),0);
});
test('missing, stale, invalid, unknown, or nonfinite estimates fail closed', () => {
  assert.equal(referenceRateStatus(PUBLISHED_REFERENCE,fresh),'available');
  assert.equal(referenceRateStatus(PUBLISHED_REFERENCE,stale),'stale');
  assert.equal(convertReferenceAmount(100,'GBP','IDR',PUBLISHED_REFERENCE,stale),null);
  assert.equal(convertReferenceAmount(100,'ABC','IDR',PUBLISHED_REFERENCE,fresh),null);
  assert.equal(convertReferenceAmount(NaN,'GBP','IDR',PUBLISHED_REFERENCE,fresh),null);
  assert.equal(referenceEquivalent(100,'IDR','IDR',PUBLISHED_REFERENCE,'en-US',fresh),null);
  for (const snapshot of [{...PUBLISHED_REFERENCE,date:'2027-01-01'}, {...PUBLISHED_REFERENCE,date:'2026-02-30'}, {...PUBLISHED_REFERENCE,rates:{EUR:1,USD:0,IDR:19000}}]) assert.equal(referenceRateStatus(snapshot as ReferenceRateSnapshot,fresh),'invalid');
});
test('Inbox only estimates explicitly denominated, unambiguous amounts', () => {
  assert.deepEqual(parseForeignInquiryBudget('GBP 2500'),{currency:'GBP',amount:2500});
  assert.deepEqual(parseForeignInquiryBudget('£1,000.50'),{currency:'GBP',amount:1000.50});
  assert.deepEqual(parseForeignInquiryBudget('2500 EUR'),{currency:'EUR',amount:2500});
  assert.deepEqual(parseForeignInquiryBudget('€1000'),{currency:'EUR',amount:1000});
  for (const value of ['1000','$1000','Rp 1000000','IDR 1000000','EUR 5–10k','GBP 1.000','GBP 12,34','USD 1,000,00','around USD 2,000','EUR -30','USD 99999999999999999999']) assert.equal(parseForeignInquiryBudget(value),null,value);
});
test('shared FX controls are scoped to Finance and Dashboard; Inbox contextual output remains separate', () => {
  const dashboard=readFileSync('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
  const finance=readFileSync('src/pages/admin/AdminFinanceWorkspace.tsx','utf8');
  const inbox=readFileSync('src/components/admin/inbox/MessageWorkspace.tsx','utf8');
  const control=readFileSync('src/components/admin/ReferenceCurrencyControls.tsx','utf8');
  assert.match(dashboard,/DashboardReferenceCurrency state=\{reference\}/);
  assert.match(finance,/ReferenceCurrencySelect state=\{reference\}/);
  assert.match(inbox,/InquiryReferenceEquivalent budget=\{selected\.budget/);
  assert.doesNotMatch(inbox,/ReferenceCurrencySelect/);
  assert.match(control,/sessionStorage\.setItem\(PREFERENCE,next\)/);
  assert.doesNotMatch(control,/\bfetch\s*\(|USD_EXCHANGE_RATE|setActiveCurrency/);
  assert.match(finance,/Journal must balance before it can be saved\. Total debit: ' \+ formatMoney\(debitTotal\)/);
  assert.match(dashboard,/String\(invoice\.currency \|\| 'IDR'\)\.toUpperCase\(\) === financeCurrency && isIssuedInvoice/);
});
test('operational modules retain original native currency rather than the undated legacy conversion', () => {
  for (const module of ['AdminProjects','AdminClients','AdminTeams','AdminVendors']) {
    const source = readFileSync('src/pages/admin/'+module+'.tsx','utf8');
    assert.doesNotMatch(source,/\bformatAmount\(|getActiveCurrency\(|CURRENCY_EVENT/);
    assert.match(source,/formatNativeAmount\(/);
  }
  const project = readFileSync('src/pages/admin/AdminProjects.tsx','utf8');
  assert.match(project,/const currency: CurrencyCode = 'IDR'/);
  assert.match(project,/expenseCurrency !== currency\.toUpperCase\(\)/);
});

test('Dashboard rate controls occupy only the existing toolbar; chart and card geometry stay native', () => {
  const dashboard=readFileSync('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
  const controls=readFileSync('src/components/admin/ReferenceCurrencyControls.tsx','utf8');
  const start=dashboard.indexOf('data-ams-feature-slug="dashboard-view-and-reporting-controls"');
  const end=dashboard.indexOf('</section>',start);
  assert.match(dashboard.slice(start,end),/DashboardReferenceCurrency state=\{reference\}/);
  assert.equal((dashboard.match(/<DashboardReferenceCurrency /g)||[]).length,1);
  assert.doesNotMatch(dashboard,/<ReferenceRateStatus|<ReferenceCurrencySelect/);
  assert.match(controls,/DropdownPortal open=\{open\} anchorRef=\{trigger\}/);
  assert.match(dashboard,/referenceEquivalent\(value, native, reference.currency, reference.snapshot\) \?\? formatNativeDashboardMoney/);
  assert.match(dashboard,/formatNativeDashboardMoney\(point.primary, currency\)/);
  assert.match(dashboard,/primaryFormat=\{\(value\) => formatTooltipMoney\(value, financeCurrency\)\}/);
});
