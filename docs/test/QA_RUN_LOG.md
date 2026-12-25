# MediBridge Phase B Stabilization & QA Run Log

**Date:** 2026-12-25 (`Asia/Kolkata`)  
**Scope:** End-to-end verification pass following AI Assist Pack, Real-world Pack, and Verification Governance / SLA (Phase A). Executed strictly against isolated ephemeral test databases (`medibridge_test`, `medibridge_load_test`, `medibridge_e2e_test`, `medibridge_perf_test`) with all secrets redacted. Zero production data touched; nothing pushed.

---

## Section Verification Matrix

| Section | Status | Summary Result | Evidence / Notes |
| :--- | :---: | :--- | :--- |
| Backend Jest Unit & Integration Suites (`npm --prefix backend test`) | **PASS** | `59/59` suites, `375/375` tests, `9/9` snapshots (`0` failed, `443.7s`) | Executed on `8df4fc8` (zero `backend/src/` or `backend/tests/` edits afterwards) |
| Load, Rate-Limit, Sharp Sizing, Index `explain()` & Consistency (`npm run qa:load`) | **PASS** (after **BUG-25** fix) | Exited `0`; `consistency.ok = true` (`40` donations/medicines/verifications, `14` orgStats, `0` anomalies) | Initial run failed (`exit 1`) on `ORPHAN_VERIFIED_MEDICINE` in `qaLoadAndExplain.mjs` (`BUG-25`); fixed & re-verified |
| Backend & Frontend Security Hygiene (`npm --prefix backend run security:check`) | **PASS** | Exited `0` (no `.env`, secrets, or uploaded media tracked in git) | Executed on updated workspace |
| Frontend i18n Integrity (`npm --prefix frontend run i18n:check`) | **PASS** | Exited `0` across `10` namespaces (`hi`, `mr`, `en-XA`) and `ERROR_CODES` (`18` intentional placeholder warnings) | Zero missing keys or placeholders |
| Frontend ESLint (`npm --prefix frontend run lint`) | **PASS** | Exited `0` (`0` errors; unused-var/react-hooks warnings only) | Clean across `src/` & tests |
| Frontend Vitest Unit Suite (`npm --prefix frontend test`) | **PASS** | `41/41` files, `268/268` tests passed | Re-run after **BUG-26** & **BUG-27** fixes |
| Frontend Production & PWA Build (`npm --prefix frontend run build`) | **PASS** | Exited `0` (`vite build` + `dist/sw.js`, `273` precache entries) | Re-run after **BUG-26** & **BUG-27** fixes |
| Playwright E2E Chromium Matrix (`npm --prefix e2e test -- --project=chromium`) | **PASS** (after **BUG-26**–**BUG-29** fixes) | **`77 passed, 7 skipped, 0 failed`** (`10.6m`) across all `32` `.spec.js` files | `7` skipped are optional `VITE_GOOGLE_MAPS_API_KEY` tests when Leaflet default is active (verified intentionally via `test.skip`) |
| Lighthouse Perf & Accessibility (`npm run qa:perf`) | **PASS** | Exited `0`; Desktop Perf `94`/`99`, A11y `98`/`98`, Mobile Perf `63` (LCP `5396ms`), A11y `98` | Reports updated under `docs/test/lighthouse/` |
| Production Dependency Audit (`npm audit --omit=dev`) | **FAIL (Maint.)** (**BUG-30**) | Backend: `1` moderate (`axios`); Frontend: `1` moderate (`axios`), `1` high (`zod < 4.6.6`) | No breaking `--force` upgrade performed during freeze; logged in [BUGS.md](BUGS.md) |
| Standalone Live Atlas CLI (`qa:consistency`, `custody:verify`) | **BLOCKED (Safety Rule A)** | Not run against `.env` production Atlas URI per ground rule `"TEST DATABASE ONLY"` | Covered via `runConsistencyCheck` & `verifyChain` on `MongoMemoryReplSet` (`qa:load` & `59/59` Jest suites) |

---

## Trimmed Command Outputs (Secrets Redacted)

### 1. Backend Full Suite (`npm --prefix backend test`)
```text
PASS tests/integration/donations-verification-expiry.int.test.js (9.441 s)
PASS tests/verification-queue-sort.int.test.js (7.601 s)
PASS tests/verification-appeals.int.test.js (7.099 s)
PASS tests/verification-sla.int.test.js (7.121 s)
PASS tests/verification-sla-job.int.test.js (6.567 s)
PASS tests/verification-append-only.int.test.js (8.381 s)
...
Test Suites: 59 passed, 59 total
Tests:       375 passed, 375 total
Snapshots:   9 passed, 9 total
Time:        443.736 s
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
