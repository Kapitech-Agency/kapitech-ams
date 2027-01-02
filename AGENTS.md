# AI Coding Agent Instructions — Kapitech AMS

> **Latest owner review (31 December 2026, after local UAT):** [Frontend-first owner correction](docs/AMS-FRONTEND-OWNER-REVIEW-2026-12-31.md) governs this visual-only pass. Complete the frontend and guided interaction design first; hold remaining backend, security/RBAC and final UAT until visual acceptance. Report/backup each verified batch and continue automatically; no production or main push.

> **Stage 12B owner direction — 31 December 2026:** [Stage 12B Meeting Implementation Contract](docs/AMS-STAGE12B-MEETING-IMPLEMENTATION-SPEC.md) governs the explicitly approved Batch 0–7 changes, ten-module Sales & CRM target, RBAC, guided flows, UI, real-time and testing. Work on isolated candidate only; **no push to main or deployment** until separate owner authorization. It supersedes the previous nine-module/CRM exclusion and historical standing push instruction for this effort; preserve all other security and Finance safeguards. Read it before implementation.

> **Visual and hierarchy direction, 29 December 2026:** [AMS Taskly Visual and Workspace Standard](docs/AMS-TASKLY-VISUAL-AND-WORKSPACE-STANDARD.md) is the latest user-directed authority for presentation, visual density, hierarchy, card composition and responsive workspaces (16:46 WIB update: one flat Main menu with Settings last and actual account anchored below; no global topbar, period or timer; date selectors are component-owned and appearance is in the account menu); its explicit Dashboard hierarchy supersedes the earlier illustrative Maven and Finance-first card order. Existing domain content, source meanings, security, roles, routes, and brand/theme tokens remain authoritative. Historical evidence remains historical.

> **Canonical UX/UI precedence (updated 29 December 2026, 16:56 WIB):** [AMS UX/UI, Visual Hierarchy and Usability Canonical Standard](docs/AMS-UXUI-VISUAL-HIERARCHY-CANONICAL-STANDARD.md) governs UX laws, UCD, IA principles, visual prioritization, honest states, interaction behavior and usability acceptance. Existing token/dimension ownership, approved domain workflows, protected business logic, and actual implementation evidence remain with their existing normative owners. The user requires WCAG 2.2 AA, NN/g, Laws of UX, Material 3, Carbon, Apple HIG and ISO 9241-110 public guidance for every design and UI change; apply the official-source acceptance gate, shared spacing/type tokens and measure actual evidence, not just test counts. Conflicting older illustrative UX advice is superseded; historical evidence is preserved.


**Read this file before changing anything in this repository.** These rules apply to AI coding agents, assistants, autonomous coding tools, and humans delegating repository work to AI. Start with [`docs/README.md`](docs/README.md) for the documentation authority/index and to distinguish active specifications from historical/staging references. After any timeout, interruption, context reset, or short continuation request (for example, “lanjutkan”), automatically follow [`docs/AMS-RESUME-AFTER-INTERRUPTION.md`](docs/AMS-RESUME-AFTER-INTERRUPTION.md) and restore state from [`docs/AMS-EXECUTION-CHECKPOINT.md`](docs/AMS-EXECUTION-CHECKPOINT.md). Do not ask the user to restate a scope already established by the conversation and repository docs.

> **Documentation ownership (5 November 2026):** Before reorganizing or merging Markdown, follow [Documentation Governance and Authority Matrix](docs/AMS-DOCUMENTATION-GOVERNANCE-AND-AUTHORITY-MATRIX.md), [Documentation Validation Checklist](docs/AMS-DOCUMENTATION-VALIDATION-CHECKLIST.md), and [Consolidation Map](docs/AMS-DOCUMENTATION-CONSOLIDATION-MAP.md). Preserve current normative domain owners, source contracts, history, links, and exact-SHA evidence. A full recursive tree and inbound-link inventory are required before destructive rename/move/delete.

## 1. Read the right documentation first

Before implementation, read:

1. **README.md** — runtime, production safeguards, commands, and deployment constraints.
2. **AMS-DESIGN-SYSTEM.md** — mandatory visual and interaction system; source of truth for UI.
3. **docs/AMS-MASTER-STRUCTURE-AND-AI-IMPLEMENTATION-GUIDE.md** — target-state navigation, modules, worksheets, workflows, cross-module data, Finance, Kopra preparation, and domain acceptance criteria.
4. **The specialized document(s) relevant to the task:**
   - Finance/accounting: **docs/FINANCE-EXCEL-ALIGNMENT.md**
   - Existing business/workflow evidence: **docs/ams-workflow-audit.md**
   - Drawer forms: **docs/AMS-DRAWER-GUIDELINES.md**
   - Modal/confirmation: **docs/AMS-MODAL-GUIDELINES.md**
   - Kanban/task boards: **docs/AMS-KANBAN-GUIDELINES.md**
   - Module content hierarchy and frontend-only UX/UI execution: **docs/AMS-CONTENT-ARCHITECTURE-AND-MODULE-WORKSPACE-GUIDELINES.md** and **docs/AMS-FRONTEND-ONLY-UXUI-EXECUTION-PROMPT.md**
   - End-to-end stage sequence, requirement status and execution protocol: **docs/AMS-END-TO-END-DELIVERY-ROADMAP.md**, **docs/AMS-FEATURE-CONTENT-GAP-REGISTER.md**, and **docs/AMS-END-TO-END-EXECUTION-PROMPT.md**.
   - The navigation-first prompt filename is retained only as a compatibility pointer to the canonical end-to-end prompt; do not treat it as a separate rollout schedule.
   - Detailed role-aware main content and worksheet defaults: **docs/AMS-ROLE-BASED-CONTENT-BLUEPRINT.md** and **docs/AMS-WORKSHEET-ROLE-PRESENTATION-MATRIX.md**
   - Mandatory main-content structural overhaul and exact per-workspace order: **docs/AMS-MAIN-CONTENT-RESTRUCTURING-SPECIFICATION.md**. Stage 4 is a task-based re-architecture, not cosmetic revision.
   - Mandatory detailed card, chart, register, component-state, and module-flow contracts for Maven-inspired implementation: **docs/AMS-MAVEN-INSPIRED-OPERATIONAL-WORKSPACE-IMPLEMENTATION-GUIDE.md**. Read it in full for Stage 4 work; do not invent components, fields, actions, or behavior.
    - Mandatory frontend audit/structure contract: **docs/AMS-FRONTEND-STRUCTURAL-REDESIGN-AUDIT-AND-EXECUTION-SPEC.md**. Read it for findings, per-view contracts, module targets, frontend stage sequence, anti-patterns, proof of structural change, and the explicit user sign-off gate. It refines frontend Stages 0–5 without replacing the canonical Stage 0–15 roadmap.
   - PostgreSQL/schema/cutover/recovery: use the current production runbooks indexed in docs/README.md first. docs/AMS-POSTGRES-*.md and docs/AMS-RELATIONAL-MIGRATION.md include historical/staging references and must not be treated as current production instructions.
   - Private documents: **docs/private-document-vault.md**

Do not read one file, infer the rest, and begin a broad rewrite. Inspect the actual files and connected flows relevant to the task.

## 2. Resolve conflicts correctly

Use this order of authority:

1. The user's **latest explicit instruction for the current task**, including a stated scope boundary.
2. Current production-critical security/data-integrity controls and actual code/API/database behavior, unless the user explicitly authorizes a reviewed business change.
3. Specialized, current technical contracts for the domain being changed (database, accounting, permissions, bank provider, document storage).
4. **AMS-DESIGN-SYSTEM.md** for visual style and component interaction rules.
5. **AMS-MASTER-STRUCTURE-AND-AI-IMPLEMENTATION-GUIDE.md** for target product/module/workflow requirements.
6. **docs/AMS-END-TO-END-DELIVERY-ROADMAP.md** for rollout stage order only; **docs/AMS-FEATURE-CONTENT-GAP-REGISTER.md** for current evidence-backed status. These do not override domain contracts or observed current behavior.
7. Specialized domain guides and audit documents for the factual evidence and rules they cover.
8. Older audit snapshots, comments, memory, assumptions, and examples.

The master structure guide is a **target-state specification**, not proof that every listed feature already exists. Older audit documents are snapshots of their audit date, not automatically the latest implementation status. If two documents disagree, do not silently blend them: identify the exact conflict, verify the code and data contract, preserve safe existing behavior, and update documentation to reflect the decision.

For navigation changes, the master guide defines the **target taxonomy** and the Navigation IA defines approved destinations/depth. For frontend main-content redesign, `docs/AMS-MAIN-CONTENT-RESTRUCTURING-SPECIFICATION.md` is the canonical target for each workspace's base content composition and relative region order; Section 4.10 is its mandatory screen-composition matrix. `docs/AMS-MAVEN-INSPIRED-OPERATIONAL-WORKSPACE-IMPLEMENTATION-GUIDE.md` is the mandatory card/feature contract for exact content fields, data meaning, visualization, interaction, state handling and module-level flows within that order. Use the latest user-selected Maven reference for component presentation, not the historical `shadcn-admin-main` comparator. `docs/AMS-FRONTEND-STRUCTURAL-REDESIGN-AUDIT-AND-EXECUTION-SPEC.md` defines the audit, bounded execution method, proof of structural change and Stage 5 sign-off gate. `docs/AMS-ROLE-BASED-CONTENT-BLUEPRINT.md` and `docs/AMS-WORKSHEET-ROLE-PRESENTATION-MATRIX.md` refine authorized role-aware emphasis; they must not override the baseline content order, approved navigation or permissions. The content architecture guidelines define shared anatomy/high-level priorities, not an alternative workspace specification. The gap register determines evidence-backed current availability, not target scope. For UI styling, the design system wins. For existing Finance calculations/accounting, the Finance alignment document and actual tested business logic remain the baseline; a navigation or content redesign must not recalculate or reinterpret them.

## 3. Separate current state from target state

At the start of a task, classify each affected capability as one of:

- **Existing and verified**
- **Existing but incomplete**
- **UI present, backend/API incomplete**
- **Backend/API present, UI missing**
- **Demo/fixture/preview only**
- **Requires schema/migration**
- **Blocked by external provider, contract, or credentials**
- **Target design only / not implemented**

Never describe a target submenu as an existing feature merely because it appears in documentation. Never present a preview, fake API, fixture, optimistic state, or localStorage value as production data. Use honest unavailable/loading/error states.

## 4. Boundaries and prohibited shortcuts

- Do only the work requested. A documentation-only task changes documentation only. A frontend-only task must not change backend/API/database/auth/session/CSRF/MFA/RBAC/finance formulas.
- Do not rewrite entire modules when an incremental change is sufficient.
- Do not make a new UI framework, token system, component library, API client, store, master directory, ledger, or permission mechanism when a canonical one already exists.
- Do not delete a route, endpoint, data model, API, migration, audit record, or workflow merely because its old sidebar entry is being removed. First map consumers and move the user-facing entry to its target workflow.
- The approved Stage 12B target has ten primary modules: Dashboard, Inbox, Sales & CRM, Projects, Clients, Finance, Team & Resources, Documents, Website CMS, and Settings. Standalone Proposal/Quotation and Approval are not primary modules. Do not delete their APIs, records, audit history, maker-checker controls or valid contracts. Sales & CRM and Finance share canonical commercial quotation records; never duplicate the quote or accounting store.
- Vendors, Time Tracking, People Operations, Content & Campaign Operations, and Kopra H2H are subareas, not additional top-level sidebar modules.
- Never add Mobile App as a Kapitech service.
- Never hardcode success states, KPI values, API responses, accounting totals, bank statuses, or publish status.
- Never weaken server-side authorization because a button is hidden in the UI.
- Never switch production data source or bypass PostgreSQL, existing security controls, encrypted storage, backups, or readiness gates.
- Never hardcode credentials or put secrets/personal data into source control, browser storage, logs, tests, or this documentation.
- Never submit or retry real bank transfers without the exact authorized workflow, current bank specification, required permission, and explicit task scope.

## 5. Mandatory repository workflow

1. Confirm repository, current branch, HEAD, and changed files. Avoid overwriting changes from another contributor.
2. Inspect the relevant component, caller/route, API client, server route/service, data model/schema, permissions, and tests. Follow the request from UI to persisted outcome.
3. State the desired behavior and affected flows. Identify regression risks before editing.
4. Reuse established components/API contracts/repositories. Keep the change scoped and incremental.
5. If persistence changes are necessary, design a forward migration with compatibility, backfill, indexes/constraints, rollback or recovery, and duplicate-data considerations. Never edit an already-shipped migration to change its meaning.
6. Add or update automated tests for the changed behavior, including negative paths and permissions.
7. Run the actual relevant test, lint, and build scripts from package.json; verify the resulting exit status. Do not claim checks passed if not run.
8. For workflow changes, test the entire flow and cross-module link, not only the isolated component.
9. Verify navigation, keyboard and form behavior, loading/empty/error/success states, permissions and mobile/narrow layouts where relevant.
10. Report files changed, business behavior affected, migration/API changes, tests executed with results, remaining uncertainty, and any external prerequisite.

Production deployments are sourced from **main** as configured for Kapitech. Commit/push to main only when that is explicitly requested or clearly authorized by the current task and repository workflow. Never force-push or bypass release gates.

**Standing user delivery instruction (31 October 2026):** For every authorized task in this repository, commit and push the completed changes directly to `main` before reporting delivery. The user has explicitly authorized this workflow; do not repeatedly ask for push confirmation. Refresh remote `main`, preserve concurrent work, run applicable checks, and report known failures accurately. Do not force-push or bypass branch protections. A successful push does not itself verify deployment or production readiness.

## 6. Finance rules are high risk

- Read **docs/FINANCE-EXCEL-ALIGNMENT.md** and inspect actual Finance code/tests before changing financial workflows.
- Preserve current 20-worksheet business logic, accounting mappings, formula behavior, existing transactions, invoice/payment conversion, journal draft/posting controls, period-close controls and report definitions unless the user explicitly approves a business-rule change.
- Clearly distinguish quotation value, contract value, issued invoice, revenue recognition, amount due, payment instruction, confirmed bank movement and cash received.
- Invoice creation is not payment. Bank submission is not bank confirmation. Reconciliation is not permission to create a second ledger event.
- Do not post duplicate payments/journals from callbacks, retries, source events or imported bank transactions.
- Preserve maker-checker controls and period lock behavior even when an Approval menu is removed.
- Verify financial values against baseline data and accounting regression tests before declaring success.

## 7. UI rules are not optional

- **2 November 2026 shared UI preparation:** Read `docs/AMS-SHARED-UI-SYSTEM.md` and `docs/ui/shared-ui-inventory.json` before creating or deleting UI. Dashboard Overview is the approved reference. Use the existing shared component family and full contract; extract missing primitives with a real consumer instead of shipping unused components. Keep business logic, role gates and compatibility routes intact. Regenerate `npm run ui:audit`, review actual consumers, and pass `npm run ui:check` (included in lint). Remove unreachable/superseded visual code and packages only with import/route/cascade evidence; never equate static reachability with visual or backend acceptance.

- Follow **AMS-DESIGN-SYSTEM.md** and the relevant drawer/modal/kanban guidelines. Inspect current tokens/components instead of trusting memory.
- Use the existing page shell, topbar/section-tab patterns, spacing, typography, status colors, button hierarchy and table patterns.
- **Standing user instruction (1 November 2026):** Existing shared UI/components are mandatory for consistent end-to-end presentation. Reuse the full approved component contract (variant, size, icon, shared action class and panel/context class), not just the component name. Dashboard Overview is the approved reference. Card actions use `DashboardControl` with the existing `ams-dashboard-card-action` contract inside `ams-overview-panel`; do not recreate their dimensions/appearance in module CSS. Verify the rendered result against the actual reference.
- **Shared header/filter correction (1 November 2026):** Redesigned workspaces use `AdminModuleHeader variant="workspace"` and the Inbox-derived `AdminFilterToolbar` / `AdminFilterField`. Filters start collapsed behind the shared Filters control; preserve applied state, count and reset while closed. Header/filter geometry belongs to the shared styles, never copied into module CSS. New shared components are required when an appropriate existing contract is absent. Follow the concrete usage contract in the Design System.
- `AMS-DESIGN-SYSTEM.md` section 2.7 is the exact design geometry contract; target WCAG 2.2 Level AA. Do not invent CSS dimensions, spacing, radii, breakpoints or interaction variants. Report specification/source conflicts instead of silently choosing one.
- Do not create a second page header under a subtab or change content padding when the user switches tabs.
- Forms normally use the shared Drawer; modals are for the purposes permitted by the modal guideline. Do not build parallel custom overlay systems.
- Every interactive control must perform its labeled operation, show pending/disabled behavior, handle errors, and synchronize with the source of truth.
- Optimistic updates must roll back on failure; prevent conflicting duplicate submits.
- Keep the existing dark-first premium AMS design. No ad-hoc redesign, arbitrary colors, !important, fake dashboard cards, inert buttons, or placeholder routes.
- Treat third-party admin templates and starter kits, including the reviewed Shadcn Admin archive, as comparative references only. Follow the adoption gate in `docs/AMS-MAIN-CONTENT-RESTRUCTURING-SPECIFICATION.md` §2.1; do not copy its navigation, tokens, generic KPI patterns, demo data or dependency stack.

## 8. APIs, security, and data integrity

- Use the established typed API client and route/service structure. Do not make direct browser fetch calls around the API client without a justified pattern.
- Validate authorization server-side for every protected read and mutation; validate input server-side as well.
- Respect session/HttpOnly cookies, CSRF, MFA/TOTP, existing permission gates, encryption, and audit requirements.
- Treat content, user files, uploaded filenames, webhook bodies and all external-provider data as untrusted.
- Use stable external references and idempotency for imports, webhooks, document conversion, lead conversion, invoice creation and bank flows.
- Distinguish retryable and permanent failures. An unknown financial result must be reconciled/inquired into, not presumed failed and resubmitted.
- Keep errors helpful to the operator and sanitized of stack traces, SQL internals, secrets, bank credentials and unnecessary personal data.
- Add no new external integration unless its documented credentials/contracts, failure modes, and operator workflow are known.

## 9. Final acceptance rule

Do not declare completion because code compiles or a menu renders. Confirm the user's requested behavior, related end-to-end flow, permissions, persistence, failure cases, non-duplication, regression tests, and production implications. If some capability remains target-only or provider-dependent, mark it as such explicitly.


## 10. Complete engineering document map

Read domain-specific documents for substantial tasks:
- Target modules/workflows: docs/AMS-MASTER-STRUCTURE-AND-AI-IMPLEMENTATION-GUIDE.md.
- Navigation and URL ownership: docs/architecture/ams-navigation-information-architecture.md.
- Requirement status/evidence: docs/AMS-IMPLEMENTATION-TRACEABILITY.md.
- UX and spacing/margin/padding: docs/AMS-UX-INTERACTION-STANDARDS.md and AMS-DESIGN-SYSTEM.md.
- Module content hierarchy and AI frontend-only UX/UI execution: docs/AMS-CONTENT-ARCHITECTURE-AND-MODULE-WORKSPACE-GUIDELINES.md and docs/AMS-FRONTEND-ONLY-UXUI-EXECUTION-PROMPT.md.
- For the current end-to-end delivery initiative, follow docs/AMS-END-TO-END-DELIVERY-ROADMAP.md as the single stage sequence, maintain docs/AMS-FEATURE-CONTENT-GAP-REGISTER.md from current evidence, and use docs/AMS-END-TO-END-EXECUTION-PROMPT.md. Finish navigation before downstream work, carry forward existing main-content changes, report durable checkpoints, and continue routine tasks within the user's authorized scope. Stop at the explicit visual sign-off gate and for genuine product/security/financial/destructive decisions; do not ask for approval after every routine slice.
- Role-based content specification across all nine modules, including worksheet fields, visualization rules, and role-aware presentation: docs/AMS-ROLE-BASED-CONTENT-BLUEPRINT.md.
- Detailed card-by-card and workspace-surface implementation content for the nine modules: docs/AMS-MAVEN-INSPIRED-OPERATIONAL-WORKSPACE-IMPLEMENTATION-GUIDE.md. Use it with the Main-Content Restructuring Specification; it expands component-level content but does not override composition order, canonical ownership, design tokens, route policy, or the roadmap.
- Concrete per-worksheet role defaults, fields/columns, controls and visualization decisions: docs/AMS-WORKSHEET-ROLE-PRESENTATION-MATRIX.md.
- Documentation authority/index: docs/README.md.
- Current production operations contract: docs/PRODUCTION-CUTOVER.md, docs/production-cutover-checklist.md, docs/production-readiness-gate.md, docs/postgres-backup-dr-runbook.md, and docs/private-document-vault.md. Historical/staging PostgreSQL migration notes must not be treated as live production instructions.
- Frontend routes/state/API/forms: docs/AMS-FRONTEND-ENGINEERING-STANDARDS.md.
- Business transitions/side effects: docs/AMS-BUSINESS-WORKFLOW-STATE-MACHINES.md.
- Logical entities/canonical ownership: docs/AMS-DATA-MODEL-AND-DATA-DICTIONARY.md.
- Backend/API/authorization/transactions/idempotency: docs/AMS-BACKEND-API-AND-DATA-INTEGRITY.md.
- Finance: docs/FINANCE-EXCEL-ALIGNMENT.md.
- E2E/regression: docs/AMS-E2E-AND-REGRESSION-TEST-MATRIX.md.
- Kopra when in scope: docs/integrations/BANK-MANDIRI-KOPRA-H2H-INTEGRATION.md.

### 10.1 Runtime data-source caveat

server/data-source.ts supports json and postgres and defaults to json if KAPITECH_DATA_SOURCE is unset. README specifies postgres as required production configuration. Verify authorized runtime configuration/readiness evidence; do not migrate production data, switch sources, roll back or claim the active store based on an old Markdown statement or the code default.

Older PostgreSQL foundation/cutover files may describe earlier rollout stages. Their unqualified source-of-truth claims are historical until checked against current code, README, deployed configuration and the readiness gate.

### 10.2 Target documents are not implementation evidence

The master architecture, navigation, state machine and data dictionary define intended behavior. They do not prove the feature, relationship, API or permission is implemented. Use traceability to connect every requirement to current source, server validation, schema, access policy and tests. Implement approved targets through scoped changes/migrations rather than assuming they are already live.


## 11. Mandatory resume after timeout or interruption

Read [`docs/AMS-RESUME-AFTER-INTERRUPTION.md`](docs/AMS-RESUME-AFTER-INTERRUPTION.md) and [`docs/AMS-EXECUTION-CHECKPOINT.md`](docs/AMS-EXECUTION-CHECKPOINT.md) before continuing an interrupted task. Fetch live `main` and current CI first; verify whether the previous write or commit succeeded; diagnose failed checks before unrelated feature work; preserve completed slices; resume the earliest unmet item in the canonical roadmap; and update the checkpoint after each meaningful slice. A checkpoint SHA is a dated snapshot, never proof of current HEAD. A short message such as “lanjutkan dari titik terakhir” triggers this procedure; do not request another master prompt or restart from zero.
