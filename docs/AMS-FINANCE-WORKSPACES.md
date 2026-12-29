> **29 December 2026 Blueprint Stage 3:** Executive Summary shows compact period/as-of context, actual overdue exceptions (compact verified-clear state when none), key metrics/trend, definitions on disclosure and recent register without a duplicate inner navigation group. Period Performance explicitly shows selected/previous date ranges. Comparison values are masked when their required invoice/cash inputs or period ranges are unavailable; existing comparison formulas, historical source loads and accounting rules are unchanged. Header creation actions for Quotations/Client Invoices open existing permission- and source-gated drawers using query actions; legacy quotation route retains the ledger action. Project Finance creation belongs in the header. Monthly close row controls remain the same operation but use secondary styling. Related worksheet links use a compact strip.

# Finance workspace presentation

Updated: 30 December 2026. Scope: frontend presentation and navigation. Dashboard Overview is the approved visual reference. [Finance alignment](FINANCE-EXCEL-ALIGNMENT.md) remains authoritative for financial meaning, sources, posting and closing controls.

## 30 December user-approved direction

Excel is historical, not a mandatory UI template; migration waits until the financial system is validated. Existing Finance data contracts, calculations, posting, maker-checker and period controls remain unchanged during frontend work. The seven presentation areas below supersede the previous six; five canonical domain groups remain distinct. Banking exposes Bank Accounts, Bank Transactions, Payments, Reconciliation and Petty Cash. Bank Accounts and Payments expose existing manual capabilities, not an active bank integration. Kopra Mandiri H2H awaits enrollment and API activation; configuration belongs in restricted Settings Integrations when supported. No payment instructions are sent. Overview displays matched manual statement evidence with as-of dates, not live available balance or a fabricated zero.

Finance header has a local IDR/USD display preference. An undated fixed rate is not verified; without verified rate and timestamp, USD conversion remains unavailable and source-denominated values unchanged. Do not alter transaction currencies, posted ledger or register currency filters. Dashboard and Inbox display-conversion enhancements (shared Dashboard preference, contextual inquiry original amount plus IDR estimate and source/time) are deferred until every module is reviewed. No mobile redesign in this phase.

## Client Billing desktop presentation (30 December)

Quotations, Invoices and Receivables retain the current proposal/invoice/collections APIs, record IDs, state transitions, permissions, payment and calculation guards. Section switches and the explicit native-record IDR/USD filter share a toolbar; the existing date control is owned by the applicable register. The display-currency preference is separate and cannot convert without a verified FX source. Native record selection is session-local to Billing and does not change other modules. Quotation editors explicitly select document currency on new quotations, retain original currency on edit, use the existing payload and totals, and do not expose the unused starting-amount field. Quote and invoice editors share width, neutral single focus treatment, section/field labels and custom dropdown/date controls. Payment editing retains its existing method/amount/account safeguards. Register controls use the shared compact filter toolbar, and action menus stay outside clipped scroll containers. Receipt and tax/retainer summaries retain existing financial bases; unsupported ratios and unavailable measures show unavailable, not fictional zero trends. Reconciliation, bank activation, FX sourcing, and cross-module conversion work remain separate. Visible Billing sources refresh on return and periodically while no transaction editor/detail is open; failure-specific retry controls remain.

## Bills & Expenses desktop presentation (30 December)

Supplier Bills owns incurred supplier invoices, their saved installment schedule and linked bill settlements. Contract payments remain a separate source view; direct expenses are not a substitute for bill settlements. The bill register and linked schedule precede scoped metrics, with unavailable sources identified. The header exposes the existing new-bill action. Searches and date controls belong to the applicable view; the supplier directory is not date-filtered. Expense and contract-payment registers expose native IDR/USD selection separately from the display preference; supplier directory rates show their saved currency without implicit FX conversion. Shared drawer geometry, focus, dates and selects apply to bill, expense, supplier and contract editors. Existing handlers, values, permissions and payment state are preserved. Current sources refresh while visible and not editing, with retry on failure. No bank transfer or posting is initiated.

### Bills & Expenses spacing alignment

The five spending surfaces (bill register, contract payments, expenses, supplier directory and contracts) use one standalone, shared register toolbar aligned to the panel edges. Search-only toolbars must not reserve width for absent controls. Search, filters, native-currency selector and calendar use the same desktop control height and shared gaps. Supporting metric grids follow the same card gutter and must not touch or nest within the register's border. Drawer content uses the shared field grid and spacing tokens without stacking utility margins on top of the drawer's flex gap. This is a presentation-only correction; other approved modules retain their current layouts.

## Banking presentation (30 December)

Bank Accounts presents the three canonical cash ledger accounts, each with separately recorded opening balance/date and the latest matched statement or physical cash-count evidence. It does not represent a directory of connected bank accounts or live available balances. Kopra Mandiri H2H is not connected; enrollment and API activation are future work. Never represent the manual ledger as a bank feed, or offer an action that sends a bank transfer.

Bank Transactions retains the existing IDR account 1000 movement and provisional running-balance calculations. Search and date controls share one register row. Payment work exposes the existing outstanding supplier bills and existing linked supplier bill payment history; the record-payment action opens the established manual settlement editor, never sends an instruction to the bank. Outstanding balances are current, independent of history dates, with native bill currencies, and expense settlements remain in Expenses. Reconciliation compares the saved statement/cash count against posted general-ledger amounts at the applicable month; if the source is unavailable, do not report a matched/zero balance. Petty Cash retains voucher maker-checker, approved posting, internal transfers and canonical account 1100 evidence; the reconciliation handoff opens the actual Reconciliation worksheet. Existing financial rules, IDs, permissions and write paths remain unchanged.

Banking reuses the Bills & Expenses shared control and card spacing, and the shared neutral-focus drawer pattern for opening balances, transactions, reconciliation evidence, payments and petty-cash vouchers. Automatic visible-page refresh is guarded while editors are open; failure-specific retries remain.

## Workspace contract

- Seven work areas organize the twenty workbook worksheets and Quotations. Worksheet identifiers, source ownership and deep links are stable. Finance opens Financial Overview. Client Billing opens Quotations, Bills & Expenses opens Supplier Bills, Banking opens Bank Accounts (legacy cash-bank deep links still open Bank Transactions), Projects & Budgets opens Project Financials, Accounting opens Month-End Close, and Reports opens Profit & Loss. Executive Summary links to these workflows after the main content. Contextual links appear below the worksheet so registers and statements use the full workspace width. The page heading identifies the worksheet and its area, and its description gives the first operating step. Blueprint V1 query-aware current links use the header-level workspace row and subordinate neutral worksheet navigation; selected padding is symmetric, with 36px desktop/40px touch targets.
- `AdminPageShell` owns the page gutter and vertical region spacing. `AdminModuleHeader` owns the Finance heading, contextual breadcrumb, worksheet description and display currency preference; Overview refreshes automatically while active. Panels use `AdminPanel` with `ams-operational-panel ams-overview-panel`; card actions use `DashboardControl`, with compact card-action geometry. Financial metric cards opt into the shared stacked value/trend layout so a sparkline cannot truncate a financial value; other consumers retain their approved default. Form and confirmation controls retain shared Button and existing submission behavior.
- `AdminFilterToolbar` owns register search and disclosure filters. Search stays visible, Filters starts closed, labels remain visible when expanded, applied count/reset remains available when closed. Counts exclude search and sort. Outside the revised Client Billing toolbar, currency, invoice period and visible columns live inside the register�s shared Filters disclosure. Reset clears the invoice period and status filters. Currency preference, sorting and column visibility are retained.
- Quotations: status and sort. Invoices/Receivables: invoice status, payment status, due date and sort. Expenses: type, category, period and sort. Contract-linked vendor payments: vendor, payment state and sort. Source-backed worksheet search and PM aggregate search use the same toolbar without an inert Filters button.
- `AdminDataTableShell embedded` contains the register and pagination inside its owning panel. `FinanceRecordSurface` is a presentation bridge over existing native cells and handlers, including conditional invoice columns. At widths below 1100px registers use labelled record cards; desktop retains the native table. Span/unsupported structures fall back to a named keyboard-scrollable native table. Existing grouped Project Finance/payable cards retain their task-specific sections. Formal statements remain tables at every width.
- Empty content uses one compact `DashboardEmptyState` outside tables, with the Overview 16px body inset exactly once. Loaded, empty, filtered-empty, restricted, stale and unavailable sources remain distinct. Do not imply a successful source or a confirmed zero from a failed request.

## Workspace design

Each worksheet opens on its primary task. Multi-part worksheets use the shared Overview filter group to switch working surfaces without resetting the register. Executive Summary separates overdue exceptions, period performance and recent invoices. Client Billing separates the register from pipeline or billing review. Cash and supplier worksheets separate movement, reconciliation, installment, contract and directory work. Project Finance separates the portfolio and linking exceptions, saved allocations and reward policy, and member fees and expense evidence. Month-End Close keeps the period and close action visible while checklist and evidence have their own surfaces. Journal separates source queue, entries and account mapping. Financial Reports separates posted ledger statements from source activity or opening balances. Period controls stay available across report sections.

## Worksheet composition and ownership

| Area | Worksheet | Presentation / existing source |
|---|---|---|
| Overview | Financial Overview | Period context → overdue exceptions → period metrics → figure definitions → recent invoices; existing invoice/expense source |
| Overview | Performance | Selected/previous comparison statement → period activity |
| Banking | Bank Accounts / Bank Transactions / Payments / Reconciliation | Bank ledger and saved evidence; existing cash movements, manual supplier bill payment handoff, and reconciliation controls. Stable cash-bank worksheet ID; query selection only |
| Client Billing | Invoices | Existing invoice register, editor and payment inspection → supporting tax/retainer views |
| Bills & Expenses | Expenses | Existing expense register and supplier/project links, recorded settlement state |
| Banking | Petty Cash | Voucher register → canonical Cash & Bank reconciliation handoff → metrics |
| Client Billing | Quotations | Canonical proposal/quotation ledger, existing review/editor/conversion flow |
| Client Billing | Receivables | Outstanding invoice register → source-backed aging, including invalid due-date bucket |
| Bills & Expenses | Supplier Bills | Vendor-bill register → linked installment schedule → supporting metrics; contract commitments remain distinct |
| Bills & Expenses | Suppliers | Existing canonical vendor/contract source and links; no parallel supplier store |
| Projects & Budgets | Project Financials | Existing grouped project financial register; PM receives only authorized project aggregates |
| Projects & Budgets | Budgets | Existing category/PIC monthly budget and recorded expense actuals |
| Projects & Budgets | Profit Allocation | Existing persisted allocation records and server results |
| Projects & Budgets | Team Fees | Existing fee/source records and recorded settlement state |
| Accounting | Journal Entries | Existing draft bridge, inspection, maker-checker posting and record controls |
| Accounting | Chart of Accounts | Existing accounts register and permitted editor |
| Reports | Profit & Loss | Formal statement with existing provisional/posted-source caveats |
| Reports | Cash Flow | Formal statement; source movement remains distinct from bank reconciliation |
| Reports | Balance Sheet | Formal statement with existing reconciliation limitations |
| Accounting | Month-End Close | Existing month picker, checklist, reviewer and lock controls |
| Reports | Annual Summary | Formal annual statement from existing reporting source |

## Boundaries and evidence

No backend, API, auth/RBAC, persistence, formula, account mapping, source selection, transaction, maker-checker, period lock, idempotency or bank-provider behavior is changed. Existing form handlers, permission conditions and optimistic/version guards remain authoritative. No new bank integration or production financial operation is implied.

Presentation regression coverage exercises native-cell/callback preservation, conditional columns, mobile cards, formal-report/span fallback, named keyboard scroll regions, single empty inset and pagination bounds. Existing financial suites remain required. Visual QA uses actual AdminLayout and source components with isolated adapters outside the repository; QA example records are never shipped in the app. Browser verification does not establish production data reconciliation or replace user visual approval.
