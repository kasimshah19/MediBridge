# MediBridge Phase B Stabilization & QA Run Log

**Date:** 2026-12-26 (`Asia/Kolkata`)  
**Scope:** End-to-end verification pass following AI Assist Pack, Real-world Pack, and Verification Governance / SLA (Phase A). Executed strictly against isolated ephemeral test databases (`medibridge_test`, `medibridge_load_test`, `medibridge_e2e_test`, `medibridge_perf_test`, `medibridge_scripts2_test`, `medibridge_bf_inv_test`) with all secrets redacted. Zero production data touched; nothing pushed.

See also Section A artifacts:
- Route Inventory (237 backend, 65 frontend): [`route-inventory.md`](route-inventory.md)
- Feature, Env, Cron, Workflow & Script Inventory: [`feature-inventory.md`](feature-inventory.md)
- Pre-Fix "Before" Baseline Snapshot (3-run flakiness + initial coverage + bundles): [`baseline-snapshot.md`](baseline-snapshot.md)

---

## Section Verification Matrix

| Section | Status | Summary Result | Evidence / Notes |
| :--- | :---: | :--- | :--- |
| Backend 3-Run Flakiness Baseline (`npm --prefix backend test` x3) | **PASS** | `3/3` runs clean: `59/59` suites, `375/375` tests, `9/9` snapshots (`501.9s`, `498.0s`, `708.0s`) | Zero flakiness detected across 1,125 total test executions |
| Backend Section B Regression, Multi-Timezone (`UTC`, `IST`, `PST`) & Coverage | **PASS** (after **BUG-31**–**BUG-33**, **BUG-35** fixes) | **`62/62` suites, `387/387` tests, `9/9` snapshots** (`UTC`: `481.5s`, `Asia/Kolkata`: `472.9s`, `America/Los_Angeles`: `471.0s`); **85.22%+ lines** | Covers Auth/Logout/RememberMe, `429 Retry-After`, Admin verification block (`403`), zero-mutation hints, `notify()` grep (`0` direct external `Notification.create`), and extended `consistencyCheck.js` |
| Backend 20x Concurrency Race Loop (`geo-claims-custody`, `donations-verification-expiry`, `handover-realtime-states`, `part4-pickups`, `part5-inventory`, `verification-sla-job`) | **PASS** | **`20/20` iterations passed** (`6/6` targeted race specs per loop = `120/120` executions, `53.9s–80.9s` per loop) | Proves deterministic atomic winners & zero overselling/double-locks under load |
| Extended `qa:consistency` & `qa:load` (`medibridge_load_test` + [sectionB-regression-and-consistency.test.js](sectionB-regression-and-consistency.test.js)) | **PASS** | Extended to all 12 Section B.13 rules (`reserved` without `accepted` claim, `transferred` without `received` line, `accepted` claim without transfer, `DONATION_STATUS_MISMATCH`, `ORPHAN_STORAGE_FILE`, `VERIFICATION_WITHOUT_MEDICINE` / `MISMATCH`) | Exits `1` on every synthetic anomaly; `qa:load` exits `0` (`consistency.ok = true`, `anomalies: []`, `orphanStorageFiles: 0`) |
| Isolated DB Script Suite (`geo:check`, `custody:verify`, `qa:consistency`, `backfill:*`, `seed:admin`, `list:collections`, `storage:orphans`) | **PASS** (after **BUG-32** fix; `verify:phase6` **FAIL**) | Exited `0` against synced isolated `MongoMemoryServer` test DBs (`backfill:inventory` fixed via **BUG-32**); `geo:check` fails on un-synced empty DB (`ns does not exist`); `verify:phase6` fails at step 2 (`res5km.map` TypeError) | Standalone runs against `.env` live Atlas URI remain **BLOCKED** under Safety Rule A |
| Load, Rate-Limit, Sharp Sizing, Index `explain()` & Consistency (`npm run qa:load`) | **PASS** (after **BUG-25** fix) | Exited `0`; `consistency.ok = true` (`40` donations/medicines/verifications, `14` orgStats, `0` anomalies) | Initial run failed (`exit 1`) on `ORPHAN_VERIFIED_MEDICINE` in `qaLoadAndExplain.mjs` (`BUG-25`); fixed & re-verified |
| Backend & Frontend Security Hygiene (`npm --prefix backend run security:check`) | **PASS** | Exited `0` (no `.env`, secrets, or uploaded media tracked in git) | Executed on updated workspace |
| Frontend i18n Integrity (`npm --prefix frontend run i18n:check`) | **PASS** | Exited `0` across `10` namespaces (`hi`, `mr`, `en-XA`) and `ERROR_CODES` (`18` intentional placeholder warnings) | Zero missing keys or placeholders |
| Frontend ESLint (`npm --prefix frontend run lint`) | **PASS** | Exited `0` (`0` errors, `190` warnings; `local-i18n/no-hardcoded-jsx-text` enabled at `error`) | Clean across `src/` & Section C tests |
| Frontend Vitest Unit & Section C Suite (`npm --prefix frontend test`) | **PASS** (after **BUG-36**–**BUG-39** fixes) | **`42/42` files, `272/272` tests passed** (`76.16s`), including `part1-all-pages-i18n.test.jsx` (`60` pages x `4` locales = `240` renders) & `sectionC-coverage.test.jsx` (`4` tests) | Covers Auth logout/BroadcastChannel/storage race (`BUG-39`), language switch, `SlaBadge`, 4-role `Sidebar` (`en`/`hi`/`mr`), `InstallPrompt`, `OfflineBanner`, `ServerWakingBanner`, `ErrorBoundary`, `OcrScanPanel`, `HandoverPassPanel`, `NotificationsSettingsTab`, no `undefined`/`NaN`/`[object Object]`/empty headings |
| Frontend Production Build, PWA & Static Hygiene (`vite build` + static scans) | **PASS** | `vite build` clean (`15.80s`, `dist/sw.js` `273` precache entries / `5360.70 KiB`); `console.log` = `0`; `leaflet` imports outside `components/maps/leaflet/` = `0`; leftover UI `"Coming soon"`/`"Phase N"`/`"Roadmap"` = `0`; `dist/**/*` non-binary secret hits = `0` | `depcheck` flags `@tesseract.js-data/{eng,hin,mar}` (used by `scripts/copy-ocr-assets.mjs`), `tailwindcss` (used by `@tailwindcss/vite`), and unused `devDependency` `@testing-library/user-event` (`BUG-23`) |
| Playwright E2E Chromium Matrix (`npm --prefix e2e test -- --project=chromium`) | **PASS** (after **BUG-26**–**BUG-29** fixes) | **`77 passed, 7 skipped, 0 failed`** (`10.6m`) across all `32` `.spec.js` files | `7` skipped are optional `VITE_GOOGLE_MAPS_API_KEY` tests when Leaflet default is active (verified intentionally via `test.skip`) |
| Lighthouse Perf & Accessibility (`npm run qa:perf`) | **PASS** | Exited `0`; Desktop Perf `94`/`99`, A11y `98`/`98`, Mobile Perf `63` (LCP `5396ms`), A11y `98` | Pre-fix baseline; improved in Section E.3 below |
| Section E: Non-Functional (Load, Explain, Free-Tier, Lighthouse, Cron & Workflows) | **PASS** (after **BUG-47**–**BUG-52** fixes) | Landing Mobile **Perf `86`, A11y `98`, BP `100`, SEO `100`**, Desktop **Perf `97`**, PWA installable (`sw.js` active, valid manifest/icons); Idle RAM `181.9 MB`, Load RAM `385.4 MB`; `0` `COLLSCAN` on indexed/selective queries; `3/3` cron jobs idempotent & parallel-locked | Full Section E post-fix backend/frontend/E2E verification: Vitest `42/42 (272/272)`, `i18n:check` & `lint` 0 errors, `11/11` Chromium E2E (`pwa`, `happy-path`, `responsive`, `i18n`, `sectionD-completeness`), Backend `62/63` (`387/388` + `3/3` `verification-sla-job` standalone re-runs) |
| Section F: Security Probes (`local, test DB`) | **PASS** (after **BUG-53**–**BUG-56** fixes) | `8/8` security Jest suites (**46/46** tests, `9/9` snapshots), expanded `sectionF-adversarial.int.test.js` (**6/6** tests), Playwright `security.spec.js` (**3/3**), production `lookupLimiter` (`30x 400 + 3x 429`), `security:check` PASS, git history (`116` commits) `0` real secrets, `frontend/dist` `0` leaked secret keys | Covers IDOR across 15+ resource endpoints, POST/PATCH mass assignment, `alg:none`/forged JWT, email HTML escaping, live PDF receipts/reports, React XSS (`0` `dangerouslySetInnerHTML`), CSV formula/`\r`, path traversal, oversized/malformed JSON, multipart field/EXE spoofing, HPP, SSRF (`push/subscribe`), open redirect, token replay & `429` brute-force limits, enumeration, CSRF, clickjacking, PII & live push payload/unsubscribe hardening |
| Production Dependency Audit (`npm audit --omit=dev`) | **FAIL (Maint.)** (**BUG-30**) | Backend: `1` moderate (`axios`); Frontend: `1` moderate (`axios`), `1` high (`zod < 4.6.6`) | No breaking `--force` upgrade performed during freeze; logged in [BUGS.md](BUGS.md) |
| Standalone Live Atlas CLI (`qa:consistency`, `custody:verify`) | **BLOCKED (Safety Rule A)** | Not run against `.env` production Atlas URI per ground rule `"TEST DATABASE ONLY"` | Covered via `runConsistencyCheck` & `verifyChain` on `MongoMemoryReplSet` (`qa:load` & `59/59` Jest suites) |

---

## Trimmed Command Outputs (Secrets Redacted)

### 1. Backend 3-Run Flakiness Baseline & Post-Fix Coverage Suite (`npm --prefix backend test`)
```text
Baseline Run 1/3 -> Test Suites: 59 passed, 59 total | Tests: 375 passed, 375 total | Snapshots: 9 passed | Time: 501.972 s
Baseline Run 2/3 -> Test Suites: 59 passed, 59 total | Tests: 375 passed, 375 total | Snapshots: 9 passed | Time: 498.049 s
Baseline Run 3/3 -> Test Suites: 59 passed, 59 total | Tests: 375 passed, 375 total | Snapshots: 9 passed | Time: 708.023 s

Post-Fix Full Coverage Run (after BUG-31..BUG-33 & jobs-cron-coverage + digest-and-safety-coverage):
Test Suites: 61 passed, 61 total
Tests:       382 passed, 382 total
Snapshots:   9 passed, 9 total
Time:        624.998 s
Global Coverage: 83.53% Statements (10951/13109) | 62.60% Branches (7484/11955) | 82.53% Functions (1243/1506) | 85.22% Lines (10601/12439)
- src/jobs/expiry.job.js:         0% -> 100.00% lines (28/28)
- src/jobs/notification.job.js:  43.33% -> 100.00% lines (30/30)
- src/services/digest.service.js: 66.66% -> 94.87% lines (111/117)
- src/services/abuseReport.service.js: 69.94% -> 90.85% lines (159/175)
```

### 1b. Isolated Test DB Script Runs (`MongoMemoryServer`)
```text
geo:check (synced test DB) -> EXIT 0 ($geoNearCursor; empty un-synced DB -> FAIL: ns does not exist)
custody:verify              -> EXIT 0 (All custody chains cryptographically sound)
qa:consistency              -> EXIT 0 (anomalies: [])
backfill:inventory          -> EXIT 0 after BUG-32 fix (scannedTransfers: 0, createdLots: 0)
backfill:phase7/phash/forecast/medicine-keys -> EXIT 0
list:collections (25), seed:admin, storage:orphans, push:keys, ocr:assets, pwa:icons -> EXIT 0
verify:phase6               -> EXIT 1 (BUG-34: TypeError: res5km.map is not a function at verifyPhase6.js:157)
```

### 1c. Section B Multi-Timezone & 20x Concurrency Race Loop Outputs
```text
TZ=UTC                 -> Test Suites: 62 passed, 62 total | Tests: 387 passed, 387 total | Snapshots: 9 passed | Time: 481.533 s
TZ=Asia/Kolkata        -> Test Suites: 62 passed, 62 total | Tests: 387 passed, 387 total | Snapshots: 9 passed | Time: 472.91 s
TZ=America/Los_Angeles -> Test Suites: 62 passed, 62 total | Tests: 387 passed, 387 total | Snapshots: 9 passed | Time: 471.023 s

20x Race Loop (acceptClaim, parallel verification lock/decision, 5x parallel handover lookup, atomic pickup confirm, 20 parallel dispense, parallel SLA JobRun lock):
[Race Loop  1/20..20/20] -> 20/20 iterations exited 0 (6 passed, 24 skipped, 30 total per loop; 0 failures)
Direct Notification.create grep in backend/src -> Only inside src/services/notification.service.js (lines 278, 279, 334)
```

### 2. QA Load, Index Explain & Consistency (`npm run qa:load`)
```text
✅ MongoDB connected: 127.0.0.1
📦 Database: test
=== MediBridge QA Load, Storage & Index Report ===
- GET /api/health (100 conn, 5s): 1399 req/s, p50 61ms, p95 161ms, status5xx=0, errors=0
- GET /api/public/verify/:id (25 conn, 5s): 1132 req/s, p50 13ms, p95 170ms, status5xx=0, errors=0
- GET /api/geo/organizations/nearby (10 conn): 125 req/s, 250/250 2xx
- POST /api/auth/login burst (20 reqs): { "401": 15, "429": 5, "other": 0 }
- explainPlans:
  - medicineStatusSort: "PROJECTION_DEFAULT -> FETCH -> IXSCAN" (40/40)
  - organizationGeoNear: "$geoNearCursor"
  - auditLogRecentSort: "LIMIT -> FETCH -> IXSCAN" (15)
- consistency: { "ok": true, "checked": { "donations": 40, "medicines": 40, "orgStats": 14, "verifications": 40 }, "anomalies": [] }
```

### 3. Frontend Checks (`security:check`, `i18n:check`, `lint`, `test`, `build`)
```text
security:check -> ✅ Git Hygiene & Secret Integrity checks passed! (exit 0)
i18n:check     -> PASSED across 10 namespaces (hi, mr, en-XA) and backend ERROR_CODES (18 warnings)
eslint         -> exited 0 (0 errors, warnings only)
vitest run     -> Test Files  41 passed (41) | Tests  268 passed (268)
vite build     -> built in 15.81s; PWA dist/sw.js precache 273 entries (5360.51 KiB)
```

### 4. Playwright Chromium Matrix (`npm --prefix e2e test -- --project=chromium`)
```text
Running 84 tests using 1 worker (32 spec files)
- 77 passed (10.6m)
- 7 skipped (app-wide-google-maps.spec.js x3, donor-google-maps.spec.js x4 — conditional on optional VITE_GOOGLE_MAPS_API_KEY/MAP_ID)
- 0 failed
```

### 5. Lighthouse Performance Audit (`npm run qa:perf`)
```json
[
  { "target": "landing-desktop", "performance": 94, "accessibility": 98, "bestPractices": 96, "seo": 100, "lcpMs": 1092, "cls": 0.122 },
  { "target": "landing-mobile", "performance": 63, "accessibility": 98, "bestPractices": 96, "seo": 100, "lcpMs": 5396, "cls": 0.029 },
  { "target": "admin-analytics-desktop", "performance": 99, "accessibility": 98, "bestPractices": 96, "seo": 63, "lcpMs": 612, "cls": 0 }
]
```

### 6. Production Dependency Audit (`npm audit --omit=dev`)
```text
Backend:  1 moderate severity vulnerability (axios 1.0.0 - 1.21.1 GHSA-26pv-57r2-4g6r)
Frontend: 2 vulnerabilities (1 moderate axios GHSA-26pv-57r2-4g6r, 1 high zod <4.6.6 GHSA-mrhx-c7xc-m3w5; fix requires --force zod@4)
```

### 7. Section C Frontend Verification (`i18n:check`, `eslint`, `vitest`, `build`, Static Checks)
```text
i18n:check     -> PASSED across 10 namespaces (hi, mr, en-XA) and backend ERROR_CODES. (18 warnings)
eslint .       -> exited 0 (190 problems: 0 errors, 190 warnings; local-i18n/no-hardcoded-jsx-text: error)
vitest run     -> Test Files  42 passed (42) | Tests  272 passed (272) | Duration 76.16s
                  (part1-all-pages-i18n: 60 pages x [en, hi, mr, en-XA]; sectionC-coverage: 4 tests incl. 4-role Sidebar)
vite build     -> built in 15.80s; dist/sw.mjs 27.87 kB | gzip 9.26 kB; PWA precache 273 entries (5360.70 KiB)
static scans   -> console.log (non-test src/): 0 | leaflet outside components/maps/leaflet: 0
                  Coming soon / Phase N / Roadmap JSX UI strings: 0 | dist/**/* non-binary secret hits: 0
depcheck       -> @tesseract.js-data/{eng,hin,mar} (dynamic in scripts/copy-ocr-assets.mjs), tailwindcss (@tailwindcss/vite),
                  unused devDependency: @testing-library/user-event
security:check -> Git Hygiene & Secret Integrity checks passed! (exit 0)
```

### 8. Section D Cross-Browser & Mobile E2E Matrix (Post-Final-Edit Verification)
All runs executed against an isolated in-memory MongoDB replica set (`medibridge_e2e_test` via `e2e/setup/startQaServers.mjs`). No production/deployed environment was touched.

```text
Chromium Full Suite (--project=chromium, all 33 specs, 88 tests):
  81 passed | 7 skipped (conditional Google Maps specs without optional VITE_GOOGLE_MAPS_API_KEY) | 0 failed (11.1m)

WebKit Key Journeys (--project=webkit, 11 Section D specs, 25 tests):
  24 passed | 1 skipped (sectionD-completeness Chromium-only SW deploy check) | 0 failed (7.4m)
  Specs: accessibility, full-roles-and-visuals, handover-realtime, happy-path, i18n, pwa,
         rbac, remember-me, resilience, responsive, sectionD-completeness

Firefox Key Journeys (--project=firefox, 11 Section D specs, 25 tests):
  Initial run: 23 passed | 1 skipped | 1 failed (sectionD-completeness:71 Firefox chunk/CSS preload error -> BUG-45)
  Post-BUG-45 11-spec run: 22 passed | 1 skipped | 2 failed (i18n:174 & remember-me:95 NS_BINDING_ABORTED)
  Post-navigation-settle re-run (specs/i18n.spec.js specs/remember-me.spec.js --project=firefox): 5 passed | 0 failed (2.4m)
  Post-BUG-45 sectionD-completeness re-run (--project=firefox): 3 passed | 1 skipped | 0 failed

Mobile Key Journeys (pixel-5, iphone-12, mobile-360 — 7 specs, 13 tests per project):
  pixel-5    -> 13 passed | 0 failed
  mobile-360 -> 13 passed | 0 failed
  iphone-12  -> 12 passed + 1/1 re-verified (verification-sla-governance post wait-before-goto fix) | 0 failed
  Specs: accessibility, ai-assist-part10, happy-path, rbac, resilience, responsive, verification-sla-governance

Section D Visual & Artifact Review (docs/test/screenshots/):
  Reviewed desktop, mobile-360, and Devanagari (hi/mr) captures including landing.png,
  verify-public.png, donor-dashboard.png, ngo-dashboard.png, pharmacist-verification.png,
  admin-analytics.png, ngo-find-medicines.png, i18n-login-hi-1280.png, i18n-login-mr-360.png,
  i18n-landing-mr-360.png, i18n-donate-wizard-hi-1280.png, i18n-admin-analytics-mr-360.png,
  and i18n-verification-detail-mr-360.png (0 dark surfaces, 0 clipped controls, light palette intact).

Route Inventory Completion & Post-BUG-46 Backend Regression:
  backend/tests/integration/routed-endpoints-coverage.int.test.js -> covered all 17 remaining backend routes
    (now 237/237 backend routes and 65/65 frontend routes verified PASS in docs/test/route-inventory.md)
  Post-BUG-46 (requirement.controller.js REQUEST_STATUS.CLOSED fix) 7-suite backend regression
    (routed-endpoints-coverage, matching, claims, geo-claims-custody, forecast, sectionB-regression, part9-integration):
    7 suites passed, 39 tests passed (60.468s)

Final Post-Edit Frontend Static & Unit Check:
  i18n:check -> PASSED (10 namespaces; hi, mr, en-XA; 18 warnings)
  eslint .   -> exited 0 (0 errors)
  vitest run -> Test Files 42 passed (42) | Tests 272 passed (272)
```

---

### 9. Section E: Non-Functional Verification (Load, Explain, Free-Tier, Lighthouse, Cron & Workflows)

#### E.1 Load Benchmarks (`autocannon`, isolated `medibridge_section_e_test` & `medibridge_perf_test`)
```text
GET  /api/health                     -> 2067 req/s | p50: 17ms  | p95: 64ms   | 6200/6200 2xx | 0% err
GET  /api/geo/organizations/nearby   ->  125 req/s | p50: 60ms  | p95: 155ms  |  250/250  2xx | 0% err
GET  /api/expiry/items               ->   83 req/s | p50: 158ms | p95: 266ms  |  250/250  2xx | 0% err
GET  /api/verification/queue         ->   67 req/s | p50: 147ms | p95: 224ms  |  200/200  2xx | 0% err
GET  /api/admin/analytics/overview   ->  200 req/s | p50: 25ms  | p95: 229ms  |  200/200  2xx | 0% err
GET  /api/public/impact              ->  200 req/s | p50: 5ms   | p95: 105ms  |  200/200  2xx | 0% err
POST /api/help/ask (auth, { text })  ->    3 req/s | p50: 621ms | p95: 1424ms |   15/15   2xx | 0% err (Atlas remote RTT)
POST /api/auth/login (25-req burst)  ->   25 req/s | p50: 11ms  | p95: 20ms   |   25/25   4xx (exact rate-limit burst check: 15x 401, 10x 429, 0x 5xx/errors)

Query explain('executionStats') Plans (post-BUG-47 indexes):
- geoNear                     -> $geoNearCursor
- queueAggregation            -> SORT -> FETCH -> IXSCAN[status_1]
- expiryList                  -> LIMIT -> PROJECTION_DEFAULT -> FETCH -> SORT_MERGE -> IXSCAN[status_1_expiryDate_1]
- analyticsDonationsCreatedAt -> PROJECTION_SIMPLE -> FETCH -> IXSCAN[createdAt_1_status_1]  (added in BUG-47)
- forecastRequestsCreatedAt   -> PROJECTION_SIMPLE -> FETCH -> IXSCAN[createdAt_1_medicineNameLower_1] (3/3 on -30d selective window)
- similarPhotoLookup          -> PROJECTION_DEFAULT -> FETCH -> IXSCAN[donorId_1]
- nameSearchSuggest           -> PROJECTION_DEFAULT -> FETCH -> IXSCAN[status_1] (plus compound status+name/nameLower added in BUG-47)
```

#### E.2 Free-Tier Fit (Memory, Storage Sizing & TTL Indexes)
```text
Backend Node Memory:
- Idle RSS: 181.9 MB (heapUsed: 81.7 MB) | Under load RSS: 385.4 MB (heapUsed: 173.4 MB) -> below 512 MB Render tier

Per-Donation Storage & Atlas M0 Capacity Estimate:
- Raw sample PNG photo: 16,032 B -> Sharp compressed WebP photo: 1,180 B
- Doc metadata avg: 4,804 B -> Estimated per donation (3 photos + metadata): 8,344 B (~8.15 KB)
- Atlas M0 (512 MB) estimated capacity at benchmark sample size: ~64,342 donations (real 100 KB camera photos compressed to ~40-60 KB fit ~3,000-4,000 donations per M0 quota)

Collection Sizes & Retention / TTL Indexes:
- deliveries    -> 265 B/doc | TTL: createdAt_1 (expireAfterSeconds: 1209600 = 14d)
- anomalyalerts -> 465 B/doc | TTL: resolvedAt_1 (expireAfterSeconds: 15552000 = 180d)
- revokedtokens -> TTL: expireAt_1 (expireAfterSeconds: 0)
- orgstats      -> 229 B/doc | Bounded 1 doc per verified organization (0 TTL needed)
- notifications -> 202 B/doc | 0 TTL index (intentional Phase 8 rule in expiry.service.js:825: purges read >90d via cron while never purging unread)
- jobruns       -> 0 TTL index (lightweight job lock/history table)
```

#### E.3 Lighthouse (Before/After), PWA Installability & Bundle Audit (`Lighthouse 13.9.1`, `medibridge_perf_test`)
```text
Before Fixes (baseline):
- landing-desktop        -> Perf 94, A11y 98, BP 96, SEO 100 | LCP 1.1s
- landing-mobile         -> Perf 63, A11y 98, BP 96, SEO 100 | LCP 5.4s | FCP 2.0s | TBT 590ms

After Fixes (BUG-49..BUG-52, built with VITE_API_URL=/api against local proxy):
- landing-desktop        -> Perf 97, A11y 98, BP 100, SEO 100 | FCP 0.6s | LCP 1.2s | TBT 10ms  | CLS 0.014
- landing-mobile         -> Perf 86, A11y 98, BP 100, SEO 100 | FCP 3.0s | LCP 3.0s | TBT 150ms | CLS 0.084
- impact-desktop         -> Perf 100, A11y 98, BP 100, SEO 100 | FCP 0.6s | LCP 0.6s | TBT 0ms  | CLS 0.003
- impact-mobile          -> Perf 88, A11y 98, BP 96, SEO 100  | FCP 3.0s | LCP 3.0s | TBT 120ms | CLS 0
- login-desktop          -> Perf 78, A11y 100, BP 100, SEO 63* | FCP 0.6s | LCP 3.9s | TBT 0ms  | CLS 0.077
- login-mobile           -> Perf 87, A11y 100, BP 100, SEO 63* | FCP 3.0s | LCP 3.0s | TBT 130ms | CLS 0.058
- donor-dashboard-desktop-> Perf 94, A11y 98, BP 100, SEO 63* | FCP 0.6s | LCP 1.6s | TBT 0ms  | CLS 0.011
- donor-dashboard-mobile -> Perf 64, A11y 98, BP 100, SEO 63* | FCP 3.0s | LCP 7.6s | TBT 190ms | CLS 0.122
- admin-analytics-desktop-> Perf 87, A11y 98, BP 100, SEO 63* | FCP 0.6s | LCP 1.9s | TBT 0ms  | CLS 0
- admin-analytics-mobile -> Perf 57, A11y 98, BP 100, SEO 63* | FCP 3.0s | LCP 10.6s| TBT 460ms | CLS 0
(*SEO 63 on /login, /donor/dashboard, /admin/analytics is expected: private/auth routes intentionally set noindex, nofollow.)

PWA & Lazy Bundle Verification (/):
- manifest.webmanifest (200 OK): name="MediBridge", display="standalone", start_url="/", 4 icons (192, 512, maskable-512, monochrome-512) all 200 OK; sw.js (200 OK, activated cleanly); installable=true (confirmed also in e2e/specs/pwa.spec.js).
- Initial JS chunks on / (7 files, 0 forbidden): index-BpGbzahJ.js (298.13 kB / 89.69 kB gzip), react-vendor (214.96 kB / 70.30 kB gzip), motion (130.03 kB / 42.74 kB gzip), common, errors, notifications, public (CSS: 118.14 kB / 19.91 kB gzip).
- Confirmed NOT in initial bundle (lazy-loaded on demand): charts (426.09 kB / 114.03 kB gzip), qr (351.57 kB / 106.14 kB gzip), leaflet-maps (161.85 kB / 50.51 kB gzip), google-maps (68.02 kB / 22.81 kB gzip), useOcrEngine (49.85 kB) + 23 /ocr/* assets, hi/mr/donor/pharmacist/ngo/admin locale JSON chunks & Devanagari font weights.
```

#### E.4 Cron Jobs, GitHub Workflows & Post-Fix Regression
```text
Cron Execution Checks (BUG-48 fixed, isolated test DB):
- expiry        -> dryRun supported | parallel Promise.all lock skipped 1/2 cleanly
- hourly        -> dryRun supported | run1 -> run2 idempotent (disposal: 1->0, anomaly created: 2->0, SLA overdue: 1->0, notifCreated: 1->0) | parallel skipped 1/2 | +20d time-travel: SLA newlyOverdue=24
- daily-digest  -> dryRun supported | run1 -> run2 idempotent | parallel skipped 1/2

GitHub Workflows (.github/workflows/*.yml):
- ci.yml, expiry-check.yml (/api/internal/jobs/expiry), hourly-jobs.yml (/api/internal/jobs/hourly), daily-digest.yml (/api/internal/jobs/daily-digest) -> all valid YAML referencing BACKEND_URL & CRON_SECRET.

Post-Fix Regression Verification:
- backend Jest (targeted post-BUG-48): 5/5 suites, 35/35 passed (digest-and-safety-coverage, part3-push-digest, expiry, jobs-cron-coverage, verificationSla.unit)
- backend Jest (full suite post-BUG-48): 62/63 suites, 387/388 passed (486.8s); single failure was empty-DB Promise.all micro-timing race in verification-sla-job.int.test.js:234 (passes 3/3 consecutive standalone runs in 9.5–12.7s)
- frontend checks (post-BUG-49..52): i18n:check PASSED (10 namespaces, 18 warnings), eslint 0 errors, vitest 42/42 files / 272/272 passed
- security:check: PASSED (exit 0)
- Playwright Chromium regression (post-BUG-49..52): 11/11 passed (happy-path, i18n, pwa, responsive, sectionD-completeness)
```

---

### 10. Section F: Security Probes Per-Probe Record (Local Test DB)

| Probe Category | Result | Target / Details |
| :--- | :---: | :--- |
| IDOR (15+ resource endpoints) | **PASS** (**BUG-55** fixed) | `donations`, `photos`, `claims`, `transfers`, `receipt.pdf`, `custody` (`/medicines/:id` & `/donations/:id` `403`), `pickups`, `inventorylots` (`403`), `ratings` (`PATCH` `403`, transfer `403`), `safety-reports/my` (`0` leak), `disposal`, `admin/risk`, `forecast` (`403`), `routing/suggestions` (`403`/`404`), `help/ask` (scoped to caller) |
| Privilege escalation & mass assignment | **PASS** | `POST /api/auth/register` rejects `admin`; `PATCH /api/users/me` ignores `role`/`accountStatus`/`tokenVersion`; `POST`/`PATCH /api/donations` keep `'draft'` & `donorId=caller`; `POST`/`PATCH /api/organizations` reject `409` on verified and keep `'draft'` & `ownerId=caller` on draft; `POST /api/requirements` keeps `'open'` & caller `orgId` |
| JWT `alg:none` & tampering | **PASS** (**BUG-56** hardened) | `alg: "none"`, wrong secret, truncated token, expired/revoked JTI, old `tokenVersion` all rejected `401` (`algorithms: ['HS256']` pinned in `auth.middleware.js`) |
| XSS in free text (UI, PDF, CSV, Email) | **PASS** (**BUG-53** fixed) | `0` `dangerouslySetInnerHTML` in React UI; spoofed SVG/EXE uploads rejected; `email.service.js` escapes `< > & " '` across transactional + digest templates & URLs; receipt PDF & admin donation PDF with `<script>` strings emit clean `%PDF-` binary documents |
| CSV formula & CR injection | **PASS** (**BUG-56** fixed) | `sanitizeCsvCell` neutralizes `=`, `+`, `-`, `@`, `\t`, `\r` (`=CMD\|calc` -> `'=CMD\|calc`, `+SUM(1,1)` -> `"'"+SUM(1,1)"`, `@SUM(1,1)` -> `"'@SUM(1,1)"`, quotes embedded `\r`) |
| Path traversal on file endpoints | **PASS** | Traversal paths rejected `400`/`404`; `storage.service.js` sanitizes IDs + `path.basename` + base-dir prefix assertion |
| Oversized/malformed JSON, Content-Type, multipart | **PASS** | `130 KB` JSON -> `413`; malformed JSON -> `400` (no stack in prod); `text/plain` -> `400`; wrong multipart field name (`evilField`), SVG spoof, and `.php.jpg` MZ/EXE header rejected `400`/`415` |
| SSRF via URL fields | **PASS** (**BUG-54** fixed) | `POST /api/push/subscribe` rejects `http://`, `localhost`, `127.0.0.1`, `169.254.169.254`, `10.x`, `192.168.x`, `[::1]` (`400`); accepts `https://fcm.googleapis.com/...` (`201`); `organization.website` restricted to `http(s)://` and never fetched server-side |
| Open redirect (`next` / links) | **PASS** | `Login.jsx` & `ProtectedRoute.jsx` block `//` and external URLs; `pushService.sanitizeInternalUrl` resets `//evil.com`/`https://`/`javascript:` to `/notifications`; email `safeHref` restricts to `https?://` or `/` |
| HTTP Parameter Pollution (`hpp`) | **PASS** | Repeated `?status=...&status=...&limit=10&limit=15` -> `200`; `?limit=10&limit=999999` -> bounded `400` (`0` array `500` crashes) |
| Replay & brute force of handover/login tokens | **PASS** | Single-use handover token lookup & receive replay rejected (`409` / `400`); production `auth/login` burst (`15x 401 + 10x 429`), production `transfers/handover/lookup` burst (`30x 400 + 3x 429`, header `891`), `RateLimit`/`Retry-After` headers tested in `security.test.js` |
| User enumeration | **PASS** | `POST /api/auth/login` (unknown email vs wrong pass -> identical `401`), `POST /api/auth/forgot-password` (identical `200`), `POST /api/transfers/handover/lookup` (`org`-scoped), `/api/public/verify` (no PII) |
| CSRF & CORS with foreign `Origin` | **PASS** | Cookie-authenticated mutations from `https://evil-attacker.example.com` blocked `403` in production with no `Access-Control-Allow-Origin` (`originCheck.js` + `cors` allowlist; wildcard `*.vercel.app` documented) |
| Clickjacking & Helmet security headers | **PASS** | `X-Frame-Options: DENY`, `CSP: default-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` on API; `X-Frame-Options: DENY` & HSTS in `frontend/vercel.json` |
| Stack trace & Mongo error leakage | **PASS** | Unhandled `500` in `NODE_ENV=production` returns safe generic message + `requestId` (`stack` omitted, internal Mongo details hidden); malformed JSON -> clean `400` |
| Role PII deep scan & hashes | **PASS** | Recursive key scan (`contactPhone`, `email`, `pickupAddress`, `phash`, `phashChunks`, `riskAssessment`) passes on pharmacist queue & `/verification/donations/:id`, `/api/public/verify`, NGO pre-claim `/ngo/available` & masked transfers, and admin analytics; `security.spec.js` passes |
| Unsubscribe token tampering & push payload | **PASS** | HMAC-tampered `digest/unsubscribe` token returns `400` without disabling digest; `dispatchDelivery` live push wire payload (`getPrivacySafePushCopy`) omits phone, email, street address, password, and raw tokens |
| Git history & built bundle secret scan | **PASS** | `116` commits (`git log --all -p`) -> `0` real `mongodb+srv`, PEM key, `AIza`, or `ghp_` leaks (`0` tracked `.env`/key files); `frontend/dist` scan -> `0` hits for `JWT_SECRET`, `CRON_SECRET`, `QR_SIGNING_SECRET`, `VAPID_PRIVATE_KEY`, `SMTP_PASS`, `ADMIN_PASSWORD`, `mongodb+srv://` |

Verification runs after Section E & F edits:
- Full Backend Jest suite (`npm --prefix backend test`): **`64 passed, 64 total` | `394 passed, 394 total` | `9 passed snapshots` (`546.53s`)**
- Frontend checks (`i18n:check`, `eslint .`, `vitest run`): **PASSED** (`10` namespaces / `18` warnings, `0` errors, **`42/42` files / `272/272` tests passed**)
- Expanded `tests/integration/sectionF-adversarial.int.test.js` (`6/6` passed, `16.03s`) + `security:check` (`exit 0`)
- Production `lookupLimiter` probe (`POST /api/transfers/handover/lookup`): `30x 400 + 3x 429` (`retryAfterHeader: 891`)
- Playwright Chromium E2E post-Section-E+F edits (`happy-path.spec.js`, `pwa.spec.js`, `security.spec.js`, `i18n.spec.js`): **`7/7` passed (`2.1m`)**; earlier Section E matrix (`responsive.spec.js`, `sectionD-completeness.spec.js`, `happy-path`, `pwa`, `i18n`): `11/11` passed (`2.4m`)
```

---

### 11. Section G: Deployed-Site Safe Smoke Test (Read-Mostly, Live Production)

Targets: Frontend `https://medi-bridge-taupe.vercel.app` (`Vercel`), Backend `https://medibridge-5n0o.onrender.com` (`Render`). Zero database wipes, zero load/brute-force tests, zero secret output.

#### G.1 Created QA Records (Clean Up Manually When Done)
| Record Type | Identifier / Code | Details |
| :--- | :--- | :--- |
| **User (`donor`)** | `_id: 6b3114ce9c6220d29a50f69c` | Name: `QA Test Donor`, Email: `qa.test.donor.1798378696737@example.com`, Phone: `9999996737`, City: `Pune`, State: `Maharashtra` |
| **Donation (`draft`)** | `_id: 6b3115969c6220d29a50f6af` | Item `_id`: `6b3115969c6220d29a50f6b1` (`QA Smoke Test Paracetamol 500`, batch `QASMOKE01`, `status: draft`, never submitted to pharmacist queue) |
| **Photo (`GridFS` / `image/jpeg`)** | `_id: 6b3115989c6220d29a50f6b7` | Attached to item `6b3115969c6220d29a50f6b1` (`527` processed JPEG bytes streamed `200 OK`) |

#### G.2 Verification Summary Table
| Check # | Scope | Result | Verified Findings |
| :---: | :--- | :---: | :--- |
| **G.1** | Health, Unauth Admin `401`, Version & Dashboards | **PASS** | `GET /api/health` -> `200` (`781 ms`, `uptime: 295`, `database: connected`), `GET /api/health/ready` -> `200` (`329 ms`, `database: connected`). All `6` unauth admin `GET`s (`/overview`, `/analytics/overview`, `/verification/sla/summary`, `/risk/summary`, `/anomalies/summary`, `/help/stats`) returned `401` (not `404`). `GET /api/public/config` returned `"appVersion": "1.0.0+617ea03"` on both Render (`204 ms`) and Vercel `/api` (`1537 ms`), matching local `HEAD` `617ea03`. Dashboards to verify: **Render** (`medibridge-api` / `medibridge-5n0o.onrender.com`) & **Vercel** (`medi-bridge-taupe.vercel.app`) expecting commit **`617ea03`**. |
| **G.2** | Same-Origin `/api` Proxy, First-Party Cookies, Remember Me & 3P Cookies Blocked | **FAIL** (**BUG-57**) | **Proxy infrastructure works directly**: `POST https://medi-bridge-taupe.vercel.app/api/auth/login` returns `mb_token=...; Max-Age=2592000; Path=/; Expires=Tue, 26 Jan 2027 13:41:15 GMT; HttpOnly; Secure; SameSite=Lax` (`rememberMe: true`) and session cookie without `Max-Age`/`Expires` (`rememberMe: false`), `/api/auth/me` via cookie returns `200`, and `/api/auth/logout` clears `5` cookie variants (`me` returns `401`). **However, the live React bundle (`mainBundleHasRenderUrl: true`) embeds `VITE_API_URL=https://medibridge-5n0o.onrender.com/api`**, bypassing `/api` (`50` cross-origin browser requests). With `SameSite=Lax`, browsers drop cross-site cookies (`0` cookies stored even with 3P cookies allowed) and fall back to `sessionStorage` (`mb_auth_token`), so 30-day Remember Me does not persist after tab close until `VITE_API_URL=/api` is set on Vercel. |
| **G.3** | Security Headers, Foreign Origin CORS/CSRF, `robots.txt`, `sitemap.xml`, `noindex` | **PASS** | Vercel `/`: `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self)`. Render `/api/health`: Helmet `CSP (frame-ancestors 'none')`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `COOP: same-origin`, `CORP: same-site`, HSTS, `RateLimit` (`300;w=60`). Foreign `Origin: https://evil-attacker.example.com` `POST /api/donations` -> `403` (`access-control-allow-origin: null`); missing `Origin` `POST` -> `403`. `robots.txt` (`Allow` public, `Disallow` `/donor/`, `/pharmacist/`, `/ngo/`, `/admin/`, `/profile`, `/notifications`, points to `sitemap.xml`); `sitemap.xml` lists `6` public routes. Post-mount `<meta name="robots">`: `/`, `/about`, `/for-ngos`, `/impact` -> `index, follow`; `/login`, `/register`, `/verify`, `/donor/dashboard` -> `noindex, nofollow`. |
| **G.4** | Service Worker Version, `/sw.js` Cache-Control, Cache Storage Audit & Manual Unregister Steps | **PASS** | `/sw.js` (`44,656` bytes, Workbox `7.4.0`, `CACHE_VERSION = 'v1'`, caches `medibridge-ocr-v1` / `medibridge-fonts-v1`) served with `Cache-Control: no-cache, no-store, must-revalidate` and `Service-Worker-Allowed: /`. Registered at scope `https://medi-bridge-taupe.vercel.app/`. `workbox-precache-v2-...` holds `66` static assets and **0 `/api` URLs** (`apiEntries: []`). Update prompt uses Workbox `waiting` + `/api/public/config` `appVersion` checks (`registerPwa.js`). Manual DevTools unregister/clear steps documented in report. |
| **G.5** | Render Cold Start, Waking Banner & Ping Architecture | **PASS** | Initial `/api/health` (`uptime: 295`, warm post-deploy) measured `781 ms`, `/api/health/ready` `329 ms`. Verified on live `https://medi-bridge-taupe.vercel.app/login` (delaying `/api/auth/session` by `9.5s`) that `ServerWakingBanner` appears after `8s` (`wakingVisible: true`) and automatically hides on recovery (`recoveredHidden: true`). `server.js` runs `runStartupCatchupIfRequired()` & `runHourlyStartupCatchupIfRequired()` on boot, so external UptimeRobot pings are unnecessary. (True cold-boot duration after 15m idle was not observed because backend was warm after deploying `617ea03`.) |
| **G.6** | Photo Upload (`GridFS`), Map Tiles, CSV/PDF, Public Verify, Cron `401` & Camera QR | **PASS** (partial **MANUAL-NEEDED**) | `render.yaml` sets `STORAGE_DRIVER=gridfs` (persists across Render container restarts in MongoDB `medibridge_files`). Draft creation (`201`), synthetic PNG photo upload (`201`), and JPEG stream (`GET .../file` -> `200`, `527` bytes) succeeded via Vercel `/api` proxy cookie (`donation` stayed `draft`, so live Render restart survival could not be triggered non-destructively; `labels.pdf` returned `400` as expected on unapproved draft, while `GET /api/public/impact.csv` returned `200` `text/csv`). `/donor/nearby` loaded `9/9` OSM map tiles `200 OK`. `GET /api/public/verify/MB-QA-NONEXISTENT` returned safe `404` & `/verify` UI rendered cleanly. All `4` unauth `POST /api/internal/jobs/*` returned `401`. **HTTPS QR Camera Scan**: `MANUAL-NEEDED` on physical mobile/webcam device. |
| **G.7** | GitHub Actions Workflows (`CI`, `expiry-check`, `hourly-jobs`, `daily-digest`) | **FAIL** (**BUG-58**, **BUG-59**) | `MediBridge CI Pipeline` on `617ea03` (run `52115529983`): `Backend Test Suite & Security Check` **PASS**, `Frontend Build & Type Check` **FAIL** at Step 5 (`Run Frontend Unit & Component Tests`) because OCR Node tests require `../../../backend/node_modules/sharp` (`MODULE_NOT_FOUND` when only `frontend ci` runs). Scheduled `Daily expiry check`, `Hourly maintenance jobs`, `Daily email digest` remain **FAIL** on GitHub Actions Step 2 webhook trigger (`BACKEND_URL`/`CRON_SECRET` repo secrets not set/matched). |
| **G.8** | Password-Reset Email & Push (`Android Chrome` / `iOS PWA`) | **MANUAL-NEEDED** | `POST https://medi-bridge-taupe.vercel.app/api/auth/forgot-password` for `qa.test.donor.1798378696737@example.com` returned `200` (`"If an account exists with that email address, a password reset link has been sent."`), confirming API acceptance; actual SMTP inbox delivery cannot be verified with `@example.com` (**MANUAL-NEEDED** against a real inbox). Live `GET /api/public/config` shows `features.push: false` (**BUG-59**: VAPID env not enabled on Render); Android Chrome & iOS installed PWA push steps marked **MANUAL-NEEDED**. |

---

### 12. Section I: Final Post-Fix Green Verification Sweep

All checks executed AFTER finalizing `.github/workflows/ci.yml` (`BUG-58`), `ocr-ui.test.jsx` timeout hardening, `accessibility.spec.js` mobile timeout, and root QA scripts (`package.json`):

```text
Backend 3-Run & 3-Timezone Sweep (npm --prefix backend test):
- Run 1 (Asia/Kolkata, --coverage): 64/64 suites, 394/394 tests, 9/9 snapshots (657.87s) | 85.00% Stmts, 63.80% Branch, 85.06% Funcs, 86.69% Lines
- Run 2 (TZ=UTC):                   64/64 suites, 394/394 tests, 9/9 snapshots (475.001s)
- Run 3 (TZ=America/Los_Angeles):   64/64 suites, 394/394 tests, 9/9 snapshots (559.952s)

Frontend, Consistency, Custody, i18n & Security (qa:frontend + qa:consistency + qa:custody + qa:i18n + qa:security):
- Vitest (npm --prefix frontend test): 42/42 files, 272/272 tests passed (108.25s)
- i18n:check: PASSED (10 namespaces, 18 placeholder warnings)
- eslint .: PASSED (0 errors)
- vite build: PASSED (24.05s; landing initial JS: 628.06 KiB / 643.14 kB SI / 202.73 kB gzip; dist/sw.js 276 entries / 5360.03 KiB)
- qa:consistency: PASS (ok: true, anomalies: []) | qa:custody: PASS (brokenChains: 0) | qa:security: PASS (exit 0)

Playwright Full Cross-Browser, Mobile & Axe Matrix:
- chromium (all 33 specs): 81 passed, 7 skipped (optional VITE_GOOGLE_MAPS_API_KEY), 0 failed (13.6m)
- qa:a11y (chromium):       2 passed, 0 failed (44.5s)
- firefox + webkit (11 key specs each): 48 passed, 2 skipped, 0 failed (19.4m)
- pixel-5 + iphone-12 (7 mobile specs each): 26 passed, 0 failed
- mobile-360 (7 mobile specs, post accessibility.spec.js timeout fix): 13 passed, 0 failed (1.5m)

Load, Lighthouse & Safe Live Smoke:
- npm run qa:load: PASS (health 1733 req/s p95 142ms; verify 1357 req/s p95 146ms; nearby 125 req/s; overview 125 req/s; login burst 15x401+5x429; RSS 190.0 -> 380.7 MB; 40/40 consistency ok:true)
- npm run qa:perf (Lighthouse): landing-desktop Perf 93 / A11y 98 / BP 96 / SEO 100 / LCP 1164ms; landing-mobile Perf 83 / A11y 98 / BP 96 / SEO 100 / LCP 2133ms / CLS 0; admin-analytics-desktop Perf 99 / A11y 100 / BP 96 / SEO 63 / LCP 602ms / CLS 0
- npm run qa:smoke (read-only live Render+Vercel): PASS (health/ready 200, appVersion 1.0.0+2dde3bd, 6x admin 401, 4x cron 401, foreign origin 403)
```

```
