# P5B — compiled release security and narrowly scoped live hotfix preparation
1 January 2027, 16:35 WIB. User authorized continued isolated testing. **No production database, source branch, deployment or settings were changed.**

## Finding and containment in the release candidate
An actual `dist/server.cjs` process (97-migration candidate) exposed packaged backend artifacts through the production static root. A plain server-bundle path was denied, but a percent-encoded equivalent returned HTTP 200 and all bundled bytes (1,510,381 in the pre-fix test). A packaged SQL migration returned HTTP 200 and exactly matched the internal file bytes (938). This was reproduced **only on the disposable synthetic candidate** with verified test TLS.

Separate live read-only HEAD checks corroborate the bundle exposure on AMS as of this timestamp: direct path 404, two encoded alternatives HTTP 200, application/octet-stream, content-length 974,622, public max-age=0. No response bodies or live source code downloaded. One internal SQL path returned HTTP 403 on the live public proxy; live SQL contents are not established as exposed. No evidence of exploitation, credential disclosure or actual data access was inferred from these headers.

The candidate fix stops serving the whole dist directory, mounts only generated browser assets and fonts, explicitly serves the existing public image and SPA shell, and normalizes/denies reserved backend paths and source maps. No migration SQL, runtime credentials, finance/RBAC policy, provider settings, frontend visual or data logic was changed. Build still packages SQL privately for startup. CI smoke checks include encoded bundle and SQL GET/HEAD denial. The release-gate test source contract prevents reintroduction of the broad static mount.

## Actual compiled runtime verification
A fresh private local CA and certificate with appropriate loopback SAN activated PostgreSQL TLS. The application required certificate verification; pg_stat_ssl independently confirmed actual TLS sessions. No TLS guard was bypassed (initial unencrypted compiled startup appropriately failed). Run on Linux with Node 22, PostgreSQL 17, OpenSSL, existing dependencies and build:
```sh
node scripts/uat-local.mjs --compiled-runtime --compiled-security
```
- 229 protected route methods returned anonymous HTTP 401 on the actual compiled server.
- All 97 SQL artifacts denied both GET and HEAD; 13 encoded/traversal/backend or source-map routes denied.
- 61 real frontend assets/images/fonts matched exact built bytes; login SPA shell returned 200 and exact HTML hash. CSP, HSTS through the isolated simulated reverse proxy, Secure/HttpOnly/SameSite Strict session and MFA cookie, allowed/denied public CORS, forged-origin CSRF refusal, and actual session revocation passed.
- Synthetic CEO MFA accepted; strict authenticated readiness returned HTTP 409/productionReady=false as required (runtime, provider encryption, actual reconciliation, backup DR and durable object storage deliberately absent; PostgreSQL, migrations, MFA, notifications-off, audit and schema isolation true). This is not a production readiness result.
- Full general suite 1,245 pass, 0 fail, 75 opt-in/platform skips, TypeScript, UI inventory and documentation pass; fresh build 97 migrations. P5A isolated cold recovery regression passed again with 74 tables/545 rows, audit 24, secure 5 recovered role logins, persisted rate limiting, and exact document bytes. Local RTO simulation only.

## Production-only narrow hotfix, NOT deployed
GitHub main independently confirmed at `b550a24e3583e9f4888f80332e8d41a125a2117f`. The source server.ts fetched with Git blob `7205108d15f80cece10bffd360a35583fe5c28c0` contained the same broad static root. A separate exact-main checkout (not the 97-migration candidate) received the same containment patch in **server.ts only**. Local hotfix commit `c5fea3bfa7ec12b8d1ad194c676878383e86f82f`, tree `b2fd2061ca5bc732cf2b870330d61ffee83461b2`, changed server blob `2a631d350460104d840593756e503b25538e102d`. One file, 21 insertions/4 deletions. No migration, dependency manifest, UI, credential or database changes. Production repository has no committed dependency lock; test built successfully using installed manifest versions, but do not assert reproducibility of Hostinger's live dependency resolution.

Actual compiled old-base-plus-hotfix passed fresh isolated PG17.12 TLS startup with all **55/55 migration checksums** matching unchanged source, 55 GET+HEAD SQL denials, seven encoded variants denied, 61 frontend assets exactly matching build, public login/ready HTTP 200, synthetic session login 200, private anonymous auth/readiness 401. No current live data or secrets used. This is a meaningful targeted rehearsal, not a deployment.

Deployment remains separately gated: explicit owner authorization for this exact 1-file hotfix and maintenance/restart, re-check actual GitHub/deployed revision, verify acceptable recent encrypted backup and rollback procedure, validate source exact base and package versions, then deploy only the narrow patch (not the 42 pending migrations). Verify exact deployed build, direct and encoded artifact requests 404/no content, frontend assets/login/ready 200, authenticated scope as permitted, and runtime health/errors. Reverting the one-file hotfix would reopen the exposure; prefer a reviewed deny rule/known-safe artifact if a regression requires recovery. Until the live verification passes, actual exposure remains open. Do not rotate credentials blindly: bundle exposure alone does not prove secret disclosure. Operator should assess the bundled source/hosting access logs and rotate only if actual embedded secrets/exposure evidence or policy requires.

The broader AMS production go-live remains NO-GO: stakeholders and four business policies, fresh actual backup/restore/target-bound 046 review and readiness gates are unchanged.

P5C native reconciliation and release lineage: see [P5C release preparation](AMS-P5C-RELEASE-PREPARATION-20270101.md).
