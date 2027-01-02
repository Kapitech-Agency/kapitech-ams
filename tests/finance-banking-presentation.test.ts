import test from 'node:test';
import assert from 'node:assert/strict';
import { FINANCE_BANKING_VIEWS, financeBankingUrl, getFinanceArea, getFinanceBankingView } from '../src/lib/financeWorkspaceNavigation';
import { canAccessAmsRoute } from '../src/lib/amsNavigationAccess';
import { getLatestMatchedCashEvidence } from '../src/lib/financeBalancePresentation';

test('banking deep links keep legacy cash-bank and role boundaries intact', () => {
  assert.equal(getFinanceBankingView(null), 'movements');
  assert.equal(getFinanceBankingView('invalid'), 'movements');
  assert.equal(getFinanceArea('cash-bank').key, 'banking');
  assert.equal(getFinanceArea('petty-cash').key, 'banking');
  for (const view of FINANCE_BANKING_VIEWS) {
    const url = new URL(financeBankingUrl(view.key), 'https://ams.kapitech.id');
    assert.equal(url.searchParams.get('tab'), 'cash-bank');
    assert.equal(getFinanceBankingView(url.searchParams.get('bankView')), view.key);
    assert.equal(canAccessAmsRoute('Finance', url.pathname, url.search), true);
    assert.equal(canAccessAmsRoute('PM', url.pathname, url.search), false);
  }
});
test('balance presentation requires latest matched evidence and available source', () => {
  const statement = { status: 'verified', payload: { verificationState:'verified',accountCode: '1000', statementDate: '2026-11-30', statementBalance: 100, statementReference: 'test-evidence' } };
  const journal = { status: 'posted', payload: { date: '2026-11-30', lines: [{ accountCode: '1000', debit: 100, credit: 0 }] } };
  assert.equal(getLatestMatchedCashEvidence('1000', [], [], false), null);
  assert.equal(getLatestMatchedCashEvidence('1000', [statement], [journal], true), null);
  assert.equal(getLatestMatchedCashEvidence('1000', [statement], [], false), null);
  assert.equal(getLatestMatchedCashEvidence('1000',[{...statement,status:'stale'}],[journal],false),null);
  assert.equal(getLatestMatchedCashEvidence('1000',[{...statement,payload:{...statement.payload,statementBalance:100.01}}],[journal],false),null);
  assert.equal(getLatestMatchedCashEvidence('1100', [statement], [journal], false), null);
  assert.deepEqual(getLatestMatchedCashEvidence('1000', [statement], [journal], false), { amount: 100, asOf: '2026-11-30' });
  assert.equal(getLatestMatchedCashEvidence('1000', [{...statement,payload:{...statement.payload,statementReference:''}}], [journal], false), null);
  const later = {...statement,payload:{...statement.payload,statementDate:'2026-12-31',statementBalance: 120}};
  assert.equal(getLatestMatchedCashEvidence('1000', [statement,later], [journal], false), null, 'must not degrade silently to stale earlier evidence');
});

test('Banking separates account evidence, recorded movements, supplier settlements and reconciliation without offering a transfer', async () => {
  const {readFile} = await import('node:fs/promises');
  const source = await readFile(new URL('../src/pages/admin/AdminFinanceWorkspace.tsx',import.meta.url),'utf8');
  const bank = source.slice(source.indexOf("case 'cash-bank': {"), source.indexOf("case 'accounts-receivable':"));
  assert.match(bank,/aria-label="Recorded cash accounts"/);
  assert.match(bank,/Last verified balance/);
  assert.match(bank,/Opening balance/);
  assert.match(bank,/No live balances, statement feed or bank transfer capability/);
  assert.match(bank,/slug="finance-bank-movements-search"[^\n]*actions=\{<AdminComponentPeriodControl scopeLabel="Transaction dates"/);
  assert.match(bank,/getRegisterRecords\('vendor-bill-payment'\)/);
  assert.match(bank,/openRegisterForm\('vendor-bill-payment',undefined,\{billId:bill.id,paidDate:getLocalDateInputValue\(\),amount\}\)/);
  assert.match(bank,/No bank transfer submission|no bank transfer submission/);
  assert.match(bank,/scopeLabel="Payment dates"/);
  assert.match(bank,/formatNativeAmount\(amount,currency==='USD'\?'USD':'IDR'\)/);
  assert.match(bank,/rows=\{\(cashEvidenceUnavailable \? \[\] : reconciliationDiffs\)/);
  assert.match(bank,/movementBalanceUnavailable \|\| periodClosingBalance === null \? '—'/);
  const petty = source.slice(source.indexOf("case 'petty-cash': {"),source.indexOf("case 'monthly-pnl': {"));
  assert.match(petty,/slug="finance-petty-cash-search"[^\n]*actions=\{<AdminComponentPeriodControl scopeLabel="Voucher dates"/);
  assert.match(petty,/to=\{financeBankingUrl\('reconciliation'\)\}/);
  assert.doesNotMatch(petty,/openRegisterForm\('cash-reconciliation'/);
  assert.match(source,/useLiveRefresh\(\['finance','projects','clients'\]/);
  assert.match(source,/supplierEditor = \['vendor-bill','vendor-bill-payment','cash-bank-opening','cash-bank-transaction','cash-reconciliation','petty-cash-voucher',/);
});
