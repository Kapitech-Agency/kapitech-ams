import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const read = (path: string) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('project finance keeps planning, actual source activity and current supplier obligations independent', async()=>{
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const view = source.slice(source.indexOf("case 'project-finance': {"),source.indexOf("case 'operational-budget': {"));
  assert.match(view,/calculateProjectFinanceWorkbookSummary/);
  assert.match(view,/title="Project financial plan"/);
  assert.match(view,/title="Recorded project activity"/);
  assert.match(view,/title="Project supplier obligations"/);
  assert.match(view,/slug="finance-project-activity-search"[^\n]*actions=\{<AdminComponentPeriodControl scopeLabel="Activity dates"/);
  assert.match(view,/invoiceSourceBlocked\?'—':formatMoney\(collectedIDR\)/);
  assert.match(view,/expenseSourceBlocked\?'—':formatMoney\(costsIDR\)/);
  assert.match(view,/billSourceBlocked\?'—':formatMoney\(workbookSummary.vendorOutstanding\)/);
  assert.match(view,/financeSourceBlocked\|\|projectSourceBlocked\?<span className="text-muted">Source unavailable/);
  assert.match(view,/projectSourceBlocked\|\|financeSourceBlocked\?\[\]:financeRecords/);
});

test('budget comparison avoids misleading mixed-currency totals without changing actual aggregation or variance formula',async()=>{
  const source = await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const view=source.slice(source.indexOf("case 'operational-budget': {"),source.indexOf("case 'petty-cash': {"));
  assert.match(view,/current.amount \+= Number\(expense.amount\) \|\| 0/);
  assert.match(view,/current.foreignCurrencyCount\+\+/);
  assert.match(view,/item.foreignCurrencyCount \? <AdminStatusBadge tone="warning">Non-IDR expenses · not comparable/);
  assert.match(view,/budgetSourceBlocked \|\| item.foreignCurrencyCount \? '—'/);
  assert.match(view,/formatMoney\(item.budget-item.actual\)/);
  assert.match(view,/scopeLabel="Budget months"/);
});

test('saved allocations have no false date history, and member fees remain separate from recorded expense evidence',async()=>{
  const source=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const allocations=source.slice(source.indexOf("case 'project-allocation': {"),source.indexOf("case 'team-fee': {"));
  assert.doesNotMatch(allocations,/AdminComponentPeriodControl/);
  assert.ok(allocations.indexOf('title="Project Allocation"')<allocations.indexOf('title="Default allocation split"'));
  assert.match(allocations,/label: 'Allocation policy'[\s\S]*?alloc-petty[\s\S]*?alloc-company/);
  assert.match(allocations,/allocationSourceBlocked \|\| record.payload.forecastStale \|\| amount == null \? '—'/);
  const fees=source.slice(source.indexOf("case 'team-fee': {"),source.indexOf("case 'balance-sheet': {"));
  assert.match(fees,/scopeLabel="Milestone due dates"/);
  assert.match(fees,/scopeLabel="Expense dates"/);
  assert.match(fees,/classifyWorkbookExpense\(expense\)==='projectTeamFee'/);
  assert.match(fees,/teamFeeSourceBlocked\?'—':formatMoney/);
  assert.match(source,/return <AdminProjectProfitability \/>/);
  const pm=await read('src/pages/admin/AdminProjectProfitability.tsx');
  assert.match(pm,/api.finance.getProjectProfitability\(\)/);
  assert.doesNotMatch(pm,/api\.finance\.getInvoices|api\.finance\.getExpenses|api\.vendors\.getAll/);
  assert.match(pm,/loading\|\|error\?'—':currencyFormatter/);
});
