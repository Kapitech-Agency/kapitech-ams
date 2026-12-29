export const FINANCE_AREAS = [
  { key: 'overview', label: 'Overview', slug: 'finance-workspace-overview-control', tabs: ['executive-summary', 'dashboard'] },
  { key: 'receivables', label: 'Client Billing', slug: 'finance-workspace-receivables-payables', tabs: ['quotations', 'revenue', 'accounts-receivable'] },
  { key: 'transactions', label: 'Bills & Expenses', slug: 'finance-workspace-transactions-cash', tabs: ['accounts-payable', 'expenses', 'vendors'] },
  { key: 'banking', label: 'Banking', slug: 'finance-workspace-banking', tabs: ['cash-bank', 'petty-cash'] },
  { key: 'projects', label: 'Projects & Budgets', slug: 'finance-workspace-project-finance', tabs: ['project-finance', 'operational-budget', 'team-fee', 'project-allocation'] },
  { key: 'accounting', label: 'Accounting', slug: 'finance-workspace-accounting-reports', tabs: ['monthly-closing', 'journal', 'chart-of-accounts'] },
  { key: 'reports', label: 'Reports', slug: 'finance-workspace-financial-reports', tabs: ['monthly-pnl', 'cash-flow', 'balance-sheet', 'annual-summary'] },
] as const;

export const FINANCE_WORKSHEET_LABELS: Readonly<Record<string, string>> = {
  'executive-summary': 'Financial Overview',
  dashboard: 'Performance',
  revenue: 'Invoices',
  'accounts-receivable': 'Receivables',
  'accounts-payable': 'Supplier Bills',
  'cash-bank': 'Bank Transactions',
  vendors: 'Suppliers',
  'project-finance': 'Project Financials',
  'project-allocation': 'Profit Allocation',
  'team-fee': 'Team Fees',
  'operational-budget': 'Budgets',
  'monthly-pnl': 'Profit & Loss',
  'monthly-closing': 'Month-End Close',
  journal: 'Journal Entries',
};

export const FINANCE_BANKING_VIEWS = [
  { key: 'accounts', label: 'Bank Accounts' },
  { key: 'movements', label: 'Bank Transactions' },
  { key: 'payments', label: 'Payments' },
  { key: 'reconciliation', label: 'Reconciliation' },
] as const;
export type FinanceBankingView = typeof FINANCE_BANKING_VIEWS[number]['key'];
export const financeBankingUrl = (view: FinanceBankingView) => '/admin/finance?tab=cash-bank&bankView=' + view;
export function getFinanceBankingView(value: string | null): FinanceBankingView {
  return FINANCE_BANKING_VIEWS.find(view => view.key === value)?.key ?? 'movements';
}

export const financeWorksheetUrl = (key: string) => '/admin/finance?tab=' + key;

export function getFinanceArea(worksheet: string) {
  return FINANCE_AREAS.find(area => area.tabs.some(tab => tab === worksheet)) ?? FINANCE_AREAS[0];
}

export const FINANCE_HANDOFFS: Readonly<Record<string, readonly { tab: string; label: string }[]>> = {
  'executive-summary': [
    { tab: 'quotations', label: 'Manage client billing' },
    { tab: 'cash-bank', label: 'Review banking' },
    { tab: 'project-finance', label: 'Review project financials' },
    { tab: 'monthly-closing', label: 'Open month-end close' },
    { tab: 'monthly-pnl', label: 'Read financial reports' },
  ],
  quotations: [{ tab: 'revenue', label: 'Review client invoices' }],
  revenue: [{ tab: 'quotations', label: 'Review quotations' }, { tab: 'accounts-receivable', label: 'Review open balances' }],
  'accounts-receivable': [{ tab: 'revenue', label: 'Open invoice register' }, { tab: 'cash-bank', label: 'Review cash movements' }],
  'accounts-payable': [{ tab: 'vendors', label: 'Review supplier contracts' }, { tab: 'cash-bank', label: 'Review cash movements' }],
  'project-finance': [{ tab: 'operational-budget', label: 'Review budget variance' }, { tab: 'team-fee', label: 'Review project team fees' }, { tab: 'project-allocation', label: 'Review profit allocation' }],
  'monthly-closing': [{ tab: 'cash-bank', label: 'Review reconciliation evidence' }, { tab: 'journal', label: 'Review posting queue' }, { tab: 'monthly-pnl', label: 'Review profit and loss' }],
};


export const FINANCE_WORKSHEET_START: Readonly<Record<string, string>> = {
  'executive-summary': 'Monitor financial activity and exceptions.',
  dashboard: 'Compare financial activity across periods.',
  quotations: 'Create and track client quotations.',
  revenue: 'Manage invoices and recorded payments.',
  'accounts-receivable': 'Review open invoices and overdue balances.',
  'cash-bank': 'Manage banking records and reconciliation.',
  expenses: 'Record expenses and review spending.',
  'accounts-payable': 'Review supplier bills and payment schedules.',
  vendors: 'Find suppliers and review commitments.',
  'petty-cash': 'Manage cash vouchers and reconciliation.',
  'project-finance': 'Review project financials and linked records.',
  'operational-budget': 'Compare budgets and recorded costs.',
  'team-fee': 'Review team fees and supporting expenses.',
  'project-allocation': 'Review saved allocations and reward policy.',
  'monthly-closing': 'Review controls and evidence before closing.',
  journal: 'Review journal drafts, entries and mappings.',
  'chart-of-accounts': 'Manage account codes and normal balances.',
  'monthly-pnl': 'Review posted profit and loss.',
  'cash-flow': 'Review posted cash flow and source activity.',
  'balance-sheet': 'Review posted balances and opening records.',
  'annual-summary': 'Compare annual financial performance.',
};
