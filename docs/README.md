# Kapitech AMS Documentation Index
> **Assigned Sales amendment, 3 January 2027:** [Secondary assigned Sales access](AMS-ASSIGNED-SALES-ACCESS.md) documents the CEO-only per-account grant for Head of Finance, independently scoped from Finance and CRM management.
> **Operational readiness, 2 January 2027:** [AMS Operational Readiness and Management Handover](AMS-OPERATIONAL-READINESS-RUNBOOK.md) is the current operations reference for management use, business policy constraints, scoped workflow ownership, production data handling and eventual staff acceptance. Technical production readiness is separate from stakeholder UAT and statutory Finance review. Historical UAT and cutover records remain dated evidence, not current instructions.

**Latest owner UAT review:** [Frontend-first correction, 31 December 2026](AMS-FRONTEND-OWNER-REVIEW-2026-12-31.md) governs the active frontend-only sequencing and correction scope before backend and final UAT.

> **Active Stage 12B amendment, 31 December 2026:** [Owner meeting implementation contract](AMS-STAGE12B-MEETING-IMPLEMENTATION-SPEC.md) supplies the new approved ten-module target and bounded changes for RBAC, global UI, guided workflows, role Overview, approvals, realtime and testing. This is an isolated implementation amendment, not a deployed or production-ready claim. Earlier nine-module/CRM exclusion and push instructions do not apply to this authorized candidate phase.

> **Visual and hierarchy direction, 29 December 2026:** [AMS Taskly Visual and Workspace Standard](AMS-TASKLY-VISUAL-AND-WORKSPACE-STANDARD.md) is the latest user-directed authority for presentation, visual density, hierarchy, card composition and responsive workspaces; its explicit Dashboard hierarchy supersedes the earlier illustrative Maven and Finance-first card order. Existing domain content, source meanings, security, roles, routes, and brand/theme tokens remain authoritative. Historical evidence remains historical.

> **Canonical UX/UI precedence (6 November 2026):** [AMS UX/UI, Visual Hierarchy and Usability Canonical Standard](AMS-UXUI-VISUAL-HIERARCHY-CANONICAL-STANDARD.md) governs cross-module UX principles, hierarchy, interactions and quality acceptance. This file retains only its documented specialist authority. Where older examples differ, follow the canonical standard without changing the approved business, token, or security owners.


> **5 November 2026 UX reconciliation:** When older baseline documents list Dashboard Performance or Inbox Overview, treat those entries as historical: the current approved Dashboard tabs are Overview and Analytics, and Inbox starts at Messages. Five Finance canonical taxonomy groups and six current Finance presentation groups are separate layers. `AMS-FINANCE-WORKSPACES.md` controls the rendered Finance work-area grouping, while Master Structure/Navigation IA retain business ownership and worksheet identities. Neither document changes actual data, routes or authorization. The new end-to-end UX playbook governs supplementary heuristics, audit evidence and acceptance only.


**Updated:** 5 November 2026
**Repository:** `Kapitech-Agency/kapitech-ams`  
**Purpose:** Identify the authoritative product, design, engineering, evidence, and operational documents without confusing target specifications with verified implementation.

> **Critical:** A document describes intent, a procedure, or evidence within its stated scope. It does not prove that a feature is implemented, that a historical branch/PR is still current, or that production is healthy. Verify current `main`, relevant source and tests, current CI, and authorized production-readiness evidence before taking action.

> **Resume after timeout/interruption:** Follow [AMS Resume After Timeout or Interruption Protocol](AMS-RESUME-AFTER-INTERRUPTION.md) and restore the working pointer from [AMS Execution Checkpoint](AMS-EXECUTION-CHECKPOINT.md). A short “continue/lanjutkan” follow-up means resume the same task after verifying live repository state; it is not a request to restart or ask for the master prompt again.

> **Start here for current documentation scope:** [AMS Documentation Current State](AMS-DOCUMENTATION-CURRENT-STATE.md). It provides a concise reading order, currently approved UI presentation decisions, and links to verified CI evidence; historical documents remain preserved.

- [Nine-Module Current Source Baseline (5 Nov 2026)](AMS-NINE-MODULE-CURRENT-SOURCE-BASELINE-2026-11-05.md): source-backed route/component map, outstanding UX/functional verification and production gates. This is an audit baseline, not an implementation completion claim.

- **Canonical UX/UI principles and visual hierarchy:** [AMS UX/UI, Visual Hierarchy and Usability Canonical Standard](AMS-UXUI-VISUAL-HIERARCHY-CANONICAL-STANDARD.md). This owns the design principles while the Design System owns exact tokens and component sizes.

## Current documentation reading order (governance reconciliation, 5 November 2026)

These paths are retained deliberately. Do not use document count or age as a reason to delete evidence or instructions.

| When you need to… | Read the owner | Avoid mistaking for current authority |
|---|---|---|
| Start or resume an AI execution task | `../AGENTS.md`, `AMS-END-TO-END-EXECUTION-PROMPT.md`, `AMS-END-TO-END-DELIVERY-ROADMAP.md`, `AMS-RESUME-AFTER-INTERRUPTION.md` | Historical prompts and dated progress entries |
| Implement authorized frontend structure | `AMS-FRONTEND-STRUCTURAL-REDESIGN-EXECUTION-PROMPT.md`, `AMS-MAIN-CONTENT-RESTRUCTURING-SPECIFICATION.md` | Legacy general frontend-only prompt |
| Implement UI design, interactions and UX acceptance | `../AMS-DESIGN-SYSTEM.md`, `AMS-SHARED-UI-SYSTEM.md`, `AMS-UX-INTERACTION-STANDARDS.md`, `AMS-END-TO-END-UX-AUDIT-AND-QUALITY-STANDARDS.md` | Duplicated generic heuristics in other documents |
| Inspect current requirements and evidence | `AMS-FEATURE-CONTENT-GAP-REGISTER.md`, `AMS-IMPLEMENTATION-TRACEABILITY.md`, `AMS-EXECUTION-CHECKPOINT.md` | `AMS-STRUCTURAL-REDESIGN-PROGRESS.md` or `AMS-UXUI-CONTENT-FIRST-IMPLEMENTATION-MAP.md` as if live |
| Change Finance presentations | `AMS-FINANCE-WORKSPACES.md` and `FINANCE-EXCEL-ALIGNMENT.md` | Equating five domain groups with six rendered areas |
| Validate documentation references | `npm run docs:check`, `AMS-DOCUMENTATION-VALIDATION-CHECKLIST.md` | Assuming link checks prove content parity or production behavior |

**Historical retention decision:** `AMS-STRUCTURAL-REDESIGN-PROGRESS.md` and `AMS-UXUI-CONTENT-FIRST-IMPLEMENTATION-MAP.md` retain dated evidence. `AMS-IMPLEMENTATION-TRACEABILITY.md` preserves requirement-to-evidence mappings. `AMS-EXECUTION-CHECKPOINT.md` is a resume log, not a current product-status certificate. All four retain existing paths to preserve inbound references. For a new task verify current Git SHA, CI, source, and user approval.

**Technical verification:** documentation integrity GitHub Actions passed for `63874d82e5e6686fbbf7c7ccb18ec536df310d6a`: https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/42008900688. This check validates supported links and literal references, not semantic duplication.


## Documentation governance and consolidation

- Automated local relative-link and Markdown heading check: `npm run docs:check` (`scripts/check-docs.mjs`). It is a new safety check, not a full doc-content or live-app validator. This command has not yet been executed against a full checkout in this documentation-only connector session.


- [Verified Markdown inventory and relative-link baseline, 5 Nov 2026](AMS-DOCUMENTATION-INVENTORY-2026-11-05.md): 60 tracked Markdown files, 56 under docs, 504 tracked files, and no missing relative file targets found in all docs Markdown. Anchor, external link, source/script references and content deduplication remain pending.


- [Documentation Governance and Authority Matrix](AMS-DOCUMENTATION-GOVERNANCE-AND-AUTHORITY-MATRIX.md): single normative owner per concern, precedence, lifecycle, and AI reading protocol.
- [Documentation Validation and Acceptance Checklist](AMS-DOCUMENTATION-VALIDATION-CHECKLIST.md): inventory, contradiction, link, source/implementation, and migration gates. Full recursive audit is still pending.
- [Documentation Consolidation and Migration Map](AMS-DOCUMENTATION-CONSOLIDATION-MAP.md): keep/merge/archive decisions and phased no-loss migration. A proposal is not authorization to delete historical contracts.

## 1. Authority and conflict-resolution rules

Use these rules when documents appear to conflict:

1. Follow the user's latest explicit instruction for the active task, within repository and security safeguards.
2. Read root [`AGENTS.md`](../AGENTS.md) and [GitHub Copilot instructions](../.github/copilot-instructions.md) for task boundaries and delivery rules.
3. Use current application source, server-side policies, schema/migrations, tests, latest CI runs, and verified runtime evidence to determine what exists and what is currently safe. Do not let a target document override observed current behavior.
4. Use [AMS Master Structure & AI Implementation Guide](AMS-MASTER-STRUCTURE-AND-AI-IMPLEMENTATION-GUIDE.md) for target product/workflow ownership; [navigation IA](architecture/ams-navigation-information-architecture.md) for approved navigation; [AMS Design System](../AMS-DESIGN-SYSTEM.md) for visual authority.
5. Use domain documents for their limited domain authority: [Finance alignment](FINANCE-EXCEL-ALIGNMENT.md) for accounting/worksheet semantics, [workflow state machines](AMS-BUSINESS-WORKFLOW-STATE-MACHINES.md) for transitions, [data dictionary](AMS-DATA-MODEL-AND-DATA-DICTIONARY.md) for logical ownership, and the [Kopra integration spec](integrations/BANK-MANDIRI-KOPRA-H2H-INTEGRATION.md) for planned bank-integration constraints.
6. Use [Implementation Traceability](AMS-IMPLEMENTATION-TRACEABILITY.md) as an evidence register, not a live repository-status feed. Its dated snapshots must be rechecked against current `main`.
7. For production operation, use the current operational runbooks in Section 5. Historical/staging documents in Section 6 are not alternative production instructions.

When two active product documents disagree, do not silently choose a more convenient interpretation. Prefer the approved Master Structure + navigation IA for module ownership/navigation; preserve domain-owned business rules; identify the conflict and update the documents together. For Stage 4 UI decisions, use Main-Content Restructuring Specification §4.10 for exact workspace order, the Maven-Inspired Operational Workspace Guide for each component's content and interaction contract, the Design System for visual tokens/geometry, and the current source/tests plus Feature & Content Gap Register for actual availability. Maven is the current selected card/visual reference; it does not replace Kapitech's colors, module taxonomy, workflow or production rules.

For execution sequencing, `AMS-END-TO-END-DELIVERY-ROADMAP.md` is canonical. The feature/content gap register records current requirement status and evidence, not a second schedule. `AMS-MASTER-STRUCTURE-AND-AI-IMPLEMENTATION-GUIDE.md` remains the target product/workflow specification; its implementation-stage guidance must be read consistently with the roadmap rather than treated as a competing numbered rollout. Routine slices receive reports and continue within the user's authorized scope; stop at the explicit visual sign-off gate and for genuine decision/blocker gates.

Current Finance presentation and source boundaries: [Finance workspaces](AMS-FINANCE-WORKSPACES.md).

Current Clients presentation and source boundaries: [Clients workspaces](AMS-CLIENTS-WORKSPACES.md).

## End-to-end UX quality and audit playbook

- [AMS End-to-End UX Audit, Laws, Quality Standards and Acceptance Playbook](AMS-END-TO-END-UX-AUDIT-AND-QUALITY-STANDARDS.md) defines user-centered UX principles, interaction laws and heuristics, nine-module audit checklists, cross-module journeys, accessibility, responsive tests, issue evidence, and Stage 5 acceptance. It supplements (does not override) the Design System, UX Interaction Standards, Shared UI System, and canonical module/finance specifications. Its dated findings require current source/runtime verification.

## 2. Canonical product and data specifications

| Document | Purpose / authority |
|---|---|
| [AMS Master Structure & AI Implementation Guide](AMS-MASTER-STRUCTURE-AND-AI-IMPLEMENTATION-GUIDE.md) | Target ten-module architecture (Stage 12B amendment), workspaces, workflows, data ownership, Finance, integration boundaries, and acceptance criteria. Target specification, not proof of implementation. |
| [AMS End-to-End Delivery Roadmap](AMS-END-TO-END-DELIVERY-ROADMAP.md) | **Single canonical stage sequence** from current baseline through design, workflow completion, validation, operational readiness, deployment verification and stabilization. |
| [AMS Stage-by-Stage Execution Checklist](AMS-STAGE-BY-STAGE-EXECUTION-CHECKLIST.md) | Detailed mandatory checklist for Stage 0–15 entry/exit criteria, breadcrumb implementation/verification, cross-module acceptance, evidence, bulk commits and timeout recovery. Supplements the canonical roadmap; does not replace its stage order. |
| [AMS Navigation Information Architecture](architecture/ams-navigation-information-architecture.md) | Approved primary modules, workspace ownership, route/deep-link behavior, breadcrumbs, and legacy-route policy. |
| [AMS Role-Based Content Blueprint](AMS-ROLE-BASED-CONTENT-BLUEPRINT.md) | Role-aware content/field priorities, chart/metric contracts and cross-module presentation rules within the baseline composition defined by the Main-Content Restructuring Specification. |
| [AMS Frontend Structural Redesign Audit & Execution Specification](AMS-FRONTEND-STRUCTURAL-REDESIGN-AUDIT-AND-EXECUTION-SPEC.md) | Mandatory audit findings, module-level target composition, view contract, anti-patterns, external-reference evaluation gate, frontend stages, evidence requirements, and user sign-off gate. |
| [AMS Frontend Structural Redesign Execution Prompt](AMS-FRONTEND-STRUCTURAL-REDESIGN-EXECUTION-PROMPT.md) | Copy/paste execution instructions for implementing the structural-redesign specification in bounded frontend-only slices, with tests, evidence, checkpoint recovery and the Stage 5 user sign-off gate. |
| [AMS Main-Content Restructuring Specification](AMS-MAIN-CONTENT-RESTRUCTURING-SPECIFICATION.md) | **Canonical per-workspace content target:** defines main-content purpose, required relative region order, fields, task surfaces, linked data, states and structural acceptance across all nine modules. Section 2.1 governs external UI-reference adoption; Section 4.10 is the mandatory screen-composition matrix. Not a cosmetic-revision guide. |
| [Maven-Inspired Operational Workspace Implementation Guide](AMS-MAVEN-INSPIRED-OPERATIONAL-WORKSPACE-IMPLEMENTATION-GUIDE.md) | **Mandatory card/feature implementation contract:** exact card and record fields, data definitions, visual encoding, filters, supported interactions, states, module-level flows and anti-invention rules for all nine modules. Main-content §4.10 still controls component order; the Design System controls styling; source/tests control actual availability. |
| [AMS Worksheet Role Presentation Matrix](AMS-WORKSHEET-ROLE-PRESENTATION-MATRIX.md) | Concrete persona emphasis, expected fields/columns, filters/actions, and visualization choice by worksheet. Personas do not grant permissions. |
| [AMS Data Model and Data Dictionary](AMS-DATA-MODEL-AND-DATA-DICTIONARY.md) | Logical entity ownership, relationships, field definitions, integrity rules, and current-contract cautions. |
| [AMS Feature & Content Gap Register](AMS-FEATURE-CONTENT-GAP-REGISTER.md) | Requirement-level inventory across modules, content, workflows, data, access, tests and production readiness; statuses must be revalidated against current evidence. |
| [AMS Business Workflow State Machines](AMS-BUSINESS-WORKFLOW-STATE-MACHINES.md) | Target state transitions, guards, side effects, and required transition tests. Map conceptual states to current enums before coding. |
| [Finance Excel Alignment](FINANCE-EXCEL-ALIGNMENT.md) | Finance worksheet/source mapping, established calculations, posting controls, workbook alignment, and known limitations. |
| [Kopra H2H Integration Specification](integrations/BANK-MANDIRI-KOPRA-H2H-INTEGRATION.md) | Planned/provider-dependent bank integration. Official bank contract and approved sandbox evidence are required before connector implementation. |

### Approved top-level navigation

AMS Stage 12B has ten primary modules: **Dashboard, Inbox, Sales & CRM, Projects, Clients, Finance, Team & Resources, Documents, Website CMS, Settings**. Standalone Proposal and generic Approval are not primary modules. Sales & CRM uses canonical commercial records shared with Inbox, Clients, Projects and Finance. Removing a navigation link does not authorize deleting historical records, APIs, permission policies, maker-checker controls, or other workflow dependencies.

Finance has five approved areas: **Overview & Control, Transactions & Cash, Receivables & Payables, Project Finance, Accounting & Reports**. Preserve the existing worksheet identities, canonical records, accounting semantics, and source/API behavior.

## 3. Visual, UX/UI, and content implementation

Current source-backed Planning & Delivery, Content & Campaigns, Project Resources and Project Controls composition/route/availability contracts are in [Projects Delivery Workspaces](AMS-PROJECT-DELIVERY-WORKSPACES.md). Frontend navigation availability does not imply campaign publishing, capacity, risk or acceptance backends exist.

The current end-to-end component catalogue, usage/cleanup rules and nine-module adoption matrix are in [AMS Shared UI System](AMS-SHARED-UI-SYSTEM.md). The approved Dashboard Overview is the visual reference. Review the generated [actual-consumer inventory](ui/shared-ui-inventory.json); regenerate it with `npm run ui:audit`, and verify it with `npm run ui:check` (also part of lint). Static reachability is not proof of visual/persistence acceptance. Historical component references and screenshots remain dated evidence, not permission to restore removed legacy UI.

| Document | Use it for |
|---|---|
| [AMS Design System](../AMS-DESIGN-SYSTEM.md) | **Single visual authority:** tokens, exact spacing relationships, component geometry and variants, typography, responsive breakpoint/viewport contract, motion, and WCAG 2.2 AA target. |
| [AMS UX and Interaction Standards](AMS-UX-INTERACTION-STANDARDS.md) | Applies the canonical visual contract across pages; no competing tokens, dimensions or breakpoint values. |
| [AMS Content Architecture & Module Workspace Guidelines](AMS-CONTENT-ARCHITECTURE-AND-MODULE-WORKSPACE-GUIDELINES.md) | Shared page anatomy and high-level module priorities; the Main-Content Restructuring Specification controls detailed per-workspace content order. |
| [AMS Frontend-only UX/UI Execution Prompt](AMS-FRONTEND-ONLY-UXUI-EXECUTION-PROMPT.md) | General frontend-only UX/UI operating prompt and shared safeguards. For the specific Stage 4 structural-redesign task, use the dedicated Structural Redesign Execution Prompt and Main-Content Restructuring Specification. |
| [AMS Full UX/UI Redesign Prompt](KAPITECH-AMS-FULL-UXUI-REDESIGN-PROMPT.md) | Historical general-purpose prompt. For the current end-to-end mission use the delivery roadmap and end-to-end prompt; use the frontend-only prompt for a narrowly scoped visual task. |
| [AMS Structural Redesign Progress](AMS-STRUCTURAL-REDESIGN-PROGRESS.md) | Compact progress roll-up. Commit/CI mentions inside individual slices are evidence for those exact commits, not proof the latest `main` is passing. |
| [AMS Content-First UX/UI Implementation Map](AMS-UXUI-CONTENT-FIRST-IMPLEMENTATION-MAP.md) | Detailed view-by-view implementation/change history. Check the latest source and progress roll-up before treating historical checkpoints as current. |
| [Drawer Guidelines](AMS-DRAWER-GUIDELINES.md) | Shared drawer use, responsive geometry, focus, form and action behavior. |
| [Modal Guidelines](AMS-MODAL-GUIDELINES.md) | Shared modal/confirmation behavior, focus management, safety and visual contract. |
| [Kanban Guidelines](AMS-KANBAN-GUIDELINES.md) | Board stages, drag/drop, pending/rejected writes, read-only behavior, and responsive interaction. |

Do not restart an independent architecture redesign from the older general prompt. Implement the already approved structure unless the user explicitly approves a product change. External admin templates are pattern-level references only; use the adoption gate in the Main-Content Restructuring Specification §2.1.

## 4. Engineering, security, workflow, and verification

| Document | Use it for |
|---|---|
| [AMS Frontend Engineering Standards](AMS-FRONTEND-ENGINEERING-STANDARDS.md) | Frontend routes/state/API-client use, mutation states, forms, overlays, permission-safe UX, and acceptance checklist. |
| [AMS Backend API and Data Integrity Standards](AMS-BACKEND-API-AND-DATA-INTEGRITY.md) | Server validation, authorization, transaction/concurrency, idempotency, audit, and persistence boundaries. |
| [AMS E2E and Regression Test Matrix](AMS-E2E-AND-REGRESSION-TEST-MATRIX.md) | Cross-module behavior, Finance, role/security, bank-testing, and release evidence. |
| [AMS Implementation Traceability Register](AMS-IMPLEMENTATION-TRACEABILITY.md) | Requirement IDs and evidence. Historical rows/PR references are dated snapshots; recheck current branch and workflows. |
| [AMS AI Phased Implementation Workflow](AMS-AI-PHASED-IMPLEMENTATION-WORKFLOW.md) | Safe incremental AI execution, audit-first stages, checkpoints, recovery after interruption, validation and delivery reporting. |
| [AMS End-to-End Execution Prompt](AMS-END-TO-END-EXECUTION-PROMPT.md) | Canonical copy/paste operating prompt. It follows the roadmap, carries forward existing changes, requires evidence-based status updates and timeout-safe checkpoints. |
| [Legacy Navigation-First Prompt](AMS-NAVIGATION-FIRST-PHASED-EXECUTION-PROMPT.md) | Compatibility pointer only. Use the End-to-End Execution Prompt and Delivery Roadmap; this filename is not a separate schedule. |
| [AMS Workflow Audit](ams-workflow-audit.md) | Historical audit findings as of its stated date; not current implementation status or target navigation authority. |

## 5. Current documented production and operations references

These documents define the current **documented contract** for production operations. They do not prove that Hostinger, database, backup infrastructure, storage or notifications are configured and healthy.

| Document | Purpose |
|---|---|
| [Production Cutover / Hostinger Handoff](PRODUCTION-CUTOVER.md) | Documented production environment, deployment target, configuration contract and release requirements. Verify saved Hostinger repository, domain, branch, and variables before deployment. |
| [P5D Native Production Cutover & Rollback](AMS-P5D-CUTOVER-ROLLBACK-RUNBOOK-20270101.md) | Operator hold points and rollback decision tree for the current 55→97 deployment. Prepared only; actual approval and evidence required. |
| [Production Cutover Checklist](production-cutover-checklist.md) | Required runtime and artifact evidence before production readiness is declared. |
| [Production Readiness Gate](production-readiness-gate.md) | Authenticated `GET /api/system/production-readiness` checks and response semantics. |
| [PostgreSQL Backup & DR Runbook](postgres-backup-dr-runbook.md) | PostgreSQL provider backup, restore verification, RPO/RTO expectations and DR ownership. |
| [Private Document Vault Contract](private-document-vault.md) | Private object storage, checksums, access, and coordinated document recovery. |
| [Persistence and DR Overview](persistence-and-dr.md) | High-level recovery index and explicit distinction between current PostgreSQL production recovery and legacy JSON restore tooling. |

Before any production claim or destructive operation, verify the latest deployed release, authorized runtime settings, the full runtime-discovered migration/checksum set, reconciliation, MFA, backup/restore artifact binding, document-object integrity, and enabled integration readiness. Do not assume that a successful build or database health check satisfies the complete readiness gate.

## 6. Historical migration and staging-only references

The documents below preserve useful context, migration utilities, or earlier rollout plans. They are **not alternate production runbooks** and must not be followed as if their old rollout assumptions were current.

| Document | Classification and caution |
|---|---|
| [PostgreSQL Foundation](AMS-POSTGRES-FOUNDATION.md) | Historical initial-schema/staging foundation. Do not infer the current schema or repeat migration 001 against production. |
| [PostgreSQL Reconciliation](AMS-POSTGRES-RECONCILIATION.md) | Historical/staging reconciliation method. Not proof of live source mode or authorization to cut over. |
| [PostgreSQL Staging Import](AMS-POSTGRES-STAGING-IMPORT.md) | Staging-only importer. Does not perform the production repository cutover or physical document-object migration. |
| [Relational Migration Plan](AMS-RELATIONAL-MIGRATION.md) | Earlier logical migration plan. Do not treat its “next stage” list or rollback assumptions as current tasks. |
| [PostgreSQL Cutover and Rollback Constraints](AMS-POSTGRES-CUTOVER.md) | Earlier cutover safety context; explicitly documents that JSON rollback is blocked under the current production guard. It is not an executable JSON rollback procedure. |
| [PostgreSQL Backup Restore Rehearsal](AMS-RESTORE-REHEARSAL.md) | Staging-only PostgreSQL dump restore into an isolated empty rehearsal database, including migration checksum verification. It is not a production restore command or proof of provider readiness. |
| [Structural UX/UI Change Map](AMS-UXUI-CONTENT-FIRST-IMPLEMENTATION-MAP.md) | Detailed dated history. See Section 3. |

Historical docs must retain their context but must not state old deployment/migration stages as current facts. If their instructions are reused for staging, verify compatibility with the current scripts and source first.

## 7. Module and integration scope boundaries

- No standalone CRM, Proposal, or generic Approval primary module.
- Keep quotation workflows in Finance and preserve compatible records/APIs where consumers still rely on them.
- Keep client requests and message threads owned by Inbox; Careers applicants are owned by Website CMS → Careers → Applicants.
- Keep canonical vendors/freelancers under Team & Resources; Finance references their records.
- Keep private documents in the canonical Documents library and preserve authenticated, permission-checked access.
- Keep bank integration provider-dependent until the official contract, enabled-feature list, sandbox, and certification requirements are available.
- Role/persona presentation may change default priority or useful columns only within existing permissions; it must never grant access or change business meaning.
- Do not create fake production data, parallel record stores, new permission models, or frontend-only states for money movement.

## 8. Change and maintenance rules

1. Update the canonical owner document first, then reconcile all secondary references touched by that change.
2. Add explicit **status**, **scope**, **last reviewed date**, and **evidence reference** when the document records changing implementation or operational state.
3. Distinguish **target specification**, **verified implementation**, **historical snapshot**, **staging-only procedure**, and **provider-dependent capability**.
4. Do not hardcode the latest migration prefix in readiness docs; check all migration files discovered by the current runtime loader against applied versions and checksums.
5. When retiring a document, keep it only if history/recovery value remains; add a superseded/historical notice and link to its replacement.
6. A documentation update does not itself verify code, current CI, runtime configuration, or a live deployment.


## Consolidated UX/UI documentation access (6 November 2026)

- UX/UI principles: [Canonical Standard](AMS-UXUI-VISUAL-HIERARCHY-CANONICAL-STANDARD.md).
- UX/UI test matrix and evidence: [UX Audit Playbook](AMS-END-TO-END-UX-AUDIT-AND-QUALITY-STANDARDS.md).
- Conflict register and safe consolidation criteria: [Consolidation Map](AMS-DOCUMENTATION-CONSOLIDATION-MAP.md).
- Acceptance gates and checks: [Validation Checklist](AMS-DOCUMENTATION-VALIDATION-CHECKLIST.md).
- Sole general execution entry: [End-to-End Execution Prompt](AMS-END-TO-END-EXECUTION-PROMPT.md).

Retain historical records and standalone specialist prompts until all unique requirements, inbound references and relevant SHA evidence are mapped. Documentation-only updates do not certify current production behavior.
