## 2 January 2027 WIB — P5G owner UAT visual detail correction (isolated candidate)

Owner supplied eight screenshots after P5E/P5F. Sales target month now uses the existing required themed month picker. Delivery exceptions use 12px gaps without duplicate dividers; standalone supplemental disclosure cards share 16px insets and one View/Hide details control without generated chevrons. Project Registry separates Owner and Assigned team in table/card/board (explicit actual membership preserved, owner-only record not manufactured as member). Task list separates blocker flag from 144px stage control, retains original status rules; timeline State uses intrinsic badges with aligned Inspect actions and authorized assignee names instead of IDs. Finance reporting basis uses the same single disclosure. All are presentation changes; server, migrations, RBAC, Finance logic, and approved production unchanged. Browser tested 26 views at 1680/1280/390 light/dark, then four targeted final observations; no page errors. Registry 1280 width matched scroll region 976px and owner/team are independent. See verified backup and report; human UAT remains pending.

## 2 January 2027 WIB — P5E: preserve public site integration during AMS cutover (isolated candidate)

Owner resumed AMS after approval of the public website V14. Verified production main `b564c1a76a059dd605460db9231ae15dddeaee91` contains the one-file Careers CORS hotfix above d838c401; current main push AMS CI and Quality Gate results are successful. Restored P5D exact `10edce2ae9a4a18503ca49d7b13a8e3957013e1a` tree `cb165bc007ab3cf19373ab082da4c9f1f70ca214` from verified ZIP and Git bundle: 846 tracked files identical. Candidate deliberately preserves the narrower insight slug matcher and the idempotency upload header while incorporating the live Careers policy. Cross-origin permissions now bind exact public CMS reads to GET and public intake writes to POST; protected editorial/applicant/private endpoints remain same-origin and authenticated. No UI, migration, Finance rules, or RBAC changes. Fresh synthetic PostgreSQL 17.12, 97 migrations, verified real isolated AMS HTTP and middleware; no actual web inquiry or application submitted. Production remains 55 migrations, no main push or deployment. Remaining gates are actual stakeholder UAT, the four policy choices, production backup/DR measurement and independent reconciliation, then explicit release authorization. Never claim synthetic evidence as live proof.

## 31 December 2026 WIB — Reconstruction Stage 8C (isolated candidate)

Migration 061 connects inquiry qualification (need, scope, decision, next step, versioned history) to canonical linked client quotation. New quotation requires existing client and, when inquiry-linked, matching qualified conversion. Draft only creation, immutable once review starts, expected-version CAS, stable request identity, reviewer independent of creator, separate recorded delivery/customer acceptance references, and accepted-only draft invoice conversion with idempotent replay. Existing historically linked records are preserved; unsupported legacy transitions do not confer acceptance. Finance quotation drawer and Inbox qualification connect to API; external send/payment not initiated. Actual fresh PostgreSQL baseline plus focused 8A–8C integration passed 11/11, including audit rollback, invalid transition, independent actor, immutable draft, customer acceptance and authenticated endpoint. Full regressions 1,207 tests, 1,176 passed, 31 opt-in skipped, zero failures. TypeScript, docs, shared UI and build with 61 migrations passed. Visual UAT still required. Next Stage 8D contract/onboarding/handoff.

## 31 December 2026 WIB — Reconstruction Stage 8B (isolated candidate)

Migration 060 connects internal follow-up queue to canonical sales inquiries and active authorized PICs. One active follow-up per inquiry; immutable terminal outcomes, reschedule version CAS, recorded reasons, operator/date/time and history, atomic audit, deletion guard, search/owner filtering and real pagination. Due Today, Upcoming, Overdue, Completed and Cancelled use WIB. Existing Inbox Follow-ups layout uses shared tabs, register, right drawer, custom date control and source-aware loading/error/empty states; Sales Inquiry reader links to a scheduling drawer. No automatic message or external notification. Actual synthetic PostgreSQL create/replay/status/conflicts/audit rollback and authenticated options checks passed (2/2 focused files), 19/19 Inbox UI rendering tests; full regression 1,206 tests, 1,176 passed, 30 opt-in skipped, zero failures. TypeScript, docs, shared UI and production build with 60 migrations passed. Runtime visual interactive UAT still required. Next Stage 8C qualification/quotations.

## 31 December 2026 WIB — Reconstruction Stage 8A (isolated candidate)

Public inquiry replay now compares an immutable normalized submission fingerprint, not only the public ID. Race-safe retries preserve one lead/audit/internal notification; mismatched payload and legacy unknown fingerprint fail closed. Business Inbox cannot assign applicant states or change record type. Canonical and legacy CRM client conversion use shared identity advisory locks and locked records; conflicting company/email or ambiguous identity requires review instead of automatic merge. Client retains original acquisition source plus inquiry history. Existing project and billing conversion workflow remains unchanged until later stages. Actual synthetic HTTP tests validate concurrent replay, altered payload, stage separation, acquisition history, duplicate prevention, and conflicting identities. Baseline PostgreSQL integration and new focused test 9/9 passed; full regression 1,205 tests, 1,176 passed, 29 opt-in skipped, zero failures. TypeScript, docs, shared UI and production build with 59 migrations passed. No production changes. Next Stage 8B follow-ups.

## 31 December 2026 WIB — Reconstruction Stage 7 hardening, readiness and recovery (isolated candidate)

Reconstructed migration 059: owner-created public-schema relations RLS enabled, public/anon/authenticated object and column grants revoked, sequences/routines and global/schema default ACLs scoped to migration owner hardened; each future migration must pass catalogue inspection before commit. Eleven independent readiness checks include audit integrity, protected MFA secret evidence, namespace isolation, actual encrypted and decrypted vault checks, verified provider review, backup RPO≤15 min/RTO≤60 min/retention≥35 days with hash-bound review evidence. Migration 046 reviewed against exact historical GitHub file at bf07dba3f114a3491cb4ce40eddcabf1a57c8ad8 (a3552922…); 59 migration fresh and historical variants have equivalent schema and six article contents apart from generated publishing timestamps and four preserved article IDs. Review requires known checksum, exact required hash, release and database identity bindings; no production checksum rewrite.

Actual encrypted synthetic logical snapshot/recovery on PostgreSQL 17.6: 39 tables, 192 rows, 59 migrations, IDR 1,250,000 synthetic invoice with correct payment/balance, two immutable private-file versions, ACL, audit chain and old-session revocation. Full restore 0.913 seconds on synthetic fixture only; wrong target, wrong archive key, tamper, missing or wrong-key vault object rejected. Restore target was freshly created on explicitly isolated loopback and destroyed after test. Not a provider/PITR or real retention certification. Final regression and integration counts below; no production access/change, remote push or external dispatch. Next Stage 8A.

## 31 December 2026 WIB — Reconstruction Stage 7C (isolated candidate)

Reconstructed 058 internal notification outbox: enqueue in same transaction as inbound submission/approval audit, stable unique event identity, atomic SKIP LOCKED delivery to AMS only, cursor pagination/counts after authorization and read-state counts in Notification Center. No Telegram/email external delivery. Finance/Dashboard share native issued invoice predicates, exclude quotations/drafts/cancelled/voided records and voided expenses, use remaining balance and WIB due dates; presentation reference rates share a dated, validated workspace source with malformed/stale/future FX unavailable. No native transaction or ledger denomination is converted. PostgreSQL runtime rejects TLS downgrade, URI options that override verification, and plaintext outside isolated loopback; diagnostics exclude raw database URLs/detail. Provider encryption requires dated review evidence instead of inferring it from PostgreSQL mode; actual provider remains unverified, external channels disabled. Production readiness remains NO-GO.

Validation: fresh real PostgreSQL 17.6 applied all 58 migrations; 16/16 actual integration tests passed including outbox rollback, duplicate event, concurrent drain and visibility-filtered cursor. Node22 full regression: 1,200 tests, 1,176 passed, 24 opt-in skipped, zero failures. TypeScript, production build, docs, shared UI audit and transport policy tests passed. Newly reconstructed candidate, not original lost source. Next: Stage 7 post-7C namespace isolation, independent readiness evidence/migration 046 gate, backup/restore simulation and vault status independence, then 8–11 and Stage 12A isolated preflight. No remote push or production changes. Save cumulative verified backup before next work.

## 31 December 2026 WIB — Reconstruction Stage 7B (isolated candidate)

Reconstructed record-level Project/Task/Time Tracking checks with canonical user identity and fail-closed ambiguous/cleared assignees; restrict contributor project mutations, remove budget/client contact fields, restrict related documents; split career applicant APIs and public recruitment notifications from business Inbox and search. Document version migrations 056–057 add immutable reserved/confirmed/retired objects, lock version and upload reservation, verify actual stored content, archive instead of destructive deletion, flag unresolved version/integrity evidence, and avoid fake upload timestamps. Reconciliation requires all 13 expected checks as literal true and valid time order; source audit chain checks linkage. No provider dispatch, real banking data, remote push or production modifications.

Validation: PostgreSQL 17.6 fresh migration of all 57 files; 15/15 actual integration tests passed, including concurrent document reserve/CAS, retained versions, archive and authenticated synthetic access denial tests for separate applicants, task reassign/move, time log, documents, search and notification bulk read. Final Node22 regression: 1,194 tests, 1,171 passed, 23 opt-in skipped, zero failures. TypeScript, shared UI inventory, docs, production build passed. Pending upload recovery is explicitly blocked for review; no automatic external object deletion. Newly reconstructed candidate, not the original lost commit. Next 7C, then readiness/security, remaining 8–11 and 12A. Retain verified cumulative backup before continuing; no stage approval required in testing.

## 31 December 2026 WIB — Reconstruction Stage 7A (isolated candidate)

User authorized reconstructing lost backend stages and continuing without batch approval, with permanent backups and final-only report. Exact remote baseline main b550a24e3583e9f4888f80332e8d41a125a2117f (55 migrations); recovered clone is on local reconstruction-stage7-isolated. No production changes, push, provider requests or real financial transaction.

Reconstructed the approved Batch 7A critical controls: canonical PostgreSQL account and challenge locks; one-use challenge/recovery proof; atomic session, last login, factor consumption and audit; fail-closed MFA disable current-proof/session verification; legacy JSON compatibility single-process atomic save. Audit verifier checks prior linkage and exact CHAR(64) GENESIS padding without rewriting history. Backup recovery proof must follow timestamp of same backup and match SHA-256. Object storage verifies actual encrypted GET bytes and rejects oversized/untrusted content, rather than trusting HEAD metadata; download requires checksums and records audit before sending bytes. Dependent qs override updated to 6.17.2, npm lock and reproducible CI Node 22 install restored. Public registry audit observed zero known advisories; no schema change.

Reconstructed Stage 7A verified: fresh PostgreSQL 17.6 applied all 55 migrations; 13/13 integration tests passed, including focused 5/5 simultaneous HTTP MFA verification, one recovery code across different challenges, transaction audit fault rollback, expiry/attempt limit, linked audit tamper/deletion. Backup and mock-object storage tests passed. Node 22 full regression: 1,191 tests, 1,170 passed, 21 opt-in skipped, zero failures. TypeScript, production build with 55 migrations, docs (66 Markdown, zero issues) and shared UI inventory checks passed. Exact lock registry audit zero vulnerabilities. This is a newly verified reconstruction, not recovered original code. Restore cumulative Git bundle from Library if scratch disappears. Next: Stage 7B record/privacy/document version and migration validation, then 7C and remaining Stage 7 containment/readiness and recovery. Do not change established RBAC business policy or release production without separate authorization.

## 30 December 2026 — Notification Center frontend closeout

The user paused Stage 6 backend discussion and requested a notification redesign before further work. Notification Center remains anchored beside the authorized page header with the shared stable popover and one bounded scrolling feed. It now provides All/Unread/Priority views of the already-authorized server records, WIB date grouping, type/severity icons, compact readable rows, explicit mark-read and mark-all actions, local load-more for returned records, source-aware empty/loading/stale/error states, and links only to registered authorized active workspaces. The legacy approvals placeholder, untrusted/external URLs and action/redirect/preview deep links are not treated as actionable notification targets. Read state is changed only after authoritative server acknowledgment, with a read-back after failed/unknown results and no automatic write retry. Polls cannot overwrite newer acknowledged state; stale data is signaled and read actions disabled until reload. Existing API endpoints, server filtering/RBAC, database, notification delivery/generation, Settings, login and approved module designs are preserved. Validate tests/build/live asset and obtain user review of the authenticated notification center before Stage 6 backend audit.

## 30 December 2026 — Dashboard iPad/Safari screenshot corrections

User approved login and supplied two authenticated Dashboard screenshots. Recent Activity on a coarse-pointer tablet showed a search control far taller than its three selectors; the former touch rule used auto height while the search input inherited 100% height. The scoped V2 toolbar now owns a definite 36 px pointer / 48 px touch control height, uses an independently sized inner search input, aligns the three compact filter slots at the right edge, and removes the inactive Reset grid track. Narrow containers use deliberate stacked rows. When Projects has a verified empty portfolio and the disclosure is collapsed, the wide desktop work lanes stretch to matching lower edges; the progress card absorbs the difference, not the disclosure. Populated, expanded and narrow layouts retain natural height. Existing filter state, date scope, reset, sorting, export, project source/permission logic, login and other modules are unchanged. Validate targeted responsive/source regression, full tests, build and live asset, then ask the user to review on the actual tablet; no authenticated Safari visual claim.

## 30 December 2026 — Dashboard layout correction and login rework

The user reported the last Dashboard currency additions disrupted the approved composition and requested a full login visual rework. This revision restores both financial card action rows to their approved period + open-register arrangement. The two-currency preference is a single compact toolbar group with an on-demand source/import disclosure, and the large metrics never concatenate two long monetary values. Native chart axes, exact-value tables, record scopes and all source/permission guards remain unchanged. The login page now uses the light-first AMS theme, local logo, static decorative brand panel, consistent fields and document scroll; all existing password, MFA, recovery, trust-device, session and navigation behavior is preserved. No backend/auth/security changes. Validate build/CI, live public login layout and its presentation controls without credentials, and user review of authenticated Dashboard before backend discussion.

## 30 December 2026 — approved desktop frontend, deferred currency closeout

The user approved the Settings and global single-focus remediation (main [9a60c90](https://github.com/Kapitech-Agency/kapitech-ams/commit/9a60c90559aafbdb2a1903d4d16f9243fbb73b8d)); the production login confirmed the released shared CSS and a focused field with one 1 px border, no outline or shadow. All nine primary modules were reviewed by the user in sequence. The current slice is the approved deferred Dashboard and Inbox currency presentation, shared with Finance. See [Taskly visual and workspace standard](AMS-TASKLY-VISUAL-AND-WORKSPACE-STANDARD.md).

- Dashboard Finance card and Analytics show original subtotal/record currency with an explicitly approximate IDR/USD equivalent. Finance shares the same display preference for summaries; native worksheet registers, source filters, forms, ledger, chart axes and CSV values remain untouched.
- Sales inquiry reader preserves explicit native amounts and displays a contextual IDR estimate with source publication date and unit rate. Unsupported, ambiguous or missing values remain original. No global Inbox selector.
- Official ECB reference rates dated 29 December 2026; freshness limit seven calendar days and operator-imported daily XML for newer reference dates. No provider integration or CSP relaxation; automatic authorized provider sync, durable source/rate validation and history are backend work. No transaction data leaves AMS.
- Closing source audit found an undated legacy USD formatter in Projects, Clients and Team/Vendors. Projects and client spend now use the canonical IDR source definition; independently denominated contract/vendor amounts use native formatting. No data mutation, journal, permission, source API, or financial formula was changed.
- Cross-module regression scope: ordered and role-filtered navigation; Dashboard Overview/Analytics source-truth; Inbox Review/Table, reader and pagination; Projects registry, task and filter semantics; Client directory and data-state guards; seven Finance areas, record currency and accounting gates; Team and People Operations previews; Document vault and upload behavior; Website CMS actions and permissions; Settings catalog, honest previews, and global focus policy. Shared component inventory and docs integrity remain required.
- This is desktop frontend visual acceptance, not proof of complete production operations. Preview-only settings and People Operations workflows, live Kopra banking, exchange rate automation and data migration remain explicitly outstanding. Actual authenticated visual QA and narrow-device redesign remain separate gates; automated/source checks do not substitute for them. Do not enable backend or modify mobile layouts without the agreed next phase.

## Sidebar and account-flow refinement — 29 December 2026, 16:06 WIB user direction

- Main [5d7f20b](https://github.com/Kapitech-Agency/kapitech-ams/commit/5d7f20b865f5a68832f138e2d51c90fd21a8a541) deployed exact `assets/index-DjxQ0em0.js`. 1,065 tests passed, 20 opt-in skipped; zero failed; build, TypeScript, UI inventory, docs and three remote CI workflows passed. No backend/API/auth/RBAC/time-log data changes.
- No global timer UI on desktop or phone. Legacy timer source deliberately unmounted and unbundled; existing recorded time logs and manual time logging remain. Account menu below Settings consolidates My profile, Edit profile, light/dark mode, and sign-out confirmation. Actual session name is used rather than a hardcoded person; role/tier readable, keyboard focus and navigation supported. Nine-module order and role-filtered destinations unchanged.
- Actual authenticated desktop at 1363×936: Sidebar no timer, menu expands upward with full account information; opened My profile/read-only and Edit profile/Cancel, toggled dark/light (restored light), opened sign-out confirmation and canceled; Projects remained highlighted while viewing Tasks & Execution. No data changed. A long display name truncated in the compact account row, so the follow-up CSS wraps it up to two lines. The Edit profile drawer is still visually crowded; separately recommend reworking it only after user approves next scope. Mobile visual QA remains unverified, as previously documented.

## Taskly reference refinement — 29 December 2026, afternoon WIB

**Deployed source revision:** [a783b4c](https://github.com/Kapitech-Agency/kapitech-ams/commit/a783b4ce9457c74ec1dc1a9778e178977eab991c), live `assets/index-CHxBiWPO.js`; all three remote workflows passed; 1,063 executed tests passed, 20 opt-in skipped, TypeScript, build, shared UI inventory and docs checks passed. Supersedes the older global reporting-period design below.

- Approved shell: no separate global topbar; compact grouped sidebar, actual account anchored at bottom, notification and page actions in contextual headers, optional dark theme. Authenticated light and dark Analytics inspected; profile menu opens upward and light restored.
- Approved Registry uses Grid Cards by default, Table/Kanban/Timeline retained. Live empty register correctly displays one create tile; Grid and Table switched and restored. Tasks List has conditional right inspector on desktop, drawer on mobile and other views; actual source has zero accessible projects/tasks, so no fake inspector or populated card was shown. Settings has vertical four-section local navigation, with independently scoped Event dates on Audit Log and no reporting filter on System Overview.
- Global reporting period removed. Dashboard card-level periods remain. Actual Finance Executive Summary changed December to November 2026, Inbox stayed All dates, Finance persisted November when revisited, then reset to December. Projects, Tasks and Audit Log had their own All dates controls; independent filters are also covered in automated tests.
- Dedicated mobile navigation, layout and responsive controls implemented; the visual mobile gate is **not completed** because the available browser did not provide a phone viewport and isolated preview/browser installation returned access errors. Actual populated Projects/Tasks cannot be verified without records. Do not claim production readiness from tests alone. Previous desktop module-wide audit occurred on the immediately preceding shell release; final live screenshots verified Dashboard, Analytics, Finance, Inbox, Project Overview, Project Registry, Tasks, Settings overview and Audit Log. No operational mutations or backend/auth/API/database changes. Existing non-design bugs deferred per user.
- Follow-up copy correction: Audit Log help now says its date scope applies only to this audit log, rather than describing the removed shared reporting period. No logic change.

## V2 Taskly rebuild — completion and final visual verification — 29 December 2026

**Status: nine-module frontend redesign implemented and final desktop visual regression completed.** The UI commit [bc2e076](https://github.com/Kapitech-Agency/kapitech-ams/commit/bc2e076539b99281235e85d902ac038dbd537d67) is deployed to [AMS](https://ams.kapitech.id/admin/dashboard). Build and live HTML agree on `assets/index-COUweG_g.js`. The authenticated page displayed the same loaded asset. All 1,052 executed tests passed; 20 opt-in tests skipped; TypeScript, shared UI inventory, docs checks, AMS CI, AMS Quality Gate and Documentation integrity passed. No server, database, migration, API client, authentication, RBAC, package manifest or financial calculation files were changed for V2. No production data was created, published, deleted, edited or exported during visual verification.

### Module verification

| Module | Live verification evidence |
| --- | --- |
| Dashboard | Overview and Analytics, source-bound KPI/action and progress lanes, exact inquiry handoff, period and details disclosures; final Overview 13 unassigned / 12 new, no fabricated project/task data. |
| Inbox | Actual 13 messages / 3 sales inquiries; 40/60 Review composition, canonical record selection, filters and template routes, editor cancellation and visible response footer. Final high-priority zero uses neutral emphasis. |
| Projects | Portfolio Overview, registry scopes and layouts, four Task Execution views and 14 delivery worksheets, creation drawer cancel; actual zero project source. |
| Clients | Directory, Contacts, Onboarding, Agreements, Service & Health routes (13 worksheets); explicit empty start lanes; canonical Inbox handoff, create drawer cancel. Zero matching records disables export. |
| Finance | 21 worksheets and 27 additional modes; observed actual 21 COA entries, period/sort/search, invoice/quote picker geometry, month close read-only; final shared period scope and disclosure rechecked, light/dark. |
| Team & Resources | Actual one roster entry, accessible canonical profile in Table/Grid, roles, capacity, vendor and time worksheets, four recorded history weeks, vendor/time forms canceled. |
| Documents | All seven category routes, actual zero visible files, suggested category and file-input layout, upload canceled without selecting files. |
| Website CMS | Actual 61 case studies, 18 services (17 published/1 draft), 6 insights, 6 testimonials, 2 job openings and 0 applicants; filter/pagination/editor open/cancel; recruitment history remains unavailable. Final missing-cover placeholders visible; editorial selects four equal 288×40px controls. |
| Settings | Actual no snapshot, MFA enrollment 1/1, notification settings available, production-readiness source not reported. All four tabs, both Integration worksheets, real audit search/outcome filters, source disclosure, metadata inputs and dropdown equal heights (40px); no settings mutation. |

### Final cross-module verification

- Authenticated desktop 1363×936 in production, all nine module entries revisited on final UI asset, no document-level horizontal overflow. Dashboard Overview and Analytics compared visually with the user-provided Taskly composition; light theme restored at completion. Dark and light representative views and each staged module were reviewed.
- Global period: November 2026 / Filtered → December 2026 / All dates restored; finance period context retained. Command palette narrowed from 1,024px to 768px, one visible focus frame, query navigation and no-result states checked. Notifications actually returned 13 records, with no sample content; source failure now has explicit unavailable UI and retained retry (not forced on production). Account menu and read-only profile drawer open/close verified.
- Header controls, section tabs, segmented filters, empty/source states, register actions, disclosure chevrons, real editor columns and scope-dependent actions checked and refined in the final audit. Separate project/client/document/finance source gaps are not represented by fake records or false positive status.

### Acceptance boundaries

This is a completed FE visual/interaction scope, not a certification of every production capability. Manual review used the available desktop browser and Tier 1 management session; mobile viewport, individual staff permission variants, populated project/client/finance scenarios, production mutation workflows and the 20 opt-in database tests were not manually exercised. Responsive layouts and permissions remain covered by existing source/automated regression checks; do not claim unsupported features work. The live production-readiness source failed to report and the backup register was empty. These are operational follow-ups, not UI issues to hide or resolve by changing protected backend logic.

## V2 Taskly rebuild — Website CMS — 29 December 2026, 08:54 WIB

- Documents final [f8b5fa7](https://github.com/Kapitech-Agency/kapitech-ams/commit/f8b5fa706893ba53fa982bf0628ce7aec96bb2bf) exact index-DnqZ6A6n.js, 1,047 pass/20 skipped, all CI. Actual 7 category URLs, correct project/client description, independent 681/359 lanes, no page overflow, light/dark. Upload form fresh category transitions SOP → Finance → Deliverable → Security → All (blank) verified, Store disabled, custom file chooser visible. No files selected/uploaded/deleted. Report sent.
- Website CMS baseline real source: 61 Case Studies, 18 Services, 6 Insights, 6 Testimonials and 2 job openings, already functional source register and status actions. Publication state was buried in filter popovers; crowded row titles/slugs and inconsistent action emphasis. V2 uses shared visible status scopes ahead of search, actual full-directory counts for complete local lists with source availability guard, server-filtered Insights without invented cross-page counts, applicant status scope only with authorized loaded data. All underlying filters, true status semantics, API/editor, publishing and delete handlers retained. Primary content title opens same edit/inspect workflow, visual title priority, shared table corners and restrained destructive hover. No public content or applicant data changed.
- Validate build/tests/docs/CI and production real list counts, each publication state action (filter only), search and reset, sort/paging as available, editor/inspect drawer opening/cancel only, secure applicants route and aggregate counts only, light/dark and no page overflow. Then Settings.

## V2 Taskly rebuild — Documents — 29 December 2026, 08:45 WIB

- Team & Resources final [a800a3f](https://github.com/Kapitech-Agency/kapitech-ams/commit/a800a3f52c3ca334cd1f9f5788393f08419e9efc) exact index-BVGgTZaa.js, all CI passed, 1,046 tests passed/20 skipped. Actual roster 1 record, no nested buttons, same canonical member drawer on Table and Grid, search no-match/clear, role matrix, 4 recorded time-history weeks, actual project registry and vendor intake handoffs; 3 time views, disabled unsupported tabs, both themes. Visual correction actual Table/Grid same baseline and 32px height; vendor form 224.5/224.5px pairs with blank new skills/rate/location and unchecked Vetted, existing rating fallback visible for review without finance logic changes. Time Project/Linked Task/Date 224.5px, shared date popup verified, no empty-search copy. Forms canceled without saving. Report sent.
- Documents baseline: verified zero source, category filters mixed into file register, redundant empty upload/filter/dropzone, project-client header incorrectly uses infrastructure copy, upload defaults to Contract even when scope differs. V2 puts actual category controls above the primary register, keeps filters for populated/loading/failed source, keeps private vault and verified empty 65/35 with real upload/dropzone and context. All seven category descriptions correct and source-specific empty guidance; no false content indexing claim. Upload uses existing category list, explicit selection or current scope suggestion, exact verified linked project/client ID only when present, same file validation and existing save API. Read-only users see no upload control. No records changed.
- Validate full tests/build/docs/CI and live all 7 category routes, category-specific upload drawer (no files selected or uploaded), valid status filter and private source boundaries, dark/light. Then Website CMS.

## V2 Taskly rebuild — Team & Resources — 29 December 2026, 08:30 WIB

- Finance final [c766968](https://github.com/Kapitech-Agency/kapitech-ams/commit/c7669689dfd2cfe4c84b9aea8fd4fb29fa089903) exact index-BbX4DVwW.js; all CI checks success, 1,043 tests passed/20 skipped. All 21 worksheet routes and 27 extra modes navigated; zero page overflow. November/October period comparison verified then reset to December/all dates. COA 21 rows, search Cash 2 and sort 1000/5600. Month-end actual 0/11 and Close disabled. After correction, quote template width 427 of 461px and invoice 491 of 525px, no stale demo-copy, 36px-high unwrapped Create control, COA info disclosure opens/closes, project registry exact handoff, no duplicate empty recent invoice panel, both themes. No operational save or finance formula change. Report sent.
- Team baseline: one real staff roster record; nested profile buttons, 40h reference more prominent than actual recorded hours, redundant display label, blank loading skeletons, no project allocation next action, vendor and time empty registers with inert filters and duplicate zero KPI. V2 uses one canonical member-detail action in Table and Grid, existing weekly minute calculation rendered as actual hours first, clearly secondary 40h comparison only when nonzero; historical weekly data stays actual. Planned allocation empty links authorized Project Registry when no projects. Vendor verified empty has clear Inbox intake / skill matrix handoffs without inventing profiles; Time Tracking verified empty offers existing entry workflow and true totals or billing classification in independent lanes. Unavailable sources and disabled capabilities retain the existing boundaries.
- Next validate tests/build/lint/docs/CI, actual roster and Grid profile detail open/close, search, roles, capacity, vendor directory and skill matrix, safe add vendor/time entry drawer open/cancel, three Time Tracking views, unavailable tabs, light/dark. Then Documents.

## V2 Taskly rebuild — Finance — 29 December 2026, 08:16 WIB

- Clients final [b8b139b](https://github.com/Kapitech-Agency/kapitech-ams/commit/b8b139bc53c519650745a4cbf83665e5e847523d) live exact index-CFJBwTHU.js; 1,041 tests passed/20 opt-in skipped; CI/Quality Gate success (docs check local and initial stage CI). Actual desktop 681/359 lanes, all action-arrow x coordinates 1270, onboarding disclosure 16px below primary panel with 4 visible steps on open and correct dark/light behavior. All 13 Clients worksheets, Add Client drawer open/cancel and the real Inbox Sales Inquiries route verified; current client/contract/retainer source empty, no record creation. Report sent.
- Finance live baseline: Executive KPI contexts unnecessarily long, empty trend and receivable panels with misplaced actions, quotation filters and zero count when there are no records; Period Performance and Chart of Accounts table bottom corners squared; Month-End 0/11 genuine controls and disabled close, status/action text wraps. 21 actual COA rows.
- Finance V2 preserves formulas, existing data and permission boundaries. Normal metric context condensed; full measure definitions remain inspectable. Real no-movement state links to Client invoices and expenses, receivable review action on consistent footer, actionable recent invoice empty state. Shared Finance tables and worksection controls use the V2 spacing, radius, alignment and readable data cells. Client Billing and Expenses verified-empty states remove inert search/sort/count; stale/unavailable/populated and linked-client scope retain original filters. Existing record creation handlers only. Source error/period guards unchanged.
- Next validate exact local test/build/CI, inspect production all six group routes and 21 worksheets, actual period comparison, COA sort/search, source and closing evidence, open/cancel real invoice/quotation drawers only. Light/dark and no page overflow. Then Team & Resources.

## V2 Taskly rebuild — Clients — 29 December 2026, 08:04 WIB

- Projects and Tasks deployed [bc4d2dc](https://github.com/Kapitech-Agency/kapitech-ams/commit/bc4d2dcd01521c0fd8ce7ff9e533689e62ce287d) exact index-B2qx2XN3.js; 1,040 tests passed/20 skipped; all three CI checks passed. Real browser 1363×936: Overview lanes 681/359 in both themes, new-project drawer opened and canceled, all 6 Registry lifecycle scopes and 3 layouts, all 4 task layouts and 14 delivery worksheets navigated with no root overflow. All project sources are currently empty; populated project workflows not manually tested; no operational records changed. Stage report sent.
- Clients baseline screenshot showed search/sort and duplicate 0/0 counts in completely empty accounts, square bottom-edge from embedded table and long onboarding text strip. V2 confirmed-empty Directory/Contacts/Onboarding now prioritizes canonical creation and authorized next actions in 65/35 lanes; filters and paging remain on loading/unavailable or actual populated scopes. Onboarding requirements on demand, no implied approvals. Contracts/Retainers remove filters from verified empty registers; action uses existing handlers or the prerequisite client directory. Retainer usage warning and metrics remain when actual retainer records exist. No service or finance logic changed.
- Next: validate exact build/CI and browser Directory, Contacts, Onboarding 3 worksheets, agreements 4, service 4, drawer open/close, light/dark, verify source-limited states. Then Finance.

## V2 Taskly rebuild — Projects and Tasks — 29 December 2026, 07:53 WIB

- Inbox correction [f32b442](https://github.com/Kapitech-Agency/kapitech-ams/commit/f32b4422f3b2ec2e7c3b9aa4ce99f22914939d95) deployed exact live index-S9Lz3ecR.js; 1,037 tests passed/20 opt-in skipped; CI passed. Actual selected reader pane 578px at top 341; response footer bottom 918 within 936px viewport in light/dark, triage fields before long message, queue links select unassigned and unread (actual 12), no overflow. No record writes. Inbox report sent.
- Project baseline audit: four shared KPI cards had weaker hierarchy than Dashboard; empty Overview was one wide passive panel; Registry and Tasks repeated empty context KPI rows; Tasks defaulted to board with queue scopes buried in filters. V2 defines common panel and metric geometry, new confirmed-empty project start surface (real CTA and actionable setup steps, service lines explicitly zero only when source is empty), populated open delivery rows with saved progress and true exception priority. Registry portfolio context on demand only after records exist, true-empty CTA uses existing permission-gated editor. Tasks List default with explicit Board/Kanban, Project Queues, Blocked Work and visible role-safe queue presets; optional queue metrics only for real records. All project-scope workspaces use new context bar and fold instructional guidance, never fake milestones, changes, campaign, capacity or handover evidence.
- Validate build/tests/docs/CI plus actual Projects Overview, Registry lifecycle Table/Board/Timeline, new-project drawer open/close only, four Tasks worksheets/scope, Planning/Content/Resources/Controls worksheet navigation, stable light/dark and no horizontal overflow. No source mutations. Next Clients.

## V2 Taskly rebuild — Inbox visual correction — 29 December 2026, 07:45 WIB

- [4d694d9](https://github.com/Kapitech-Agency/kapitech-ams/commit/4d694d9c7ecd122432fe53d027428056d8658ff0) deployed with exact live bundle index-C2ihICYi.js. 1,036 passed/20 opt-in skipped, all CI pass. Real desktop layout 412/628px, 13 inbound, 10 visible rows, current-scope counts, selected inline reader and existing Table Drawer verified; focus restored and exact Dashboard priority handoff selected canonical record, close removed URL parameter. Sales, Vendor Intake and both explicitly unavailable categories reached. Follow-ups/automatic routing remain unavailable. Template search actually narrowed 4 to 2, restored; preview drawer opens/closes. Light/dark both checked; no root/main horizontal overflow or operational mutations.
- Browser found long incoming briefs pushed triage and response actions below fold: reader panel measured 854px even when its top was 342px. Move actual triage controls immediately below sender, calculate available viewport height from current pane position so response footer stays visible, and link actual Unassigned/New summary rows to their saved queues. Recheck before advancing.

## V2 Taskly rebuild — Inbox — 29 December 2026, 07:40 WIB

- Dashboard correction [b725d91](https://github.com/Kapitech-Agency/kapitech-ams/commit/b725d91109511d30772580461aa8c20f261b5e46) deployed with exact live index-BlkvbTv5.js and all three CI workflows passed (1,033 tests pass, 20 opt-in skipped). Actual Analytics parent flex and 681/359px independent lanes, closed details 52px, open/collapse inquiry volume/status/services and financial period popup verified in both themes. Overview greeting corrected, upcoming compact, new finance period placement, no root/main overflow. Report delivered.
- Inbox Review uses actual desktop 40/60 list and inline reader, meaningful current-scope counts before selection; table and narrow device use canonical Drawer. Exact Dashboard deep links select a real current role/category/filter record or report unavailable without selecting another record or marking read. Clarify 13 unassigned / 12 new are **all inbound messages**, not 13 sales inquiries (Analytics actual sales count 3). Real first two unassigned inbox records now have direct links.
- Keep all existing callbacks and permission gates. Category vs Queue labelled separately. Follow-ups and automatic routing have no configured source; maintain honest unavailable state. Response Templates stays actual four-record register with search/filter inside the owning surface. Verify tests, build, docs, CI then live Inbox review/table, exact handoff, selected inline reader, close focus, no source mutations, categories, Follow-ups and both Routing & Templates tabs in light/dark.

## V2 Taskly rebuild — Analytics visual correction — 29 December 2026, 07:33 WIB

- [4a66bb4](https://github.com/Kapitech-Agency/kapitech-ams/commit/4a66bb4d0b6f6d5b06390fa3c987c4fe5fa5cee6) deployed with exact live index-CoZvjS77.js, 1,032 tests passed/20 opt-in skipped, CI passed. Actual 1363×936 desktop audit found the legacy outer Analytics grid still split the new V2 layout and disclosure into 520px columns, leaving a huge blank disclosure; the real working lanes measured only 330/174px. This is a release-blocking visual defect despite successful CI. Correct the parent to a vertical stack and full-width children; verify actual 65/35 lanes and compact closed disclosure in both themes before advancing to Inbox.

## V2 Taskly rebuild — Dashboard audit & Analytics — 29 December 2026, 07:30 WIB

- V2 shell and Overview [d3500d4](https://github.com/Kapitech-Agency/kapitech-ams/commit/d3500d433b8224f946bc0ea4c7570832fce3ee6a) deployed, exact live bundle index-CMtF-cZU.js, 1,031 passing tests (20 PostgreSQL opt-in skipped), all three CI workflows successful. Live 1363×936: first-run light default, four actual values, two priority inquiry rows (13 unassigned, 12 new); Unassigned clicked to the canonical filtered Inbox. Dark theme and light restore checked; no root/main horizontal overflow.
- Audit identified inconsistent greeting (role label used instead of personal display name), prematurely unavailable status while loading, overlarge true-empty task and deadline states, and Analytics default pipeline report >1,000px tall. Corrected greeting to use only recorded profile display name or generic time-based greeting; loading state and compact empty geometry; Analytics independent financial/delivery and sales/receivables lanes, four glance signals, actual pipeline summary and optional full detail disclosure, source filters and exact-value tables retained. Analytics buttons focus on authorized report actions rather than duplicate create actions. Await local validation, push and visual retest; then move to Inbox.

## V2 Taskly rebuild — 29 December 2026, 07:20 WIB

- User rejected the previous design as dense/unclear, approved a new complete UI blueprint and explicitly requested no approval pauses before 15:00 WIB. The existing source, role policy and data semantics remain binding. Supersede previous visual composition; light default with optional persistent V2 dark choice. No backend changes.
- Separate Overview and Analytics mockup source is implemented in a local React preview outside the production checkout. The cloud preview endpoint returned a confirmed 403 and could not render; do not claim its visual QA passed. Implement source-backed production view in incremental releases and immediately validate the actual live render in both themes. Never fabricate tasks, completions or charts.
- V2 foundation: new shell visual owner and DM Sans (bundled OFL), neutral white/off-white light canvas, equivalent dark palette, quiet contextual tabs with measured gap, persistent V2 theme, consistent typography. Dashboard now greets the actual logged-in user, exposes due today and current completed tasks (no timestamp inference), active projects and unassigned inquiries for authorized management, finance-only fallback; Today prioritizes real inquiry actions, actual task controls, upcoming and exceptions. Right column starts with task status progress and actual Creative/IT project context, then Finance/portfolio and inbox register. Prior styling is historical. Work in progress: verify tests and live screenshot, then rebuild Analytics and individual modules; audit repeatedly before final report.

## Taskly redesign — Cross-module audit and corrections — 29 December 2026

- All nine module redesigns are implemented. Settings [7ed77fe](https://github.com/Kapitech-Agency/kapitech-ams/commit/7ed77fe649f0eb97e25cf639a73bfd8e9abf4bcc) was verified deployed and all three CI workflows passed. All four Settings workspace views and both Integration worksheets reached. Security disclosure and read-only review verified, without changing credentials, permissions, notification settings or backups.
- Whole-app desktop review at 1363 × 936: both Dashboard views and all eight other module landing views reviewed in light; each of the eight landing views had no horizontal root or main overflow and consistent 36px header controls. Existing dark theme was restored. The final correction pass aligns contextual breadcrumbs, long-title panel actions, filter widths, Settings glance cards, Finance summary surfaces, Time by Project empty state, vendor action priority and CMS table detail spacing. Retain all saved routes, access checks, financial definitions and source semantics.
- Final release verification must cover full tests, lint, docs/UI inventory, build, CI, and live correction checks in both themes. Desktop evidence is not a claim of exhaustive mobile-device or per-role manual QA. Known missing backend sources remain correctly marked unavailable; empty live projects, clients, documents, invoice, time and vendor registers cannot attest populated transaction flows. No dummy data was created or operational records changed. Production readiness and backup history are not confirmed.

## Taskly redesign — Settings — 29 December 2026

- CMS [c580890](https://github.com/Kapitech-Agency/kapitech-ams/commit/c5808901fa3a11fd0b2e9e48016675fb5e5b7573) deployed and all three CI workflows passed. Actual sources: 61 case studies, 18 services, 6 Insights, 6 testimonials, 2 openings; applicants route rendered without opening applicant private details. Search Pertamina narrowed 61 to 1 and was restored. Case study editor and service inspect drawer closed and restored focus; no publish/unpublish, save or delete. Wider primary title and quiet action styling verified.
- Settings system overview uses shared Taskly metric cards with the four existing source-backed signals (backup, security, notification settings, production readiness), with explicit unknowns. Readiness evidence is flat instead of nested status cards. Integration Overview uses the shared glance cards with the existing server metadata only; provider delivery is not inferred. Access & security preserves every existing source, guard, field and mutation; routine password change is a keyboard-accessible disclosure, controls use the shared field appearance, and the existing initial password field is visually masked. No changes to auth, MFA, role policies, backups, integrations or API behavior.
- Verify four actual Settings parent views, Integration Overview/Website CMS, audit filter and read-only security disclosure, without changing passwords, MFA, account, metadata or creating a backup. Then perform a whole-application final visual/functional audit and address findings. Known source limitations (readiness unavailable and no backup records) must remain explicit; do not claim full production readiness.

## Taskly redesign — Website CMS — 29 December 2026

- Documents [8b4f73f](https://github.com/Kapitech-Agency/kapitech-ams/commit/8b4f73f3f607a51d8d86daa04df49e86ef963dbe) deployed and all CI passed. Seven category selections changed real URL/pressed state, filter disclosure expanded, upload drawer full-width selects, incomplete Store document disabled, close restored focus; no actual document records, upload, download or deletion.
- CMS Case Studies, Services, Insights, Testimonials and Careers (job and applicant registers) now place their existing filters, count/state, loading and register inside one shared titled panel; table/loading shells are embedded rather than nested. Existing publish/draft/status and edit actions are kept; mobile publication controls describe the action, not the state, with consistent quiet styling. Case study title column is wider, featured is an editorial state rather than a warning, testimonial ratings use compact numeric/star presentation, duplicate identical job title text removed. Shared desktop actions use consistent icon geometry and accessible neutral focus; destructive actions remain guarded and red on hover.
- Verify all five populated CMS registers, applicant worksheet without opening unnecessary personal details, filtering and existing drawer open/close (no publishing, sending or deleting); then Settings and final application-wide audit.

## Taskly redesign — Documents — 29 December 2026

- Team & Resources [3bf1d6f](https://github.com/Kapitech-Agency/kapitech-ams/commit/3bf1d6fd9b88def85cc46298bd85ab05997872ac) deployed and all CI passed. Real roster 1 member, Table/Grid both checked, actual member profile opened and close restored focus. Roles, planned allocations, historic time, standalone vendor directory, Skill Matrix and all three active Time Tracking worksheets reached. Vendor denominator correctly unmeasured. Zero vendor/time sources, no project plans. No fake records or changes to data.
- Document Library keeps one canonical private register with all seven actual category scopes visible, search/sort/status/relationship filters within the register, and real count/state. Existing upload dropzone remains immediately after the register, source-unavailable state uses the shared component, empty source has a permission-gated upload action. Upload drawer makes required title/file and existing related-record validation visible via disabled incomplete submission; existing data paths and permission rules unchanged. Detail now uses the shared safe review drawer with existing download action, with flatter metadata layout.
- Verify all scopes, search disclosure/reset, drawer field width, incomplete form button disabled and focus restoration; no upload, download or deletion on real data solely for testing. Continue CMS, Settings and final audit.

## Taskly redesign — Team & Resources — 29 December 2026

- Finance [e70924b](https://github.com/Kapitech-Agency/kapitech-ams/commit/e70924bd0863bd4288492af94d58f030291340b2) deployed, all three CI workflows passed. All 21 worksheet routes reached; Executive Summary actual 4 signals and 678/376px lanes at 1363px, no root overflow; Period Performance activity switch works; billing and expense/search surfaces retained. Month-End Close actual 0 of 11 controls with Close period disabled. No records were changed; populated invoice/transaction workflows cannot be manually verified without real records. Source opening-balance warnings correctly remain.
- Team roster now has a single titled register containing its existing search, department, project, time and table/grid controls. No-headcount KPI duplication. Neutral recorded zero time is not an exception. Upcoming allocations show one real shared state when no saved dated plans exist, historical hours remain separate and use an understated bar against the existing reference, not a capacity danger signal.
- Vendor directory uses the same panel/filter/row hierarchy in the standalone and embedded Finance views, while preserving management permission, source, detail and forms. Skill percentages have no denominator when there are no vendor skills; show a dash rather than infer 0% coverage. Time Tracking includes scope filters inside its actual register; existing time totals and billing rules remain untouched. People Operations, Availability & Workload, Contracts & Rates, Engagement Status, My Timesheet and Timesheet Control are documented but not routed; do not simulate implementations.
- Verify live roster Table/Grid, profile focus, capacity, Roles & Departments, vendor directory/skill matrix and the three actual Time Tracking worksheets, then Documents, Website CMS, Settings and whole-application audit.

## Taskly redesign — Finance — 29 December 2026

- Clients [6022aff](https://github.com/Kapitech-Agency/kapitech-ams/commit/6022aff06c3ac40795c0f1921e1c5d901e8eb17f) verified deployed, all CI passed. Real directory source had 0 accounts, no lead, contract, retainer or renewal records. All Client worksheets reached, new client empty-state CTA opened the existing drawer and close restored focus. Unconfigured SLA/history/checklist sources remained explicit. Populated Client 360 cannot yet be manually tested without real records. Final QA correction: true empty renewal schedule links to its source instead of resetting nonexistent filters.
- Executive Summary puts four existing measures first, pairs the actual cash/expense chart with current receivables attention, retains the complete overdue register and moves metric definitions after operational records. Empty or unavailable trend uses one informative state, not a fake plotted axis. Existing invoice/expense/cash amounts, dates, currency and source conditions are unchanged.
- Client Billing and Expenses ledgers contain their own existing search/filter controls and register loading state. All shared Finance workbook tables expose actual displayed row count and quieter grouped record detail; worksheet controls are a compact labelled row. The Month-End Close uses existing completed checklist counts for a visual progress indicator, not a readiness score, and existing server approval restrictions are unchanged. Related finance links are secondary to working content.
- Verification: run all tests, build, docs, lint, CI, then open the live Overview, billing, Cash & Spend, Project Finance, Books & Close and Financial Reports worksheets; continue Team & Resources, Documents, CMS, Settings and final audit. No BE, API, database, auth or financial method changes.

## Taskly redesign — Clients — 29 December 2026

- Projects [230727b](https://github.com/Kapitech-Agency/kapitech-ams/commit/230727b0f70e4c20c95129eab2d35bd61066ccc5) verified deployed. All three CI workflows passed. Real 0 project/task source; Overview four actual counts, Registry Table/Kanban/Timeline and Tasks four worksheets navigated, Planning, Content, Resources and Controls opened without root overflow. Populated-state manual QA remains unverified because there are no project or task records.
- Clients directory: place scope, search, sort and filters in the owning register, show actual loaded/matching account counts and expose permission-safe first-account action. Contracts, Retainers and Renewals similarly keep search/filter inside the owning register. Onboarding becomes one clear account review surface, with a compact four-step reference guide (not tracked progress). Service/history source-bound worksheets show one real available next action and no simulated data. The existing Client 360, actual edit drawers, links, filters, statuses, source and permissions are retained.
- Correct the Tasks risk metric color when the verified risk count is zero or the source is unavailable. No changes to calculations or data.
- Next verify client worksheets and forms live, then Finance, Team & Resources, Documents, CMS, Settings, then application-wide visual and functional follow-up audit. No production-ready claim until audit and known source limitations are documented.

## Taskly redesign — Projects and shared metric cards — 29 December 2026

- Inbox worksheet [187469a](https://github.com/Kapitech-Agency/kapitech-ams/commit/187469af245206372a2a8fd4416724213d9686ee) verified live; all CI passed. All four Follow-up scopes remain source unavailable, Routing Rules remains unavailable, four real built-in response templates render in the full register, search narrows 4 to 2 and back to 4; selected detail opens and returns focus to the template. No external send or record mutation. One transient page loading stall resolved after reload.
- Projects Overview begins with four actual permission-aware scope-bound metrics before work, then independent delivery-exception/milestone and portfolio-status/review lanes. Real empty project source stays one compact onboarding state with genuine zero counts, no invented milestones, progress, owner or project. Registry/Tasks use their existing real registers and shared metric card hierarchy; other delivery worksheets use the selected source and independent 65/35 content lanes where applicable.
- Shared AdminMetricCard now uses semantic icon-left heading, readable value and wrapping context; preserve explicit source/change/sparkline behavior, semantic danger values, and actual links. Verify exact shared rendering on Projects plus subsequent module consumers; no backend/auth/Finance-calculation changes.

## Taskly redesign — Inbox worksheet completion — 29 December 2026

- Messages [2aa4e33](https://github.com/Kapitech-Agency/kapitech-ams/commit/2aa4e332306d68a9324382f126cf2d757e22b656) live; CI passed. Review rendered the actual 13-message source with ten current page rows in the full 1080px register, no root overflow and no empty detail column at 1363px. Selected real message opened the drawer in Review and Table, existing row stayed in place and close restored focus. No record mutations or communications performed. Search label is single-line.
- Extend the same list/drawer hierarchy to Response Templates with the real existing library and Copy response/Use from Messages actions; keep URL selection and focus restoration. Follow-ups and Routing Rules show the real unavailable source and one existing Review messages path. No invented scheduling, rules, or template editing.
- Place the header-pill radius in the shared DashboardControl owner, retain hit targets. Verify live worksheet routes, template drawer, and actual copy controls without external communication; then continue Projects.

## Taskly redesign — Inbox Messages — 29 December 2026

- Shared shell [7940c05](https://github.com/Kapitech-Agency/kapitech-ams/commit/7940c05b1b944f8b6f8dd38e8d4892543ae5a950) verified live at 1363px: actual agency/tier card, sidebar search opens the existing palette with focused input and Escape restores focus; primary navigation reaches all nine modules. Actual neutral active tabs observed in Dashboard, Inbox, Projects, Clients, Finance, Team, CMS and Settings. CMS edit drawer uses 16px heading/quiet close; close restores focus, no fields or records changed. Settings source warning remains factual.
- Inbox Messages now uses one full-width, scan-first register and the existing guarded detail drawer from either Review or Table. No permanently empty reader, forced split width, or nested vertical register scroller. Rows keep actual sender, date, brief, category, priority/status, assignee and separate saved action. All canonical handlers, URL views, filters, pagination, permissions, pending states and source boundaries unchanged.
- Shared QA corrections: shorter single-line sidebar Search, actual primary header pill geometry, neutral ordinary dialog field focus (semantic invalid states preserved). Confirm both individual Inbox views, selected drawer and actual data states after deploy. Follow-ups/routing and other modules still require dedicated redesign acceptance.

## Taskly redesign — shared shell and primitives — 29 December 2026

- Dashboard alignment [1711611](https://github.com/Kapitech-Agency/kapitech-ams/commit/1711611fddd00487db5884c23e8d7082344c8794) verified live: 4 equal Overview and Analytics KPI cards, neutral tabs, one genuine exception empty-state message, and actual Inbox chart without nested borders; no horizontal overflow. All three CI workflows passed. User then requested redesign across all AMS UI, module by module, using the reference's visual principles and Kapitech's real agency needs.
- Shared shell stage: use actual agency workspace/tier context, relocate existing command palette to the desktop sidebar while preserving keyboard and mobile access, neutral active navigation with brand icon cue, shared module breadcrumb, pill-shaped prominent header actions, quieter filter/table surfaces and readable drawer/modal headings. Preserve role-filtered destinations, permissions, routing, focus and data. This is shared foundation, not a claim that all module main content is redesigned.
- Next: verify shell across all nine modules in both themes where available, then redesign Inbox/Projects task surfaces, Clients, Finance, Team, Documents, CMS and Settings with evidence-based user workflows and worksheet-level acceptance.

## Taskly reference — Overview verified, Analytics alignment — 29 December 2026

- Overview [94ff306](https://github.com/Kapitech-Agency/kapitech-ams/commit/94ff3064c5ffef70371adb5f59c05fc7c92c8457) verified live 1363px in both themes: four equal 261px signal cards, 697px primary lane and 367px supporting lane, no horizontal overflow. Inbox bars reflect actual 12 new, 13 unassigned and 0 high-priority records. Clicking the emphasized card opens the actual Unassigned message register with 13 results. Dark preference restored. All three CI workflows passed.
- Analytics alignment: reuse the glance metric primitive for current project and sales inquiry counts and the existing financial-period totals, conservatively showing unavailable/absent evidence as a dash; preserve all original reports and local filters. Restore independently framed report cards; neutral selected tabs, no redundant success badge, cleaner single-surface Inbox chart, and responsive row layout for actual task records. No source or business-rule changes.
- Remaining visual acceptance: actual populated task rows were not available; narrow/mobile and other roles still require separate runtime verification, as do the remaining modules.

## Actual Taskly reference composition — 29 December 2026

- The user rejected the earlier flattening-only treatment and supplied a clear desktop reference. The new [Taskly visual and workspace standard](AMS-TASKLY-VISUAL-AND-WORKSPACE-STANDARD.md) supersedes conflicting earlier visual/hierarchy guidance; preserve source and domain contracts.
- Overview now starts with source-bound glance cards, then an independent task/deadline/exception work lane with an Inbox/Finance/Projects supporting lane. The existing workflow destinations, source flags, data, task filters, Finance calculation and authorization remain intact. Header shortcuts move beside view tabs to reduce action competition. Actual Inbox counts receive a visual comparison without synthetic data.
- Verify real rendered desktop and narrower/role fallbacks separately. Use the actual reference composition for user visual acceptance; continue Analytics and remaining module calibration under the new standard.

## Taskly adaptation, visual QA — 29 December 2026

- First slice [0e1dd77](https://github.com/Kapitech-Agency/kapitech-ams/commit/0e1dd77b81b582e949d60f0f7aecb60b4d8f9bbc) is live; three CI workflows successful; verified Dashboard Overview and Analytics desktop with the exact production bundle, no horizontal overflow, all principal regions, and working financial period popover.
- Further emphasize the primary decision canvas and supporting right rail rather than equal-value panels, retain original information order, keep existing role/read/error rules, and let compact genuine no-record summaries take their content height. Verify both views after deployment.

## Taskly design-reference adaptation — 29 December 2026

- User-provided full Taskly case-study screenshot was reviewed, including live-product layout examples. Apply its calm workspace principles without copying its branding, marketing graphics or unsupported functionality.
- Dashboard Overview and Analytics first: group the principal decision and report areas into a single surface per view, use thin separators instead of repeated card outlines, preserve the approved layout and real actions, and keep finance shortcuts visually subordinate.
- See the [Taste design audit](AMS-TASTE-DESIGN-AUDIT-2026-12-29.md) for adaptation scope and evidence boundary. Verify actual rendered desktop, narrow viewport and role-aware fallbacks before calling this visually accepted; then work module by module. No backend, data, source semantics or permissions change.

## Taste audit, phase 2 — source-state and register continuity

- Audit primary routed sections across the nine modules. Keep unsupported workflow boundaries explicit; no backend or auth work. Distinguish initial loading from unavailable sources and from recorded zero in Dashboard, Projects context and time logs. Preserve the prior loaded records.
- Replace CMS mismatched grid skeletons with a reusable responsive register skeleton; no actual data or fake actionable rows. Keep actual row controls and sources intact. Make service capability text readable and onboarding evidence lighter.
- See the [Taste design audit](AMS-TASTE-DESIGN-AUDIT-2026-12-29.md) for checked parent views and narrow/role/destructive-flow gaps.

## Taste-guided design quality pass — 29 December 2026

- Reviewed the public Taste Skill 2.6 design/workspace/operations guidance as text, without executing unverified hooks, scripts or external asset downloads. Existing AMS canonical design and permission/source contracts take precedence.
- Audited nine live entry workspaces; consolidate actual shared UI owners, quieter navigation, flat icon geometry, readable labels and accessible unboxed empty states. Refine Finance's empty plot and Inbox's no-selection inspector, use neutral CMS pillar labels, and keep empty Analytics reports compact. See [audit](AMS-TASTE-DESIGN-AUDIT-2026-12-29.md).
- Preserve all data, routes, actions and security semantics; this is a visual/frontend pass. Entry-view and worksheet verification remain separate from owner acceptance.

## Dashboard visual density refinement — 29 December 2026

- Dashboard Overview and Analytics only: widen the desktop card gutter from 12px to 20px and the space between major sections to 24px, with smaller responsive spacing on narrow viewports. Keep the existing Finance/Projects-first decision order and all controls.
- Reduce repeated visual framing: the parent card is the surface for empty content; remove nested dashed boxes, finance and workload sub-panel outlines, and redundant KPI borders. The contextual empty-state eyebrow remains accessible while the heading, title, and plain description provide the visual hierarchy.
- Primary and secondary actions stay visibly boxed; shortcut navigation and card-level tertiary links are quiet at rest with consistent hit targets and visible hover/focus. Increase card headings and empty-state body type, never shrink the user's content to make it fit.
- No new data, no backend, routing, permissions or business-logic changes. Verify both tabs and actual data states.

## Dashboard micro-design refinement — 29 December 2026

- Correct the legacy selector applying crimson directly to every child span of an active segment. Only the primary action and selected view tab use Kapitech crimson; utility filter/open/hover/keyboard-focus states are neutral, and semantic success, warning and error remain distinct.
- Standardize Dashboard action control dimensions, text and flat icon geometry including the header and Recent Activity; align segmented labels/counts, calendar and select options. Preserve accessible visible keyboard focus.
- Apply one shared empty-state geometry, responsive trailing actions when space allows, and use the shared state for cash/expense trend absence; retain unavailable-source messaging and no invented data. Scope all styles to Dashboard and its own popovers; shared-control padding uses the original fallback elsewhere.

## Dashboard Overview & Analytics — detail consistency (29 December 2026)

- Focus exclusively on Dashboard Overview and Analytics. Correct title-only Team workload alignment, equal comparison panels, 36px actions and 192px financial/recorded-time/inquiry period controls, and shared left-aligned financial empty states (one surface, no fabricated chart data).
- Recent Activity search and three equal filter controls fill available space when Reset is absent; the optional Reset remains independent when active. Card filter strips stay below title/action headers, avoiding narrow or vertically fragmented titles.
- Preserve actual source/display distinctions, routes, permission checks, filters, charts with records, and financial/operational calculations. No backend or other module changes.
- Validate both views in the rendered app; continue Dashboard only until owner accepts the design.

# AMS Execution Checkpoint

> **RESUME CONTEXT, not unverified production acceptance (5 November 2026).** This append-heavy log preserves many dated checkpoints. For a new task, use `AMS-RESUME-AFTER-INTERRUPTION.md`, inspect latest `main` and CI, and choose the newest relevant verified entry, not simply the longest or oldest section. Historical notes do not prove runtime functionality or Stage 5 user approval.

## Dashboard header acceptance correction — 29 December 2026

- After second focused deployment [5200f68](https://github.com/Kapitech-Agency/kapitech-ams/commit/5200f687862efd312015395f210d49c9ec43418c), all three workflows pass; live browser confirmed equal 201×36px activity controls, no horizontal root overflow, 36px spacing, 1/3 requested-service shares rendered at 33.3%, and light active crimson tab white foreground with no card shadow. Team and truly empty Client Delivery are full width (1080px each).
- Found visible regression in Task Queue header: inherited legacy flex sizing overrode display-contents grid, shrinking title to a vertical character column. Fix structurally: standard card header has only title and primary drill-down, while Projects in progress and Task Queue have a separate accessible service-line/queue filter strip directly under header. The same source options and callbacks remain, and wrapping is permitted rather than squeezing the title or filter text. Remove grid-flatten workaround. Recheck live visible header alignment and action/selection before claiming corrected.
## Dashboard-only visual refinement 2 — 29 December 2026

- Baseline [98cf6b9](https://github.com/Kapitech-Agency/kapitech-ams/commit/98cf6b9cdb04b173e01d353373b5541648b247c9) is live with all three workflows successful. Authenticated 1363px browser proved non-overlapping Recent Activity severity/actor/sort controls and filtered results, reset, sort; Overview project heading no longer clips. Analytics financial report 1080px, Receivables/Project Status 534px each, Inquiry Pipeline 1080px. Inquiry period selected November 2026, exact dates changed while 3 total / 3 open / 0 linked current metrics remained identical; reset restored default scope. Theme returned to original dark.
- Remaining visual findings prompted second pass: uneven activity dropdown widths, duplicate reset, action controls wrapping under headings, verified-empty client card forced to match a tall Team card, underfilled inquiry status, misleading relative bar scale for equally popular services and dark text on active crimson tab in light mode. Remove legacy fixed dropdown widths, one reset, header title/action row with filter controls below, short standalone verified-empty client focus and two-column full-width team. Current-status donut centered; requested-service bars explicitly express count / total recorded inquiries, not relative ranking, and state overlapping service memberships. Confirmed zero-volume period identified separately from current inquiry count. Source definitions collapsible; active text white and light shadows restrained. No data mutations or changes to Finance formulas.
- After publish verify actual control rectangles, header labels, card heights, service share, dark/light contrast and source disclosure. Final wide/mobile and owner approval remain separate from CI.
## Dashboard-only visual acceptance pass — 29 December 2026

Owner explicitly limits further design work to Dashboard Overview and Analytics. Baseline `ec14503fa8960cefe94914ee4faaeb95602bab97`. Authenticated 1363px audit: three Recent Activity dropdowns occupied the identical 180×32px rectangle; Projects in progress title clipped; Team and Client Delivery each stretched to 465px despite one short empty section. Analytics Inquiry Pipeline in a 625px column was 1236px high while adjacent Project Status was only 212px; date axis labels were clipped, finance report link led to Chart of Accounts rather than Finance overview.

- Overview: explicitly reset obsolete nested filter grid-area positions; 36px controls, distinct field columns, responsive two-row/small layout and readable 12px activity table. Header title wrap and responsive project controls; Team Workload wider and two sections side-by-side when card width permits, Client Delivery companion. Existing operational cards, roles, scope and sources preserved.
- Analytics: full-width financial report, paired current Receivables/Project Status, full-width authorized Inquiry Pipeline with compact metrics, volume/status paired, requested services in two columns at desktop; no nested report tabs or fake data. Trend has integer inquiry axis labels and independent optional date override, reset uses prior shared dashboard period; status/group counts are unchanged. Finance drill-down now points to actual Executive Summary. Tab description identifies analytical scope.
- Validate actual filter geometry and real select outcomes, period selector and reset, headings, body layout, exact values, light/dark and all supported responsive states when available. 45 protected Dashboard source and calculation declarations were identical before/after the presentation changes. Local full gate: 1024 tests, 1004 pass, 0 fail, 20 conditional PostgreSQL skips; production build and docs check pass. Mobile/wide desktop visual acceptance cannot be inferred from tests.
## Visual acceptance correction 3 — operational consistency across modules — 29 December 2026

- Correction 2 [6b26b5c](https://github.com/Kapitech-Agency/kapitech-ams/commit/6b26b5cd42292bcdb2022b527a8dfb867f505928) passed all three exact-SHA workflows. Authenticated browser verifies active workspace hover retained crimson (rgb 196,15,52) with white text; keyboard focus displays Unpublish case study tooltip; Dashboard task queue header retains one Open Tasks link and heading 15px.
- Reviewed Dashboard, Projects Overview/Registry, Inbox, Clients Directory and Agreements, Finance, Team Directory and Capacity Allocation, Documents, CMS registers and Settings. Findings: Client Directory/Contracts duplicate create action; Team historical tracked-time table 1078px container/1180px scroll; one-record registers show unnecessary disabled pagination; CMS counts and empty states during failed/loading/filtered sources need explicit distinction.
- Canonical shared improvements: mid-width drawers collapse 3/4/custom form groups to two columns, nested narrow rows to one, preserve explicit previews; readable 12px default table labels, 36px row action and pagination geometry. Hide pagination buttons for one page and hide rows-per-page when no smaller supported size can help; show count. No changes to data, mutations, authorization or finance logic.
- Clients: scope precedes search, primary New Client stays in header. Contracts and Retainers use compact cards below 1280px, retry/reset remain; no duplicate create action. Team historical/vendor registers use contained regular desktop width, recorded hours and 40h reference unchanged.
- CMS: compact shared empty state across five registers, filtered-empty reset (including Insights), no repeated header create; counts explicitly unavailable/loading until loaded. Careers retains applicant stale-source distinctions, avoids unconfirmed count. Existing editors/handlers remain.
- Local 1022 tests / 1002 pass / zero failures / 20 conditional PostgreSQL skips, production build and documentation check pass. Review authenticated desktop results after exact-tree publication. This is an incremental visual acceptance pass, not approval of every viewport, role or data-dependent workflow.
## Visual acceptance correction 2 — 29 December 2026

- Correction 1 [f38d587](https://github.com/Kapitech-Agency/kapitech-ams/commit/f38d587f9e9ba133029a15cfad287ec3bdfea40f) passed all three workflows and 1017 local tests (997 pass, 20 conditional PostgreSQL skips, 0 fail). Authenticated 1363px live QA measured full decision grid: Finance bottom equals project progress bottom (625px); upcoming deadlines bottom equals Needs attention bottom (1150px) with 12px gaps, eliminating the 250px+ empty peer-row gaps. Five CMS table regions each 1078/1078px and action outer rectangles 34×34px. Finance empty plot has zero SVG text/axis labels. Inbox categories/saved view and Careers worksheet tabs 36px, no inset shadow.
- Live inspection found active primary workspace background lost its solid accent when hovered; restrict neutral hover to unselected controls and preserve accent on hover. Make CMS icon action labels visible on pointer/keyboard focus; lead with inspect/edit before Publish/Unpublish or delete. Maintain existing title/accessible labels, handlers and permission gates. Improve Dashboard card heading/empty description and action-label sizes with wrapping; remove duplicate Open Tasks action from empty queue, retain header route. Do not imply production-ready or final user visual acceptance. Browser at 1363px, not 1920px; all wide/narrow/mobile/other roles require further visual acceptance.
## Visual acceptance correction 1 — 29 December 2026

- Owner's nine screenshots reject the prior desktop composition. Scope is frontend presentation/visibility/usability, not feature expansion or backend. Baseline committed/deployed `3f0dfca551299bb2ded91a731d367c32bf07300b` has green CI but is not visual approval.
- Correct the Overview decision grid and actual chart axis label geometry; preserve full financial point data, exact-value controls, existing permission gates and empty/unavailable distinctions. Align Careers worksheet buttons with the shared Inbox/Finance worksheet primitive geometry. Eliminate contrasting active underline and mismatched containers.
- Use one compact, labelled action group across CMS desktop registers. Publication is an independent saved status, not action text. Preserve Publish/Unpublish, edit/inspect, language variant, public link and authorized delete handlers with accessible labels and permission-safe conditions. Existing mobile actions remain.
- Add regression coverage for tick selection and full exact-value table, empty plot without labels, status/action separation, shared action geometry and the decision grid. Run quality gates, publish exact tested tree when checks pass, then inspect visible production results. Wide desktop/mobile and user acceptance remain open unless directly verified. The next iteration should audit the rest of the system at the same visibility and usability standard.

## Blueprint V1 Stage 5 — final desktop review and cross-module cleanup — 29 December 2026

- Supporting-module baseline [187b320](https://github.com/Kapitech-Agency/kapitech-ams/commit/187b320dd4d585678b3d3d9317149680617d284e) passed all three exact-SHA workflows; nine exact live frontend assets and health endpoint matched. Documents: single Upload button and drawer 511/511px (no overflow), category/relationship fields 471px stacked. Case Studies register 1078/1078px with 61 actual records; five cover failures use truthful fallback, zero broken desktop img elements after loading. Insights, Services and Case Studies table scopes 1078/1078px, 18 actual service records.
- Authenticated live review at desktop CSS viewport 1363 × 936: Dashboard Overview and Analytics, Inbox Messages/Vendor Intake without opening a message, Projects Overview and Registry, Client Directory, Executive Summary, Team Directory, Documents, CMS five registers and Settings Overview/Audit Log. Root width 1363px and sampled main widths 1128/1128px. Case Studies Drafts filter showed 0 of 61, Reset restored 61 of 61. Light theme rendered and original dark theme restored. Keyboard Tab from Audit search moved to Filters with visible focus. No records created/edited/deleted, no outbound message, no finance/auth/security/snapshot operations.
- Final corrections: eliminate duplicate Project Registry empty-state New project CTA when the permission-gated header owns creation; retain exact retry/reset actions. Audit Log fixed register minimum reduced from 1180 to 960px with semantic wrapping/preserved full details and View action; layout is still contained at narrower widths. Extend measured tab-fitting regression across representative width inputs 1280/1100/900/600/390. These are algorithm tests, not actual viewport screenshots. Final local checks: 1014 tests / 994 pass / 0 failures / 20 conditional PostgreSQL skips; TypeScript, shared UI inventory, docs and production build pass.
- Remaining verification boundaries: production desktop tested using the currently authenticated authorized role; not every role or mutation workflow. Browser could not resize/zoom CSS viewport, so visual mobile/narrow/200% zoom and full WCAG audit remain outstanding. Application health is OK, but Settings reports production readiness unavailable and no backup records returned; remediation is outside frontend scope. All source-backed gaps remain documented in [feature gap register](AMS-FEATURE-CONTENT-GAP-REGISTER.md). User final visual acceptance is pending, not presumed.

## Blueprint V1 Stage 4 — Documents, Website CMS and Settings — 29 December 2026

- Baseline main `38962aa6cb22239493e18922ccfcf86560bcf05c`: all three CI workflows succeeded; seven frontend assets matched production bytes; application health OK. Authenticated live quotation drawer opens without submission; Team Directory table and container both 1078px, Time Tracking shows shared search/Filters and true-empty register.
- Document Library uses one primary Upload action in the header, compact secondary drag/drop and Browse files, stacked accessible field labels and container-responsive upload drawer. The same canonical vault, record links, upload validation and role checks are retained.
- CMS Case Studies, Services, Insights, Testimonials and both Careers workspaces use shared disclosure filters, preserving original source options, search, pagination/reset and permissions; new filter count is presentational. Case study thumbnail explicitly identifies missing and failed URLs; compact fixed-layout Case Studies/Insights registers preserve recorded fields and editing actions. Services capability summary is more compact; complete detail remains in Inspect. No production content writes.
- Settings uses shared audit/account filter toolbar with all existing outcomes, actors, events, role/status scopes and CSV export; source readiness and backup errors use explicit shared notices. Verified empty backup history is separate from unavailable backup status; header retains authorized integrity/snapshot actions. No auth/RBAC/MFA/security/backup or audit logic changed.
- Source boundary: ProjectItem does not supply updated timestamp; Careers title-text match is not a recorded job ID or recruitment history. Readiness/backup recovery remains an operational verification, not a frontend repair. 85 protected source, action, validation and permission declarations match the baseline exactly. Full local test gate: 1012 tests / 992 pass / 0 fail / 20 conditional PostgreSQL skips; documentation integrity and production build pass. Verify exact-tree publish and live visual QA, report, then continue final Stage 5 review.

## Blueprint V1 Stage 3 — Finance and Team & Resources — 29 December 2026

- Baseline main `5daf191001d5a03f07a9811c3b3b1def06e39cd7`: exact-SHA documentation/CI/quality workflows successful, seven matching live assets and healthy HTTP. Authenticated visual QA verified Vendor Intake 10 actual records, split panels 576/576px, project drawer content 565/565px with six section headings. No production record mutations.
- Finance: Executive Summary places compact period/as-of context, current overdue exception state, actual metrics/chart, collapsible definitions and recent register. Period comparison shows exact current/previous ranges, masks unavailable invoice/cash comparison values rather than displaying an unverified zero, and keeps definitions. Header create actions for quotations and client invoices open existing permission-gated drawers; direct legacy quotation URL retains ledger action. Project Finance add action in header; month-end create-control secondary styling; compact related-work links. All workbook routes, calculations, ledger/close/payment/quotation/auth controls remain.
- Team/Resources: roster table min-width 960px with wrapping and readable recorded time instead of fixed 1240px clipped register. Directory, allocation filters and embedded time filters use shared disclosure toolbar. Time Tracking search narrows only visible register, existing person/project/period aggregate stays unchanged, source error distinct from empty and no false zero when initial source is unavailable. Vendor heading and action align with shared UI.
- Validation: 1011 tests / 991 pass / 0 fail / 20 conditional PostgreSQL skips; lint/inventory, documentation and production build pass; AST comparison confirms 26 protected Finance calculation/action declarations unchanged. Publish exact tree and verify workflows/deploy, report, continue Stage 4 supporting modules.

## Blueprint V1 Stage 2 — commercial and delivery journey — 29 December 2026

- Baseline main `20b76ba2901d4a25204127a0f6659762edee2973`: all three workflows succeeded; five compiled assets identical, health OK. Authenticated desktop browser verifies one header-level Projects navigation (1080px client/scroll width), Add Client field widths 256.5px each without overlap and drawer client/scroll width both 565px. No production form submission.
- Inbox: Vendor Intake uses only canonical vendor submissions; no vendor conversion or separate store. Add selectable newest/oldest/priority ordering; action-needed defaults priority. Source-backed owner suggestions from existing labels, current session and authorized assignee directory. Commercial handoff above notes; permission-gated vendor directory link; true-empty remains compact and desktop panes align while populated.
- Clients/Projects: linked-client project creation preselects only exact ID returned by authorized existing client source, preserving manual input and existing save. Full record context links retained. Project editor groups identity, client, brief, ownership/schedule, recorded baseline and references; Client advanced relationship/ad-spend fields are optional disclosure with original field values. Selected project guidance distinguishes recognized creative and IT categories, unknown stays unclassified, no invented review/UAT/publication states. No-project views avoid duplicate context/message and CTA. Dashboard empty chart/portfolio spacing tightened without revising populated metrics or formulas.
- Validation: 1008 tests / 988 pass / 0 fail / 20 conditional PostgreSQL skips; UI inventory, lint, docs and production build successful. Existing secure API/auth/RBAC/DB/business/Finance code unmodified. Publish exact tree then check workflows, deployment and visible QA; continue Stage 3 (Finance + Team) without waiting for user approval.

## Blueprint V1 Stage 1 — shared UI and navigation — 29 December 2026

- User approved Operational UI Blueprint V1, asked for autonomous stages with a report after each, and does not require waiting for approval between stages. Baseline main `bd523a705aee08db954bbb1b7ce08e7b4ddb9b20`; preceding audit inspected 35 authenticated screens. Keep existing Dashboard Overview visual baseline, semantic tokens, routes/permissions, sources and business logic.
- Stage 1: AdminLayout provides allowed module navigation via context; AdminModuleHeader owns the row below title/actions, including nested Client 360. Workspace links use solid crimson; worksheets neutral; measured More preserves current destination without a clipped rail. Single-workspace and Dashboard do not get duplicate navigation. Query active matching, MFA policy and project-context carry remain intact.
- Fix Add Client drawer's desktop overflow using stacked form sections and container-width field grid; general drawer grids shrink/stack at narrow container sizes while previews and handlers remain. Empty pagination no longer displays fake page 1. Remove superseded shell/mobile tab markup and conflicting Inbox/operational tab selectors. Align current owning documentation; history remains evidence, not normative instruction.
- Test: full suite 1004 tests / 984 pass / 0 fail / 20 conditional PostgreSQL skips, plus new focused drawer geometry regression passed after full run. Lint, UI inventory, docs integrity and build passed. Local browser executable unavailable; authenticated visual verification remains a separate production check. No backend/API/database/auth/RBAC/finance calculations changed.
- Next: publish exact tree, verify CI/deployment, report then continue Stage 2 (intake → clients → project journey); retain capability gaps rather than simulated data/forms/workflow.

## Batch 3 — Projects and Clients — 28 December 2026

- User requested Batch 3 directly through Dot while waiting for Codex quota. Baseline main `f4e52eefad268053fd8369921dd0d85ccf7ec5c1`: Batch 2 published, exact-SHA CI/Quality Gate/docs passed, five live assets matched build, HTTP healthy. Preserve Batch 1–2 and existing frontend-only boundaries.
- Projects Overview compresses a verified empty portfolio into one actionable state, sizes cards by content and lists the next dated open milestones (overdue first), while keeping review and status signals. Registry adds recorded service-category facet and health/deadline sort, retains shared table/cards/board, exposes permission-gated retry/create, pins row actions and separates absent project baseline from confirmed zero. Overdue milestone count no longer substitutes risk-project count. No finance computation is changed.
- Shared Project routes carry the selected project identity across planning/content/resources/controls/tasks and restore the Registry lifecycle/layout; tab-local UI filters survive remounts, never becoming server records. Invalid project scope does not substitute another project. Source-loaded empty, source unavailable and unconnected worksheet capability remain distinct. Private tab-local storage is only for account-scoped filter preferences. Task board fits four lanes on standard desktop, scrolls in its named region on smaller widths, presents one true-empty state, and keeps minimal drop lanes when a filter hides existing records. Task creation uses verified project context and existing permissions/handlers.
- Clients: primary-contact naming, expanded Client 360 workspace using the existing drawer content and sections (onboarding can still use quick review), lead/qualification/agreement/kickoff evidence guidance without fabricated completion. Agreements and retainers expose missing owner evidence honestly; retainer usage is not client health. Service source boundaries retain real owning workspaces without a redundant next-action card; no invented SLA telemetry or version/approval records.
- Validation and publication: 1001 tests, 981 pass, 20 conditional PostgreSQL skips, zero failures. TypeScript, shared UI inventory, production build and documentation integrity pass. AST comparison against baseline confirms 37 protected mutation, financial/readiness and aggregate declarations unchanged. No backend/API/database/auth/MFA/RBAC/Finance logic or dependencies changed. Browser preview remained unavailable in previous batch; no live authenticated visual verification is implied. Next action: obtain explicit production push approval, then verify exact-SHA workflows/live assets before Batch 4.

## Batch 2 — Dashboard and Inbox — 28 December 2026

- User requested Batch 2 while Codex quota resets. Baseline remote main `5bb9bfcdabef31da48d62cd8477c26cbf0f6ffc9`: Batch 1 verified live (matching frontend entry/layout assets and healthy HTTP endpoint); all three exact-SHA GitHub workflows passed. No changes to backend, API, database, auth/MFA, RBAC, finance computation, dependencies or live records.
- Overview now leads with the existing Finance and Projects cards (receivables, period movement, received cash, current portfolio and next recorded commitment), followed by delivery exceptions, task/deadline queues, team/client context and audit activity. Supplemental cash/expense charts and quotation follow-up stay accessible in a labelled disclosure. Cards fit their content; long task/Analytics headings wrap. Inbox assignment counts are independently labelled and link to real saved filters. Analytics distinguishes current inquiry-only scope from the selected-period volume trend; both financial trend views require evidence of a dated numeric record before drawing the series. Explicitly recorded zero remains plottable; empty/invalid/unavailable source states contain no invented baseline or exact-value table. Recent activity uses WIB display/date filtering with original code, UTC timestamp and CSV evidence retained.
- Inbox adds Action needed and Unassigned saved query views using existing triage predicates. Type/source labels, compact service chip/count and bounded message text replace repeated long service names in Sales table. Identity/status/owner lead the table; full detail remains in the reader. Explicit plain IDR amounts are formatted for display; freeform/unknown currency values remain unchanged. Unsupported categories display their unavailable dependency and an actual link to Messages without active search/filter controls; follow-up/routing capability remains unavailable (no fabricated due dates or rules). Existing response template library uses shared filter toolbar; no outbound send automation added.
- Regression tests updated for the new first-row ordering, conditional chart and WIB presentation; retain canonical data/mutations/permissions and add cases for zero versus missing, saved routes and budget presentation. Final local validation: 997 tests, 977 pass, 20 conditional PostgreSQL skips, zero failures; TypeScript, shared UI inventory, production build and documentation validation pass. TypeScript AST comparison against the baseline confirms 24 protected financial/source/route and Inbox mutation/export declarations unchanged. Isolated browser startup attempted; local preview could not be reached in cloud browser. No QA fixtures are shipped. Authenticated production visual verification remains outstanding.
- Next action: finish local validation, publish only the tested frontend change after explicit production push authorization, verify exact-SHA GitHub workflows and deployed assets; stop for user visual review before Batch 3.

## Batch 1 — Global UI & Navigation — 28 December 2026

- User approved Batch 1 from the December AMS UI/UX audit. Baseline remote main verified at `8ec05cd23bc42d80bf3e2fba4e70486405c2d57c`. Scope: shared frontend navigation, header/toolbar/empty presentation and worksheet/register overflow; no backend, API, database, auth/MFA/RBAC, finance logic, dependencies or production data changes.
- Shared desktop module navigation measures available width and changes to the existing accessible selector if tabs cannot fit. Mobile and worksheet navigation wrap; the mobile drawer trigger retains its touch target. Dashboard has only its approved in-page Overview/Analytics links; the legacy Performance deep link redirects to Analytics. Existing target-only and access-filtering contracts remain.
- Consistent header wrapping, shared disclosure toolbar for Team Directory, Vendors and Documents, and shared empty states for Team/Vendors/Documents. Existing search/filter/sort and edit/export functions retained. Team/Documents/CMS register action cells remain reachable in bounded horizontal scroll; no finance numeric-column pinning.
- Validation: TypeScript and inventory freshness, docs check (64 Markdown files, 238 links, no issues), build and full test suite (994 tests, 974 passing, 20 conditional PostgreSQL skips, zero failures) pass using an isolated writable test data directory. Isolated browser screenshots checked at 1363px and 390px during development; no fixture or QA route is shipped. Fresh browser recheck after maintenance could not launch local Chromium; authenticated production verification remains outstanding.
- Next action: publish the verified frontend-only changes to main, check exact-SHA CI/Quality Gate, then await user review before Batch 2. Backup/readiness and live data verification remain separate; no claim of production readiness or user sign-off.

## Finance module frontend rebuild — active 2 November 2026

- User requests continuing into Finance under the established structural UI/UX/shared-component scope. Baseline main `3a968fd9aaabe27566cfb5060d10bf00223ee103`; prior exact-SHA AMS CI and Quality Gate passed. Repository is clean at audit start and live main fetched. Preserve all 20 workbook destinations, Quotations, PM aggregate-only Project Finance, routes, source ownership and permissions.
- Domain authority: FINANCE-EXCEL-ALIGNMENT.md plus current code/tests. No backend/API/model/auth/RBAC/math/posting/period-lock/maker-checker/payment/idempotency changes or real financial operations are authorized. The historical visual restriction in the alignment document yields to the user's current frontend rebuild request; financial contracts remain authoritative.
- Existing: workbook source loaders/supplementary registers, Journal draft bridge/posting, cash evidence, closing, invoice/payment/quotation/editor flows. Existing incomplete/provisional: financial statement authority, actual-margin/source reconciliation and bank-feed/provider readiness; preserve all caveats and unknown-versus-zero/source-error distinctions. No demo values, new ledger or provider flow.
- Audit identifies legacy raw search/filter layouts, default tinted Finance navigation, wide-only registers outside Project Finance, local empty markup, inconsistent panel composition and a separate PM aggregate presentation. Plan: shared Overview navigation/panels/actions/disclosure filters/empty insets, responsive source-backed records, clear report-versus-register presentation, existing forms and source actions. Capture non-JSX declarations/assignments for Finance/Invoices/PM in an external AST baseline before edits.
- Next action: implement and verify a bounded presentation foundation across the five areas, inspect all 21 destinations and existing cross-module/permission boundaries; maintain regression coverage and docs, then push main and verify exact-SHA workflows. No production writes or visual sign-off claimed.

## Clients empty-state padding correction — 2 November 2026

- User requests empty-state padding aligned with Dashboard Overview. Baseline main `a09d317065934b85d39ee1b38380c4713784c3fa`, prior exact-SHA workflows green. Root cause: Clients reused the compact surface but omitted the Overview panel-body inset, leaving the surface against the card edge.
- Add opt-in `DashboardEmptyState inset`, owning the existing 16px p-4 outer region; default rendering and compact inner geometry remain unchanged. Adopt across Clients/Client 360, Onboarding, Agreements/Renewals, Retainers and Service/Health. Contracts/Retainers render one state outside responsive table/card branches: generic td padding and table minimum widths had otherwise added extra inset/overflow. Loaded-record layout is unchanged. Source/callbacks/permissions/business rules are untouched.
- Validation: 987 tests / 967 passed / zero failures / 20 conditional PostgreSQL skips; lint (TypeScript + inventory freshness) and production build pass. Actual AdminLayout audit compares the unchanged Overview client-delivery empty markup with Directory, Onboarding Documents/Kickoff, Contracts, Renewals, Retainers and Service/Health at 1280px and 390px: outer 16px on all sides, actual left/right offsets 16px, compact inner 13px/12px desktop and 13px/11px mobile, no document overflow and no empty state inside a table. Default Dashboard markup remains unchanged. External evidence: clients-empty-padding-corrected.png and clients-empty-padding-qa.json. Next action: refresh main, push and verify exact-SHA CI/Quality Gate. Backend/business behavior and production writes are not changed or claimed.

## Clients padding and Onboarding correction — 2 November 2026

- Latest user correction: active-state padding must match Dashboard Overview; review Onboarding structure. Baseline main `f9173dd4aa70fae5f9a90b10eb47e4702f5a942e`, baseline AMS CI/Quality Gate verified green in previous delivery. Current changes are frontend presentation and account-scope routing only.
- Root cause: AdminLayout adopted the shared operational class for Projects/Inbox but not Clients; the old isolated audit had manually added that class and missed production wiring. Correct both real desktop/mobile branches. Actual-layout audit now compares Clients links against the approved Overview navigation markup extracted unchanged from Dashboard source: selected/unselected padding 6px on all sides, desktop height 36px.
- Onboarding Checklist puts the canonical lead/profile review queue first, with industry/location filters and relevant sort; the compact configured-requirement boundary follows. Row Documents/Kickoff actions select canonical IDs. Documents/Kickoff use a labelled shared picker, account context and scoped evidence state; selection persists between worksheets, invalid IDs never substitute another account. Remove repeated registers and generic Next action cards from those views. Existing completeness helper, APIs, business calculations, mutations and access remain; requirements/approval/readiness are not fabricated. CustomSelect adds optional native trigger id for the visible account label.
- Validation: 986 tests / 966 passed / zero failures / 20 conditional PostgreSQL skips; TypeScript + inventory freshness and production build pass. AST audit verifies 15 unchanged Clients source/mutation/profile-calculation/access declarations. Actual AdminLayout QA compares Overview source navigation with selected/unselected Clients module/worksheet links (6px on every side, 36px desktop); mobile padding also matches. All three Onboarding worksheets retain account ID/current visibility at 1280/1100/900/600/390/320px without document overflow. Verify row→Documents→Kickoff→Client 360 identity, picker changes, invalid-ID clear/recovery, valid empty and source-unavailable retry/disabled picker, and relevant filter controls. External evidence: onboarding-corrected-layout.png, onboarding-account-context-mobile.png, clients-padding-onboarding-qa.json. Next action: refresh main, commit/push and verify exact-SHA AMS CI/Quality Gate. Production deployment/writes and user sign-off are not claimed.

## Clients module structural rebuild — 2 November 2026

- User authorizes a complete Clients frontend rebuild across tabs/subtabs, mandatory shared UI and Dashboard Overview reference. Baseline main `dc90c7fbe9e8e8ef3d37fc63c000c217922c1838`; both baseline workflows verified successful. Backend/API/auth/RBAC/model/Finance business rules are outside scope.
- Implement thirteen worksheets across Directory, Onboarding, Agreements, Service & Health; canonical primary-contact view; shared disclosure filters and scope-preserving reset; responsive register; sectioned Client 360; source-aware contract/renewal/retainer presentation and read-only commitment inspection. Remove superseded inline Directory markup, inferred Directory tier, old Clients/Retainers filter consumers, disabled worksheet rows, unused imports/helpers and SLA setup composition. No new module CSS or fixture route.
- Dedicated onboarding requirements/approval/kickoff, contract-specific event/version feed, service telemetry/incident/history and validated health rules remain explicitly unavailable. Existing client/contract/retainer forms, lifecycle source and audit behavior stay intact. Source-failed retainer totals are withheld, retry is available, and pending saves block dismiss/cancel.
- Validation: 982 tests / 962 passed / zero failures / 20 conditional PostgreSQL skips; TypeScript + generated inventory freshness and production build pass. AST comparison verifies 38 unchanged source/permission/mutation/calculation declarations against baseline. Actual-component isolated QA verifies all thirteen current worksheets and visible active tabs at 390px, four record workspaces at 1280/1100/900/600/390/320px without page overflow, primary-contact navigation, disclosure-filter retention/reset, pagination, Client 360 source links, contract/retainer validation and failure input retention, read-only inspection/light theme, valid-empty and source-unavailable retry/withheld totals, and Drawer Escape/focus restoration. External screenshots: clients-directory-rebuilt.png, clients-mobile-rebuilt.png, clients-retainers-rebuilt.png. No fixture route or adapter is shipped. Next action: refresh main, commit/push and verify exact-SHA AMS CI + Quality Gate. Authenticated production writes, deployment and user visual sign-off are not claimed. [Workspace/source contract](AMS-CLIENTS-WORKSPACES.md).

## Remaining Projects workspaces structural rebuild — 2 November 2026

- User requests all four remaining workspaces rebuilt for Kapitech creative/IT work, using existing shared UI. Baseline main `0f1b261af70c6a329fe16926753d57b8e16e2677`. Add `ProjectDeliveryWorkspaces` / domain presentation helpers and remove the superseded inline Planning/Resources UI. Preserve all backend/API/model/auth/RBAC and Finance rules.
- Planning: brief/context, milestones and actual-date timeline including missing/invalid dates. Content: canonical project production tasks, references, and honest publishing/performance source states. Resources: allocations/team, task ownership, capacity-source boundary. Controls: operational signals, unavailable changes/risks, unchanged Finance expense projection, and handover evidence. Four workspaces / fourteen worksheets are navigable with one current state; source-unimplemented capabilities are never simulated.
- Shared context/picker, outlined disclosure filters, source-backed registers/mobile cards, pagination, empty/error/loading/recovery states, references and read-only inspection Drawer. Explicit invalid scope never falls back; project changes reset inspector/filter/page. Existing edit/detail/execution actions remain permission-gated. Current route policy remains Admin/PM; no other role is expanded. Preserve the internal budget route under Controls active navigation.
- Source AST audit confirms syncProjects, saveProject, saveTask, updateTaskStatus, updateProjectStatus, toggleSubtask, confirmDeleteProject, confirmDeleteTask, getRecordedExpense and recordedExpenseTotals are unchanged. Replace obsolete source-markup assertions with actual composition/render and route/access coverage, preserving mutation/security tests.
- Final validation: 973 tests / 953 passed / zero failures / 20 conditional PostgreSQL skips; targeted render/navigation coverage, TypeScript + inventory freshness and production build pass. Actual-component QA verifies all fourteen worksheet routes/current states, owner filter 2→1/reset, shared inspector, existing project editor open/cancel, canonical ID scope across worksheet links, invalid-scope recovery, valid-empty states in all four workspaces, source-unavailable retry/edit blocking, light/dark, six viewport widths (1280/1100/900/600/390/320px), responsive cards and fully visible active tabs for all fourteen views at 390px. Read-only fixtures and saved screenshots are external to repo/production. Authenticated writes/deployment and user sign-off are not claimed. Push main and verify exact-SHA AMS CI/Quality Gate before delivery. Canonical details: [Projects delivery workspaces](AMS-PROJECT-DELIVERY-WORKSPACES.md).

## End-to-end shared UI preparation and verified cleanup — 2 November 2026

- User authorizes end-to-end component preparation, adjustment/removal of legacy design and alignment of GitHub docs, with approved Dashboard Overview as reference. Baseline main `49fffe5e4de547f39281cc53e46729707b5e6451`; exact-SHA AMS CI and Quality Gate verified green. Frontend/UI scope; no backend/API/auth/RBAC/model/Finance rules changed.
- Add `docs/AMS-SHARED-UI-SYSTEM.md`: layered ownership, full required component catalogue, input/state/keyboard/permission/interaction rules, all-nine-module adoption matrix, extraction sequence and evidence-based cleanup. Existing primitives and still-active compatibility consumers are distinguished from missing future extractions; no unused UI kit, production showcase, alternate framework or fake source is introduced.
- Add deterministic `scripts/audit-shared-ui.mjs`, `ui:audit` / `ui:check` and generated `docs/ui/shared-ui-inventory.json`. TypeScript import/re-export/literal lazy-route graph records real component consumers, workspace composition and CSS duplication. Lint verifies report freshness; tests require shipped UI components to be reachable and guard conservative CSS cleanup. PostCSS, already used by the build, is declared explicitly as audit tooling.
- Remove five unreachable components (DataMigrationModal, ConvertToCrmModal, ProductionReadinessCard, UserProfilePublicDrawer, PatternWaves), PatternWaves.css, and unreachable AdminClientLeadAccounts page. Remove unused ogl dependency. Preserve Clients compatibility redirect, CRM APIs/stores and active inline Settings readiness. Replace tests of dead markup with active readiness/server-contract and route/API compatibility checks. Protected test/business libraries and vite-env declarations remain.
- Remove 95 earlier exact CSS rule duplicates only when a later full selector/declaration/importance/ancestor-condition copy dominates them. Keep different declarations, fallback sequences, layers/keyframes and all active source. Inventory: 111 source/style files, 108 reachable, 38 component files all reachable, 18 classified shared component files. CSS total 509227 normalized-LF bytes; this is source cleanup, not a claim of equivalent runtime savings for components that were never bundled.
- AdminModuleHeader now defaults to the existing approved workspace geometry for all callers; AdminPageShell supplies ams-ui-workspace context so shared actions/empty states have a consistent context across modules. Existing header props, routes, callbacks, data and security stay intact. Reconcile outdated 15/20 Overview-title and horizontal-only button padding statements to actual approved 14/19 card titles and symmetric component-owned padding; all mobile shared headers now follow Overview 23/29 below 600px.
- Local isolated shared-component matrix: nine module contexts retain identical inspected pre/post-cleanup style fingerprints (heading, panel title, card/primary action, empty state and filter surface). Verify 26/32 desktop, 23/29 mobile across all nine contexts, 32px card action, dark/light, no document overflow at 1280/1100/900/600/390/320px, filter applied/reset, Drawer initial focus/return and 390px containment. Actual Inbox filter, Tasks Board entry and Projects Overview/Registry also checked with external read-only QA fixtures; four Overview cards remain equal-height. This is not authenticated full-module E2E or production data evidence.
- Final full suite including the explicit CRLF/LF inventory fixture: 970 tests / 950 passed / zero failures / 20 conditional PostgreSQL skips; lint including inventory freshness and production build passed. Final CLI freshness check also passes for normalized-LF source/report content. Exact-SHA workflows after push remain to verify before delivery. Broad module visual migration, missing field/toast extractions, authenticated production and user sign-off remain separate adoption work, not claimed complete by this preparation task.

## Shared filters/header and Board entry correction — 1 November 2026

- User explicitly requires Tasks & Execution to enter Board / Kanban; Registry/Tasks filters must follow Inbox's collapsed Filters-button pattern through one reusable component; headers must share one consistent contract. Baseline main `e42d3a75b2f291104f42e8868064e2f824acdb51`, both workflows green. Current scope remains frontend presentation/routing only.
- Bare/unknown task layouts now resolve to Board; explicit List and the two legacy worksheet aliases remain supported with personal/workspace context and permissions preserved. Project Queues / Blocked Work remain the relevant replacements for unavailable persisted Task Lists / Dependencies. Queue summaries now include real Done counts and a proper disclosure chevron; neither view invents saved lists or prerequisite relationships.
- Extract Inbox's filter interaction into AdminFilterToolbar / AdminFilterField, consumed by Inbox Messages, Registry including Archived, and all four task views. Search stays visible; fields start closed; applied filters retain their effect/count and clear action while collapsed. Caller filters, source data and reset/mutation handlers are preserved. Shared responsive grid and visible labels replace page-specific toolbar copies.
- Add explicit workspace variant to existing AdminModuleHeader, consumed by Dashboard, Inbox Messages/Follow-ups/Routing & Templates, Projects and Tasks. Centralize Overview-derived typography/grid/context/actions in AdminModuleHeader.css, remove Inbox/operational duplicate header geometry and document the mandatory reuse contract in Design System and AGENTS. Preserve Dashboard's existing dense quick-action responsiveness.
- Local actual-component QA verifies Board entry, Tasks priority filtering 28 to 7 and reset, Registry client filtering 26 to 13 and reset, retained collapsed indicators, Archive disclosure, no document overflow with expanded filters at 1280/1100/900/600/390px, and Inbox use of the actual shared component. Fixtures remain external to repository/production. Authenticated production and user visual acceptance are not claimed.
- Final validation after the reset-disabled correction: 965 tests / 945 passed / zero failures / 20 conditional PostgreSQL skips, TypeScript/build passed. Inbox active-filter/reset interaction and task-module re-entry to Board also verified; project queue keyboard disclosure reports actual Done counts. Final exact-SHA workflows must be verified before delivery after push to main. No backend/API/auth/RBAC/model/Finance changes.

## Tasks & Execution structural rebuild — 1 November 2026

- User authorizes rebuilding every task worksheet, including renaming unsuitable subtabs, with Dashboard Overview and complete shared UI contracts as the visual reference. Baseline main `d84b5daba6208ec546d07a8235112ead7472a851`; both workflows green before work. Frontend presentation/routing only; backend/API/model/auth/Finance unchanged.
- Board / Kanban and List now share task identity, project/client, assignee, priority, stage, due-date evidence, recorded checklist and permitted actions. List uses the existing embedded table shell and responsive cards; Board retains existing native drag/keyboard wrappers and status handlers. Detail uses the shared xl Drawer with the brief first. Create/edit/checklist/delete/source callbacks retain their existing implementations.
- Replace disabled Task Lists and Dependencies with Project Queues and Blocked Work. Queues group existing filtered tasks by canonical project ID, including an honest missing-link group. Blocked Work projects actual blocked/waiting flags, retaining completed flagged tasks. Neither view invents saved task lists, dependency edges, blocker reasons or clearance. Legacy layouts resolve to their replacement while preserving scope/workspace and existing role policy.
- Reuse the approved operational header/panel/filter/tab geometry through OperationalWorkspace.css, also consumed by existing Projects surfaces. Keep the outlined padded toolbar, correct single active tab, real result/pagination counts and role-gated task controls. Task project actions route using canonical IDs; Projects accepts existing IDs as well as slugs. Remove fabricated KPI trend arrays without changing metric calculations; unknown sources show em dashes.
- Local actual-component QA uses isolated external fixtures, not production example data or a product preview mode. Verified 28 tasks, four board lanes, four project queues, nine flagged tasks (including Done), My Tasks narrowing to nine tasks/two queues, scope preserved across views, keyboard expansion, canonical-ID project routing, create/detail drawers, and document containment at 1280/1100/900/600/390px. This is not authenticated production or persistence evidence.
- Additional QA: light/dark rendering, empty sources across all four views, unavailable source with em-dash summaries, legacy Dependencies URL resolving to Blocked Work with My Tasks preserved, and safe isolated stage failure returning the original Done state with an explicit error. Approved Projects Overview retains equal cards and Registry retains its outlined filters after shared-style extraction. Unassigned detail no longer opens a fictitious profile; remove internal slug display from task flow.
- Final validation: 961 tests / 941 passed / zero failures / 20 conditional PostgreSQL skips; TypeScript and production build passed after the detail correction. Commit/push directly to main under standing authorization and verify exact-SHA AMS CI/Quality Gate before delivery. User visual acceptance and missing persisted list/dependency workflows remain open.

## Project Registry lifecycle re-architecture — 1 November 2026

- User explicitly requested a structural rebuild of Project Registry and all six lifecycle tabs, not cosmetic polish. Baseline main `2896c2b16f8ce734779bf9cefc164a6b0de701d2`; AMS CI 41314081814 and Quality Gate 41314081837 were green before work.
- All Projects, Planning, Active Projects, On Hold, Completed and Archived retain their canonical sources. Registry defaults to Table; explicit Kanban and Timeline routes remain available and synchronize with browser navigation. Secondary status narrowing resets when changing lifecycle, and pagination resets to the first page. Other filter predicates and source calculations are unchanged.
- Replace duplicate Table/mobile/history markup with ProjectRegistryRecords / ProjectRegistryCard, assembled from existing shared controls, status badges, table shell, empty state and profile identity. Use the same record content inside existing Kanban wrappers. Prioritize project/client/service, owner/PIC, lifecycle/health, start/target dates, next uncompleted milestone, recorded progress/task completion, Finance cost provenance, budget and gated source actions. Keep portfolio KPIs secondary and clarify that their scope is all open projects, not the selected lifecycle/filter result.
- Archived remains a view of Completed records; no separate archive event, actual completion timestamp, restore workflow or client acceptance is invented. Display target deadlines honestly, preserve incomplete recorded progress and expose the presence of existing Design/Repository/Staging references through the existing project drawer. CSV export uses the currently filtered registry/history collection with unchanged columns and Finance values.
- Timeline presentation no longer fabricates a created-date/today/14-day delivery range. Only valid recorded start/target pairs set the axis and bars; incomplete/reversed dates remain inspectable and show a review state. This changes visualization only, not stored dates or scheduling/business rules.
- Shared UI improvements: explicit embedded AdminDataTableShell variant avoids nested outlines; shared navigation observes viewport/tab size changes and retains the current tab in view, with its existing 12px reveal inset. Project consumers share the full Dashboard control/empty-state context across the module. Scope-specific layout contains Kanban scrolling without hiding document overflow. No new UI framework or dependency.
- Evidence: local actual-component QA with an external 26-project fixture verifies lifecycle groups (26 total, 6 Planning, 10 Active including Review, 5 On Hold, 5 Completed, 5 Archived), exactly one current lifecycle link, status-to-lifecycle reset, client filtering/reset, pagination, project drawer/return, Kanban with 26 retained handles/5 lanes, Timeline with 9 reversed ranges flagged, and all-invalid range handling. No document overflow at 1280/1100/900/600/390px; all six tabs tested at 390px; active Archived remains fully visible after resize. Light/dark, empty sources across all six tabs, and unavailable source with em-dash summaries checked. Fixtures stay outside repository/production; evidence is not authenticated deployment proof.
- Source audit confirms syncProjects, saveProject, saveTask, updateTaskStatus, updateProjectStatus, toggleSubtask and both deletion handlers are unchanged, as are canonical registry/history filtering and metric calculations. Backend/API/model/auth/Finance/migrations are untouched.
- Automated render coverage verifies delivery-field hierarchy/next milestone, unknown versus zero Finance cost, read-only/edit gating, honest completed-history evidence and loading/empty/unavailable states. Latest full suite 955 tests / 935 passed / zero failures / 20 conditional PostgreSQL skips; targeted checks pass. Final TypeScript/build/full suite and exact-SHA workflows must be verified before delivery after the shared responsive fixes. User visual sign-off and missing persisted archive/blocker/review workflows are not claimed complete.

## Projects shared card actions — 1 November 2026

- User rejected the View all / Open milestones buttons and explicitly requires existing shared UI/components for end-to-end consistency. Baseline main `b67471ba6d0a95ea33b6378a05ece7f1d27e396d`; AMS CI 41302024078 and Quality Gate 41302024071 verified green.
- Root cause: DashboardControl was used without the approved `ams-dashboard-card-action` and `ams-overview-panel` context, so generic styling applied. Reuse the complete existing shared contract, add the same registry/calendar icon treatment, retain trailing arrows and existing routing handlers. No custom button CSS or new component introduced. Canonical shared card-action line-height is reconciled to the actual approved render (14px).
- Browser comparison against the approved Dashboard Open planning control: both Projects actions now match 32px height, 10px font, 14px line-height, 4px symmetric padding, 8px radius, 6px gap, border/surface/text colors, leading icon and trailing arrow. View all still opens `projects=all`; Open milestones opens Planning & Delivery with `planningView=milestones`. Local evidence only, not production deployment proof.
- Record the mandatory full shared-component contract in AGENTS and the Design System. Preserve equal card heights, filters, data, permissions, backend and business logic. Full suite 950 tests / 930 passed / zero failures / 20 conditional PostgreSQL skips; TypeScript/build passed. Verify final build and exact-SHA workflows after push before delivery.

## Projects Overview corrections — 1 November 2026

- Latest user rejected unequal card heights, module entry landing on Registry, and the prior composition. Baseline main `585fb85e83a3645f5ea37d5ebd37dc28648ec281`; AMS CI 41300387867 and Quality Gate 41300387839 verified green before this slice.
- All four operational cards share one 7:5 grid with equal desktop rows: Delivery exceptions, Project status distribution, Overdue milestones, Tasks in review. Replace the explanatory Delivery coverage card with actual canonical tasks in the Review stage; no client approval/reviewer workflow is inferred. Keep metrics secondary and unavailable capability explanations in a compact disclosure. Approved Overview controls/empty states, border-free interiors, typography and solid current navigation state are reused. This supersedes the previous card `align-self:start` behavior.
- Projects sidebar/module entry and bare `/admin/projects` now land on Overview for permitted Admin/PM roles. Registry uses explicit `projects=all`; lifecycle views remain unchanged. Preserve legacy record/layout deep links, workspace context while opening/closing project details, Registry context when switching back to Kanban, and restricted Finance/Creative/Freelancer destinations. No access policy expansion.
- Review rows navigate to their own project execution context before opening the existing task drawer. Browser Back closes that drawer outside execution. Existing permissions, API calls, overdue predicate, health inference, budgets, metric calculations and mutation handlers stay intact; only presentation/routing state is added.
- Local actual-component browser checks: empty and unavailable cards all 330px high; two-project isolated fixture with eight overdue milestones and eight Review tasks produces four equal 379px cards at 1280px and 1100px. All eight rows remain keyboard-scrollable, with no arbitrary truncation. No document overflow at 1280/1100/900/600/390px. Light/dark, solid-crimson single visible Overview current state, Refresh/unavailable em-dash summaries, legacy Table-to-Kanban, project drawer return context, correct second-project task drawer and Back were checked. External fixtures remain outside the repo and production; screenshots are local UI evidence, not authenticated deployment evidence.
- Full suite: 950 tests / 930 passed / zero failures / 20 conditional PostgreSQL skips. TypeScript/build passed; targeted routing checks passed after the final Registry-layout context fix. Push to main and verify both exact-SHA workflows before delivery. User visual approval and backend-dependent blockers/client approvals/resource conflicts remain outstanding broader scope, not claimed complete.

## Projects Overview presentation — 1 November 2026

- User requested continuation to Projects → Overview. Baseline main `bbe73c0295ee462f260eb2c534d4fec43f39d978`; prior AMS CI 41298716407 and Quality Gate 41298716434 were green.
- Bounded Overview changes: 7:5 delivery exceptions/status row, shared approved Dashboard empty states, scoped Overview header/panel typography, source-backed overdue milestone queue, delivery coverage and existing supporting metrics. Status actions retain existing registry routes; milestone rows open the existing project detail drawer; worksheet action opens Planning & Delivery → Milestones.
- Preserve all existing metrics, overdue predicate, health inference, API calls, mutation handlers, permissions, Registry filters and other tabs. No backend/schema/business changes, synthetic production records or design-preview controls.
- Existing and verified: project status counts, exception records, overdue task/milestone checks, project drawer and milestone worksheet routes. Separate blocker details, client-review workflow and verified capacity-conflict sources remain incomplete; coverage states this explicitly. Existing project health may be inferred by the unchanged normalizer and must not be described as an independent blocker/review source.
- Verification: full suite 945 tests / 925 passed / zero failures / 20 conditional PostgreSQL skips; TypeScript and production build passed. Local actual-component browser QA: light/dark empty response, unavailable response with em-dash totals, 390px no horizontal overflow, status → Active Registry and milestone → worksheet. An isolated external QA fixture also verified overdue milestone → correct project drawer and visible milestone; fixture is outside repository and never included in production. Browser evidence is local, not authenticated production/deployment proof.
- Delivery requires push to main and exact-SHA AMS CI + Quality Gate success. No claim of broader Projects workflow completion or user visual sign-off.

## Restore preferred Inbox filter presentation — 1 November 2026

- User rejected the filter restyling in `b64bfc4bf2c5dc6d51fd2411978e8519deec6127` and prefers the immediately preceding filter design. Restore filter-specific presentation only: padded outlined toolbar in Messages/templates, saved-view treatment, shared Review/Table control sizing and original Refresh/More placement.
- Keep the corrected solid-crimson navigation states, exclusive current links, common Inbox heading/panel typography and compact Overview empty states. No backend, data, permissions, routes, filter behavior or template content changes. This latest preference supersedes the prior audit's flattened toolbar and regrouped utilities.
- Baseline main `b64bfc4bf2c5dc6d51fd2411978e8519deec6127`, both AMS CI 41295039139 and Quality Gate 41295039247 previously green. TypeScript/build passed; full suite 944 tests / 924 passed / zero failures / 20 conditional PostgreSQL skips. Local actual-component browser check confirms restored 12px toolbar padding, 1px outline, filter expansion and retained crimson navigation. Push to main under standing instruction; exact-SHA CI is recorded in delivery.

## Inbox-wide Overview conformance and active states — 1 November 2026

- Latest user request: active states in Follow-ups and Routing & Templates are wrong; audit all Messages/Follow-ups/Routing & Templates against approved Dashboard Overview. Baseline main `aab5815ef58c343b0ef5d947c6a0e841713b6bce`; AMS CI 41292331723 and Quality Gate 41292331839 verified green.
- Root cause: Messages categories had their own solid-crimson style, while Follow-ups/Rules/Templates used generic tinted AdminSectionTabs. Desktop/mobile module navigation also inherited generic styling. Unrelated per-view headers, panel padding/type and boxed search toolbars made the workspaces diverge. Route ownership was already exclusive; this slice corrects the presentation without changing routing/data/business handlers.
- Add one `InboxWorkspace.css` consumer contract, loaded by AdminInbox. Apply shared primary-navigation classes to all internal view groups and Inbox-only module navigation in AdminLayout, keeping other modules unchanged. Primary current tabs are solid crimson/white with stable hover; saved views and Review/Table filters remain neutral. Preserve exactly one current link per group, keyboard focus, wrapping and 40px touch targets (36px desktop).
- All workspaces identify the module as Inbox, retain task-specific descriptions/actions, use the Overview 26/32 module-title and 14/19 panel-title scale, shared 13px/16px panel-header rhythm and secondary text scale. Keep Inbox's canonical 12px panel geometry and task-specific 5:7 readers. Remove extra enclosing search-toolbar surfaces and decorative unavailable Follow-up column labels; keep Refresh/More together when the 320px toolbar wraps, and preserve 40px touch controls; compact Overview source/empty states remain. No source records, statuses, APIs, auth/RBAC, workflows, template content or dependencies changed.
- Local checks: TypeScript/build passed; full suite 944 tests / 924 passed / zero failures / 20 conditional PostgreSQL skips. New regressions cover exclusive desktop/mobile ownership across workspace/category/saved/scope/template routes and the common Inbox header/primary-tab class.
- Browser evidence: isolated local actual-component harness includes the exact Overview tab JSX and stylesheet as a hidden reference, not an authenticated production session. Computed desktop current-tab background/foreground, type (11/14, weight650), 8px radius and 36px height match the approved reference; module title 26/32 and panel title14/19 match. Final padding follows the actual shared control's 6px computed padding. Active white/crimson contrast measured 4.99:1, not a full WCAG certification. Final browser checks passed all 48 combinations of three workspaces, two themes and eight applied widths (320/390/599/600/899/900/1100/1280), checking one current module/internal link, crimson state, 6px padding and no horizontal page overflow. Back/Forward/reload retained the correct Follow-up scope. Hover uses the approved Overview 4% neutral blend. Exact-SHA remote CI is reported in delivery.
- Next gate: user visual acceptance / authenticated real-data and full-shell review. Follow-up scheduling and automatic routing remain source-unavailable; no backend expansion authorized. Push this coherent slice to main under the standing instruction.

## Inbox Routing & Templates frontend workspace — 1 November 2026

- Latest user scope: continue Inbox with Routing & Templates. Preserve UI/presentation/routing-only boundary, approved Overview controls/empty states, no Design preview/sample records, no backend/business-rule changes; push completed tasks to main.
- Baseline main `412383d2d49f07d0334dc58d891f42a122027154`; AMS CI 41253360584 and Quality Gate 41253360480 verified green. No canonical routing-rule or template-CRUD API was found. Four built-in response generators already exist in Messages; these are real source content, not seeded records.
- Add dedicated `?view=routing-templates` presentation and exclusive module active state. Internal `section=rules|templates`; optional `template=<existing-key>` selects content. Invalid section/key and retired preview queries normalize safely. Other module routes, permissions and message data hooks remain unchanged; the new workspace mounts without message-only data hooks.
- Routing Rules uses the shared Overview compact unavailable state and a path to current Messages; no pretend rules/counts, enable/run/edit actions or routing engine. Response Templates exposes the existing four built-in responses through search/category/reset, a 5:7 library/detail layout, mobile detail/back flow, subject/channel/personalization context, source honesty (Built-in / Read-only), Copy response and Use from Messages. No live send links, fake versions/update dates or editing controls. Existing placeholders are labelled; no fake contact records.
- Extract the original response content into `responseTemplates.ts`, shared with CannedResponsesModal. Original template keys, titles, categories, subjects, bodies and personalized modal actions are preserved. Regression SHA-256 baselines verify identical pre-extraction output in English/Indonesian for the recorded test context; no new merge syntax or template store.
- Verification: TypeScript and production build passed; full suite 942 tests / 922 passed / zero failed / 20 conditional PostgreSQL skips. Browser checks on actual components/local isolated harness cover rule/template switching, selecting content, successful clipboard copy, no-match/reset, category filtering, mobile back/list, and overflow at 320/390/599/600/899/1100/1280px. Authenticated full-shell/provider delivery and real data writes are not verified or claimed. Exact-SHA remote CI follows push.
- Final interaction audit: after the initial push `5541059a`, browser testing found that clearing a selected template through search restored focus to its list row, interrupting typing. Restore list focus only for the explicit Back action; search/category changes retain their current input focus. Correction verified: TypeScript/build passed, focused render suite 12/12 passed, and browser confirmed continuous search typing retains input focus while Back restores the originating list row. The initial commit passed AMS CI 41292122451 and Quality Gate 41292122420; verify the follow-up exact SHA before delivery. No data/workflow change.
- Next gate: user visual acceptance. Persisted rule management, template CRUD/versioning and automatic assignment require a separately authorized backend stage.

## Inbox Follow-ups frontend workspace — 1 November 2026

- User accepted the preceding direction and requested Follow-ups next. Keep existing UI-only/routing scope, approved Overview components, no Design preview/sample records, no backend/business logic. Standing instruction requires push to main.
- Baseline main `3bc623a9c53e1d2b9a048234823f026cd5fca529`; AMS CI 41252687593 and Quality Gate 41252687601 verified green. Existing contracts/API client/server search confirms no persisted follow-up/due-at/reminder source. Existing submission dates/statuses are not a reminder lifecycle.
- Add a dedicated presentation route `?view=follow-ups`, with `followup=today|upcoming|overdue|completed`. Enable its module navigation and exclusive active state; leave Routing & Templates unavailable. The AdminInbox router mounts Follow-ups separately from the existing Messages component, so message-only data hooks/handlers do not run in this view. Existing message category/query behavior and role/access policy remain unchanged.
- Layout: shared header and Open messages action, four internal view controls, Follow-up/Conversation/Client-contact/Owner/Due-date/Status/Next-action register anatomy, explicit Unavailable badge and shared Overview compact empty state with Review messages. No phantom rows, zero counts, fabricated due dates, create/complete/snooze actions, notifications or local persistence. Mobile hides visual-only column labels and uses two-column internal controls. UI is navigable; operational scheduling remains unavailable.
- Verification: TypeScript and production build passed; full suite 938 tests / 918 passed / zero failures / 20 conditional PostgreSQL skips. New actual-component render tests cover all four views, default/unknown scopes, source honesty and absence of message controls/fake actions. Existing navigation tests updated for the new presentation route, keeping access and still-unimplemented routing rules checks.
- Browser verification uses actual Inbox and actual module navigation primitives in an isolated local empty-response harness: four view/active-state transitions, Review messages and return, default/invalid-scope/retired-preview normalization, and no page overflow at 320/390/599/600/899/900/1100/1280px. Not authenticated production or sidebar/full-shell evidence. Exact-SHA CI is reported after push. Next gate: user visual acceptance; canonical scheduling/reminder backend requires a separate authorized stage.

## Inbox empty states follow approved Overview — 1 November 2026

- User rejected the Inbox empty-state styling because it did not follow Dashboard Overview. Baseline main `492dd850e9b553562e0c0a546cf414f657dec177`; AMS CI 41252200440 and Quality Gate 41252200427 verified successful before this slice.
- Extract the existing Overview `DashboardEmptyState` into a shared component without changing its markup/defaults or the approved Dashboard stylesheet. Both Dashboard and Inbox now consume the same component. Inbox CSS applies Overview's existing compact geometry, final 10/12/11px meta/title/description typography, dashed boundary, quiet surface, small icon and action geometry. These are inherited approved values, not a new design variant.
- Replace Inbox's large-icon/centered empty state and multi-step reader placeholder. Empty, no-match, unavailable and unselected-reader states use the shared anatomy and retain their truthful descriptions and existing Retry/Reset/View all messages actions. Empty registers use natural compact height/full width; the redundant empty reader is hidden. No data, API, routing, business handlers, auth/permissions, schema or dependency changes. Design preview remains removed.
- Local checks: TypeScript and production build passed; full existing suite 935 tests / 915 passed / zero failures / 20 conditional PostgreSQL skips; an additional focused shared-component regression brought the Message suite to 7/7 passed. Dashboard source assertions now inspect the extracted component's unchanged contract. Exact-SHA remote CI follows push.
- Browser: actual Inbox in isolated local empty-response harness, all four categories share the Overview compact class, no design toggle, no page overflow at 320/390/599/600/1100/1280px. Not authenticated production evidence. Next gate remains user visual acceptance and real-data/full-shell review, not backend expansion. Push this task to main under standing user instruction.

## Remove Inbox Design preview — 1 November 2026

- Latest user correction: remove Design preview; keep Inbox focused on usable design for Kapitech, without backend/business-logic work. Standing instruction requires push to main for every task.
- Baseline main `0be195045dd5eefc353cb6cc305a5298fe4a3c5b`; AMS CI 41246255910 and Quality Gate 41246256010 verified successful. Remove the toggle/banner, production examples/helper, sample-specific UI branches/styles, automatic sample selection, sample response and preview sending restrictions. Retired preview URLs normalize to canonical navigation.
- Existing All Messages/Sales Inquiries source, reporting-period filter, source errors, saved views, Review/Table/drawer, permissions and operational handlers remain. All four categories remain navigable. Client Requests/Project & Support still lack dedicated data contracts: show one full-width availability state and View all messages, no fake records/counts, no classification guessed from inquiry text.
- Local regression verification: 935 tests, 915 passed, zero failed, 20 conditional PostgreSQL skips. TypeScript and production build passed. Actual-component local browser checks confirmed all four category links, no design controls, cleanup of legacy preview URLs, and no page overflow at 320/390/1100/1280px. Browser harness used an isolated empty API response, not authenticated production data. Exact-SHA remote CI is recorded in delivery. No backend/API/schema/dependency/auth/Finance changes.
- Next gate: authenticated real-data visual review/user acceptance; no broader backend workflow implementation authorized.

## Inbox visual polish — 1 November 2026

- User requested another polish pass on the same four-category Inbox UI. Baseline main `ed2845be12c29057db8aa21037639ae6d88fe2ad`; both AMS CI 41215878886 and Quality Gate 41215878882 verified successful before changes.
- Presentation-only CSS slice: denser message rows, consistent independent star placement and reserved text space, clearer register/reader header and footer boundaries, flatter service/engagement context, sticky Table column headings, compact preview guidance and balanced two-column category navigation on phones. Removed obsolete details-menu styles; retained shared DropdownPortal, canonical 12px/1100px/5:7 layout, tokens and existing active-state semantics.
- No source records, routing, API, backend, mutation handlers, permissions, schema, dependencies or business logic changed. Design preview remains explicitly labelled and read-only.
- Verification: TypeScript passed; full regression suite 934 tests / 914 passed / zero failed / 20 conditional PostgreSQL skips. Production build passed. Actual-component offline browser review checked all four categories, light/dark, desktop/mobile and widths 320/390/599/600/899/1100/1280 without page overflow. This is not authenticated production/full-shell or real-write evidence. Exact-SHA post-push CI is reported in delivery.
- Next gate: user visual acceptance and authenticated real-data review; do not expand into backend work. Standing instruction remains commit/push each task to main.

## Inbox four-category visual revision — 31 October 2026

- Active user scope: redo and polish All Messages, Sales Inquiries, Client Requests, Project & Support using approved Dashboard Overview; correct active states and organize controls. UI/presentation/routing only. User explicitly requires every completed task pushed to main. Prior first-pass appearance was rejected; do not treat it as approved.
- Baseline main: `5c81dcc209b4ec68fc02fc05c197549b14633d96`; prior CI recovery passed both workflows. Current revision source: AdminInbox, InboxMessageToolbar, inboxPresentation, MessageWorkspace/CSS, CannedResponsesModal preview safety, shared query-tab Link semantics and scoped DashboardControls CSS.
- All four category routes and composed saved/table routes are reviewable. Explicit read-only Design preview supplies sample creative/IT briefs; unconnected live categories remain source-unavailable. No backend/API/schema/auth/Finance/dependency changes. Existing operational handlers remain guarded by their permissions; preview additionally blocks writes and send actions.
- Browser evidence: actual AdminInbox offline sample harness; four categories, exclusive active links, filter/reset, More/Escape, Table/detail Drawer, mobile detail/back and response templates. Ten canonical widths (320 through 1440) checked without page-wide overflow. Mobile header flex-basis defect corrected. Authenticated production session is unavailable (Dashboard redirects to login); no production visual/deployment claim.
- Local final verification: `npm run lint` passed; `npm test` ran 934 tests, 914 passed, zero failed, 20 conditional PostgreSQL skips; `npm run build` passed. Exact-SHA remote CI is recorded in task delivery. See [revision contract](AMS-INBOX-MESSAGE-REDESIGN.md). Next required gate is user visual acceptance and authenticated real-data/full-shell review, not backend expansion.

## CI recovery — 31 October 2026

- Baseline: pushed main `adee9513fb1e031b8bc7177ae031780f7117009c`. Both [Quality Gate 41211299047](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/41211299047) and [AMS CI 41211299046](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/41211299046) failed on the same four regression assertions: two still inspected removed inline Inbox JSX, and two still expected the removed Inbox Overview workspace.
- Fix: inspect the mounted `MessageWorkspace` and its canonical records/selection props in the existing JSX tests; retain canonical message-list/reader feature identifiers in the extracted component. Navigation assertions now require Messages as the sole functional landing for root, supported category/saved queries and legacy/unsupported views; unavailable-workspace and role/access assertions remain intact. No navigation/access implementation or business handlers changed.
- Further CI blocker reproduced: `bun audit --audit-level=high` fails with the existing `body-parser@1.20.6` override. Update only that transitive security pin to `1.20.9`, the patched 1.x release for [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828). Do not disable or relax the audit. No backend source, database, auth policy, Finance formulas or workflow changes.
- Local validation exposed Windows-only source-test failures: CRLF boundaries and two uses of URL `.pathname` as a filesystem path. `.gitattributes` enforces LF text checkouts; the two test helpers now use `fileURLToPath`. Financial/security assertions are unchanged. The earlier locally failing Documents assertion was also a CRLF boundary mismatch, not a Linux CI failure or a production defect. Renormalization produced no backend/schema/source-content diffs beyond the explicitly listed UI attributes, tests and package pin.
- Verification after fixes: full `npm test` **929 tests: 909 passed, zero failed, 20 conditional PostgreSQL tests skipped without local PostgreSQL credentials**; `npm run lint` passed; `npm run build` passed and packaged all 55 migrations; `bun audit --audit-level=high` passed (no high-severity findings). No tests or workflow gates disabled; workflows unchanged. The audit lockfile generated locally is validation scratch, not an added tracked dependency graph.
- Delivery: commit/push this coherent fix directly to main under the standing user instruction. Next action: verify both workflows on the resulting exact SHA, including remote PostgreSQL integration, dependency audit, production build and HTTP smoke checks. Deployment/UI visual acceptance is not implied by CI success.

## Delivery instruction — 31 October 2026

The user explicitly requires every authorized task to be committed and pushed directly to `main`. This standing instruction is recorded in `AGENTS.md`. The previously local Inbox Messages redesign is now authorized for commit/push. Remote `main` was fetched and matches baseline `4a30bbcb3c23e6e2784499045fa868dffea12e2c`; the working tree contains the previously reviewed UI/tests/docs changes only, plus this delivery instruction. Prior lint/build and 107/108 focused-test results remain as recorded below; the unchanged Documents assertion is a known baseline failure. Push/CI outcomes must be verified against the resulting commit; no deployment success is implied. The local/uncommitted descriptions below record the preceding handoff, before this explicit push instruction.

## Local Inbox Messages redesign — 31 October 2026

- Scope: user-requested Stage 4 `VIEW-INBOX-MESSAGES`; all supported category/saved views share the replacement register/reader. See [the view contract and change record](AMS-INBOX-MESSAGE-REDESIGN.md). Baseline main: `4a30bbcb3c23e6e2784499045fa868dffea12e2c`. Changes are local/uncommitted; no remote SHA or deployment is claimed.
- Removed the old queue/table/reader JSX and its badge renderers. New `MessageWorkspace.tsx` / `.css` prioritize brief, requested services and captured budget, triage/ownership and internal notes. Preserve parent API handlers, canonical records, existing permissions, category queries, reporting period and 30-second refresh. Review/Table now present the same records in every supported category/saved view.
- Reuse existing Dashboard controls by extending their stylesheet consumer scope; original Dashboard selectors/declarations are retained. Inbox keeps canonical 12px panels and a 5:7 desktop split. Fixed narrow-screen search flex sizing and added reader/list focus management. CSV tooltip explicitly describes the existing category-wide export scope; it does not claim filtered export. No backend/API/DB/auth/RBAC/finance/integration/dependency changes.
- Validation: `npm run lint` and `npm run build` passed. Five focused suites (`ams-inbox-messages-workspace`, `ams-sidebar-subnavigation`, `ams-nine-module-workspace-regression`, `ams-scrollbar-and-table-regression`, `ams-message-redesign`) ran 108 tests: 107 pass, one unchanged Documents unavailable-vault assertion fails. Unchanged baseline ran the original four suites: 96/102 pass, six fail; five Inbox expectations were stale and have been corrected against the new/current presentation and already implemented Messages navigation. The unrelated Documents failure remains outside this task.
- Browser scope: isolated exported preview of the actual component, explicitly labelled synthetic sample data, mutation controls read-only. Checked split/stack behavior and page width at 1440, 1280, 1100, 1024, 900, 899, 768, 600, 599, 390 and 320 CSS px; no page-wide horizontal overflow observed. Table scroll is contained. Selection moves focus to the reader and Back restores it to the originating message. Search/no-match/reset and light/dark presentation checked. This is not authenticated production evidence or full WCAG/200% text-resize/screen-reader certification.
- Next action: review the exported UI and then validate Inbox in an authenticated full-shell session with real data, including existing mutation outcomes. Stage 5 visual acceptance remains pending. Do not begin backend/workflow work or push/deploy main without the user's applicable instruction.

**Repository:** `Kapitech-Agency/kapitech-ams`  
**Delivery branch:** `main`  
**Canonical roadmap:** [AMS End-to-End Delivery Roadmap](AMS-END-TO-END-DELIVERY-ROADMAP.md)  
**Recovery protocol:** [AMS Resume After Timeout or Interruption Protocol](AMS-RESUME-AFTER-INTERRUPTION.md)  
**Current task:** Stage 4 Inbox content redesign. The user explicitly rejected the Inbox Overview tab and requested a ground-up, top-tier Messages landing, using Dashboard Overview only as the visual reference. Remove the separate Overview view and use All Messages as the default `/admin/inbox` destination with a compact 5:7 master-detail workspace. Keep source/API, query-driven saved views, authorization, message actions and canonical records unchanged; do not invent due/SLA fields or follow-up workflow. Authenticated rendered review and Stage 5 sign-off remain unverified.


> This checkpoint is an evidence snapshot, not live branch state. Refresh `main`, current workflow status, and source/tests on every resume. Section 1 is the prior source/test snapshot; the latest warning-state slice and browser findings are recorded in Section 0.


## 0.3 Corrective slice — Dashboard Analytics uses the approved Overview row system · 29 October 2026

- The prior Analytics proposal used a bespoke 12-column grid and custom card classes; the user rejected that direction because it did not faithfully follow the already-approved Overview. This corrective slice removes that custom grid.
- Exact layout: Overview row 1, Financial Movement at 7 columns + Receivables at 5; Overview row 2, Project Status at 5 + Inquiry Pipeline at 7 when Inbox access is permitted. Both rows use `ams-overview-card-row grid min-w-0 gap-4 min-[1100px]:grid-cols-12`, the standard 1100px breakpoint, shared `ams-overview-panel` cards and `DashboardControl` actions.
- The nested Analytics report selector remains removed. Source records, reporting-period semantics, exact values, current-state labels, Finance formulas, routes and permission checks are unchanged. No placeholder data, backend/API/database/auth/RBAC changes or new dependencies.
- Quality Gate previously passed typecheck/tests/build for commit [362de168](https://github.com/Kapitech-Agency/kapitech-ams/commit/362de168e842295e3f7bb787313360630c579d50); AMS CI failed only at the existing dependency audit advisory for `body-parser@1.20.6` [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828). This corrected layout requires fresh exact-SHA checks.
- Authenticated visual review of Analytics and responsive/accessibility review remain **NOT VERIFIED**. Do not claim user sign-off until actual browser output is inspected. Dashboard remains the only active module until explicit sign-off.





## 0.7 Card-local calendar and financial chart polish · 29 October 2026

- Added a dedicated month/quarter/year `DashboardCalendarPeriodFilter` to the Analytics “Issued invoices vs recorded expenses” card header, aligned with its existing Transactions & Cash drill-down action. The selection is local to this card and independent from the global period still used by Inquiry Volume.
- The card now surfaces a compact date-range row with a small currency pill, refines chart plot/empty-overlay surfaces and aligns controls for narrow widths. The chart remains the leading visual; exact period values stay in a collapsed disclosure and the visible empty overlay is preserved.
- No backend/API/auth/permissions, invoice/expense sources, Finance formulas, or posting behavior changed. Quality Gate and CI must be validated on the resulting commit; authenticated browser inspection remains **NOT VERIFIED**.



## 0.9 Inbox removes the Overview landing and redesigns Messages · 29 October 2026

- User rejected the separate Inbox Overview tab and requested a ground-up redesign for Kapitech's agency workflow, using Dashboard Overview as a visual reference rather than copying its KPI dashboard.
- `/admin/inbox` now defaults to All Messages. The dedicated `viewMode === 'overview'` branch and its summary cards/triage/recent-record panel are removed; legacy `?view=overview` links normalize back to Messages.
- Messages uses a compact canonical list and selected-record reader with a 5:7 layout at the established 1100px breakpoint and a single-column/back-to-list flow on narrow screens. Filters and record actions remain in their owning controls.
- The same source, `ContactSubmission` fields, saved-view destinations, 30-second refresh, permission checks, table alternative and existing selected-record actions are retained. Do not invent follow-up due dates, SLA data or completion controls.
- Frontend tests and architecture/gap docs updated for the new landing. Exact-SHA Quality Gate and CI must be checked after this documentation commit. Authenticated visual, keyboard and responsive browser review remains **NOT VERIFIED**.

## 0.8 Inbox Overview visual alignment · 29 October 2026

- User explicitly moved the active bounded slice to Inbox → Overview and asked to use the approved Dashboard Overview as the visual reference.
- The Overview now presents four clickable, source-backed scope cards with restrained proportional bars, followed by a 7:5 Triage Queue / Recent Inbound-Record Review row using the canonical 1100px breakpoint and the standard module card radius.
- Counts use the existing `isInboxActionable`, `isInboxUnassigned`, `isInboxHighPriority` and starred predicates over the current filtered canonical submissions. While the initial read is loading, summary cards show a placeholder rather than an inferred zero. Queue retains priority/age order, eight-record preview and existing authorized record actions. Recent preview uses `createdAt` and excludes records in the active queue.
- Bulk status, Export and Review toolbar duplicates are hidden only on Overview; Refresh and Reset remain, and operations remain available in Messages. Current API/source, query state, permissions, mutation semantics, and the 30-second refresh remain unchanged. Loading, unavailable, no-record, filtered-empty and triage-clear states are distinguished.
- Do not add a Follow-ups Due card: the current `ContactSubmission` contract has no canonical due date/SLA field or follow-up workflow. Follow-ups remains unavailable pending canonical source/workflow design.
- Added source-based regression coverage and updated the implementation guide and gap register. Quality Gate [40895464170 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40895464170) on commit [32782701](https://github.com/Kapitech-Agency/kapitech-ams/commit/32782701618fe4a83272a1ff874abd4aefe1215c), including typecheck, regression tests and production build. AMS CI [40895464269 failed only at the existing body-parser@1.20.6 dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40895464269) after typecheck, migrations, security regression and PostgreSQL integration passed; the CI-gated packaged build and HTTP smoke were skipped. Authenticated visual/reflow/keyboard/role review remains **NOT VERIFIED**.


## 0.6 Financial trend is visual-first and mirrors Overview · 29 October 2026

- The “Issued invoices vs recorded expenses” Analytics card now follows Overview's “Invoices vs expenses” pattern: when the source is available, always render the Maven-style two-series line chart using the selected period buckets. When no eligible values exist, show the chart's zero-line scaffold with the existing `ams-finance-chart-empty-state` overlay rather than replacing the chart with a text block.
- Source-unavailable remains a compact unavailable row (not an empty-data claim). The empty overlay message is short and context-aware. Keep invoices and expenses as the two chart series; the arithmetic difference remains in exact values, not an extra chart line.
- Reduce persistent copy to a compact period/currency row. Move the exact-date values table and accounting note into one collapsed disclosure. Add an opt-out for TrendChart's built-in data table only for this card so users do not get duplicate tables; the shared chart keeps its default data table for other views.
- Regression tests and the implementation guide updated. The source records, Finance formulas, period selection, permissions, routes, API/backend/authentication behavior remain unchanged. Exact-SHA Quality Gate and CI validation required; authenticated browser render remains **NOT VERIFIED**.


## 0.5 Dashboard Analytics empty states follow approved Overview · 29 October 2026

- Correct the inconsistent Analytics no-data UI by reusing the shared `DashboardEmptyState` component and its existing Overview styles for missing records, unchartable trends, and empty report sections.
- Replace one-off bordered boxes, plain empty paragraphs, and the tall centered date-trend empty block. Use domain icons and short contextual labels for Financial Movement, Receivables, Project Status, Inquiry Pipeline, Inquiry Volume, Inquiry Status, and Requested Services.
- Loading/source-unavailable conditions remain distinct and now use `DashboardUnavailable compact`, matching Overview's compact icon-and-copy row. Empty does not imply a confirmed zero; unavailable does not imply an empty dataset.
- Updated Dashboard regression tests and implementation guidance. No data source, Finance formulas, report periods, navigation, route, permissions, backend/API, authentication, or business logic changed. Exact-SHA Quality Gate and CI must be checked after this commit. Authenticated rendered visual review remains **NOT VERIFIED**.


## 0.4 Card-height alignment — Outstanding Receivables · 29 October 2026

- User requested the Outstanding Receivables card to be the same height as “Issued invoices vs recorded expenses” in Analytics row 1.
- Set the Receivables `AdminPanel` to `h-full ams-overview-panel`, matching the Financial Movement card and allowing the Overview grid row to stretch both panels evenly.
- Removed the CSS exception that forced Receivables to `height: auto`. Added regression coverage for the shared height behavior in the Dashboard hierarchy and Analytics structure tests.
- Scope remains visual only: no source records, calculations, period semantics, navigation, permissions, API/backend, authentication, or Finance business logic changed. Fresh CI/Quality Gate validation is required for this slice; authenticated rendered browser review remains **NOT VERIFIED**.



## 0.1 Inbox Messages workspace visual rebuild · 29 October 2026

- Current scope: remove the separate Overview concept and refine the Messages landing using Dashboard Overview only as a visual reference. Keep the Inbox task-first; no cloned KPI strip.
- Structural changes: category tabs and saved views share one responsive navigation band; search, source-backed filters, refresh/bulk status/export/view-mode actions share one filter/toolbar surface; the duplicate Sales Inquiry status-summary card is removed.
- Main workspace uses a compact 5:7 canonical message list and record reader at the 1100px breakpoint, with matching two-pane loading skeletons, selected-row emphasis, restrained metadata hierarchy and responsive single-column behavior. Exact values remain in the selected record; table view is preserved.
- Existing lead source, 30-second refresh, canonical query state, message actions, status/priority/owner changes, internal notes, WhatsApp/email/template actions and role permissions remain unchanged. The unassigned owner selector no longer visually substitutes an unrelated default owner. No due/SLA fields, follow-up records or fake data added.
- Regression tests, scoped styles and Inbox implementation guidance updated with this slice. Exact-SHA Quality Gate and CI need to be verified. Authenticated rendered review and responsive browser evidence remain **NOT VERIFIED**.


## 0. Latest bounded slice — 26 October 2026

- Authenticated production Dashboard was inspected at the browser's native desktop width only (~1440px equivalent), using two no-mutation loads. The earlier inspection saw the long refresh warning; a later single-load inspection confirmed the concise status plus “View refresh details” disclosure. Finance and Projects still show unavailable-source states, and all expected Overview card headings are present below the fold. The browser report is inconsistent about the precise height/layout of composite unavailable panels, so do not treat every compact-state style as confirmed in production. Native viewport resizing was not supported; 1440, 1280, 1024, 900, 768, 390 and 320px, keyboard/focus, 200% zoom, screen reader and WCAG acceptance remain unverified.
- HTTP 429 appeared after repeated reload attempts during the inspection. This is an inspection-time observation, not proof of a systemic production rate-limit defect.
- Bounded UI slice: shorten the visible refresh warning and move the unchanged full source message into a native keyboard-operable disclosure. Preserve source collection, loaded values, unavailable-vs-zero semantics, APIs, routes, permission checks and business behavior. Update the Dashboard regression test and this checkpoint in the same commit.
- The latest UI source/test slice is [3a530856](https://github.com/Kapitech-Agency/kapitech-ams/commit/3a5308564b36b43dcc625bc3eaba40d2b3e3eea0). Quality Gate [40334550914 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40334550914), and the docs-only checkpoint commit [f7e15372](https://github.com/Kapitech-Agency/kapitech-ams/commit/f7e15372a9a67e56dad8df15ba66b593df24740f) also passed Quality Gate [40335096944](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40335096944). AMS CI [40335096926](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40335096926) failed at dependency audit for the pre-existing high `body-parser@1.20.6` advisory [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828); migration, security regression and PostgreSQL integration passed.


### 0.2 Lead-row geometry correction — 26 October 2026

- Commit: [94c9f87f](https://github.com/Kapitech-Agency/kapitech-ams/commit/94c9f87f0200b0619122576f0ff6522a3d9dda8f).
- `src/components/admin/GlobalExecutiveDashboard.css` now uses the canonical 12px Overview grid gutter and 16px card header/body padding. The first Finance + Projects row intentionally keeps Finance as the dominant analysis workspace while allowing the Projects portfolio card to end at its own content height instead of stretching to match Finance's quotation follow-up queue.
- Regression coverage added to `tests/ams-dashboard-overview-hierarchy.test.ts` for the 12px grid gutter, lead-row alignment, natural-height Projects card and 16px content padding.
- Exact-SHA CI and Quality Gate were still running when this checkpoint update was prepared. Do not infer test success from a running workflow.
- A no-mutation production inspection showed the dashboard loaded without a saved sign-in in the available Browser Context Profile. As a result, invoice, expense, project, task, time-log, quotation and inbox source states appeared unavailable and the data-backed charts could not be assessed. This does **not** establish a backend defect; no authenticated response/network trace was available. Do not add placeholder figures or bypass access checks. Re-establish the user-authorized profile sign-in and inspect the actual data state before claiming visual acceptance.
- Next: finish CI/Quality Gate; continue the full Overview visual pass against authenticated data and the approved Maven-informed guide; inspect the other Overview rows and narrow layouts; update checkpoint with concrete evidence. Do not touch backend/API/auth/RBAC or other modules.

### 0.1 Dashboard primary cards and content-state presentation

- This slice changes the Dashboard main content, not the header: Finance trend and Projects portfolio states now use compact visual status rows rather than 220px/250px blank panels. Project progress, task queue, deadline, client focus, team workload, time logs, quotations, exceptions and activity source states now use a consistent icon/text treatment. Genuine empty states use a neutral icon style distinct from unavailable sources.
- No values, records, permissions, routes, APIs or business operations were fabricated or changed. Populated charts, metrics and rows remain bound to canonical sources. The visual impact is greatest when production sources are unavailable, which was the state seen during authenticated inspection.
- Added source-level regression coverage for the status inventory, compact/empty state classes, and removal of oversized blank Finance and Projects panels. The first check on [cabbb947](https://github.com/Kapitech-Agency/kapitech-ams/commit/cabbb947b62bfc07e96d28a23c6f4694d8bdbe6e) caught a punctuation-level mismatch in the time-log unavailable label; the follow-up [3a530856](https://github.com/Kapitech-Agency/kapitech-ams/commit/3a5308564b36b43dcc625bc3eaba40d2b3e3eea0) preserved the exact wording and the Quality Gate then passed. AMS CI reached and passed migrations, security regression and PostgreSQL integration, but failed at dependency audit for the existing `body-parser@1.20.6` advisory [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828).
- Next: inspect the populated Finance + Projects visual hierarchy, then review Project progress/Needs attention, Task queue/Deadlines, Team/Client delivery, and Recent activity/shortcuts in order. Stage 5 responsive/accessibility evidence and explicit user sign-off remain required; do not start Inbox yet.


| Latest visual-state slice validation | Quality Gate [40334550914] success on [3a530856](https://github.com/Kapitech-Agency/kapitech-ams/commit/3a5308564b36b43dcc625bc3eaba40d2b3e3eea0); AMS CI [40334551164] failure on the same source/test SHA due to the high dependency audit advisory. |

## 1. Prior application/test snapshot (before warning-state slice)

Snapshot reconciled on **26 October 2026** before the current warning-state slice; the SHA/CI rows below are historical evidence.

| Item | Evidence |
|---|---|
| Prior application/test SHA | Source/test head before the warning-state slice: [1b614c1f](https://github.com/Kapitech-Agency/kapitech-ams/commit/1b614c1f4b2e48232d36f6ba745cf3ae987a2b95). Earlier Dashboard visual/content, syntax and regression changes are linked in the history below. |
| Previous exact-SHA Quality Gate | [40311057121 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311057121) on prior source/test SHA [1b614c1f](https://github.com/Kapitech-Agency/kapitech-ams/commit/1b614c1f4b2e48232d36f6ba745cf3ae987a2b95); current warning-state slice requires a new exact-SHA check. |
| Structural implementation | Vendor Directory [0494f5ee](https://github.com/Kapitech-Agency/kapitech-ams/commit/0494f5ee77284d60abf1de0cc574590e15bd656e); Time Tracking [977c9e1d](https://github.com/Kapitech-Agency/kapitech-ams/commit/977c9e1dcf1a0c3008ae5d168fcf318763f4e086); Documents Library [11f1402d](https://github.com/Kapitech-Agency/kapitech-ams/commit/11f1402dc1df439fdf89c14bf0f292bb8bcfb7df); CMS Services [b682f09e](https://github.com/Kapitech-Agency/kapitech-ams/commit/b682f09eb5a41b89d12215c0488e4c1228b0888a); CMS Case Studies [4d975a0a](https://github.com/Kapitech-Agency/kapitech-ams/commit/4d975a0a1da92df5e2871fdc38a71eeb0ac2775d); CMS Insights [c0abd3a2](https://github.com/Kapitech-Agency/kapitech-ams/commit/c0abd3a211e293d9e359c40b29eec12cc851f420); CMS Testimonials [7186f3e7](https://github.com/Kapitech-Agency/kapitech-ams/commit/7186f3e7fe4e36f8b7954702a1e23998320082bc); Settings System Overview [c964f1a7](https://github.com/Kapitech-Agency/kapitech-ams/commit/c964f1a7bc7cc64a35561db0b22dded2a84ec1d7); Settings Audit Log [df1dd2ab](https://github.com/Kapitech-Agency/kapitech-ams/commit/df1dd2aba4804f08f01f4e6576cab6da4c515282); Settings Users & Access [f5d4bf9f](https://github.com/Kapitech-Agency/kapitech-ams/commit/f5d4bf9fac2a3d6038ea06c5c5c5c0964c8d617e); Settings Integrations [e80b9c11](https://github.com/Kapitech-Agency/kapitech-ams/commit/e80b9c119f528714ae69314160beafcf97798fd7); Dashboard Overview Recent Activity [2b926a98](https://github.com/Kapitech-Agency/kapitech-ams/commit/2b926a98c55660fad47c66497e07f034080e805a); Inbox actionable triage [94c55740](https://github.com/Kapitech-Agency/kapitech-ams/commit/94c55740b8f1907624e4edb2273f9600a36ad1bd); Finance Executive Summary and exception priority [69f46b3f](https://github.com/Kapitech-Agency/kapitech-ams/commit/69f46b3f648a844ce1765d0bb885c79275eabe23); Team Capacity period/reference labels [8eaea7e0](https://github.com/Kapitech-Agency/kapitech-ams/commit/8eaea7e097835fd5519dfc952bf85379d5c828d5); Roles & Departments matrix-first [d06b5d6f](https://github.com/Kapitech-Agency/kapitech-ams/commit/d06b5d6f5d5bc876ddd71ad15ac3d95a5dd0769d); Skills & Service Matrix source independence [e7ec1292](https://github.com/Kapitech-Agency/kapitech-ams/commit/e7ec1292a6dea9d825b2d95d056cb37457d70f76); Careers Applicants refresh recovery [de42f24c](https://github.com/Kapitech-Agency/kapitech-ams/commit/de42f24c9af61dd26c69272a221f9e1ad87c008d); Documents Library linked-record search [6da546a6](https://github.com/Kapitech-Agency/kapitech-ams/commit/6da546a61792c6f01ef9609fa1feff9f894bf41f); Dashboard Performance Priority [03872a67]; Dashboard Overview manual refresh/stale recovery [4ebf0d88](https://github.com/Kapitech-Agency/kapitech-ams/commit/4ebf0d880a8537e85cee1ba6a9fe73aa8f850e04)(https://github.com/Kapitech-Agency/kapitech-ams/commit/03872a6725fb9338e46a89f2d5a4c38ff3b433fe). |
| Changed source/test paths | src/components/admin/GlobalExecutiveDashboard.tsx; src/components/charts/DashboardCharts.tsx; tests/ams-dashboard-overview-hierarchy.test.ts; tests/ams-nine-module-workspace-regression.test.ts; tests/global-reporting-period.test.ts; tests/dashboard-metric-truthfulness.test.ts; docs/AMS-MAIN-CONTENT-RESTRUCTURING-SPECIFICATION.md; docs/AMS-MAVEN-INSPIRED-OPERATIONAL-WORKSPACE-IMPLEMENTATION-GUIDE.md. Existing scoped Dashboard CSS is reused; no backend/API/database/schema/role/route/Finance formula changes. |
| AMS Quality Gate | PASS on exact source/test SHA [1b614c1f](https://github.com/Kapitech-Agency/kapitech-ams/commit/1b614c1f4b2e48232d36f6ba745cf3ae987a2b95), run [40311057121](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311057121). TypeScript, regression tests and production build passed. |
| AMS CI | Run [40311056256](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311056256) on [1b614c1f](https://github.com/Kapitech-Agency/kapitech-ams/commit/1b614c1f4b2e48232d36f6ba745cf3ae987a2b95): type check, PostgreSQL migrations, security regression and PostgreSQL integration passed; dependency audit failed on the existing high body-parser@1.20.6 DoS advisory [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828). Production build, packaged migration verification and HTTP smoke test were skipped. |
| Visual/runtime evidence | Authenticated Dashboard inspected at native desktop width (~1440px equivalent) on 26 October; Finance and Projects showed unavailable-source states and the original refresh notice was verbose. Viewport resizing was unsupported. 1440/1280/1024/900/768/390/320 breakpoints, keyboard/focus, 200% zoom, screen reader and WCAG acceptance remain not verified. HTTP 429 appeared after repeated reload attempts in this inspection only; no systemic production claim. |

## 2. Active stage and scope

**Stage 4 — Main-content hierarchy across all nine modules: in progress.**

Navigation is treated as completed and must not be rebuilt. Use the main-content restructuring specification for page hierarchy, the Design System for visual geometry/tokens, the roadmap for stage order, and the gap register for implementation status. The reviewed Shadcn Admin archive and external admin templates remain comparative references only. Do not transplant generic navigation, theme, demo data or dependencies.

Scope for this frontend stage: content hierarchy, existing shared components, frontend regression coverage and documentation. Preserve current routes, source ownership, supported actions, API/data contracts, permission boundaries, authentication/security, and Finance calculations/posting behavior. Do not invent availability, leave, HR lifecycle, skills, utilization, or allocation records where canonical sources are absent.

## 2.1 Latest validation findings
The Website CMS publication-state slices remain green on exact source/test SHAs: Services `b682f09eb5a41b89d12215c0488e4c1228b0888a` (Quality Gate [39810591135](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39810591135), CI [39810590666](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39810590666)); Case Studies `4d975a0a1da92df5e2871fdc38a71eeb0ac2775d` (Quality Gate [39810998385](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39810998385), CI [39810997918](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39810997918)); Insights reset `c0abd3a211e293d9e359c40b29eec12cc851f420` (Quality Gate [39811959165](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39811959165), CI [39811959406](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39811959406)). These are source/test checks, not authenticated browser or public-cache verification.

## 3. Immediate resume sequence
1. Refresh the live branch and exact-SHA checks on every resume. Prior source/test head before warning-state slice is [1b614c1f](https://github.com/Kapitech-Agency/kapitech-ams/commit/1b614c1f4b2e48232d36f6ba745cf3ae987a2b95); Quality Gate [40311057121 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311057121), while AMS CI [40311056256](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311056256) stopped at the existing body-parser dependency audit advisory after prior type/database/security checks passed.
2. Preserve the verified Vendor Directory [0494f5ee](https://github.com/Kapitech-Agency/kapitech-ams/commit/0494f5ee77284d60abf1de0cc574590e15bd656e), Time Tracking [977c9e1d](https://github.com/Kapitech-Agency/kapitech-ams/commit/977c9e1dcf1a0c3008ae5d168fcf318763f4e086), Documents Library [11f1402d](https://github.com/Kapitech-Agency/kapitech-ams/commit/11f1402dc1df439fdf89c14bf0f292bb8bcfb7df), CMS Services [b682f09e](https://github.com/Kapitech-Agency/kapitech-ams/commit/b682f09eb5a41b89d12215c0488e4c1228b0888a), CMS Case Studies [4d975a0a](https://github.com/Kapitech-Agency/kapitech-ams/commit/4d975a0a1da92df5e2871fdc38a71eeb0ac2775d), and CMS Insights [c0abd3a2](https://github.com/Kapitech-Agency/kapitech-ams/commit/c0abd3a211e293d9e359c40b29eec12cc851f420), plus CMS Testimonials [7186f3e7](https://github.com/Kapitech-Agency/kapitech-ams/commit/7186f3e7fe4e36f8b7954702a1e23998320082bc), and Settings System Overview [c964f1a7](https://github.com/Kapitech-Agency/kapitech-ams/commit/c964f1a7bc7cc64a35561db0b22dded2a84ec1d7).
3. Keep the CMS views partially complete until Stage 5 authenticated role/visual/responsive/keyboard review and actual public-output confirmation. Saved CMS status alone does not prove live cache/deployment visibility.
4. Remain in Dashboard. The current Overview sequence is header toolbar → Finance + Projects portfolio → project progress + Needs attention → task queue + upcoming deadlines → team workload + client delivery focus → recent activity + workspace shortcuts. Do not add a duplicate reporting-period card; period controls remain in the toolbar. Header actions are permission-aware Create invoice/Invoices, New project/Projects, and Refresh. Existing task, project, deadline and quotation filters remain interactive. Review the actual page in an authenticated browser at 1440–320px, including hover/chart selection, touch, keyboard/focus and accessible reflow before Dashboard sign-off. Dashboard remains active; do not start Inbox.
5. Stage 5 visual/responsive/accessibility review and **explicit user sign-off** remain mandatory before broad Stage 6 workflow/data/API work. No authenticated browser screenshots or keyboard evidence have been captured.

## 2.2 Latest Stage 4 structural slice: Dashboard Analytics

- Source/test SHA: [d812fe60252cec1385b74d6ac88b04ef8306fe1d](https://github.com/Kapitech-Agency/kapitech-ams/commit/d812fe60252cec1385b74d6ac88b04ef8306fe1d).
- Structural change: the Analytics workspace selects Financial movement, Receivables, or Project status, then presents one primary report. Financial movement includes exact per-period values/date windows and clearly distinguishes invoice issue dates, expense record dates, current receivables, project status, and arithmetic difference from posted profit.
- Exact-SHA Quality Gate [39840053958 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39840053958) and AMS CI [39840053891 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39840053891).
- Remaining verification: authenticated browser, real-data comparison, viewport/reflow, keyboard/focus, and chart/touch review are **NOT VERIFIED**. Stage 5 and explicit user sign-off remain mandatory.

### Latest Stage 4 structural slice: Dashboard Overview attention composition and scope semantics · 25 October 2026

- **Code/test HEAD:** [bd64d338](https://github.com/Kapitech-Agency/kapitech-ams/commit/bd64d338039468a22252df1a9706d0679fec215a). Structural change [1e13e0ae](https://github.com/Kapitech-Agency/kapitech-ams/commit/1e13e0aeb6692ea093091d87b513f61895ce1c48); follow-up restored the established operating-scope sentence required by shared reporting-period regression contracts.
- **Before:** Overview described mixed current-state and period-scoped data in a single explanation and showed cross-module exceptions and inbound triage as separate full-width sections, increasing vertical stacking before the main agency work indicators.
- **After:** The Operating scope region explicitly labels current operational queues, overdue/next-30-day delivery commitments, period-scoped recorded time, and current-month/current-receivable Finance values. “Needs attention” groups the canonical Dashboard exception list and role-authorized Inbox triage; the lists remain distinct, preserve their own empty/unavailable semantics and only show Inbox when the existing route access allows it. The two panels share the desktop row at 1100px and stack below; when Inbox is unavailable, exceptions use the full row.
- **Changed paths:** `src/components/admin/GlobalExecutiveDashboard.tsx`, `tests/ams-dashboard-overview-hierarchy.test.ts`.
- **Validation:** Exact-SHA Quality Gate [40193689375 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40193689375), including type check, regression tests and production build. AMS CI [40193689372 failed at the existing dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40193689372); type check, migrations, security regression and PostgreSQL integration passed, while subsequent build/package/HTTP smoke steps were skipped.
- **Boundaries:** No backend/API, database/schema, authentication/permission policy, route contract, Finance calculation, or business workflow changed. No fixture data was introduced.
- **Still unverified:** authenticated browser rendering/data, role-by-role visibility, 1440–320px viewport sweep, keyboard/focus, touch, contrast and assistive technology. Stage 5 and explicit user sign-off remain mandatory. Recent Activity still has no verified per-record destination URL in the current summary contract.
- **Next single action:** continue Overview source/empty/error-state acceptance and Recent Activity limitations against Main-Content Restructuring Specification §4.1/§4.10, then finish Dashboard Analytics. Do not move to Inbox.

### Latest Stage 4 structural slice: Dashboard Analytics · Inquiry pipeline report · 25 October 2026

- Code/test HEAD: [8824ffa1](https://github.com/Kapitech-Agency/kapitech-ams/commit/8824ffa1618914409d565095e7cd58c385940609).
- Business purpose: give Kapitech a current view of sales inquiry status and requested Creative/IT service demand without duplicating the Inbox message register.
- Content: Analytics now selects Inquiry pipeline alongside Financial movement, Receivables and Project status. The report displays inquiry count, open inquiry count, saved Client Directory linkage count, current status distribution and popular requested-service categories. A single inquiry counts once per same category; service counts can overlap when one inquiry requests multiple categories.
- Source and role scope: uses the existing Dashboard snapshot of canonical Inbox submissions and includes only records with type inquiry. Careers applicants, vendors and newsletter submissions are excluded. Existing Inbox route access gates both the option and report content; the selection resets if access becomes unavailable.
- Truthful semantics: this is a current-state snapshot, not a historical conversion funnel. Client linkage requires a saved convertedClientId. Budget strings are not summed as currency. No win rate, booked revenue or unsupported CRM state is inferred. A failed/null source is distinct from a valid empty source.
- Changed paths: src/components/admin/GlobalExecutiveDashboard.tsx; tests/ams-dashboard-overview-hierarchy.test.ts.
- Implementation commits: report [da6b523e](https://github.com/Kapitech-Agency/kapitech-ams/commit/da6b523e99e68c4cbfdc6b8ed17d22b2c92e8433), reducer type correction [35282a57](https://github.com/Kapitech-Agency/kapitech-ams/commit/35282a57586a5964fcb5e7d5d27fb1a351ce0a0e), regression correction [8824ffa1](https://github.com/Kapitech-Agency/kapitech-ams/commit/8824ffa1618914409d565095e7cd58c385940609).
- Validation: Quality Gate [40194509887](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40194509887) passed on exact source/test SHA 8824ffa1618914409d565095e7cd58c385940609, including TypeScript, regression suite and production build. AMS CI [40194509771](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40194509771) failed at the existing dependency audit for high body-parser@1.20.6 advisory GHSA-27r3-jxmh-p828. Type check, PostgreSQL migrations, security regression and PostgreSQL integration passed; downstream build/package/HTTP smoke steps were skipped.
- Scope boundary: no new API/backend, database/schema, route, authorization policy, Finance formula, dependency or fabricated data.
- Still unverified: authenticated browser output, role-by-role visibility, prescribed viewport sweep, keyboard/focus, touch, contrast and assistive technology. Stage 5 and explicit user sign-off remain mandatory.
- Next: finish remaining Overview source/empty/error-state and Recent Activity acceptance, then complete Analytics report-by-report source/content review. Do not move to Inbox.

## Latest Stage 4 visual-first slice — Dashboard Analytics · Inquiry trend, status donut and service-demand bars · 25 October 2026

- **Source/test HEAD:** [bcb5071e](https://github.com/Kapitech-Agency/kapitech-ams/commit/bcb5071e761206b1a004f2a4af3e4f06141451e5).
- **Visual result:** the Inquiry pipeline is no longer text-only. It shows a line chart of saved inquiry creation dates, a donut chart for current status distribution, and horizontal bars comparing requested service categories. This is a source-backed visual slice designed for the user to review before deeper workflow work.
- **Period semantics:** inquiry volume follows the shared topbar Filter. When All dates is selected, it uses a labelled recent 30-day window. Monthly selection groups by weeks; quarter/year selection groups by month. Inquiry status and requested service totals are current snapshots, not period-history claims.
- **Data integrity:** records without a valid creation date remain counted in inquiry totals but are excluded from the line chart with a clear explanation. A valid source with dates can show zero-count buckets. A failed or undated source is not silently converted into a historical trend. Each service category is deduplicated per inquiry; categories overlap across inquiries.
- **Reusable UI:** `DonutChart` now accepts an optional `centerLabel`; existing callers still default to “Projects.”
- **Changed paths:** `src/components/admin/GlobalExecutiveDashboard.tsx`; `src/components/charts/DashboardCharts.tsx`; `tests/ams-dashboard-overview-hierarchy.test.ts`.
- **Implementation commits:** visual slice [28e782be](https://github.com/Kapitech-Agency/kapitech-ams/commit/28e782bea08187ee83951faf9608522c944d6486); label, empty-state and regression alignment [bcb5071e](https://github.com/Kapitech-Agency/kapitech-ams/commit/bcb5071e761206b1a004f2a4af3e4f06141451e5).
- **Validation:** Quality Gate [40195600825](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40195600825) passed on exact source/test SHA `bcb5071e761206b1a004f2a4af3e4f06141451e5`, including TypeScript, regression suite and production build. AMS CI [40195600831](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40195600831) failed at the existing high `body-parser@1.20.6` dependency audit advisory GHSA-27r3-jxmh-p828; type check, PostgreSQL migrations, security regression and PostgreSQL integration passed, while later build/package/HTTP smoke steps were skipped.
- **Not verified visually:** authenticated browser rendering, production deployment result, role-by-role visibility, 1440–320px reflow, 200% zoom/text resize, keyboard/focus, touch, contrast and assistive technology. Stage 5 remains pending.
- **Next single task:** review the Dashboard header/reporting-toolbar styling in an authenticated rendered session when an authorized profile is available. Confirm quick actions for actual roles, underline tabs, date-range icon/control, hover/focus/disabled states and wrapping at 1440–320px. Then continue Dashboard-only visual review; do not start Inbox or edit backend/permissions to force action visibility.

## Latest Stage 4 visual-first slice — Dashboard Overview · Creative/IT workstream load bars · 25 October 2026

- **Source/test HEAD:** [725099ca](https://github.com/Kapitech-Agency/kapitech-ams/commit/725099ca6b8791633359444333f7368939d399c3).
- **Before:** Creative & IT workstreams showed seven small numeric cards per service line. Active project count repeated the project badge; open task count repeated the workload that the user needed to compare visually. At narrow panel width, the cards were dense and harder to scan.
- **After:** each service line now has a horizontal open-task load bar scaled to the highest open-task count among the displayed service lines. Active project count stays in the project identity badge. Review, blocked, unassigned, overdue and overdue-delivery indicators remain in a clearer two-column metric grid.
- **Semantics:** bars compare open task counts, not capacity or completion percentages. Review/blocked/unassigned/overdue flags can overlap and are not stacked as if they sum to a whole. The graph is gated by existing task access/source; a missing source shows an explicit unavailable state.
- **Creative/IT labels:** Creative & Content, Web & IT Development and Other / Unclassified are retained. Tasks are grouped by saved service category and existing project relationship rules.
- **Changed paths:** `src/components/admin/GlobalExecutiveDashboard.tsx`; `tests/ams-dashboard-overview-hierarchy.test.ts`.
- **Validation:** Quality Gate [40196067228](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40196067228) passed on exact source/test SHA `725099ca6b8791633359444333f7368939d399c3`, including TypeScript, regression suite and production build. AMS CI [40196067205](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40196067205) failed at the existing high `body-parser@1.20.6` dependency audit advisory GHSA-27r3-jxmh-p828 after type check, PostgreSQL migrations, security regression and PostgreSQL integration passed. Downstream build/package/HTTP smoke steps were skipped.
- **Unverified visually:** authenticated production/browser rendering, real data review, viewport sweep, text zoom, keyboard/focus, touch, contrast and assistive technology. Stage 5 is still pending.
- **Next:** continue visual-first review of Overview client-delivery and delivery-commitment surfaces using current source records; keep the scope frontend-only.

## Latest Stage 4 visual-first slice — Dashboard Overview · Deadline horizon graphic · 25 October 2026

- **Source/test HEAD:** [d283674f](https://github.com/Kapitech-Agency/kapitech-ams/commit/d283674f8b027f4fec7b973ed8345b8a967e6946).
- **Before:** upcoming milestones and project deadlines were shown only as a priority-ordered list of up to eight records. The list was useful for action, but did not communicate the overall balance of overdue work versus near-term and later commitments.
- **After:** the panel now begins with a segmented horizontal bar and three counts: overdue, today through seven days, and days eight through thirty. These buckets are derived from the complete canonical `allUpcomingCommitments` array, before the list is truncated.
- **Semantics:** the graphic counts dated active-project milestones and project targets already selected by the existing date logic. The detailed list remains capped at eight priority-ranked entries. The visual chart's count/period is explicit and not based on only the visible preview. It does not invent missing dates or task capacity.
- **Changed paths:** `src/components/admin/GlobalExecutiveDashboard.tsx`; `tests/ams-dashboard-overview-hierarchy.test.ts`.
- **Evidence:** visual implementation [127c4e20](https://github.com/Kapitech-Agency/kapitech-ams/commit/127c4e2076e2b3aab1f443f8d8846c9ed058fa0e), test scope correction [d283674f](https://github.com/Kapitech-Agency/kapitech-ams/commit/d283674f8b027f4fec7b973ed8345b8a967e6946).
- **Validation:** Quality Gate [40196509952](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40196509952) passed on exact source/test SHA `d283674f8b027f4fec7b973ed8345b8a967e6946`, including TypeScript, regression suite and production build. AMS CI [40196510099](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40196510099) failed at the existing high `body-parser@1.20.6` dependency audit advisory GHSA-27r3-jxmh-p828 after type check, PostgreSQL migrations, security regression and PostgreSQL integration passed. Downstream build/package/HTTP smoke steps were skipped.
- **Not verified visually:** authenticated browser/production rendering, real-data comparison, viewport/zoom, keyboard/focus, touch, contrast and assistive technology. Stage 5 remains pending.
- **Next:** refine Client Delivery Focus with source-backed visuals, then let the user review Dashboard Overview and Analytics before expanding deeper workflows.

## Latest Stage 4 visual-first slice — Deadline-horizon scope label correction · 25 October 2026

- **Source/test HEAD:** [58ce42bb](https://github.com/Kapitech-Agency/kapitech-ams/commit/58ce42bb69d06b9d0242b403558c8ce6a015b7de).
- **Correction:** the source's overdue bucket can include commitments overdue by more than 30 days, while future commitments are capped at the next 30 days. The visible scope label now accurately reads “All overdue or upcoming commitments through the next 30 days.”
- **Why it matters:** the segmented chart categories remain Overdue, Today–7 days and Days 8–30. The total covers all overdue records plus future records through day 30; the detailed list still shows up to eight priority items.
- **Validation:** Quality Gate [40196767458](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40196767458) passed on exact source/test SHA `58ce42bb69d06b9d0242b403558c8ce6a015b7de`, including TypeScript, regression suite and production build. AMS CI [40196767409](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40196767409) failed at the existing high `body-parser@1.20.6` dependency audit advisory GHSA-27r3-jxmh-p828 after type check, PostgreSQL migrations, security regression and PostgreSQL integration passed. Downstream build/package/HTTP smoke steps were skipped.
- **Next:** continue visual-first refinement of Client Delivery Focus and then inspect authenticated rendered Overview/Analytics. Do not expand deeper workflow scope before visual acceptance.

## 4. Required update fields for the next slice

- Updated date and current live main SHA.
- Roadmap stage and one bounded view/requirement ID.
- Source/test commits and changed paths.
- Exact-SHA CI/Quality Gate links and aggregate result.
- Source-backed behavior verified, plus unverified browser/accessibility evidence.
- Gap-register status, blockers and next single action.
- Confirmation that Stage 5 approval is still required.

Do not use “done” or “verified” as a substitute for test, workflow or runtime evidence.

### Historical Stage 4 structural checkpoint · 19 October 2026

- Verified source/test commit: 5bc5d601ae95090b14ef7a43cfd3ea52e7a08aa5 (exact-SHA AMS CI and Quality Gate passed in the table above).
- Structural change: Projects → Planning & Delivery → Project Brief now places the selected project scope before worksheet tabs and consolidates the brief into one notes-first structured detail surface plus source-backed context; duplicate context and coverage panels were removed.
- Visual status: NOT VERIFIED. No authenticated browser screenshots or viewport/keyboard session were captured; Stage 5 sign-off remains required.
- Next single action: implement the next source-backed structural slice in canonical Projects order, Project Resources (VIEW-PROJECTS-RESOURCES). Keep unsupported Content & Campaigns and Project Controls unavailable.

### Historical Stage 4 structural checkpoint · 19 October 2026

- Verified source/test commit: 17e9b6a7f5a77548c5d27327c1cbd71f3b1eeac1; exact-SHA AMS CI 39262004358 and Quality Gate 39262004291 passed.
- Structural changes: Project Brief scope selector precedes worksheet navigation and the primary brief centers recorded notes plus a compact source-backed context list. Project Resources leads with the explicit allocation register, keeps project roster/task assignments separate, removes duplicate KPIs and does not infer capacity from assignment counts.
- Browser status: NOT VERIFIED. No authenticated browser screenshots or viewport/keyboard session were captured; Stage 5 sign-off remains required.
- Next single action: explicitly verify Planning & Delivery → Milestones structure against its worksheet contract, preserve it if it already fits, then assess Timeline before proceeding to the next Projects workspace.

### Historical Stage 4 structural checkpoint · 19 October 2026

- Verified source/test commit: cc9c46c82f7a5e514371683142b2c4725e28e8c2. Exact-SHA AMS CI [39263459463](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39263459463) and Quality Gate [39263459363](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39263459363) both passed.
- Structural slices: Project Brief, Project Resources, Milestones field-boundary messaging, and Timeline using actual recorded task/milestone due dates. No backend, API, schema, auth/permissions, or domain transitions changed.
- Unsupported features remain unavailable: Content & Campaigns has no verified canonical project/campaign relation; Project Controls has no verified canonical risk/change/control records.
- Browser status: NOT VERIFIED. No authenticated browser screenshots or responsive/keyboard session was captured; Stage 5 sign-off remains required.
- Next single action: complete source evidence for Content & Campaigns and Project Controls blockers, then begin Clients → Directory structural review/implementation.

### Historical Stage 4 structural checkpoint · Clients Directory and Client 360 · 19 October 2026

- Verified source/test commit: 088a3cadd4260f89a040f876daf2404e602cb1c5. Exact-SHA AMS CI [39269329377](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39269329377) and Quality Gate [39269329548](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39269329548) both passed.
- Structural work: removed duplicate Clients Directory KPI strip/calculation, made recorded retainer/renewal context visible in the account register, and added Client 360 linked-record panels for Projects, Inbox conversions, Finance invoices and Documents using explicit relationships and existing permission scopes.
- Source boundaries: no new contact master, account owner model, onboarding evidence or approval state was fabricated. Project Campaigns/Project Controls remain unavailable due missing canonical data models.
- Browser status: NOT VERIFIED. Authenticated drawer, role, keyboard, responsive and CSV download verification remain Stage 5 work; user sign-off is still required before broad Stage 6+.
- Next single action: continue to Clients → Onboarding. Verify checklist/evidence readiness requirements against current model and preserve unavailable worksheets where canonical records are absent.

### Historical Stage 4 structural checkpoint · Clients Onboarding Lead register · 19 October 2026

- Verified source/test commit: 952203b70ead573edf994d7a53e51ab46eab12fe. Exact-SHA AMS Quality Gate [39273628833](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39273628833) and AMS CI [39273628957](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39273628957) passed.
- Structural result: onboarding scope uses a named Lead register/mobile card pattern with primary contact, recorded email/phone, industry/location, Lead status and created/updated dates instead of normal Directory billing/spend-cap context. Directory scope remains unchanged. URL scope, existing actions and data semantics are preserved.
- Boundary: checklist, required-document evidence, owner/due-date requirements and kickoff readiness are absent from the canonical model. Those worksheets remain unavailable. No browser evidence has been captured; Stage 5 user sign-off is still required.
- Next single action: continue to Clients → Agreements and assess the four documented agreement areas against current sources.

### Historical Stage 4 structural checkpoint · Clients Agreements / Contracts & SOWs · 19 October 2026

- Verified source/test commit: d0109ce94a1a9d6d2cd854771c9be4c9c8545e0c. Exact-SHA AMS Quality Gate [39275162228](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39275162228) and AMS CI [39275162214](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/39275162214) both passed.
- Structural result: Contracts & SOWs retains its search/filter/lifecycle register; new View details actions on mobile/desktop open a read-only Drawer for the current saved agreement, canonical terms/deliverables, value/date/client/project context and saved document link.
- Boundary: Contract History is not simulated. A versioned canonical history/event source remains unverified. Existing permission, draft, transition and deletion paths remain unchanged.
- Browser status: NOT VERIFIED. Actual drawer reflow/keyboard/role behavior requires Stage 5 browser review and user sign-off.
- Next single action: assess and structurally continue Clients → Agreements → Retainers & Service Commitments. Keep Renewal Schedule's source boundaries and Contract History unavailable where their models do not support more.

### Historical Stage 4 structural checkpoint · Clients Retainers & Service Commitments · 19 October 2026

- Current main SHA: 72f6702777aefa5264f9de15dbcb72f8c674b9c1.
- Structural change: retainer field presence is preserved; missing terms are no longer shown as zero/default tier/cycle. Usage and remaining hours need recorded used hours and a positive commitment. A distinct Usage unavailable state is filterable. The duplicate lower burn/near-cap/average-overage grid is removed; the compact KPI strip explains incomplete coverage.
- Protected behavior: Client Directory remains the canonical source; existing api.clients.update path remains unchanged. No Time Logs reconciliation, Finance formulas, billing rules, period model, service-scope or carryover records were added.
- Verification blocker: no check-runs, commit statuses or workflow run surfaced for this exact SHA. Prior SHA 4f12689991735c8707059f17eba3d644996b4f22 passed AMS CI/Quality Gate before the Retainers change. Do not mark the current slice CI-verified yet.
- Browser status: NOT VERIFIED. Stage 5 role/reflow/keyboard and actual downloaded-report checks remain.
- Next single action: establish typecheck, regression, build and CI evidence for 72f6702777aefa5264f9de15dbcb72f8c674b9c1 before Renewal Schedule.



### Latest Stage 4 structural slice: Projects Planning & Delivery milestone register · 24 October 2026

- Exact source/test SHA: [8b2458988516f75c72a1d323a9fdc21a1fdb7bc9](https://github.com/Kapitech-Agency/kapitech-ams/commit/8b2458988516f75c72a1d323a9fdc21a1fdb7bc9).
- Requirement: make the canonical Milestones register legible without implying unsupported owner, dependency or workflow data.
- Before: each row visually presented its existing milestone title, due date and state, but field headings were implicit and the due-date label disappeared on compact layouts.
- After: a semantic table exposes column headers for Milestone, Due date and Status on desktop; compact rows explicitly label Due date. Status and date values still derive only from canonical project milestones.
- Changed files: `src/pages/admin/AdminProjects.tsx`, `tests/projects-module-regression.test.ts`.
- Exact-SHA Quality Gate [40072909356 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40072909356). Typecheck, focused/regression tests and production build passed.
- Exact-SHA AMS CI [40072909292 failed at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40072909292); it reports the same existing high `body-parser@1.20.6` advisory. No dependency files were changed; the CI workflow skipped downstream build/packaging/HTTP smoke after the audit gate.
- Authenticated browser, visual viewport, touch/keyboard and accessibility-runtime verification remain **NOT VERIFIED**. The automated checks do not establish WCAG 2.2 AA conformance. Stage 5 and explicit user sign-off remain required.
- Next action: continue Stage 4 in canonical order with Clients → Directory / Client 360.

### Latest Stage 4 structural slice: Client 360 linked-record relationship scope · 24 October 2026

- Exact source/test SHA: [0b506fecaac56c5cf5acbb5dcfcb670663dbeae3](https://github.com/Kapitech-Agency/kapitech-ams/commit/0b506fecaac56c5cf5acbb5dcfcb670663dbeae3).
- Before: the linked-record section said “Only explicit client ID relationships are shown” immediately after a separate Contracts & SOWs section that deliberately preserves exact company-name fallback for legacy contract records without a client ID. Both behaviors were correct in source, but the adjacent copy could imply the policy was inconsistent.
- After: the note explicitly scopes ID-only matching to Projects, Inbox, Finance and Documents. The Contracts & SOWs panel copy continues to disclose client-ID or exact-company-name matching. Data matching and access filters are unchanged.
- Changed files: `src/pages/admin/AdminClients.tsx`, `tests/ams-nine-module-workspace-regression.test.ts`.
- Exact-SHA Quality Gate [40073190083 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40073190083). Typecheck, regression tests and production build passed.
- Exact-SHA AMS CI [40073190078 failed at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40073190078) on the existing high `body-parser@1.20.6` advisory; downstream build/packaging/HTTP smoke were skipped. No dependency files changed.
- Browser, actual role visibility, responsive, keyboard/touch and assistive-technology behavior remain **NOT VERIFIED**. Stage 5 and explicit user sign-off remain mandatory.
- Next Stage 4 slice: Finance → Transactions & Cash → Revenue.


### Latest Stage 4 Finance register structural pass · 24 October 2026

- Latest code/test SHA: [24589cdc8abad578d74d6d53c143458c5512d417](https://github.com/Kapitech-Agency/kapitech-ams/commit/24589cdc8abad578d74d6d53c143458c5512d417).
- Revenue and Accounts Receivable share the canonical invoice component. The table now uses a contained horizontal-scroll region and a minimum width that protects Invoice, Client & project, Issued, Due, Total, Balance, Status and Actions from being clipped. The register remains ahead of supporting summary and aging views.
- Expenses adds a Supplier column resolved only through the canonical vendor ID, plus the existing `paymentStatus` value. It distinguishes Unlinked, Vendor data unavailable, Linked vendor unavailable and Not recorded; no supplier or payment state is inferred. The Schedule column, project relation, currency amount, date and existing void action remain present. Search also checks a linked vendor's actual company/name. No generic record-lifecycle status field is available in the current view model, so the UI does not invent one.
- Quotations now uses contained horizontal scrolling to preserve its Quotation, Client, Value, Created, Valid until, Status, Owner and Actions columns on narrow screens; its existing supported review/edit/convert/delete actions and conversion guard are unchanged.
- Changed source/test paths: `src/pages/admin/AdminInvoicing.tsx`, `tests/finance-ui-consistency.test.ts`. Quality Gate for this exact SHA [40074278685 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40074278685): typecheck, regression suite and production build. AMS CI [40074278688 failed at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40074278688) because of the existing high `body-parser@1.20.6` advisory; downstream build/package/smoke checks were skipped.
- Authenticated browser, selected roles, screenshot evidence, viewport matrix, keyboard/touch, screen-reader and runtime accessibility verification remain **NOT VERIFIED**. Do not claim WCAG 2.2 AA from CI alone. Stage 5 and explicit user sign-off remain required.
- Next Stage 4 slice: Finance → Receivables & Payables → Accounts Receivable.

### Latest Stage 4 slices: Careers label semantics and Settings readiness gate state · 24 October 2026

**Latest combined source/test SHA:** [bffa1c8a6d8832608791120444ddc61b0df5a3b8](https://github.com/Kapitech-Agency/kapitech-ams/commit/bffa1c8a6d8832608791120444ddc61b0df5a3b8).

- **Website CMS → Careers:** [source change d122371f](https://github.com/Kapitech-Agency/kapitech-ams/commit/d122371fe82b06ae0039bad3b0584a022aa1c878) changes the job-list metric label from a generic “Applicants” claim to “Position text matches” and adds a note that it compares submitted position text with job title/title ID. The current applicant projection has no stable job ID; matching predicate and displayed count remain unchanged. Exact-SHA Quality Gate [40075032131 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40075032131); the current combined gate is also green.
- **Settings → System Overview:** [source change e5210f58](https://github.com/Kapitech-Agency/kapitech-ams/commit/e5210f58182cc8a4c312a4a5ed2287e59d2908e2) avoids coercing missing readiness booleans to false. True gates read Ready, confirmed false gates read Review, unresolved gates read Checking or Not reported; absent overall readiness uses a neutral tone and a truthful label. Test assertion scope was corrected in [bffa1c8a](https://github.com/Kapitech-Agency/kapitech-ams/commit/bffa1c8a6d8832608791120444ddc61b0df5a3b8).
- Exact-SHA Quality Gate [40075459535 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40075459535): typecheck, all regression tests and production build. AMS CI [40075459710 failed at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40075459710) on existing high `body-parser@1.20.6`; typecheck, migrations, security regression and PostgreSQL integration tests had passed. No dependency files were changed.
- **Not verified:** authenticated role-based browser review, actual visual screenshots, viewport/reflow/keyboard/focus/touch and assistive-technology behavior. Stage 5 and explicit user sign-off remain mandatory.
- **Next action:** continue Stage 4 with Settings → Users & Access, then Audit Log and Integrations in the specification's sequence.

### Latest Stage 4 slice: Settings Users & Access MFA reporting state · 24 October 2026

- Exact code/test SHA: [70cd7c8a0295cff4ff38e0bbab9d1a633d358c4d](https://github.com/Kapitech-Agency/kapitech-ams/commit/70cd7c8a0295cff4ff38e0bbab9d1a633d358c4d).
- Source evidence: `AdminUser.mfaEnabled` is optional, and `GET /api/auth/users` passes `u.mfaEnabled` through without coercing absent values. Before: the account directory showed every falsey value as “Not configured”, masking absent telemetry as an explicitly disabled state.
- After: a shared helper in `AdminSettings.tsx` maps true → Enabled/success, false → Not configured/warning, and undefined → Not reported/neutral. Compact cards and desktop table use the same helper. No authentication or MFA operation changed.
- Changed files: `src/pages/admin/AdminSettings.tsx`, `tests/admin-settings-module-regression.test.ts`, and the existing responsive regression `tests/admin-pages-jsx-regression.test.ts` updated to check the shared helper.
- Exact-SHA Quality Gate [40075953554 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40075953554): typecheck, full regression suite and production build. AMS CI [40075953547 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40075953547) for existing `body-parser@1.20.6` via Express. Typecheck, migration, security and PostgreSQL integration passed; no dependency files changed.
- Browser role visibility, visual screenshots, responsive viewport, keyboard/focus and screen-reader checks remain **NOT VERIFIED**. Stage 5 is still mandatory.
- Next: Settings → Audit Log, preserving its read-only semantics and explicit reporting-period scope.

### Latest Stage 4 slice: cross-module document links and breadcrumb consumer audit · 24 October 2026

- Exact source/test SHA: [970093fd0cd34069cf1f0249ab894a82fb92b374](https://github.com/Kapitech-Agency/kapitech-ams/commit/970093fd0cd34069cf1f0249ab894a82fb92b374).
- Before: Document Library sent Client links to `/admin/clients?client=ID`. `App.tsx` redirects that alias to `/admin/clients/all-clients` without query parameters, so the selected Client record was lost. It also made a link clickable even if its canonical target had not been found in the loaded reference list.
- After: Client links use `/admin/clients/all-clients?client=ID`, which is the route that reads the ID and opens the existing Client drawer. Project links retain `/admin/projects?project=ID`, because `AdminProjects` explicitly resolves the selection by either project ID or slug. Both link types require a matching record in the loaded canonical Client/Project list; missing/unavailable targets remain non-clickable labels.
- Changed files: `src/pages/admin/AdminDocuments.tsx`, `tests/ams-nine-module-workspace-regression.test.ts`. Regression covers the route aliases, selected-record consumers and missing-target guard. No API, database, authorization, document access, file storage or business workflow change.
- Exact-SHA Quality Gate [40076581187 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40076581187): typecheck, regression tests and production build. AMS CI [40076581063 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40076581063); typecheck, migrations, security regression and PostgreSQL integration passed before the known high `body-parser@1.20.6` advisory failed the audit.
- Breadcrumb audit: the route tree is static and workspace-oriented; Project and Client details remain contextual drawer/modal views. No eligible full-page record-detail consumer was found, so no shared breadcrumb component was added. Runtime/browser review remains **NOT VERIFIED**.
- Next Stage 4 slice: continue the cross-module pass with Client 360 → Project, Documents and Finance context. Stage 5 remains mandatory.

### Latest Stage 4 slice: preserve Client 360 context in Document Library · 24 October 2026

- Exact source/test SHA: [460409347c6b3ef7eba9b1f96ff19b715403285e](https://github.com/Kapitech-Agency/kapitech-ams/commit/460409347c6b3ef7eba9b1f96ff19b715403285e).
- Before: the “Documents” link in Client 360 opened only the broad “Project & Client Files” category. It did not restrict the register to the selected client's document relationships.
- After: the link carries `relatedEntity=Client` and `relatedId=selectedClient.id`. Document Library accepts only canonical Client/Project entity values and non-empty IDs, filters rows by exact entity+ID match, shows a context message, and forces the visible relationship selector to “Linked record” while that precise context is active. Invalid context query parameters are removed. Reset clears both context parameters and category scope while retaining unrelated URL parameters.
- Shared pure helpers are in `src/lib/documentLibrarySearch.ts`. Tests cover valid/invalid context parsing, exact entity/ID matching, no-context pass-through, the Client 360 URL, visible context, and reset behavior.
- Changed files: `src/pages/admin/AdminDocuments.tsx`, `src/pages/admin/AdminClients.tsx`, `src/lib/documentLibrarySearch.ts`, `tests/ams-document-library-linked-record-search.test.ts`, `tests/ams-nine-module-workspace-regression.test.ts`.
- Exact-SHA Quality Gate [40077964259 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40077964259): typecheck, full regression tests and production build. AMS CI [40077964330 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40077964330); typecheck, migrations, security and PostgreSQL integration passed. No API, permission or dependency changed.
- Browser role access, actual document visibility for real records, responsive reflow, back/forward, keyboard/focus and screen-reader behavior remain **NOT VERIFIED**. Stage 5 remains mandatory.
- Next Stage 4 cross-module slice: Client 360 → Finance invoice context. Reuse existing Finance routing and source-owned filters only; do not invent an invoice detail route or add a backend/API contract.

### Latest Stage 4 slice: preserve Client 360 context in Accounts Receivable · 24 October 2026

- Exact source/test SHA: [b94599505397f514f0ea6518c67c5b6ff135f6e3](https://github.com/Kapitech-Agency/kapitech-ams/commit/b94599505397f514f0ea6518c67c5b6ff135f6e3).
- Source verification: `server/postgres-invoice-repository.ts` maps `row.client_id` to `clientId`, and the invoice write path stores `client_id`. The frontend `AgencyInvoice` type had omitted this already-existing field; only that type declaration was aligned.
- Before: Client 360’s Finance shortcut opened the entire Accounts Receivable view, losing the selected client context.
- After: the shortcut passes `clientId=selectedClient.id`. The existing AR invoice list filters rows by exact `invoice.clientId`, displays a context label based on the existing loaded client reference, resets pagination when scope changes, and offers a clear-filter action. This applies to the canonical invoice register only; summary and aging sections keep their existing scope so they are not mislabeled as client-specific.
- Changed files: `src/pages/admin/AdminClients.tsx`, `src/pages/admin/AdminInvoicing.tsx`, `src/lib/financeStore.ts`, `tests/finance-ui-consistency.test.ts`. No API, backend, database/schema, route, authorization, payment, or accounting formula changed.
- Exact-SHA Quality Gate [40078483239 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40078483239): typecheck, regression tests and production build. AMS CI [40078483229 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40078483229); typecheck, migrations, security regression and PostgreSQL integration passed. Existing high `body-parser@1.20.6` remains separate maintenance scope.
- Authenticated browser, real record visibility, direct URL/back-forward, responsive layout, keyboard/focus and screen-reader behavior remain **NOT VERIFIED**. Stage 5 is mandatory.
- Next Stage 4 cross-module slice: Project → Client context. Audit the current Project drawer’s client link for canonical ID and permission-safe target behavior before changing it.

### Latest Stage 4 slice: Project drawer → canonical Client Directory · 24 October 2026

- Latest verified source/test SHA: [66cd7ca38fba9d2e4e3b053612df271815e67f64](https://github.com/Kapitech-Agency/kapitech-ams/commit/66cd7ca38fba9d2e4e3b053612df271815e67f64). Source change [b8ee1c7d](https://github.com/Kapitech-Agency/kapitech-ams/commit/b8ee1c7dcef694b2e7edada58891de6208a9e3fe).
- Project detail resolves `selectedProjectDetail.clientId` through the existing `api.clients.getAll()` reference list, using the same `canReadClients` guard as the project editor. It links to `/admin/clients/all-clients?client=ID` only on an exact canonical record match. If loading fails or no ID match exists, the view shows status text rather than a speculative link. No company-name matching is used.
- Existing route/permission policy remains unchanged. No role grants, API, database/schema, project data or workflow logic changed.
- Changed files: `src/pages/admin/AdminProjects.tsx`, `tests/ams-nine-module-workspace-regression.test.ts`, `tests/frontend-functional-regression.test.ts` (existing loader assertion updated for the callback and loaded-state contract).
- Exact-SHA Quality Gate [40078994964 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40078994964). AMS CI [40078994978 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40078994978); typecheck, migrations, security regression and PostgreSQL integration passed. Existing high `body-parser@1.20.6` remains separate maintenance scope.
- Browser role checks, direct URL/history, responsive rendering, keyboard/focus and assistive technology remain **NOT VERIFIED**. Stage 5 remains mandatory.
- Next: audit Project → Documents link eligibility against the stricter current Documents route policy before adding a shortcut.

### Latest Stage 4 slice: permission-gated Project → Document Library shortcut · 24 October 2026

- Exact source/test SHA: [2adbae9e4d0f234555a65eb26dbcaa186f6d8270](https://github.com/Kapitech-Agency/kapitech-ams/commit/2adbae9e4d0f234555a65eb26dbcaa186f6d8270).
- Route-policy audit confirmed that `/admin/documents` is Admin-only in the current `canAccessAmsRoute` policy. A project drawer shortcut was added only when that exact shared policy allows the current session role to access Documents. No route permission or navigation policy changed.
- When rendered, the shortcut opens the existing Document Library with `documents=project-client&relatedEntity=Project&relatedId=selectedProjectDetail.id`. Document Library already normalizes this context and filters by exact canonical entity+ID pair. No API, DB, permission, storage or workflow changes.
- Changed files: `src/pages/admin/AdminProjects.tsx`, `tests/ams-nine-module-workspace-regression.test.ts`.
- Exact-SHA Quality Gate [40079373731 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40079373731), including typecheck, regression tests and production build. AMS CI [40079373714 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40079373714); typecheck, migration, security regression and PostgreSQL integration passed. Existing high `body-parser@1.20.6` remains out of scope.
- Browser role checks, actual documents visibility, direct URL/history, responsive layout, keyboard/focus and assistive technology remain **NOT VERIFIED**. Stage 5 remains mandatory.
- Next Stage 4 cross-module audit: Project → Finance. Check the existing Project Finance query/state first; do not add a route or widen access without evidence.

### Latest Stage 4 slice: Dashboard Performance shared reporting-period scope · 25 October 2026

- **Code/test snapshot:** source change [c8e0bea4](https://github.com/Kapitech-Agency/kapitech-ams/commit/c8e0bea4aafc39e78005c87049769261164d3da0); test correction [e662d6a1](https://github.com/Kapitech-Agency/kapitech-ams/commit/e662d6a1a2d3915ef8f066bc6443c4db8b9b7c91). Current source/test SHA for this slice: `e662d6a1a2d3915ef8f066bc6443c4db8b9b7c91`.
- **Before:** Performance showed current task status and fixed current-week logged time, while Dashboard's shared reporting-period filter was not applied to its working surfaces.
- **After:** the view states the selected period and exact date boundaries; tasks are scoped by due date (creation-date fallback), projects by schedule overlap (creation-date fallback), and time entries by logged date (creation timestamp fallback). The context's existing behavior keeps records without usable dates visible.
- **Truthful metric boundary:** task status, project flags, and logged time are current record snapshots. The UI states that current dashboard inputs do not provide status-transition history; it does not infer period-over-period completion trends.
- **Changed paths:** `src/components/admin/GlobalExecutiveDashboard.tsx`, `tests/ams-dashboard-overview-hierarchy.test.ts`, `tests/frontend-functional-regression.test.ts`, `tests/admin-pages-jsx-regression.test.ts`. The last two tests were updated after CI revealed stale assertions against the prior JSX signature.
- **Validation:** Quality Gate [40164451181 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40164451181), including typecheck, regression tests, and production build. AMS CI [40164451257 failed at the pre-existing dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40164451257) after typecheck, migrations, security regression, and PostgreSQL integration passed.
- **Browser/authenticated role, viewport, keyboard/focus, and screen-reader verification:** **NOT VERIFIED**. Stage 5 remains mandatory.
- **Next single action:** stay in Dashboard. Review and complete Overview's content hierarchy and source/period semantics, then Analytics. Do not begin Inbox until all three Dashboard views have completed their Stage 4 source/test review.


### Latest Stage 4 slice: Dashboard Overview · Cross-module attention queue and active project register · 25 October 2026

- **Source/test snapshot:** priority queue implementation [40b07b55](https://github.com/Kapitech-Agency/kapitech-ams/commit/40b07b552244cbb4ab36e3ac04cdf96cc0dc8edc), active-project filter [da6d1077](https://github.com/Kapitech-Agency/kapitech-ams/commit/da6d1077387bc81f2b1424d5a464cb3bb4908ef9), and test helper correction [fa043825](https://github.com/Kapitech-Agency/kapitech-ams/commit/fa0438254916b656d78ecff6b07c462df352056f).
- **Before:** Overview built the primary exception section from two local delivery counts, so finance, sales/inquiry and operational items provided by the existing Dashboard summary were not represented in that work surface. The project table filtered by period and type only despite its “Active projects” title.
- **After:** the view reads the existing attentionItems array from api.dashboard.getOverview(). Loading, unavailable, genuine empty and populated states are distinct. Internal paths are validated before they become drill-down links. Completed/archived status or health rows are removed before the project period/type filters; empty states distinguish an unavailable source, an empty project source, no active projects, and no active project matching the current filters.
- **Scope:** frontend source and regression tests only. No API/backend, permission policy, authentication, database/schema or financial calculations changed.
- **Changed paths:** src/components/admin/GlobalExecutiveDashboard.tsx, tests/ams-dashboard-overview-hierarchy.test.ts, tests/ams-dashboard-overview-refresh-recovery.test.ts, tests/dashboard-metric-truthfulness.test.ts.
- **Validation:** Quality Gate [40165080061 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40165080061), including typecheck, regression tests and production build. AMS CI [40165080058 failed at the existing dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40165080058) after typecheck, PostgreSQL migrations, security regression and PostgreSQL integration passed.
- **Still open:** visible reporting-period semantics in Overview, authenticated browser/role review, responsive viewport coverage, keyboard/focus and assistive-technology review. Recent activity remains capped at five and its source currently lacks per-record destination URLs.
- **Next single action:** reconcile Overview's displayed period scope with its chart-specific range controls and explicitly separate current-state KPIs from period-scoped lists. Then finish Analytics; do not advance to Inbox.


### Latest Stage 4 slice: Dashboard Overview and Analytics · Shared global reporting-period contract · 25 October 2026

- Source/test SHA: [5ab84f82](https://github.com/Kapitech-Agency/kapitech-ams/commit/5ab84f82d0566c66cba770823964fa5b2be73b36). Period implementation [12ad8c83](https://github.com/Kapitech-Agency/kapitech-ams/commit/12ad8c83ebacd7f36d24d7ed151de605d1f4317e); accessible-name fix [3d90a4a3](https://github.com/Kapitech-Agency/kapitech-ams/commit/3d90a4a3cb9546d195a709c4359d63bf3799baa7).
- Before: Overview and Analytics had local 30 days / Q2 / YTD / 12 months chart controls while the AMS topbar already had the shared Month / Quarter / Year / All dates Filter.
- After: one global Filter governs financial trend periods in Overview and Analytics. Month uses weekly buckets; Quarter and Year use monthly buckets with inclusive dates. All dates explicitly uses a recent 30-day chart window. Exact trend dates remain available in the Analytics table.
- Analytics uses the Dashboard-selected currency. Issued invoice value, current receivables, monthly recorded payments and expenses, and the arithmetic difference remain distinct. The difference is not presented as posted profit. No Finance formulas or API/business rules changed.
- Validation: Quality Gate [40166216286 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40166216286), including typecheck, regression tests and production build. AMS CI [40166216296 failed at the pre-existing dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40166216296), after typecheck, migrations, security regression and PostgreSQL integration passed.
- Still open: full Overview acceptance review and Analytics view-by-view review; authenticated browser/role, prescribed viewports, keyboard/focus, contrast and assistive-technology verification remain NOT VERIFIED. Stage 5 sign-off is pending.
- Next single action: audit each Overview region against Main-Content Restructuring Specification §4.1 and §4.10, then complete Analytics. Stay in Dashboard.

### Dashboard resume checkpoint · Workstream/client identity edge cases · 25 October 2026

- Current source/test SHA: [367acf31](https://github.com/Kapitech-Agency/kapitech-ams/commit/367acf319a5124224c07b74c52258d5ef4304dc4). Exact-SHA Quality Gate [40183390506 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40183390506).
- Workstream summary [700160ea](https://github.com/Kapitech-Agency/kapitech-ams/commit/700160eaee06784568aa91dd9a843cc53048e0d5) reports active projects, open/review/blocked/unassigned/overdue tasks and overdue project commitments per saved service line. Empty project IDs are excluded from workstream ID sets, so unlinked tasks match only through saved serviceLine and are not duplicated across workstreams.
- Client delivery focus [eb7c92f9](https://github.com/Kapitech-Agency/kapitech-ams/commit/eb7c92f9acd3a8e1899c0a9702cd0cde5036f485) groups by saved client display name, links permitted project details and reports overdue/upcoming commitments without claiming client health/SLA/contract status. Missing project IDs use the existing project href as fallback aggregation identity.
- Scope remains frontend-only. No new API, backend, schema, Finance formulas, routes or permission policies were introduced.
- AMS CI [40183390498](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40183390498) failed at the existing high body-parser@1.20.6 dependency audit. Typecheck, PostgreSQL migrations, security regression and PostgreSQL integration passed; dependent build/package/HTTP smoke steps were skipped.
- Authenticated live data, role/direct-route behavior, canonical viewport sweep, keyboard/focus, contrast, touch and assistive-technology review remain NOT VERIFIED. Recent Activity still lacks per-record destination URLs.
- Next single action: continue Overview acceptance against §4.1/§4.10, focusing on client/project link resolution, source/empty states, current-state versus period scope and Recent Activity limitations. Then finish Analytics. Do not move to Inbox.

### Dashboard resume checkpoint · Client and project identity resolution · 25 October 2026

- Current source/test SHA: [8469c88f](https://github.com/Kapitech-Agency/kapitech-ams/commit/8469c88fc3b58ba27912ffe86c8193bb0129c6e5). Quality Gate [40187377703 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40187377703).
- Client Delivery Focus now groups on saved `clientId` where present. For roles allowed to access Client Directory, the existing `api.clients.getAll()` source supplies canonical company/name fields. Client links use the existing `/admin/clients/all-clients?client=...` selection only when a matching record and route access exist. Roles without access do not trigger the Client Directory request.
- Legacy records without an ID use normalized saved company names and display that fallback. Tasks linked to a project inherit the project's client group before conflicting task-level display labels are considered.
- Project/commitment drill-downs use an existing stored slug or the persisted project ID route supported by Projects. If neither exists, the project label remains visible without an invented direct URL.
- Changed paths: `src/components/admin/GlobalExecutiveDashboard.tsx`; `tests/ams-dashboard-overview-hierarchy.test.ts`. No new API endpoint, schema, permission rule, Finance formula or posting behavior changed.
- AMS CI [40187377730 failed at the existing dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40187377730) after typecheck, migrations, security regression and PostgreSQL integration passed.
- Authenticated browser behavior, role-specific client visibility, route selection, responsive viewports, keyboard/focus and assistive-technology review remain NOT VERIFIED. Stage 5 sign-off is pending.
- Next single action: finish Overview source/empty states and current-state versus period scope region-by-region against §4.1/§4.10, then finish Analytics. Do not move to Inbox.


## Latest Stage 4 slice — Dashboard Client Delivery Focus prioritization · 25 October 2026

- **Source/test HEAD:** [6af0b89c](https://github.com/Kapitech-Agency/kapitech-ams/commit/6af0b89c7e2b39237262189a28db088f249afb78).
- **Content hierarchy reviewed against the target:** Overview remains Operating scope → Needs attention (cross-module exceptions + authorized Inbox triage) → agency operating indicators → delivery queue/workstreams → deadline horizon and assigned-work/logged-time context → Client Delivery Focus → Finance control → workspace shortcuts → recent audit activity. The source-order regression continues to guard this hierarchy.
- **Within Client Delivery Focus:** canonical client groups are ordered by overdue commitments, overdue tasks, blocked tasks, unassigned tasks, tasks in review, nearest upcoming commitment, open-task load, project count, then saved client name. This makes delivery risk more visible before portfolio size and alphabetic tie-breaking.
- **Truthfulness/security:** all rows still derive from canonical project/task/client sources. Missing task metrics stay unavailable rather than zero. The aggregation is not a Client 360, health, contract or SLA score. No backend/API/schema, route, permission, business workflow or Finance logic changed.
- **Validation:** Quality Gate [40197510745 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40197510745) with TypeScript, regression tests and production build. AMS CI [40197510751](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40197510751) passed type check, PostgreSQL migrations, security regression and PostgreSQL integration, then failed on the existing high `body-parser@1.20.6` dependency audit; later build/package/HTTP smoke steps were skipped.
- **Still NOT VERIFIED:** authenticated user-role rendering, production/browser screenshots, prescribed responsive viewport sweep, keyboard/focus, contrast, touch and assistive technology. Stage 5 review and user sign-off remain mandatory.
- **Next:** use authenticated browser review to inspect the rendered Overview/Analytics at the required widths. Continue Stage 4 hierarchy changes only where source-backed task priority and the approved per-workspace specification justify them; do not advance to deeper workflows before visual acceptance.


## Latest Stage 4 slice — Client Delivery Focus risk-first metric layout · 25 October 2026

- **Source/test HEAD:** [703dc5f1](https://github.com/Kapitech-Agency/kapitech-ams/commit/703dc5f1b245ccb7000a40161c351baff804be6c).
- **Visible row metric order:** Overdue tasks → Blocked tasks → Unassigned tasks → Tasks in review → Open tasks. The grid uses two columns by default, three columns from 600px, and five columns from 1100px so the risk order remains readable without forcing a wide row on small screens.
- **Client row ranking:** overdue commitments → overdue tasks → blocked tasks → unassigned work → review workload → nearest next commitment → open workload → project count → client name.
- **Whole-page content order:** operating scope → Needs attention → agency operating indicators → delivery queue and Creative/IT workstreams → delivery deadlines and assigned-work/logged-time context → Client Delivery Focus → Finance control → workspace shortcuts → recent audit activity. This follows the approved per-workspace target specification.
- **Data/security boundary:** canonical client/project/task sources, routes and access checks remain unchanged. Missing values remain unavailable, not zero. No health score, contract state or SLA result is inferred.
- **Validation:** Quality Gate [40197784861 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40197784861) with TypeScript, regression tests and production build. AMS CI [40197785384](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40197785384) passed type check, PostgreSQL migrations, security regression and PostgreSQL integration, then failed on the existing high `body-parser@1.20.6` audit advisory; later build/package/HTTP smoke steps were skipped.
- **Still NOT VERIFIED:** authenticated role rendering, production/browser screenshots, responsive viewport sweep, keyboard/focus, contrast, touch, and assistive-technology checks. Stage 5 and user sign-off remain required.
- **Next:** obtain an authenticated AMS session and inspect Overview/Analytics at the documented widths before moving into deeper workflow implementation.


## Latest Stage 4 visual-first slice — complete Dashboard visual hierarchy pass · 25 October 2026

- **Current source/test HEAD:** [e33d811e](https://github.com/Kapitech-Agency/kapitech-ams/commit/e33d811e77fb759e8268ec7c4df6a60ed5774159).
- **Design direction from the Maven reference:** prioritize legible information hierarchy, focused decision surfaces, purposeful charts, exact values and consistent components. The application keeps Kapitech’s dark-first surfaces, restrained crimson brand accent and existing tokens; no reference brand assets were copied.
- **Overview:** operating scope → Needs attention → operating indicators → delivery desk and Creative/IT workstreams → deadlines/resources/time → Client Delivery Focus → Finance control → shortcuts → recent activity. Queue, workload and deadline visuals remain sourced from the canonical existing services. Client rows and task indicators lead with delivery risk.
- **Performance:** reporting scope → decision KPI strip (task completion, overdue tasks, blocked tasks, active projects) → task status and project exception analysis → recorded-time comparison. Logged-time bars compare within the visible top-eight contributor list; they do not imply capacity, utilization or billable time. Duplicate completion percentage was removed from the detailed task distribution.
- **Analytics:** source/period scope and report selector → one selected report surface. Financial movement retains a trend and exact-value table; Receivables remains a current issued-invoice balance snapshot; Inquiry pipeline retains saved-date volume, current status and requested-service views; Project status now has active/total/status-group summary and proportional current-state bars.
- **Data and authorization:** existing records, currencies, date semantics, routes, permission checks and unavailable states remain authoritative. No sample values, financial formula or historical conversion/trend metric was invented.
- **Changed paths:** `src/components/admin/GlobalExecutiveDashboard.tsx`; `tests/ams-dashboard-overview-hierarchy.test.ts`; `tests/ams-nine-module-workspace-regression.test.ts`.
- **Validation:** Quality Gate [40200940679 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40200940679) with TypeScript, regression tests and production build. AMS CI [40200940728](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40200940728) passed type check, PostgreSQL migrations, security regression and PostgreSQL integration, then failed at the existing dependency audit advisory; later build/package/HTTP smoke steps were skipped.
- **Not verified:** authenticated browser screenshots, role-specific rendering, 1440/1280/1024/900/768/390/320 widths, keyboard/focus/touch, contrast and assistive technology. These require an authenticated visual review; CI is not treated as visual sign-off.
- **Next action:** remain in Dashboard. Finish authenticated browser and responsive review of all three views, then fix only Dashboard-specific visual gaps and record explicit acceptance. Do not start Inbox or any other module before this gate.


## Latest corrective slice — Dashboard Overview priority and order · 25 October 2026

- **Issue from user review:** the earlier Overview made the order of attention unclear because the operating KPI strip sat between Needs attention and the task queue/deadline work.
- **New order:** compact reporting scope → Needs attention → Active delivery → Deadlines & team load → Operating snapshot → Client Delivery Focus → Finance control → shortcuts → recent audit activity.
- **Priority logic:** cross-module exceptions sort by danger/critical, warning, then informational severity, preserving server order within each severity. The Urgent summary receives stronger visual weight when its count is nonzero. Inbox triage stays in its own authorized panel and is not merged into the exception dataset.
- **Source/test changes:** [c4b41cdf](https://github.com/Kapitech-Agency/kapitech-ams/commit/c4b41cdf6d99ede2b69ec1723feeaec6e7e13f99), [16b83be1](https://github.com/Kapitech-Agency/kapitech-ams/commit/16b83be1f05fd2d17828947c0e87146f870fcbcc), [84144ca0](https://github.com/Kapitech-Agency/kapitech-ams/commit/84144ca03b820a841d67c57e2079a4409e5daf83), [7e1c24bc](https://github.com/Kapitech-Agency/kapitech-ams/commit/7e1c24bc3d0cef3bad07cf87649a183bec4c020f). The authoritative main-content spec and Maven-inspired implementation guide are aligned; the gap register/progress map record this correction.
- **CI finding:** Quality Gate [40212344633](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40212344633) caught three stale test assertions from the previous hierarchy and old filter expression. They were corrected in the follow-up test commits. Latest exact-SHA CI and Quality Gate are not yet confirmed green. Do not claim completion until both the current checks and the later authenticated visual acceptance gate are satisfied.
- **Next single action:** refresh the latest GitHub Actions runs for current branch, fix any remaining test/build failures without restoring the old order, then proceed to authenticated Dashboard visual review. No other module is authorized to begin yet.


## Latest user-directed correction — Dashboard Overview card composition · 26 October 2026

- **User requirement:** follow the supplied production dashboard pattern rather than inventing a generic action-first stack. Finance and Projects are the primary cards. The remainder is grouped as: Project progress + Needs attention; Task queue + Upcoming deadlines; Team workload + Client delivery focus; Recent activity + Workspace shortcuts. The “Priority 01” label is absent.
- **Implementation:** [62abbbcc](https://github.com/Kapitech-Agency/kapitech-ams/commit/62abbbcc8b3f161343b38b4d8d2edf1df5267e2c) establishes the card composition; [41a48be](https://github.com/Kapitech-Agency/kapitech-ams/commit/41a48be29dd78bc47fef489cb42b79bb49dc2fe7) corrects source-state presentation. Finance values and trend remain separated by accounting meaning; Projects risk donut and Creative/IT bars derive from saved source records; progress appears only when valid saved progress exists.
- **Regression/quality evidence:** [1ac957e](https://github.com/Kapitech-Agency/kapitech-ams/commit/1ac957e6fc0e03700a290fdfb0220c8d78a92cd7) aligns structural/source tests; [64725ba](https://github.com/Kapitech-Agency/kapitech-ams/commit/64725ba5647323c6a7366c45783a14e9f9e5306f) fixes the final copy-case mismatch. Exact-HEAD Quality Gate [40216837643 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40216837643), including typecheck, regression tests and production build.
- **CI blocker:** AMS CI [40216837672](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40216837672) passed database/security checks and integration, then failed the existing high body-parser@1.20.6 audit advisory [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828). This is not caused by Dashboard code.
- **Not verified:** authenticated browser screenshots, production data/role rendering, viewport/reflow, keyboard/focus, 200% zoom and accessibility. No current browser profile has a recorded AMS sign-in. Remain in Dashboard and do not start Inbox until these checks and explicit user sign-off are complete.


## Dashboard Overview functional controls — 26 October 2026

- The header now shows direct Overview, Performance and Analytics navigation. Refresh and permission-safe project actions remain in the page header.
- The reporting toolbar provides Month/Quarter/Year grouping, period selection, previous/next and Clear, using the existing shared reporting-period context. Recent 30 days remains the default. Scope copy distinguishes period-based financial/time summaries from current-state project, task, receivable and deadline measures.
- Projects in progress has All/Creative/IT service-line filters with source-derived counts; the adjacent list changes with the selected filter.
- Upcoming deadlines has All/Overdue/Today–7 days/Days 8–30 filters. Counts are based on all qualifying commitments; the visible preview is filtered and then capped.
- Existing Task queue filters remain functional. Accessible names, selected states, hover/focus response and contextual empty states are present.
- Exact-SHA Quality Gate [40222829265 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40222829265). AMS CI [40222829303](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40222829303) passed type/migration/security/PostgreSQL integration checks, then failed on the pre-existing body-parser@1.20.6 high-severity audit finding [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828).
- Authenticated browser rendering, actual role-specific visibility, hover/focus/keyboard/touch, reflow from 1440px to 320px, contrast, 200% zoom and assistive-technology review remain NOT VERIFIED. Do not start Inbox before Dashboard sign-off.


## Dashboard header quick-action contract — 26 October 2026

- Source/test SHA: [4062d917](https://github.com/Kapitech-Agency/kapitech-ams/commit/4062d9178f4494e316bb5cab00d7c1538edfbb90).
- Global Dashboard header: **Create invoice** when invoice-creation permission and receivables route are both available; otherwise **Invoices** when the register is readable. **New project** when creation is permitted; otherwise **Projects** when readable. **Refresh** remains secondary and reflects loading/disabled state. The previously added global New task action was removed because the official Dashboard header contract does not call for it; task creation remains in its owning workspace.
- Quality Gate [40280398446 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40280398446), including typecheck, regression tests and production build. AMS CI [40280398538](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40280398538) failed only at the existing dependency audit; type check, security regression and PostgreSQL integration passed.
- Still not verified: authenticated rendered/browser acceptance, role-specific visual output, responsive layout across 1440–320px and accessibility. Keep Dashboard active until sign-off.


## Latest correction — Finance and Projects Overview card composition · 26 October 2026

- Current source/test head: [17045f98](https://github.com/Kapitech-Agency/kapitech-ams/commit/17045f98f8bef77f0ff4c4100c65d6a1d42aa378).
- Finance values and the line chart stay inside the primary Finance card. The smaller Cash received and Expenses recorded visuals sit beneath that chart in the same card; the standalone full-width Money movement row is removed.
- Selected-period values reuse canonical invoice-payment and eligible-expense rules. Outstanding receivables, project portfolio state and delivery deadlines remain current-state measures.
- Quality Gate [40286753576 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40286753576).
- AMS CI [40286753536 failed at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40286753536) for the pre-existing body-parser@1.20.6 advisory GHSA-27r3-jxmh-p828. Type check, migrations, security regression and PostgreSQL integration passed; downstream build/package/HTTP smoke steps were skipped.
- Authenticated visual acceptance remains NOT VERIFIED. Dashboard stays the only active module until user sign-off; do not start Inbox.


## Latest Stage 4 slice — Dashboard header actions and reporting controls · 26 October 2026

- Code/test head at this checkpoint: [5cf48154](https://github.com/Kapitech-Agency/kapitech-ams/commit/5cf481540993908bb201d3b64cfd92cfa7f899aa).
- Visual styling: [0d1f00fe](https://github.com/Kapitech-Agency/kapitech-ams/commit/0d1f00fe2f8a8ff9e042af7c661ba89c6b5a0d6f). Header title hierarchy is clearer; Create invoice remains the leading commercial action when permitted, New project is secondary, Refresh stays compact. Buttons/selectors use 8–10px corners rather than full-pill geometry; Overview/Performance/Analytics uses a restrained underline tab pattern aligned with the Maven reference; Date range has a calendar icon.
- Functionality contract preserved: route/permission checks still govern Create invoice versus Invoices and New project versus Projects. Month/Quarter/Year and date range selector, previous/next period, clear period, project/deadline/task filters remain stateful.
- Validation: Quality Gate [40294219603 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40294219603), including TypeScript, regression suite and production build. AMS CI [40294219619 failed at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40294219619) for the pre-existing body-parser@1.20.6 high DoS advisory GHSA-27r3-jxmh-p828; type check, PostgreSQL migrations, security regression and integration passed. Downstream build/package/HTTP smoke was skipped.
- Not verified visually: no authenticated browser profile is available for ams.kapitech.id, so role-specific actions, responsive wrapping, keyboard/focus, contrast and assistive technology are not signed off. Do not equate CI success with visual acceptance. Keep Dashboard active until the user approves the visual direction; do not start Inbox.


### Latest Stage 4 slice — Dashboard Overview visual-first content refinement · 26 October 2026

- Source/test head: [7f5d6f92](https://github.com/Kapitech-Agency/kapitech-ams/commit/7f5d6f92c5496bfa2b61cdd2fd14977d17b6f520).
- Finance: outstanding receivables and invoice-versus-expense line chart form the primary surface; Cash received and Expenses recorded are two compact mini-chart cards within the same Finance card, driven by canonical payments/eligible expenses.
- Projects: balanced Active/Overdue/Open tasks metric tiles precede the risk/deadline ring and Creative/IT workload bars.
- Density: report scope uses a compact period row; repeated “X of Y projects” copy and redundant task description were removed; existing project/deadline/task filters retain their real counts and selection behavior.
- Header actions, reporting-period state, permissions, routes and Finance formulas are unchanged. No API/backend/schema or demo-data changes.
- Quality Gate [40297817157 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40297817157). AMS CI [40297818288 failed only at the pre-existing dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40297818288) for the body-parser@1.20.6 advisory GHSA-27r3-jxmh-p828; type, migrations, security and PostgreSQL integration passed.
- Authenticated browser rendering, actual role output, responsive/keyboard/accessibility acceptance remain NOT VERIFIED. Do not start Inbox before Dashboard sign-off.


## Latest Dashboard Overview main-content gap — commercial quotation follow-up · 26 October 2026

- New daily-use surface: **Quotation follow-up** inside the main Finance card, linking the commercial pipeline to the invoice workflow used by Kapitech.
- Data/route contract: canonical `api.proposals.getAll()`, route-gated by `canOpenDashboardRoute('/admin/finance?tab=quotations')`; visible route `/admin/finance?tab=quotations`.
- Actionable current stages are Draft, Internal review, Approved without linked invoice, and Sent to client. The status filter changes the displayed shortlist. Expired/near-validity records appear first when their saved dates are valid.
- Source-only semantics: no quotation values become invoice/receivable numbers, no fake record or amount is created, and quote-stage status is treated as current state rather than selected-period history.
- Regression coverage: assert source gating, data contract, current-stage predicates, functional filter state, route, and honest missing/empty/filtered-empty states.
- Core UI/source commit: [bea022f9](https://github.com/Kapitech-Agency/kapitech-ams/commit/bea022f9f1eac9f03e767d88d60a789a8bcb14f1); final test-scope correction at [82fa4ff4](https://github.com/Kapitech-Agency/kapitech-ams/commit/82fa4ff4301c8bf51bb168973c191f4516498bd1). Exact-SHA Quality Gate [40303410048 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40303410048): typecheck, regression tests and production build succeeded. AMS CI [40303410305 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40303410305) for the pre-existing high-severity `body-parser@1.20.6` DoS advisory [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828); type check, PostgreSQL migrations, security regression and PostgreSQL integration passed, while later build/package/HTTP smoke steps were skipped. Browser-authenticated rendering and Stage 5 responsive/accessibility checks remain **NOT VERIFIED**. Dashboard remains the only active module; do not begin Inbox before explicit user sign-off.


## Latest Stage 4 slice — Dashboard Overview visual-first copy reduction and chart hover refinement · 26 October 2026

- Current source/test SHA: [1b614c1f](https://github.com/Kapitech-Agency/kapitech-ams/commit/1b614c1f4b2e48232d36f6ba745cf3ae987a2b95).
- The date period is shown only in the existing header toolbar. The Overview body begins directly with Finance and Projects; redundant reporting-scope card, long Overview subtitle, repeated chart/helper paragraphs and duplicate quotation/task count copy were removed. Distinct loading, unavailable, empty and filtered-empty states remain.
- Header actions remain permission-aware: Create invoice or Invoices, New project or Projects, and Refresh. The shared period selector, previous/next, clear-period action, view tabs, project filter, deadline filter, task queue filter and quotation-stage filter remain functional.
- Finance line chart now positions its detail tooltip near the selected data point, uses consistent line/marker colours and retains keyboard point selection. The chart still represents issued invoice values and eligible expenses; it does not imply profit or cash flow.
- Quality Gate [40311057121 passed](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311057121), including TypeScript, regression tests and production build.
- AMS CI [40311056256 failed only at dependency audit](https://github.com/Kapitech-Agency/kapitech-ams/actions/runs/40311056256) on the pre-existing high body-parser@1.20.6 advisory GHSA-27r3-jxmh-p828; type check, migrations, security regression and PostgreSQL integration passed; later build/package/HTTP smoke steps were skipped.
- Authenticated browser rendering, actual production roles/data, viewport reflow, chart-hover rendering, keyboard/touch and accessibility remain NOT VERIFIED. Dashboard stays the only active module until explicit user sign-off.


## 2026-10-26 — Dashboard urgency and shortcut hierarchy

- Reordered Overview content by operational urgency: (1) project delivery and exceptions, (2) task queue and upcoming deadlines, (3) Finance and project portfolio analysis, (4) team workload and client delivery focus, (5) recent audit activity.
- Moved the existing authorized Tasks, Clients, and Documents shortcuts to the Dashboard header. Finance and Projects remain represented by their primary header actions, avoiding duplicate shortcut entries. Links remain filtered through the existing route-access check.
- Removed the lower Workspace Shortcuts card; recent activity now occupies the final row without a duplicate/secondary shortcuts panel.
- Scope remained frontend presentation and regression assertions only. No backend, API, database, authentication, role, permission, route, or business-logic changes.
- Visual sign-off is still pending; this source change is not evidence of authenticated production rendering or responsive acceptance.

- Follow-up layout correction: the final Recent Activity panel now uses the full available row width after the shortcut panel was removed.


## 0.3 Dashboard reference/content and empty-state correction — 26 October 2026

- User supplied the Fynix AI Finance Management dashboard on Behance as a content-design reference. Adapted patterns are a clear headline value, compact related metrics, meaningful trends, proportional distribution, and concise record lists—not personal-wallet concepts, sample figures, palette or unsupported AI features.
- Aligned the structural specification and Maven-inspired implementation guide with the active Overview order: header actions and visible shortcuts → Project delivery + Needs attention → Task queue + Upcoming deadlines → Finance + Project Portfolio → Team workload + Client delivery focus → full-width Recent Activity.
- Contextual empty states use card-specific labels, a clear title, concise explanation and authorized next action when useful; confirmed clear states have restrained success treatment. Empty, filtered-empty and unavailable-source states remain distinct.
- Validation baseline prior to this correction: Quality Gate on [e55fb6d3](https://github.com/Kapitech-Agency/kapitech-ams/commit/e55fb6d3a4a907c7ed7ee5c5c8756bac8151a44c) passed TypeScript but failed regression assertions that still expected the earlier row order and old empty-state copy. This commit updates those assertions together with the source-of-truth card contract. Verify CI and Quality Gate on the exact new SHA before claiming a pass.
- No backend/API/database/authentication/permission/Finance formula changes.


## 0.4 Dashboard focus-card visual refinement — 26 October 2026

- Focused only on Needs attention, Finance, Projects portfolio and Recent activity. Needs attention now has consistent severity rails, a clearer row hierarchy and a separate Inbox triage sub-workspace with aligned count tiles. Finance separates its headline receivable metric from the trend, stages its movement visuals as supporting cards and keeps quotation follow-up as a distinct source-backed list. Projects has a labelled portfolio-signal distribution, clearer metric tiles and aligned Creative/IT workload bars. Recent Activity uses explicit event, actor/time and severity columns instead of leaving the centre of the full-width panel empty.
- All changes are presentation-only. Existing canonical records, filters, source states, routes, authorization checks, financial semantics and empty/unavailable behavior remain unchanged. New regression assertions cover the four card structures and scoped CSS.
- Quality Gate must pass on the exact commit before this slice is considered validated; production visual inspection at desktop/tablet/mobile widths remains a separate acceptance step.


## 0.5 Dashboard control and card layout pass — 26 October 2026

- Projects portfolio now stretches to the Finance panel height in the shared row, while its metrics, portfolio signal distribution and Creative/IT workload retain deliberate internal spacing.
- Dashboard Overview no longer uses a global reporting-period/date-range selector. Finance trend/money movement and Team recorded-time each own independent Month/Quarter/Year controls. Needs Attention has a functional severity filter; Upcoming deadlines and task queue keep their existing current-state filters.
- Project All/Creative/IT filter controls are compact and aligned with Project registry. Dashboard tabs wrap instead of using horizontal scrolling. Quick-action controls share an exact height and wrap cleanly at constrained widths.
- Team workload receives a stable owner-row layout and its own recorded-time period filter.
- Recent Activity is a semantic table with search, severity/time-window filters, row-count control, and local pagination, based only on loaded canonical audit records. Permission checks and audit fields remain unchanged.
- All changes stay in frontend presentation/derived filtering. No backend, API, database, authentication, permission policy or Finance formula changes.


## 0.6 Local date scope and test alignment — 26 October 2026

- Overview hides the shared reporting-period controls. Finance period selection independently scopes invoice/expense trend and money movement. Recorded Time independently scopes team time logs. Upcoming Deadlines retains its operational horizon filter and Needs Attention has severity filtering.
- Regression tests now assert the semantic Recent Activity table and its real filter controls, rather than the previous card/list markup and empty-state wording. Global reporting-period tests preserve shared controls for Performance/Analytics while allowing Recorded Time to use its own card-local scope.
- Updated the Main-Content Restructuring Specification and Maven-inspired implementation guide so the source documentation no longer requires a global date selector on Overview.
- TypeScript passed on the previous code SHA; this test/documentation correction must be validated by the next Quality Gate run before marking this slice complete.


## 0.7 Consistent Dashboard card header separators — 26 October 2026

- Normalized the header treatment across all Dashboard Overview cards, including Project Delivery, Needs Attention, Task Queue, Upcoming Deadlines, Finance, Projects, Team Workload, Client Delivery Focus and Recent Activity.
- Every card now uses one shared heading size, consistent header padding, a subtle header surface and a visible one-pixel divider before the content. Mobile uses a smaller horizontal inset and stacked action layout; list/table cards retain their own row dividers beneath the shared header boundary.
- Added a regression test to prevent card-specific headers from silently losing the shared separator. No business data, calculations, routes, permissions, or backend/API files changed.


## 0.5 Dashboard control and visual consistency pass — 26 October 2026

- Removed the duplicated page-level Dashboard period selectors; Finance trend and Recorded Time retain card-local period controls. Upcoming Deadlines, Needs Attention and Recent Activity keep their dedicated filters.
- Replaced card-level native dropdowns with AMS CustomSelect controls for consistent chevron spacing, menus and selected states.
- Unified header action heights, rectangular button surfaces, red active selections, no hover outline/card glow, and wrapping tabs/header actions. The Dashboard mount uses a single constrained page-scroll container.
- Projects stretches to match Finance; the Finance line-chart region is taller to align with the receivables panel. Team Workload uses the same outer card/body rhythm as sibling cards.
- Recent Activity adds actor and sort filters to search/severity/time filters, with numbered pagination, first/previous/next/last and 5/10/20 rows per page. Filters operate on already-loaded audit records only.
- No API, database, authentication, role/permission, finance calculation or business-logic changes.


## 0.5 Dashboard controls and card-level date refinement — 27 October 2026

- Removed the shared reporting-period bar from Dashboard Overview only. It remains available for other workspaces and Dashboard Performance/Analytics; Overview uses Finance grouping/period, Recorded Time grouping/period, deadline/task filters and Recent Activity time-window/custom-range controls independently.
- Standardized header quick actions, view tabs and Project service-line filters to consistent heights and responsive alignment. View tabs wrap instead of becoming a horizontal scrolling strip.
- Kept Projects stretched to match the outer height of Finance. Team Workload owner signals and card-local period controls receive consistent alignment.
- Recent Activity retains search, severity/actor/time-window filters, sorting, page-size and pagination; the new custom From/To range filters the audit records by the visible UTC date.
- Updated regression assertions to reflect the removal of the Overview-wide date picker while retaining app-wide ReportingPeriodProvider coverage elsewhere. No API, database, access-policy or financial-calculation changes.


## Dashboard control follow-up — 27 October 2026

- Split primary Create invoice / New project actions from Tasks, Clients, Documents shortcuts and Refresh. Buttons share a fixed 36px header height and the action group may wrap instead of overflowing.
- Moved Projects in progress service-line filters and Project registry to one toolbar beneath the card title. This keeps all card heading strips at a 58px baseline and the All/Creative/IT control group aligned with Project registry at 36px outer height.
- Replaced Task Queue and Quotation Follow-up horizontal-scroll filter strips with wrapping button groups. The Dashboard Overview branch is regression-tested to contain no `overflow-x-auto`.
- Applied one shared 32px card-action style to Finance, quotation, task, time-log, Inbox, audit, Projects and delivery links. Custom dropdowns now differentiate the open/focus tint from selected crimson option state; active filters, tabs and pagination retain a consistent crimson selected state.
- Projects continues to stretch to Finance row height through its flex body. Recent Activity remains a source-backed table with search, actor/severity/time-window/custom-date filters, sort, row-count selection and pagination.
- No backend/API/database/financial calculation/permissions changes. Quality Gate result must be confirmed for the new SHA; AMS CI still has an independent high-severity dependency audit finding for body-parser.


## 0.5 Dashboard flow and calendar-control refinement — 27 October 2026

- Dashboard shell/body scroll duplication is prevented by using the shell as the viewport boundary and the app main region as the sole vertical scroll container. Overview tabs and card filter groups wrap rather than form horizontal scroll strips.
- A final Dashboard-only CSS contract standardizes card header heights, card-action dimensions, spacing and filter geometry to override legacy cascade conflicts.
- Finance and Recorded Time use custom calendar-triggered period selectors with Month/Quarter/Year grouping inside the calendar. Period choices are constrained to values provided by the existing reporting-period helper. Recent Activity uses a matching date panel with 7/30/90-day, custom-date and all-loaded-date presets.
- Project Portfolio has an explicit flex body to stretch with Finance in the shared analysis row. Project and task active filters use a restrained dark-crimson selected state.
- Presentation-only: canonical data, routes, calculations, backend and permission checks remain unchanged. Validate Quality Gate and CI against the exact commit; dependency audit is tracked separately from frontend verification.


## 0.5 Dashboard header, period-dropdown and active-state consistency — 27 October 2026

- Project registry is a permission-aware Dashboard header action. All/Creative/IT project filters now live in the Projects in progress card heading and use compact segmented-control geometry.
- Finance and Recorded time use the shared DropdownPortal for reporting periods. Recent Activity uses the same overlay behavior for time presets and custom dates; it closes on outside click/Escape and does not remain open simply because Custom range is selected.
- Active state matches the root AMS design system: Overview/Performance/Analytics uses the light underline tab, segmented filters use the neutral `--line` surface, calendar selections and custom dropdown selections use a restrained accent tint, and pagination remains a distinct page indicator.
- Header controls are standardized at 36px. Source records, authorization, routes, financial formulas and backend/API/database logic remain unchanged.
- Regression tests cover card-header placement, project registry ownership, dropdown portal wiring and active-state styling. Check CI/Quality Gate for the exact commit before marking this work validated.


## 0.5 Dashboard-wide button consistency — 27 October 2026

- Added a final scoped button/control contract to GlobalExecutiveDashboard.css. Header actions and shortcuts use the same 36px geometry, card actions and pagination use 32px, Project service-line segments remain 28px inside a 36px group, and date/select triggers use the same 36px baseline. Larger deadline choice tiles retain their content-driven size but share the same border, radius and selected-state system.
- Standardized border radius, typography, horizontal padding, hover behavior, disabled opacity, and visible keyboard focus. Navigation tabs retain their semantic underline; primary invoice creation retains the brand action treatment; selected filters use the same neutral surface. Calendar popup controls receive matching rules in their portal, outside the Dashboard DOM.
- The work is limited to Dashboard presentation and regression coverage; no route, permissions, data, filter logic or backend behavior changed.


- Button consistency follow-up includes the Analytics report choice tiles and the Needs Attention "Show all levels" action, so those controls use the same selected-state and card-action styles. Calendar overlays define their own copy of the control tokens because they render outside the Dashboard DOM.


## Dashboard control consistency and CSS cascade cleanup — 27 October 2026

- Removed Tailwind hover-lift classes from Dashboard header actions and removed CSS translateY hover effects from controls, card surfaces and chart bars. Hover feedback now comes from background, border and text color rather than vertical movement.
- Consolidated repeated exact-selector CSS rules per media/support context by keeping the effective declaration for each property and moving the unique declarations into one canonical rule. Empty duplicate rules and empty at-rule wrappers were removed. Calendar chevron rotation on open remains a state indicator; it is not a hover-lift effect.
- Recent Activity remains a source-backed table with search, actor/severity/time-window filters, custom From/To dates, sort order, page size and pagination. Project filters, per-card date ranges, header button geometry and tab wrapping remain in place.
- Validation requirement: Quality Gate must pass on the exact cleanup commit. Full AMS CI also runs a dependency audit; previous runs have failed on an existing high-severity advisory for body-parser@1.20.6, unrelated to this front-end change.
- No backend, API, database, auth, permission, workflow or financial-calculation changes.


## 0.5 Finance card responsive polish — 27 October 2026

- Scoped the layout to the Finance panel container so the headline receivables metric and financial trend only sit side-by-side when the actual card is wide enough; narrower card widths use a single-column layout without fixed-height blank space.
- Refined the Finance headline metric, period-filter/chart region, cash/expense movement tiles and quotation follow-up list. Period controls remain local to Finance. The trend subtitle states the distinct invoice and expense date bases; movement values receive consistent type treatment; quotation follow-up includes a concise purpose line.
- Existing records, filter behavior, routes, permissions, currencies, period calculations, invoice/expense semantics and empty/unavailable states are unchanged. Regression coverage now checks container-aware breakpoints and Finance section hierarchy.
- Verify Quality Gate on the exact commit; rendered review of Finance at desktop, tablet and mobile widths remains required before visual sign-off.


## 0.5 Finance composition and Cash & Expense Movement correction — 27 October 2026

- Replaced the final stack of conflicting Finance CSS overrides with one responsive style contract scoped to the Finance card. The receivable headline and financial trend now read as one top-level analysis group without competing nested surfaces; the chart keeps its own card-local reporting period.
- Reworked Cash & Expense Movement into two comparable tiles. Each tile places its primary value and contextual label before a full-width, baseline-aligned mini bar chart; cash receipts and eligible expense buckets retain their separate colors and canonical source calculations. The period chip reflects the Finance period selected above.
- Quotation follow-up remains a distinct, filterable canonical register preview below the movement section. Existing role checks, date range semantics, source-unavailable states, invoice/expense formulas, currencies and routes are unchanged.
- Regression assertions now cover the Cash & Expense Movement context, date scope, bar chart layout and responsive container variants. Confirm the new Quality Gate result for this exact commit; the unrelated CI dependency audit has historically flagged `body-parser@1.20.6`.


## 0.5 Dashboard refinement: no decorative dividers — 27 October 2026

- Moved Project Registry from the global quick-action cluster to the Projects in Progress card header beside All/Creative/IT. The service-line filters remain compact; the registry action shares their 36px toolbar height.
- Replaced the active tab underline and internal card/list dividers with soft selected surfaces, spacing, row hover states and restrained typography. Major cards keep a subtle outer boundary; internal groups rely on visual rhythm instead of horizontal rules.
- Finance and Team Workload retain their own per-card date controls. Recent Activity retains search, actor/severity/time filters, custom date range, sort order, page size and pagination; table rows use soft surfaces instead of grid lines.
- UI, regression tests and execution checkpoint updated together. Verify Quality Gate on the resulting commit. No API, database, authentication, permission, financial calculation or source-record changes.


## 0.5 Dashboard per-card filters and Finance chart refinement — 27 October 2026

- Moved the Finance reporting-period selector to the Finance card header, the recorded-time period selector to Team Workload's header, and the Recent Activity date-window picker to the Recent Activity header. Controls have fixed widths so selected labels no longer resize the card toolbar.
- Finance now keeps its trend plot visible when source data is available but the selected period has no eligible values: both chart series use zero points and a centered empty-state overlay explains the absence of records. Unavailable invoice/expense sources remain a separate unavailable state.
- Removed Finance content separators and made the inner layout rely on spacing and subdued surfaces. Project Portfolio is explicitly stretched to the same desktop row height as Finance; compact project service-line controls align to the registry action.
- Refined the Dashboard header/shortcuts, removed horizontal tab overflow, unified quick-action heights, and tightened Team Workload plus Recent Activity responsive controls. Recent Activity retains its canonical search, actor/severity filters, date window, sort order and pagination.
- Source data, permissions, routes, business calculations and backend/API/database code are unchanged. Validate Quality Gate on this exact SHA and continue to treat production visual inspection as a separate acceptance step.


## 0.5 Dashboard controls and Finance visual cleanup — 27 October 2026

- Finance's Invoices vs expenses trend and Cash & expense movement use clearer inner spacing and consistent sub-surfaces while sharing the Finance-card-local reporting period.
- Recent Activity search is compact and beside its filters. Actor filter width follows the longest loaded option and remains stable while another actor is selected; controls reflow on narrow screens.
- Recorded-time period control and Open Time Logs sit beside the Recorded time heading. Open Finance, View audit log and Project registry use the standardized action height.
- Corrected the calendar year matcher so year navigation can identify four-digit year options. Presentation-only; no backend, API, database, permission or calculation changes.


## 0.5 Recent Activity layout correction — 27 October 2026

- Fixed the Recent Activity responsive filter grid where the search field could collapse into one cell instead of spanning the row on mobile, and conflicting fixed-width actor/period controls could crowd the toolbar at intermediate widths.
- Replaced the oversized page-number/First/Last pagination cluster with a compact Rows + Previous / Page X of Y / Next control group. Search, actor, severity, sort order, date-window filter, custom date range, results count and page-size selection remain functional.
- Reasserted a single final CSS contract for this card's header, filters, table columns, mobile actor treatment and pagination. Other Dashboard cards, business logic, data sources, permissions and backend remain untouched.
- Quality Gate / AMS CI must be checked on this correction commit before marking it validated.


## 0.6 Dashboard pixel-precision spacing pass — 27 October 2026

- Established a final, scoped spacing contract for Dashboard card rows and card headers: preserved the original 12px between workspace cards, 12px header rhythm, and 8px between sibling controls. Changes apply to controls within a card/header, not the space between cards. At narrow widths, Finance period and Open Finance remain left-aligned with the same 8px gap instead of being pushed to opposite ends of the header.
- Finance calendar and Open Finance now share a 36px baseline and have zero incidental margins. Header action groups, Team time controls and Recent Activity actions reuse the same alignment rhythm. Narrow-screen header padding is 14px while desktop header padding is 14px 18px.
- Added a source regression test for the final CSS contract. This is a presentation-only refinement; canonical data, period behavior, links, permissions, backend and calculations are unchanged. Verify the Quality Gate on this exact commit before acceptance.


## 0.7 Dashboard control alignment and Recent Activity export — 27 October 2026

- Preserved the established 12px gaps between Dashboard cards. Standardized only internal control alignment: page-header quick actions and shortcuts share 36px height; project All/Creative/IT filters and Project registry share 28px height; Dashboard tabs wrap and no longer act as a horizontal scroll strip.
- Finance and Recorded Time retain independent card-level reporting periods; Recent Activity keeps search, severity, actor, date window/custom range, sort, reset, and pagination controls. Added CSV export for the currently filtered/sorted loaded audit events with Activity, Actor, UTC timestamp and Severity fields only; no sensitive audit metadata or new API source is exported.
- Team Workload gets a consistent internal rhythm for task-owner signals, recorded-time rows, and its period controls. The existing Projects-to-Finance equal-height contract is preserved.
- Presentation-only changes; canonical data access, permission gates, routes, backend, and financial calculations are unchanged. Validate Quality Gate and CI on this exact SHA.


- Follow-up alignment detail: removed the extra outer padding/border around the All/Creative/IT segmented group so its visible height no longer exceeds the 28px Project registry action. Card-to-card gap remains 12px.


## 0.5 Dashboard segmented filter consistency — 27 October 2026

- Project in progress (All/Creative/IT) and Task Queue filters now share one grouped background, compact option height, consistent active/hover/focus states and matching count badges. The group surface is visible as one connected control rather than separate floating pills. Project registry uses the aligned group height.
- Reinforced the desktop Finance/Projects row stretch contract so the Projects card body can fill to Finance height without changing card gaps; existing per-card date filters, wrapping tabs, header action sizing and Recent Activity table/filter behavior remain intact.
- Scope remains UI and test assertions only; no data source, API, finance calculation, auth or permission logic changes.


## 0.5 Shared Dashboard filter control — 27 October 2026

- Added `src/components/admin/DashboardControls.tsx` as the shared implementation for segmented filter groups and filter options. Project service line, Task Queue, deadline, quotation stage, Recent Activity time presets and card reporting-period groupings now share the same component.
- Filter groups use a visible rounded background; options share consistent spacing and sizing. Hover and active states are neutral grey, not brand red; task filters have a more comfortable group size than compact project filters.
- The global reporting period remains out of the Dashboard header. Card-local period controls remain attached to their respective cards.
- Frontend-only, without changing API/data sources, permissions, business logic, or financial calculations.


## 0.6 Shared Dashboard action controls — 27 October 2026

- The shared control module now renders Dashboard actions and filters through one reusable primitive. Header invoice/project/shortcut/refresh actions, card CTAs and Recent Activity date/reset/export/pagination actions use consistent rounded controls, boxed icons, and standard/compact heights.
- Filter active and hover states remain neutral grey. Create Invoice retains primary emphasis. Finance and Projects stretch to equal height on wide layouts.
- Existing hrefs, handlers, role permission gates, data semantics and financial calculations are preserved. Frontend-only.


## 0.5 Task Queue filter placement — 27 October 2026

- Moved the existing Task Queue filters from the body into the card header beside the Open Tasks action. Filter values, counts, permissions and queue filtering behavior remain unchanged; filter density is compact and wraps rather than introducing horizontal scrolling.
- Added a regression test confirming the filters belong to the card header and are not duplicated in the queue body.
- Presentation-only change; no backend, API, database, auth, permission or task workflow changes.


### 0.6 Shared control and calendar consistency — 27 October 2026

- Baseline: [282511c2](https://github.com/Kapitech-Agency/kapitech-ams/commit/282511c263fb24615aec27934d17d92a5d461cbe). Quality Gate regressions were traced to source-shape assertions that no longer matched shared DashboardControl/DashboardFilterGroup usage and card-local activity filtering.
- Added a dedicated shared component stylesheet for one neutral hover surface, 8px rounded-rectangle action geometry, consistent heights and card-local calendar buttons. The period calendar's trigger, Done, year navigation and month/quarter/year choices use DashboardControl.
- Finance and Project Portfolio stretch to equal height at desktop. Team Workload has a clear separator and row rhythm between task assignments and recorded time.
- No backend/API/authentication/permissions/finance formula changes. Exact-SHA Quality Gate and authenticated visual checks remain required before acceptance.


### 0.7 Shared control style authority and verification fixes — 27 October 2026

- Styled action controls in Needs Attention, task empty states, deadline empty states, client empty states, and Quotation Follow-up now use DashboardControl instead of bespoke raw links/buttons.
- Shared control stylesheet adds a final specificity guard so header actions, card actions, filter/calendar controls, and calendar-portal buttons use one neutral hover surface and 8px rounded-rectangle geometry.
- Regression tests are being aligned with the shared component contract (ARIA props and filter-group rendering), rather than removed or weakened to mask source-shape changes.
- No backend/API/database/authentication/permission/finance-calculation changes.


### 0.9 Deadline range regression alignment — 27 October 2026

- Updated regression expectations to the card-local deadline range and 30-day summary model. Tests verify custom dates filter already-loaded saved project/milestone deadlines, while summary counts remain limited to the standard overdue/30-day horizon.
- Header controls, tab wrapping, project filter sizing, equal-height Finance/Projects, Team Workload rhythm and Recent Activity table layout are covered alongside the new deadline range.
- Frontend-only. Production visual sign-off remains outstanding; CI dependency audit is a separate existing advisory.


## 0.5 Dashboard control alignment and pagination correction — 27 October 2026

- Restored a clearly visible selected state for Overview/Performance/Analytics and unified Project service-line filters with Task Queue filter active styling.
- Matched the Project Progress filters with Project registry and Task Queue filters with Open Tasks; card actions are consistent rounded rectangles. Header quick actions, card-local calendar triggers and controls use the same measured baselines.
- Finance and Projects flex bodies share their desktop row height. Task Queue and Upcoming Deadlines use a matching flex-fill body contract. Recorded Time is separated from owner workload by spacing, not a divider line.
- Recent Activity now uses shared `AdminTablePagination` from `AdminModulePrimitives`; custom pagination markup was removed while search, actor/severity/date filters, sort order, CSV export and responsive table semantics stay intact.
- Date selection remains card-local: Finance, Recorded Time, Upcoming Deadlines and Recent Activity each scope only their own measures.
- Presentation-only changes; no backend, API, data model, permissions, Finance formulas, or authorization checks changed.


## 0.5 Dashboard filter/action-control correction — 27 October 2026

- Corrected the final cascade for Projects in progress and Task Queue filter groups: the segmented containers now retain visible inner padding and a rounded neutral shell; selected filter text/background/border are forced to neutral tokens rather than the crimson brand accent.
- Applied a specific rounded-rectangle contract to Project registry, Open planning, Open Projects, Open project delivery and other Dashboard card-action links so card-header anchor rules cannot turn them back into pills. Actions match the filter group height.
- Restored explicit 16px top spacing and divider for Recorded Time within Team Workload.
- Added regression assertions for the filter shell padding, neutral active state, rounded card action links and Recorded Time spacing. Frontend presentation only; no API, database, auth, permission, data-source or workflow logic changed.


## 0.5 Needs Attention header control refinement — 27 October 2026

- Removed the redundant visible “Severity” label from the Needs Attention filter.
- Moved the existing All levels / Urgent / Attention / Info selector into the card header at the far right. A source-confirmed empty state now appears immediately to its left as a rounded rectangular indicator; it is not duplicated in the body.
- The filter still uses the existing attentionSeverityFilter state and canonical records. Per-item urgency labels, source availability handling, severity sorting, route access checks and Inbox triage remain intact.
- This was a scoped frontend and regression-test change only. Confirm the new commit's Quality Gate before considering the slice validated.


## 0.5 Dashboard control, empty-state action and typography cleanup — 27 October 2026

- Removed the permanent **Open quotation ledger** control from the Quotation Follow-up heading; the ledger route is now offered from the genuine no-records, no-follow-up and filtered-empty states.
- Moved **Open Time Logs** from the Recorded time heading into its empty state. The independent period selector remains in the recorded-time card header.
- Standardized Dashboard type scale: H1 26/32, H2 15/20, H3 13/18, H4 12/17, H5/H6 11/15; body 12/18, supporting copy 11/16, metadata 10/14.
- Enforced a two-tier control geometry: standard actions 36px high with 12px horizontal padding; compact filter/registry controls 32px high with 10px padding. Projects-in-progress filters use a neutral gray active state and plain count text, without a crimson block. Tabs remain wrapping/non-scrolling.
- Reasserted the equal-height Finance/Projects row, compact activity filters and responsive Recent Activity table styles. Existing per-card date controls and recent-activity search/actor/severity/time/order/export/pagination behavior remain in place.
- UI/UX and documentation only. No backend, API, database, permissions, authentication, route behavior or financial calculations changed.


## 0.5 Shared Dashboard filter shell and button-padding contract — 27 October 2026

- Confirmed All / Creative / IT already use the shared `DashboardFilterGroup` component. The visual defect came from a later legacy Dashboard CSS rule that reset its wrapper to transparent with no border, removing the shared segmented surface. That conflicting rule has been removed.
- The final segmented group is a 36px bordered shell with 2px interior padding; each option is 28px high and uses the shared 10px horizontal filter padding. The adjacent Project registry action and header quick actions use the 36px / 12px standard-action contract.
- Added canonical padding variables for standard, compact and filter controls, content gap, segmented shell padding and item radius in `DashboardControls.css`. Card-level styles now specify grouped layout and responsiveness rather than one-off horizontal padding.
- Added regression checks for shared-component usage, visible grouping, size alignment, padding tokens and non-scrolling Dashboard tabs.
- Frontend-only. No changes to backend/API/database/authentication/permissions/financial calculations or canonical source processing.


## 0.5 Dashboard alignment and filter parity follow-up — 27 October 2026

- Project service-line filter now uses the same shared segmented-control shell, item height, padding, border, and active state as Task Queue. Removed the project-only text-only active-state override and updated regression coverage.
- Tightened the Dashboard header control baseline and wrapping behavior; tabs wrap naturally and do not form a horizontal scroll strip. Kept date-range controls scoped to cards that need them rather than adding a global reporting-date control.
- Reinforced the Projects portfolio flex-fill layout alongside Finance, separated Team Workload's owner/task and recorded-time sections, and refined Recent Activity's filter toolbar/table spacing across desktop and compact layouts. Recent Activity retains the source-backed search, severity, actor, date-range, sort, reset, CSV export, and pagination features.
- Frontend-only. No API, database, permissions, authentication, or business calculations changed. Validation is pending for this exact commit; full authenticated visual review remains necessary.


- Recent Activity now supports additional client-side sort modes: highest severity first and actor A–Z, in addition to newest and oldest. Tie-breaking remains deterministic by timestamp; existing actor/severity/date filters, CSV export and pagination remain source-backed.


## 0.5 Dashboard responsive control and card hierarchy consolidation — 27 October 2026

- Removed 1,481 declarations that were superseded by later declarations for the same selector and context, then added one explicit final layout contract for the header, tabs, project filters, card heights, Team Workload and Recent Activity. The final rules give the header a stable action baseline, make action groups wrap at tablet widths, prohibit horizontal scrolling on the Dashboard tabs, keep Project service-line options compact inside the same-height registry toolbar, and make Projects flex-fill the Finance row.
- Team Workload uses separated task/time groups and aligned local period controls. Recent Activity keeps its search, actor/severity/date/order filters, custom range, CSV export and shared pagination; the table now uses soft row surfaces and a dedicated narrow-screen column layout.
- Existing canonical data, permissions, routes, financial semantics and filter behavior remain unchanged. TypeScript, regression tests, production build and AMS CI results must be checked on this commit.


## 0.6 Dashboard card-to-card spacing correction — 27 October 2026

- Unified vertical spacing between Overview card rows to 8px, including the Task Queue + Upcoming Deadlines row on narrow screens. Adjacent card-row sections no longer retain a larger 14px top margin.
- Kept the 12px horizontal gutter on desktop while using the tighter 8px vertical rhythm, so columns retain enough separation and stacked rows are more compact.
- Added regression assertions for the shared row gap, sibling-row margin, and delivery-row layout. Presentation-only; no data, permissions, routes, or backend behavior changed.


## 0.7 Project delivery row width correction — 27 October 2026

- The user-supplied screenshot showed that the empty Projects in progress card still occupied 7/12 of the desktop row while Needs attention and its Inbox triage only had 5/12. Updated the row to 6/6 from 1100–1279px and 5/7 from 1280px upward, giving the attention/triage card the wider share.
- Projects in progress now sizes to its own content instead of stretching vertically to the Inbox-heavy neighbor when no projects are active. Finance and Projects portfolio continue to use their separate shared-height row contract.
- Added regression coverage for the exact row spans and compact empty-card behavior. Presentation-only: no data source, routes, permission checks, or business calculations changed.


## 0.5 Restore delivery row proportions — 27 October 2026

- Corrected the desktop grid after the project card was incorrectly narrowed: **Projects in Progress now occupies 7/12 columns, aligned exactly with Task Queue; Needs Attention is the 5/12 companion, aligned with Upcoming Deadlines**. This split stays stable at desktop widths rather than shrinking from 7 columns to 5 on wide screens.
- Kept the responsive stack below the existing desktop breakpoint. No data, permission, workflow, route, finance, or API behavior changed.
- Regression coverage explicitly compares the Projects in Progress width with Task Queue and guards the intended 7/5 split.


## 0.5 Dashboard grid gutter consistency — 27 October 2026

- Added one authoritative Dashboard spacing token (12px) to control the horizontal gap between sibling cards and the vertical gap between consecutive Overview rows.
- The final CSS layer resets residual row margins before applying the same token, preventing prior one-off row and delivery-grid declarations from creating uneven gutters.
- Added regression coverage for the shared horizontal/vertical gutter contract across Project delivery, Task queue, Finance/Projects, Team/client, and Recent Activity rows.
- Presentation-only: no record sources, access rules, routes, calculations, or service logic changed.


## 0.6 Investigation: dashboard changes not visible in production — 27 October 2026

- Confirmed the current `main` source contains the recent Dashboard header, per-card period controls, compact project filters, team workload restructuring, and Recent Activity table/filter markup.
- Public `/api/health/ready` is healthy, but the dashboard route is protected; available browser profiles have no recorded AMS sign-in. The dashboard's authenticated DOM/assets therefore cannot yet be compared with the production UI from this session.
- The two repository workflows are validation-only (`.github/workflows/ams-ci.yml` and `.github/workflows/ams-quality.yml`); neither performs a Hostinger deploy. Hostinger's external Git auto-deploy setting cannot be verified through the tools connected to this session.
- Latest CI and Quality Gate for `eb4a8afda42d5d6cb5bc4125946ee1f733222876` both failed at the Dashboard regression assertion in `tests/ams-nine-module-workspace-regression.test.ts`: the test still required the previous 6/6 and 1280px width rules while the source and final CSS now use the approved 7/5 delivery split. That caused the production-build step in Quality Gate to be skipped. The stale assertion is corrected to match the actual project-progress and Needs-attention row markup; rerun both workflows before treating this fix as validated.
- Next verification requires an authenticated Dashboard browser session and Hostinger auto-deployment status. No backend, database, authentication, access-policy, or finance logic changes are made.


## 0.7 Correction: Dashboard vertical card gap — 27 October 2026

- Root cause confirmed: the shared `.ams-page-shell` applies `gap: 24px` to direct children while Dashboard also assigned a `12px` top margin to each successive card row. This compounding made the vertical space visibly wider than the horizontal card gutter despite each grid declaring 12px gaps.
- Dashboard now overrides only its own page-shell gap to `--ams-dashboard-grid-gap: 12px` and removes the additional margins between consecutive card rows. Horizontal gutters, stacked-card row gaps and top-level Dashboard section gaps now share the same 12px measurement.
- Regression tests now assert the final effective CSS: Dashboard page-shell gap uses the shared token and sibling card rows have zero added margin.
- Presentation/CSS/tests/documentation only; no API, database, authentication, permission or business-logic changes.


## Team Workload focused refinement — 27 October 2026

- Scope: `dashboard-team-workload` only. Open-task owner rows now use compact task counts, consistent progress tracks, and non-zero overdue/blocked/review signals. Zero-value badges are hidden so an owner row does not become cluttered; a concise neutral line confirms no overdue/blocked tasks when applicable.
- Recorded-time rows align person, logged duration, progress track and count of recorded entries. Its period selector remains local to Recorded Time. The two subsections use a predictable spacing system and reflow on narrow screens.
- Added focused regression coverage for the card structure, meaningful status indicators, recorded entry counts and responsive layout.
- No API/database/authentication/permission changes or task/time calculations changed. Confirm Quality Gate on the resulting commit.


## 0.5 Dashboard responsive alignment pass — 28 October 2026

- Added a final scoped responsive layout contract for the Dashboard header, view tabs, Projects/Finance sibling sizing, Project delivery filters, Team Workload spacing, and Recent Activity filter/table grid. The Overview header now states its purpose in one short line; date selection remains local to Finance, Recorded Time, Deadlines, and Recent Activity, not a global toolbar.
- Kept the existing Recent Activity feature set: searchable audit rows, severity and actor filters, date presets/custom range, sorting, CSV export and pagination. The changes here are visual alignment and responsive behavior, not new source fields or API calls.
- Project service-line controls use compact pill dimensions and match the Project Registry action baseline. The Finance/Projects row stretches both cards to the same desktop height; the cards stack naturally on narrow screens.
- Validation will run on the exact commit. The existing dependency-audit finding (body-parser@1.20.6, GHSA-27r3-jxmh-p828) is outside this frontend-only task and is not changed here.


## 0.6 Dashboard card-action consistency — 28 October 2026

- The Project registry button is now the explicit visual baseline for card-header and card-body actions: a consistent compact 32px control, matching icon/label/arrow alignment, border, radius, type scale, and hover/focus treatment. The baseline is defined at the end of the shared Dashboard control stylesheet so generic standard sizing cannot stretch card actions back to 36px.
- Converted Team Workload's “View tasks” plain link to the shared `DashboardControl` component and removed its separate 28px override. Project registry, Open planning, Open Projects, Open project delivery, View tasks, Open Finance, quotation ledger and related card actions use the same compact size; global Dashboard quick actions keep their distinct 36px header baseline.
- Added regression coverage for the shared CTA component, size and visual styling. No source data, route destinations, access checks, date filters, Finance calculations or backend behavior changed.


## Dashboard UI polish — 28 October 2026

- Replaced the final Dashboard CSS override layer with a single coherent responsive layout contract for the header and quick actions, non-scrolling Overview tabs, uniform card-action sizes, aligned Project service-line filters, equal-height Finance and Projects cards, Team Workload rows, and the Recent Activity filter grid/table.
- Preserved card-local time filters for Finance, recorded time, deadlines, and Recent Activity; removed no card-specific filtering. No global reporting date-range control was introduced into the tabs toolbar.
- Recent Activity keeps its existing functional search, actor/severity filters, sorting, custom date window, CSV export, and shared pagination. This pass changes only presentation/layout rules; route access, source data, business calculations and backend code remain untouched.
- Verification must be reported against this exact commit. AMS CI currently has an unrelated dependency-audit finding for `body-parser@1.20.6`; don't change backend dependencies as part of this frontend task.


## 0.5 Dashboard card dividers removed — 28 October 2026

- Added a final Dashboard-scoped CSS contract to remove interior divider lines across all cards, including card-header separators, utility-based border/divide rows, Finance sub-sections, Inbox triage, Team Workload rows, deadline summaries, and Recent Activity table rows.
- Kept outer card outlines, input/button/badge borders, metric tile outlines, content spacing, and Recent Activity's readable row spacing. The result uses whitespace and subtle surfaces instead of horizontal rules.
- Added a regression test that verifies the final cascade covers the named card families and keeps table spacing.
- Frontend-only. No source records, routes, data filters, permission checks, APIs, database, or business logic were changed.


## Recent Activity card refinement — 28 October 2026

- Scope was narrowed to the Recent Activity card only. Existing source-backed date presets/custom range, severity and actor filters, sorting, CSV export and shared AMS pagination are retained.
- Search now matches the saved activity action, actor and normalized severity. Actor filter width is responsive to the available card width instead of the longest actor name.
- Filter controls and Reset/Export are grouped into named grid areas. The table uses soft row surfaces, clearer column proportions, hover feedback, and a mobile actor fallback. No extra audit fields or columns are invented.
- No backend/API/database/permission changes. Verify Quality Gate and AMS CI on the exact commit; CI may separately fail on the existing dependency audit.


## Recent Activity filter composition correction — 28 October 2026

- Added a visible Search label so Search, Severity, Actor and Sort by share the same label/control baseline, grid spacing, and 36px control geometry. Changed the vague visible “Order” label to “Sort by”; the existing sort choices and sorting behavior are unchanged.
- Kept the existing date window control, actor/severity filters, searchable loaded audit rows, CSV export, and AMS pagination. The filter grid becomes four balanced fields/actions on medium card widths, a two-column arrangement on compact cards, and a single column on narrow cards.
- The card's table uses an explicit Activity / Actor / Date & time / Severity width system; the Severity header and badges align consistently. Actor remains available on mobile beneath the Activity cell when its separate table column is hidden.
- This is a presentation and accessibility-label correction only. No API, permission, backend, database, audit schema, filtering semantics or export scope changes.


## 0.5 Recent Activity table refinement — 29 October 2026

- Kept Recent Activity within its existing permission-gated audit feed and added no guessed event categories or destinations.
- Consolidated the duplicated final Recent Activity CSS overrides into one scoped component contract for the date-window trigger, labelled search/filter grid, aligned actions, table columns and container-responsive layout.
- Made timestamps compact at narrow card widths while retaining the full UTC timestamp in the accessible label and tooltip.
- Normalized actor names consistently for the actor filter, sort, displayed table, and CSV export so whitespace-only differences do not make filtering inconsistent.
- Existing search, severity filter, actor filter, date presets/custom range, sorting, CSV export and shared pagination remain connected to the loaded source.
- Validation must be read from the exact commit's Quality Gate; full CI has a separate existing dependency-audit failure noted in the previous checkpoint.


## 0.5 Dashboard header, controls and compact search alignment — 29 October 2026

- Reasserted one shared 36px height for header quick actions; Dashboard tabs wrap and stay non-scrolling; Projects in Progress service-line filters are reduced within a 32px shell aligned to Project Registry.
- Finance and Project Portfolio stretch to the same row height at desktop widths. Team Workload has a more deliberate split between task-owner signals and recorded-time rows.
- Recent Activity search and card-local filter controls are reduced from 36px to 32px, with tighter toolbar padding and matching compact action buttons. Existing loaded-data search, actor/severity filters, time range, sort, reset, CSV export and pagination remain intact.
- Date controls remain local to cards that need their own range: Finance movement, Team recorded time, Recent Activity, and deadlines; the global Dashboard tabs area remains free of a global date selector.
- Changes are presentation and regression-test updates only. TypeScript, tests/build and AMS CI must be checked on the exact follow-up commit; production screenshot review remains outstanding.


## 0.5 Team Workload refinement — 29 October 2026

- Reworked the Team Workload card's final scoped CSS contract to remove the stacked nested-card look from each owner/time row, align labels and values on a shared baseline, use lightweight separators, keep risk badges compact, and constrain the Recorded Time period selector to the available card width.
- Shortened redundant captions and the no-risk label. Existing task-owner ranking, overdue/blocked/review counts, per-card reporting-period control, recorded time totals, routes and permission gates are unchanged.
- Added regression assertions for the cleaner list layout. This slice is considered validated only after the exact commit's Quality Gate passes.


## 0.6 Recent Activity control grouping — 29 October 2026

- Split Recent Activity controls into a standalone Search surface, a visually grouped “Filters & sorting” panel containing Severity, Actor and Sort by, and a separate utility-action area for Reset/Export.
- Kept existing search, filter, sort, date-window, reset, CSV export and pagination behavior intact. Responsive container rules preserve the same grouping while stacking regions at narrow widths.
- Presentation and regression tests only; no API, audit data, permissions or business logic changed.


## 0.6 Recent Activity controls compacted — 29 October 2026

- Removed visible "Filters & sorting", "Refine loaded events", and separate Severity/Actor/Sort by labels. The selected value in each dropdown now carries the visible filter state; accessible aria labels remain.
- Tightened Recent Activity toolbar spacing and removed its nested filter panel border/background so the search field, three dropdowns and Reset filters share one compact row where space allows, then reflow at narrow container widths.
- Moved Export CSV out of the filter toolbar into the Recent Activity card header next to time-window and audit-log actions. Export still uses current matching loaded events and is disabled when the source is unavailable or no rows match.
- UI-only changes. Source permissions, audit data access, filter/search/sort behavior, CSV escaping and pagination semantics remain intact.


## Dashboard shared button padding contract — 29 October 2026

- Extended the existing `DashboardControl` shared component so its Link and native-button outputs apply the same all-side padding by semantic size: compact 4px, standard 6px, roomy 5px. This inline contract prevents older per-card CSS declarations from widening left/right padding independently of top/bottom padding.
- `DashboardFilterGroup` already composes its options through `DashboardControl`; the Overview's action/filter controls and the Dashboard view tabs now use the same component contract.
- Added regression coverage for the padding map, both component render paths, shared segmented-filter composition and Dashboard view-tab usage.
- Presentation-only change. No data sources, API/DB, business rules, permissions, or routes were changed.
