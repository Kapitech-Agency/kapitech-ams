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
  const statement = { status: 'recorded', payload: { accountCode: '1000', statementDate: '2026-11-30', statementBalance: 100, statementReference: 'test-evidence' } };
  const journal = { status: 'posted', payload: { date: '2026-11-30', lines: [{ accountCode: '1000', debit: 100, credit: 0 }] } };
  assert.equal(getLatestMatchedCashEvidence('1000', [], [], false), null);
  assert.equal(getLatestMatchedCashEvidence('1000', [statement], [journal], true), null);
  assert.equal(getLatestMatchedCashEvidence('1000', [statement], [], false), null);
  assert.equal(getLatestMatchedCashEvidence('1100', [statement], [journal], false), null);
  assert.deepEqual(getLatestMatchedCashEvidence('1000', [statement], [journal], false), { amount: 100, asOf: '2026-11-30' });
  assert.equal(getLatestMatchedCashEvidence('1000', [{...statement,payload:{...statement.payload,statementReference:''}}], [journal], false), null);
  const later = {...statement,payload:{...statement.payload,statementDate:'2026-12-31',statementBalance: 120}};
  assert.equal(getLatestMatchedCashEvidence('1000', [statement,later], [journal], false), null, 'must not degrade silently to stale earlier evidence');
});
