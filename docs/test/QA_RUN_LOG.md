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
| Lighthouse Perf & Accessibility (`npm run qa:perf`) | **PASS** | Exited `0`; Desktop Perf `94`/`99`, A11y `98`/`98`, Mobile Perf `63` (LCP `5396ms`), A11y `98` | Reports updated under `docs/test/lighthouse/` |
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
