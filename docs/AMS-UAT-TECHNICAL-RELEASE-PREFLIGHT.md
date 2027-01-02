# AMS — technical UAT and read-only release preflight
31 December 2026. Owner authorized continuing technical work without a confirmation pause per batch. Human acceptance, real backups and explicit production release remain reserved. No production code, account, database, cron, external data, bank or provider settings were changed. No public test site or paid subscription was created.

## Verified candidate
Baseline source d7338a523f2f17914d5f32631b515b3cf23043c2 (tree 687187b279fbb5072b12ede038b9900bfc78405f), delivered private local UAT kit. Fixture launcher created 95 migrations and 11 synthetic accounts, 10 authenticated API/MFA smoke paths. All 11 authenticated actual Chromium browser scenario suites below passed on the candidate, with two sequential reruns after initial parallel execution timing failures caused by concurrent development server/HMR contention and a premature route navigation in the RBAC test. The retests were independent fresh databases; no production changes, no regression masked. Report final pass only with this qualification.

| Actual test scenario | Outcome |
|---|---|
| Personal Overview and CEO Approval Center | Role priorities; actual review/return/approve; maker readback; AMS Administration excluded |
| Sales CRM | Six worksheets both themes, prospect/qualification/assignment/conversion, quote submission/owner review, acceptance/SOW, target/search, Finance denied |
| Guided project | Incomplete draft save/resume, required validation, canonical planning project |
| Guided Finance | Invoice/expense/budget drafts, pending review and canonical sources |
| Finance receipt/settlement | Canonical partial amounts; 88 requests, no rate-limiting or bank transfer |
| Inline time | Assigned Creative task review, explicit duration/defer/reminder resolution |
| CMS/Documents | Project-linked CMS draft and private document attachment |
| Real-time workspace | Two independent accounts, private notifications, offline catch-up and owner/maker outcome |
| RBAC | Create/review role edit, revocation, scoped Sales, Technical, People and CTO |
| Shared UI | Nine entry modules in light/dark at 1280/1440, no root overflow, stable filters, card/scroll/drawer geometry |
| Kopra | All five settings sections reflect mock-only disabled provider |

Additional current-run verification: 1,203 general regression tests passed, zero failed (69 opt-in skips); 18/18 selected actual PostgreSQL tests passed including Finance, RBAC, Sales, Projects, real-time, time, Kopra, 11A/11B security, 9F reconciliation, native recovery, production-shaped 55→95 migration, encrypted backup. UI/TypeScript/docs and build previously passed for this exact code; new document and evidence do not change product behavior. npm audit for all and production dependencies reports zero known vulnerabilities. Technical passes do NOT equal stakeholder sign-off; no actual user has completed UAT in a real session. The separate UAT launcher is available for Windows once an authorized workstation is connected.

## Actual production preflight (read-only)
- Hostinger ams.kapitech.id deployment is the original frontend baseline commit b550a24e3583e9f4888f80332e8d41a125a2117f (Kapitech-Agency/kapitech-ams, main; deployed 30 Dec 2026 06:41, displayed time). Candidate is not deployed and must not be pushed to the automatically deployed main branch until the gate passes.
- Hostinger SSL status active ("SSL Seumur Hidup", issued 31 Aug 2026). Public HTTPS GET /admin/login and /api/health/ready returned HTTP 200. Anonymous GET /api/system/production-readiness returned 401, which is authentication denial, **not a readiness verdict**.
- Runtime one-hour view: fresh start at displayed 14:32:40, PostgreSQL runtime ready and known historical migration 046 checksum accepted at startup; process idle termination 14:37:42 after 300 seconds without request with SIGTERM graceful wait; re-start 14:53:49 and PostgreSQL ready. This is observed hosting behavior; verify authenticated SSE streaming, reconnect and periodic cron/notifications under real release conditions. Do not add keepalive hacks or assume a permanent worker on shared hosting. No log export or secrets read.
- Hostinger scanner (30 Dec 06:41) reports high esbuild 0.25.12/GHSA-gv7w-rqvm-qjhr and moderate qs 6.16.0/CVE-2026-110816. [GitHub advisory for esbuild](https://github.com/advisories/GHSA-gv7w-rqvm-qjhr) has been withdrawn (Deno-specific initial report). [GitHub advisory for qs](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) reports fix in 6.16.1. Candidate resolves qs 6.17.2, direct esbuild 0.28.2, Vite dev dependency 0.25.12; npm audit full and omit dev both 0. Do not blanket-force incompatible Vite upgrades solely for a withdrawn alert. The actual production package remains old; candidate resolution is not live remediation.
- Prior Stage13A live database: 55/95 migrations, 54 exact and known 046 variant pending target-bound review; zero successful migration reconciliation; 37 public tables, no anon/authenticated table grants from previous containment, zero RLS tables (hardening not deployed); live provider backup not verified. Separate Hostinger plan Business Web, Node22.24, Cron/SSH enabled, native pg_dump missing, storage 0.9/50 GB, built-in daily backups only website/local hosting databases. Supabase external backup must be separately created and verified. See AMS-STAGE13-RECOVERY-EVIDENCE.md and AMS-STAGE13B-TEMPORARY-BACKUP.md.

## Current decision and cutover dependencies
**NO-GO: do not deploy.** Technical UAT pass and read-only Stage14 preflight are complete; Stage13 actual backup/restore and human UAT sign-off are not. Remaining actions must occur in order:
1. Owner and each stakeholder use isolated local UAT test package and review actual workflows. Check legacy CRM continuity: Alexander/Ibrahim Sales scope, existing hosting renewal handoff and Akell responsibility; no change to real spreadsheet/digest until explicitly reviewed. Use synthetic data only and capture pass/fail or needed changes.
2. Secure actual PostgreSQL backup outside Supabase Free. Existing Hostinger does not provide native pg_dump; approved temporary supervised native backup on a connected workstation requires proper trusted backup credentials and encrypted private independent destination. No real data backup to chat, source Git or Library. A workstation/manual snapshot cannot establish 15-minute always-on RPO. VPS tentatively February 2027; no paid provisioning before owner's decision. Keep actual bank and integrations disabled.
3. Verify actual source snapshot hash, object-vault backup/key recovery, isolated restore and provider evidence before applying candidate migrations to any real database. Review reconciliation evidence and historical 046 exact approved target/release binding, 15-minute RPO / 60-minute RTO / 35-day retention, owner sign off.
4. At Stage14, verify intended release package and code/run CI, current runtime/environment without exposing secrets, authenticated production readiness HTTP 200 with productionReady=true only after prerequisites and reviewed evidence; no speculative gate override. Prepare maintenance window, recoverable backup, rollback/recovery plan. Then obtain explicit production go-live authorization for Stage15.
5. Only after Stage15 approved: deploy approved exact SHA to AMS Hostinger target, verify deployment SHA, authenticated role smoke tests, actual runtime/error/SSE and logs, no duplicate or unexpected financial changes. Do not publish real CMS data or execute financial transfers while testing.

No Stage14/15 completion claim. This is the maximal verified technical progress possible without actual operational evidence and human acceptance.

## 1 January 2027 update — candidate P3C interim, production NO-GO
The owner approved the FE at 03:14 WIB and requested autonomous continuation. P0 through P3B were completed in isolated candidates; P3C has 79 CORE, five remaining interactive PARTIAL, four POLICY, one DEFERRED, one RELEASE from 90 (see [technical matrix](AMS-UAT-TECHNICAL-EVIDENCE-20270101.md)). P3C current cloud source is reconstructed from P3B verified backup and actual Windows test changes. Authentic PostgreSQL 17.12 / Node 22.24.0, 97 migrations, 74 distinct PostgreSQL checks including independent native/crypto recovery, full 1,241 general pass/0 fail/75 skips, generated UI inventory, TypeScript, docs and build passed; no actual production source touched. 42 critical original gates still need applicable case-specific human sign-off, not inferred from test count. The next actual browser sessions need a connected workstation; a cloud browser could not reach the isolated loopback app. No public test environment was created.

### Batch D register reconciliation
| Gate | Current decision | Reason / outstanding evidence |
|---|---|---|
| D01 | Owner approved FE | 03:14 WIB owner sign-off; final integrated UAT visual rechecks still required |
| D02 | Partial | Integrated technical candidate and source evidence; five interactive cases pending |
| D03 | Technical verified; human pending | 229 protected methods and real role/MFA/Finance scope checks; no actual account policy change |
| D04 | Candidate verified; target pending | 97 migration package/isolated upgrade and independent source checksum; exact live target inventory not newly verified |
| D05 | Open | Review exact historical 046 production-target evidence; do not rewrite migration history |
| D06–D07 | Historical actual snapshot verified only | 37 production tables / 27,076 rows / 55 migrations / owner-private Drive encryption and SHA parity; fresh approved cutoff snapshot and latest remote bytes not verified |
| D08–D10 | Open | Actual roles/default grants/provider scope, document-vault versions/recovery, key/passphrase custody and owner-authorized decryption |
| D11–D14 | Open | Trusted source cutoff, repeated 15-min RPO, end-to-end 60-min service RTO, 35-day retention; no recurring production backup setup proved |
| D15–D16 | Synthetic verified; actual pending | Native PostgreSQL 17.12 restore and SHA/MAC tested on 74 tables/97 migrations; latest actual source-to-target artifact not attested |
| D17–D19 | Open | Actual reviewed Finance/relational reconciliation, runtime TLS/key/vault and hosting manifest/logs; no new production mutation or authenticated readiness claim |
| D20–D21 | Partial | 79 of 90 core technical scenario evidence, five interactive cases remaining; actual stakeholder acceptance and approved exceptions not recorded |
| D22–D23 | Partial | Isolated CMS/backend and provider-off evidence; live staged CMS/cache and actual deployed configuration remain unverified, Kopra/Telegram/Gemini not activated |
| D24–D25 | Open | Actual authenticated strict readiness coming only after genuine evidence; explicit approved exact build, release window and rollback authorization required |
| D26 | Pending release | Training and stabilization are not completed before release |

The latest native rehearsal does not establish production disaster-recovery objectives. Existing business-policy gates cover legal/company taxonomy, routing and automation, finance/tax/fiscal/numbering, template/retention/legal hold; owner approval and Finance/HR requirements remain separate. Staff must not start entering actual records until the release and access decisions are accepted. Do not push to main, alter actual production, activate integrations, or automatically purge records.

### 1 January later Windows browser evidence
Exact P3C source restored into a separate candidate from local verified backup. 83/90 scenarios now CORE; U055 is the only remaining interactive browser case (synthetic file-chooser permission), four POLICY, one DEFERRED and one RELEASE. U043, U045, U085, U086 passed core browser checks; final Client 360 rechecked. See technical evidence matrix. All 80 entry-module theme/viewport combinations measured bounded root/main, sampled typography/heading stable; actual role scope/task transitions and 53-record paging confirmed. Focused UI fixes only, no changed backend, permissions or finances. 1,242 general checks pass (76 opt-in/platform skips), zero fail; 97 migration build and type/UI/docs checks passed. Batch D02, D20–21 remain PARTIAL until actual browser chooser, applicable stakeholder UAT and approval. All production NO-GO conditions above remain unchanged.

### 1 January P3C core technical completion
84/90 CORE, 0 PARTIAL in the core-evidence classification. Actual browser PDF selection and private Ready document creation passed, exact browser-created record downloaded byte-identically through actual authorized API, two unrelated roles denied. Browser native download/save event itself was not confirmed, as a separate permission card was emitted and event timed out; do not claim that OS step completed. Latest verified application code unchanged since final 1,242/0 general and 7/7 selected actual PostgreSQL retest, with 74 distinct backend tests from the prior exact backend candidate. The additional test-only readback script and evidence are not production logic. D02 and D20–21 have core technical evidence but actual stakeholder acceptance and applicable native-device validation remain open. D01 owner FE sign-off was separate; D05 historical migration target, D06–D16 actual DR, D17–D25 actual operational and explicit release authorization, D26 launch/training remain open. Production NO-GO.

P4 actual read-only follow-up: see [P4 production readiness and release handoff](AMS-P4-PRODUCTION-READONLY-PREFLIGHT-20270101.md) for latest exact 55/97 inventory, historical content/identity parity, DR and stakeholder decisions.
