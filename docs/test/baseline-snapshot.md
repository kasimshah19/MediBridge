# MediBridge Phase B Section A — "Before" Baseline Snapshot

**Captured:** 2026-12-26 (`Asia/Kolkata`) BEFORE any Phase B fixes or coverage test additions.  
**DB Safety:** All test runs and DB scripts ran against ephemeral isolated test databases (`MongoMemoryReplSet` / `MongoMemoryServer` with DB names `medibridge_test` / `medibridge_scripts2_test` / `medibridge_scripts3_test`). `.env` live Atlas URI was NEVER modified or probed with destructive scripts.

---

## 1. Backend 3-Run Flakiness Baseline (`npm --prefix backend test`)

| Run | Suites | Tests | Snapshots | Duration | Result |
|---|---|---|---|---|---|
| Run 1 / 3 | `59 passed, 59 total` | `375 passed, 375 total` | `9 passed, 9 total` | `501.972 s` | **PASS** |
| Run 2 / 3 | `59 passed, 59 total` | `375 passed, 375 total` | `9 passed, 9 total` | `498.049 s` | **PASS** |
| Run 3 / 3 | `59 passed, 59 total` | `375 passed, 375 total` | `9 passed, 9 total` | `708.023 s` | **PASS** |

**Flakiness Verdict:** **0 flaky failures** across 3 consecutive runs (`3 × 59 = 177` suite executions, `3 × 375 = 1,125` test executions).

---

## 2. Frontend Baseline (`test`, `lint`, `i18n:check`, `build`)

- **`npm --prefix frontend test`** (Vitest): **PASS** — `41` test files passed (`41`), `268` tests passed (`268`), `75.52s`.
- **`npm --prefix frontend run lint`** (ESLint): **PASS** — `0` errors (`190` warnings, primarily `no-unused-vars` / `react-hooks/exhaustive-deps`).
- **`npm --prefix frontend run i18n:check`**: **PASS** — Passed across `10` namespaces (`hi`, `mr`, `en-XA`) and `ERROR_CODES` (`18` warnings for identical technical placeholders/strings).
- **`npm --prefix frontend run build`** (`prebuild` `ocr:assets` + `vite build` + `VitePWA` `injectManifest`): **PASS** (`16.00s`).
  - **PWA Service Worker:** `dist/sw.mjs` (`27.87 kB`, gzip `9.26 kB`), `273` precache entries (`5360.51 KiB`).
  - **OCR Prebuild Assets (`public/ocr/`):** `worker.min.js`, `18` core files, `eng.traineddata.gz` (`2883.7 KB`), `hin.traineddata.gz` (`1357.1 KB`), `mar.traineddata.gz` (`1920.1 KB`).
  - **Bundle Totals (`frontend/dist/assets/`):** `234` JS files (`4,551.21 KiB` raw JS across all chunks), `135.16 KiB` CSS (`index-DAuhs7HO.css` `122.80 kB` / `20.56 kB` gzip + `leafletSetup-CIGW-MKW.css` `15.61 kB` / `6.46 kB` gzip), `624.76 KiB` fonts (`@fontsource/noto-sans-devanagari`), `337.32 KiB` WebP images.
  - **Landing Page Initial JS (`dist/index.html` `<script>` + `<link rel="modulepreload">`):**
    - `index-BUtB_MBV.js`: `324.60 kB` raw (`97.94 kB` gzip)
    - `react-vendor-Dr3J-wyw.js`: `182.45 kB` raw (`60.14 kB` gzip)
    - `motion-DqSvGqN6.js`: `131.00 kB` raw (`43.25 kB` gzip)
    - `charts-Cl6gul6b.js`: `429.58 kB` raw (`115.38 kB` gzip) *(baseline observation: `charts` chunk is emitted as a top-level `modulepreload` in `dist/index.html`)*
    - **Landing Initial JS Total:** **`1,067.63 kB` (`1,042.61 KiB`) raw / `316.71 kB` gzip**.

---

## 3. Security, Custody, Consistency, Geo & Dependency Audit Baseline

- **`npm --prefix backend run security:check`**: **PASS** (Exit `0`; zero `.env`, keys, or uploaded media tracked).
- **`npm --prefix backend run custody:verify`** (isolated `MongoMemoryServer`): **PASS** (Exit `0`; **BLOCKED** against `.env` live Atlas URI under Rule A).
- **`npm --prefix backend run qa:consistency`** (`TEST_MONGODB_URI` isolated): **PASS** (Exit `0`, `anomalies: []`; **BLOCKED** against `.env` live Atlas URI under Rule A).
- **`npm --prefix backend run geo:check`**: **PASS** (Exit `0`) when DB collections/indexes are synced (`$geoNearCursor` verified); **FAIL** (`ns does not exist: test.organizations`) on a fresh empty DB without `syncDatabaseCollections()`.
- **Other Script Findings:**
  - `npm --prefix backend run backfill:inventory` **FAILS (Exit 1)** with `SyntaxError: The requested module '../config/db.js' does not provide an export named 'disconnectDB'`.
  - `npm --prefix backend run verify:phase6` **FAILS (Exit 1)** at Step 2 with `TypeError: res5km.map is not a function` (`backend/src/scripts/verifyPhase6.js:157`).
- **`npm --prefix backend audit --omit=dev`**: **1 moderate** vulnerability (`axios` `1.0.0 - 1.21.1` `GHSA-26pv-57r2-4g6r`, fix available via `npm audit fix`).
- **`npm --prefix frontend audit --omit=dev`**: **2 vulnerabilities** — **1 moderate** (`axios` `GHSA-26pv-57r2-4g6r`), **1 high** (`zod <4.6.6` `GHSA-mrhx-c7xc-m3w5`, requires `--force` breaking upgrade to `zod@4.6.7`).

---

## 4. Backend Coverage Baseline (`npm --prefix backend test -- --coverage`)

- **Overall Total:** **82.74%** Statements (`10,822/13,079`) | **61.71%** Branches (`7,372/11,945`) | **81.34%** Functions (`1,221/1,501`) | **84.41%** Lines (`10,475/12,409`).
- **Business-critical files (`services`, `middleware`, `state machines`, `jobs`) < 70% line coverage:**
  1. `src/jobs/expiry.job.js` — **0%** (unloaded by tests)
  2. `src/services/geocoding.service.js` — **0%** (empty 1-line Phase 6 stub; real geocoding lives in `controllers/geocode.controller.js`)
  3. `src/jobs/notification.job.js` — **43.33%** lines (`13/30`), `30%` branches, `28.57%` functions
  4. `src/services/digest.service.js` — **66.66%** lines (`78/117`), `50%` branches, `62.5%` functions
  5. `src/services/abuseReport.service.js` — **69.94%** lines (`121/173`), `50.2%` branches, `77.77%` functions
- *(Additional files < 70% outside services/middleware/jobs: `src/i18n/digestDictionaries.js` 12.82%, `src/config/db.js` 15.38%, `src/controllers/health.controller.js` 27.27%, `src/scripts/qaMyDonations.js` 27.5%, `src/validators/abuseReport.validator.js` 37.5%, `src/controllers/notification.controller.js` 41.17%, `src/scripts/backfillForecast.js` 41.3%, `src/routes/internal.routes.js` 50%, `src/controllers/adminRisk.controller.js` 54.9%, `src/controllers/expiry.controller.js` 56%, `src/scripts/backfillMedicineKeys.js` 56.52%, `src/controllers/ngo.controller.js` 58.33%, `src/controllers/push.controller.js` 59.09%, `src/controllers/medicine.controller.js` 59.3%, `src/validators/admin.validator.js` 62.5%, `src/utils/logger.js` 63.63%, `src/scripts/backfillPhash.js` 64.7%, `src/validators/donation.validator.js` 66.66%, `src/controllers/claim.controller.js` 69.13%, `src/controllers/requirement.controller.js` 69.15%; plus unloaded empty stub `src/controllers/request.controller.js`.)*
