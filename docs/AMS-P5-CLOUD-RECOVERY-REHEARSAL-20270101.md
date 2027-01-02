# P5A — cloud full-service recovery rehearsal and owner handoff
1 January 2027. The owner permitted switching away from the PC and continuing independently. This cloud-only rehearsal is a synthetic technical supplement; it does not release production, grant real stakeholders access, or provide provider DR evidence.

## Full-service failure and recovery test
Run in the isolated Linux cloud checkout after a verified build, with Node 22, PG17 binaries and the existing fixture launcher:

```sh
node scripts/uat-local.mjs --remaining-fixtures --recovery-smoke
```

The launcher creates a random marked temporary root, new non-default-port loopback PostgreSQL 17.12 database, unique synthetic users and credentials, no production configuration, and disabled bank integration. It executes actual API task transitions and document upload/download, then gracefully stops both source processes. A same-version **cold** physical archive of the PG cluster and encrypted local document objects is authenticated with AES-256-GCM, written to independent local test media, reread against its SHA-256, rejected with wrong key and modified ciphertext, and extracted into a separate private restored directory. The original cluster remains stopped. There is no native pg_dump utility in this reattached cloud environment; the earlier real native-dump/restore tests remain independent evidence. This cold physical drill is not a production backup approach: no cross-version portability, managed-service support, PITR, or production downtime claim.

Actual final pass:
- 74/74 public database tables, 545 synthetic rows and three sequences exactly equal by full ordered row SHA and sequence values prior to the recovered application writing anything; 97 migration records.
- 74 RLS-protected tables, no exposed grants/policies, 24 audit-chain records validated before and after; encrypted private document content storage hash and authorized download exactly match source bytes.
- Original five sessions revoked; old valid cookie denied after recovery; new MFA sign-ins for CEO, Finance, Sales, IT and Creative passed, with relevant data and approval scope. Sales own lead remained scoped; two unrelated roles denied private document download. Finance Approval Center response equal before/after; owner-only approval remains. The persistent public authentication rate limit also survived recovery and correctly returned HTTP 429 for an eleventh login during the window. No rate limit reset, disablement or forged identity used.
- Cold encrypted backup 8,202,230 bytes; SHA-256 `bd36077c35d8329bb0c719ea192f91ba999583e5ee36ba33858eda5140558f03`; archive was synthetic and deleted along with private test directory after success. Same-host cold backup 1.014s, local recovery-plus-authenticated service verification 1.755s beginning after archive receipt; **not** actual RPO, full production RTO, independent offsite transfer, or durability evidence.
- Original standard UAT launcher also independently passed all ten fixture sign-in/role smokes and Systems Engineer-only smoke in normal mode; no runtime product code changes. The initial full-recovery runner exhausted the persistent login window; final pass checks the five recovered roles within the remaining allowance and deliberately verifies the persistent throttle. Earlier untouched P4 technical 1,244 general tests and native tests remain retained.

## P5 operational acceptance — real evidence still required
Use existing 90-case stakeholder checklist and 26-gate DR/release tracker. The technical scenario classification (84 CORE / 4 POLICY / 1 DEFERRED / 1 RELEASE) is unchanged; this supplements D08, D09, D13, D15–D18 but those actual gates **remain partial/open**. Human status and operational gate status must not be filled automatically from synthetic tests.

Owner's evening review sequence:
1. Review the four isolated policy decision rows U077–U080; U079 Finance is mandatory. CEO/Rahayu confirm legal/fiscal invoices, numbering, transaction categories, source-ledger reconciliation and reviewer independence. Do not invent tax rates, leave policies, legal terms, retention or auto-approval.
2. Coordinate actual stakeholder UAT using individual isolated test identities and current UAT guide, with each person recording results; no shared credentials, no live changes, no actual external messages. U089 and unsupported bank integration remain deferred/disabled. Record reviewer sign-off for required P0 cases. Production roles remain unopened until policy and access sign-off, with unique credentials and MFA.
3. Use the approved PC + private Drive temporary backup route only after the source scope, dedicated credential/key custodian, trusted source cutoff clock and operator are confirmed. PC shutdown demonstrates why it cannot prove an always-on 15-minute RPO. Keep historical archive; do not transfer actual production backups to chat/Library or enable a real remote backup job from the synthetic helper.
4. Restore fresh actual encrypted DB and available vault evidence into isolated PG17 under reviewed controls; compare actual 55 migration history, all applicable row fingerprints, trusted audit head, ledger totals, ACL/default rights and document refs. Rehearse 55→97 without rewriting 046, record independent evidence bound to exact production target and candidate release; real RPO <=15m, full RTO <=60m, retention >=35d remain required. Do not buy VPS/paid service before separate owner authorization.
5. Verify actual service TLS/runtime, durable vault and key recovery, provider-off state, unique MFA coverage, exact fresh approved release SHA and maintenance/rollback decision. Because main is automatically deployed, never push the candidate there merely to test readiness. Go-live requires explicit authority for the exact target/build/window, with live authenticated strict readiness as required in the release protocol and recovery decision on failure.

**NO-GO remains.** The cloud test covered complete local-service recovery; no production snapshot, schema, data, deployment, banking action or actual role grant was changed.

Final general regression on fresh private test data directory: 1,244 passed / 0 failed / 75 opt-in or platform skips. An initial run used the unavailable default home data path and failed on seven test entries; reran with the intended isolated writable data directory, with no assertion changes. TypeScript/shared UI inventory and 97-document/268-link documentation checks passed. Existing compiled P4 product build was used (the P5A diff changes test scripts and documentation only).

P5B definitive compiled runtime security verification: see [P5B security and narrow hotfix](AMS-P5B-COMPILED-SECURITY-20270101.md). Full rollout remains gated; isolated patch not deployed.
