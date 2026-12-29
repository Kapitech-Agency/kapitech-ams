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
  'executive-summary': 'Review the period’s billing, collections and expenses, then follow up on overdue invoices.',
  dashboard: 'Compare the selected period with the previous period, then inspect individual transactions.',
  quotations: 'Open or create a client quotation in the register. Use Pipeline review to check where proposals stand.',
  revenue: 'Find an invoice in the register to review its details or record a payment.',
  'accounts-receivable': 'Start with open invoices. Use Billing review to check how long balances have been outstanding.',
  'cash-bank': 'Review recorded cash movements first. Open Statement reconciliation to check month-end evidence.',
  expenses: 'Find or record an expense. Use Filters to narrow the register by type, category, or period.',
  'accounts-payable': 'Review supplier bills and installments due. Use Contract payments for payments linked to vendor contracts.',
  vendors: 'Find a supplier or freelancer in the directory. Switch to Contract register to review commitments.',
  'petty-cash': 'Review vouchers and balances. Use Reconciliation evidence to find the corresponding cash account.',
  'project-finance': 'Start with the project portfolio. Use Linking exceptions to find Finance records without a linked project.',
  'operational-budget': 'Compare the budget with recorded costs for the same month, category, and project.',
  'team-fee': 'Review fees by project and team member. Use Recorded expense sources to inspect the supporting expenses.',
  'project-allocation': 'Review saved profit allocations by project. Open Team reward policy to check the distribution basis.',
  'monthly-closing': 'Choose the closing month, complete the checklist, then review the evidence before requesting closure.',
  journal: 'Start with the source queue. Review generated drafts in Journal entries before approval or posting.',
  'chart-of-accounts': 'Look up account codes and normal balances before reviewing journal mappings.',
  'monthly-pnl': 'Start with the posted income statement. Switch to Source activity for operational comparison.',
  'cash-flow': 'Start with posted cash flow. Open Source movements to inspect recorded operational activity.',
  'balance-sheet': 'Review the posted statement, then open Opening balances to inspect its supporting register.',
  'annual-summary': 'Compare annual operating activity. Switch to Posted ledger for the accounting comparison.',
};
