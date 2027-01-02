# AMS Operational Readiness and Management Handover

**Scope:** Management-only technical release, operational controls, and eventual staff handover. This runbook reconciles the existing workflow, Finance, and Settings requirements. It does not authorize new tax rates, legal registrations, accounting periods, automated bank payments, role escalation, or historical data changes. Actual stakeholder UAT remains deferred until the owner and team are ready.

## Current operating principles

- Work only with canonical production records; no synthetic accounts, prospects, projects, invoices, payments, documents, or test submissions in production.
- During the assessment, use read-only aggregate inventory/quality checks; test write operations with synthetic fixtures in a freshly migrated, local isolated PostgreSQL database. Never infer that absence of a test label is proof of authenticity.
- Never delete, archive, anonymize, or reclassify a historical client, applicant, commercial, Finance, CMS, or audit record merely because its title resembles a test.
- Keep the recorded public company identity separate from verified statutory identity. Existing published name, address, and contact reference may be used for internal orientation. Registration documents and applicable tax identity must be reviewed by Finance.
- Use role-scoped, canonical authorized actions rather than direct updates or duplicate stores. Preserve audit, immutable accepted versions, and protected document storage.

## Accountable workflow owners

| Lane | Accountable operational role | Rule |
|---|---|---|
| Management / independent Finance decisions | CEO | Sole verified owner binding for Finance approval. No self-approval or substitute Super Admin approval. |
| Platform and security administration | AMS Administration | System and access administration; no Finance maker/approval authority. |
| Sales inquiries | Sales Officer | Assigned commercial inquiries, qualification/follow-up and quotation drafts. Management performs canonical owner assignment. No access to vendor/recruitment data via Sales. |
| Client conversion and delivery | Executive Project | Client/deal conversion, accepted quotation handoff, signed agreements, project plan and delivery review under canonical workflow. |
| Technology delivery and oversight | CTO | Engineering oversight, authorized projects and read-only Finance; do not assume unrestricted sensitive data access. |
| People / capacity and applicant review | Chief People Officer | Scoped people, team capacity, applicant and vendor-network review as implemented. Actual vendor contract/commitment follows authorized vendor and project owners. |
| Finance recording and review preparation | Head of Finance | Records amounts, signed terms, expenses, settlements, receipts, evidence and drafts; CEO independently reviews approvals. Assigned project tasks, related Documents and scoped project-linked CMS drafts are available under existing checks; no CMS approval/publishing or unrelated project access. No simulated bank transfer or self-approval. |

Source of authority is the runtime server access profile and scoped route checks, not a role label or this table. Do not broaden permission flags to fit a workflow. If a legitimately needed scoped operation is missing, establish its exact data and action boundary.

## End-to-end operating sequence

1. **Intake:** classify the original record into commercial inquiry, client service, recruitment or freelance/vendor network. Do not convert applicants into Sales leads. Management assigns genuine commercial inquiries to the authorized Sales Officer using the existing assignment action; retain source history.
2. **Qualification and follow-ups:** document need, scope, timing and next action; schedule a real follow-up without transmitting messages automatically.
3. **Commercial:** convert a qualified inquiry once into the canonical client/deal. Prepare the correct quotation with explicit prices, currency, tax treatment, validity and terms. Independent review precedes recorded sending; acceptance needs evidence of the accepted version.
4. **Agreement and project:** create the linked SOW draft; capture real signature/review evidence and approved onboarding. A reviewed handoff creates the planning project once. Do not use a legacy deal shortcut to invent kickoff fees, tax, duration or an active project.
5. **Delivery:** define milestones, assign team, capture actual task work time, resolve blockers/risks, review deliverables, preserve approved changes and actual acceptance. Time is recorded from execution and summarized in Team & Resources.
6. **Finance:** generate an invoice from the agreed commercial source and payment schedule, record actual receipts/expenses, link vendor terms and approved budgets. Existing source-journal draft controls remain maker-checker; no automatic posting, duplicated cash/revenue, or bank integration. Close the period only with reconciled evidence.
7. **CMS and Documents:** keep public portfolio and editorial content separate from private project lifecycle. Obtain independent publication review, except the active CEO may self-approve across all five Website CMS content types (owner decision 2 January 2027; explicit approval and publication still required, self-approval separately audited). Client consent and publication evidence requirements stay in place. Use vault access/integrity/version checks. No automatic disclosure or legal record disposal.
8. **Closure:** link accepted deliverables, closure decisions, actual billing and reconciliation. Preserve historical records and access history.

**Internal action attribution:** display canonical account usernames for recorded actors, authors, editors, submitters, reviewers and other verified internal owners; never expose raw internal IDs as labels or invent an identity. Resolve only users referenced by an already authorized record; preserve underlying IDs, stored audit history, and the separation of public editorial bylines and legal/contact names. Missing attribution is shown as not recorded or unknown.

## Operational policy register

| Decision area | Safe effective position | Do not fabricate / pending real source |
|---|---|---|
| U077 Company & taxonomy | Public Kapitech identity and existing role/service references are visible as reference only; current effective role models and timezone remain authoritative. | NPWP/PKP or registration details, approved operational service codes, tags, holiday/work schedules, additional legal entities. |
| U078 Workflow and automation | Canonical structured workflow and independent approvals; scoped assignment; internal reminders and Notification Center only. | Blanket auto-assignment, automatic approval, external dispatch, new escalation SLAs, recurring tasks without designated owner. |
| U079 Commercial and Finance | Existing COA and IDR ledger; explicit tax input for each new quotation/invoice (zero is a deliberate value, not an assumption), accepted quote rate preserved, independent owner review; current document identifiers and source-linked journals remain intact. | Statutory tax status/rate, statutory invoice numbering and fiscal year, approved opening balances, FX, payroll or bank feed. Verify Finance policy and official sources before making statutory claims. |
| U080 Templates and retention | Built-in commercial templates are starting suggestions, not universal terms. Private vault keeps versions and integrity evidence. Database backup every ten minutes, reviewed isolated restore weekly, RPO <=15 min, RTO <=60 min, 35-day minimum retention policy. | Approved bespoke legal documents, contract terms, statutory retention/legal hold or disposal, completed 35-day retention history. No auto purge. |

## First real transaction gate

Before entering or issuing that first real commercial record: verify actual client identity and scope, approved commercial terms, deliberate tax treatment and relevant registration status, document number (internal identifier is not a statutory tax-number policy), valid due date, signed evidence, Finance maker and independent reviewer. Before reporting opening balances or month-end statements: obtain reconciled source records of balances, paid/receivable/payable amounts and applicable Finance review. Missing information remains missing; never fill with dummy data or zero amounts represented as facts.

## Handover and testing

- Management reviews the operational workflow in production only through authorized read-only inspection; write-scenario testing uses independent synthetic data. Actual staff UAT and staff acceptance are not inferred.
- Each real stakeholder takes custody of their own credentials, authenticator and recovery codes. The owner oversees safe, individual re-enrollment and rotation of temporary test credentials before sharing accounts; avoid shared MFA. Never disclose secrets or recovery codes in handover files.
- Review the existing role-specific UAT packs, technical evidence, and acceptance criteria before the team begins. Use a separate isolated runner, record failures and corrections, and don't publish test submissions externally or use real transactions in rehearsals.
- Operate the approved backup scheduler and weekly restore rehearsal; check quota and actual retained history; keep ciphertext and recovery key in separate controlled custody. See [PostgreSQL Backup and Disaster Recovery](postgres-backup-dr-runbook.md).
- Release software changes only with a verified backup, current regression/build, exact commit, protected readiness, public CMS availability, and anonymous access denial. Technical readiness is separate from stakeholder acceptance and statutory Finance policy.

See [AMS Business Workflow State Machines](AMS-BUSINESS-WORKFLOW-STATE-MACHINES.md), [Finance workbook contract](FINANCE-EXCEL-ALIGNMENT.md), [production readiness gate](production-readiness-gate.md), and historical [technical UAT matrix](AMS-UAT-TECHNICAL-EVIDENCE-20270101.md).
