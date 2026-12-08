# MediBridge Comprehensive Quality Assurance Report (Phases 0–8)

**Date:** 2026-12-08  
**Scope:** MediBridge Full-Stack MERN Platform (Phases 0–8)  
**Environment:** Windows host / Local isolated `MongoMemoryReplSet` (`medibridge_test`, `medibridge_e2e_test`, `medibridge_load_test`, `medibridge_perf_test`) + Safe read-mostly checks on deployed Render & Vercel URLs  
**Production Safety:** Zero writes, wipes, seeds, or load tests were ever executed against the production MongoDB Atlas database (`medibridge`) or live Render/Vercel servers.

---

## 1. Executive Summary & Go/No-Go Recommendation

### **Recommendation: CONDITIONAL GO FOR PRODUCTION (1 External Config Action Required)**

All application code across Phases 0–8 passes automated unit, integration, concurrency, security, accessibility, responsive, cross-browser, and consistency verification with **zero critical/high open application code bugs**:
- **24 bugs discovered, 20 fixed in source + re-verified**, 1 open configuration issue on GitHub Actions (`BUG-18`: verify repo secrets `BACKEND_URL` and `CRON_SECRET`), and 3 low/informational maintenance items documented cleanly in [`test/BUGS.md`](test/BUGS.md).
- **106 / 110 matrix cases PASS** cleanly across all roles and endpoints; **4 externally blocked cases** are explicitly catalogued in [`test/MANUAL_TEST_MATRIX.md`](test/MANUAL_TEST_MATRIX.md).

**Pre-release action item for repository owner:**
1. Set/verify GitHub repository secrets `BACKEND_URL` (`https://medibridge-5n0o.onrender.com`) and `CRON_SECRET` so `.github/workflows/expiry-check.yml` (`Daily expiry check`) stops failing (`BUG-18`).
2. Push local `fix:` / `test:` / `docs:` commits and trigger Render/Vercel redeploy so production receives `BUG-01`–`BUG-24` fixes cleanly.

---

## 2. Baseline vs. Final Test Metrics

| Metric | Baseline (Before QA) | Final (After Fixes & New Tests) |
|---|---|---|
| **Backend Suites / Tests** | 18 suites, 183 passed (88.15 s) | **24 suites, 211 passed** (150.35 s, `--runInBand`) |
| **Backend Line Coverage (All Files)** | 44.35% | **80.81%** |
| **Backend Services Line Coverage** | < 65% avg (claims 2.85%, transfer 2.5%, geo 2.63%) | **87.55%** (`analytics` 92.96%, `audit` 90.9%, `email` 80.76%, `expiry` 90.0%, `geo` 89.47%, `pdf` 97.82%, `qr` 90.56%, `report` 95.51%, `screening` 97.29%, `transfer` 83.72%, `verification` 86.02%, `claim` 79.71%, `storage` 79.77%, `custody` 73.72%) |
| **Backend Middleware Line Coverage** | < 65% avg (`role` 48.48%, `errorHandler` 53.84%) | **87.02%** (`errorHandler` 100%, `rateLimiter` 100%, `validate` 100%, `asyncHandler` 100%, `auth` 89.65%, `originCheck` 87.5%, `role` 84.84%, `upload` 78.18%) |
| **Frontend Vitest Suites / Tests** | 0 suites configured | **3 suites, 18 passed** (14.62 s) |
| **Frontend ESLint Errors** | Not configured | **0 errors** (exits 0; ignores `dist`, `dist-e2e`) |
| **Playwright Chromium E2E + Axe** | Existing happy/rbac/sec/val/resp specs | **18 / 18 passed** (2.3 m, post-fix verified) |
| **Playwright `mobile-360` + Screenshots** | Partial overflow check only | **15 / 15 verified** (13 core/mobile + `accessibility` & `full-roles-and-visuals` re-run pass) |
| **Playwright Firefox / WebKit / Pixel 5 / iPhone 12** | Not tested | **Firefox 14/14, Pixel 5 7/7, iPhone 12 7/7, WebKit 13/14 pre-fix + WebKit `happy-path` verified after `BUG-22` fix** |
| **Backend 3-Timezone Sweep (`UTC`, `Asia/Kolkata`, `America/Los_Angeles`)** | Not tested | **29 / 29 passed in all 3 timezones** |
| **Security & Integrity Scripts** | `security:check`, `geo:check`, `custody:verify` | **`security:check`, `geo:check`, `custody:verify` (15/15 chains valid), `qa:consistency` (0 anomalies)** |

---

## 3. Critical & High Bugs Found and Fixed (`BUG-01` – `BUG-24`)

See [`test/BUGS.md`](test/BUGS.md) for the complete 24-item table. Highlighted Critical & High findings:
- **Critical (`BUG-07`, `BUG-08`, `BUG-09`):**
  - `BUG-07`: Competing parallel `acceptClaim` calls deadlocked on differently ordered `medicineIds` -> Fixed via deterministic sorting + atomic claim state transition (20/20 consecutive races = strictly 1 winner).
  - `BUG-08`: `storage.service.js` imported `mongodb@7.x` `GridFSBucket` under Mongoose 8 (`bson@6`), causing `BSONVersionError` on real GridFS writes -> Switched to `mongoose.mongo.GridFSBucket`.
  - `BUG-09`: `ngo.controller.js` passed `(org, lat, lng, ...)` as mismatched arguments to `findAvailableMedicinesNear(org, options)`, crashing `GET /api/ngo/available` with HTTP `500` -> Fixed parameter contract and verified `/ngo/find` in E2E.
- **High (`BUG-06`, `BUG-10`, `BUG-15`, `BUG-16`, `BUG-18`, `BUG-19`, `BUG-20`, `BUG-21`, `BUG-22`, `BUG-24`):**
  - `BUG-06`: Parallel `receiveTransferItems` race on handover token -> Fixed atomic `handoverToken.usedAt: null` lock + `not_presented` item preservation.
  - `BUG-10`: Analytics `wastagePreventedUnits` aggregated missing `$items.quantity` -> Fixed to `$items.receivedQuantity` / `$items.snapshot.quantity`.
  - `BUG-15`: `GET /api/donations/:id/nearby-organizations` passed `(id, radius)` instead of `(donation, options)`, throwing HTTP `500` -> Fixed in `donation.controller.js`.
  - `BUG-16`: `originCheck.js` wrote invalid `actorType: 'anonymous'` to `AuditLog`, dropping blocked CSRF logs -> Fixed to `'system'`.
  - `BUG-19`: Critical WCAG 2.1 `select-name` and `label` violations on `MonthYearPicker`, `DonateWizard`, `Profile`, `AdminReportsPage`, and filter selects -> Added `aria-label` / `htmlFor`.
  - `BUG-20`: Landing CTA `"Learn about NGO Onboarding"` button rendered white text on white `bg-white` outline background -> Fixed in `Home.jsx`.
  - `BUG-21`: `NgoFindMedicines` & `ItemSelectList` showed red `0 days left` badge for future medicines -> Fixed `ExpiryCountdown` props + fallback calculation.
  - `BUG-22`: `QrScanner` threw unhandled error on WebKit/Safari without `navigator.mediaDevices` -> Added guard + `try/catch` in `QrScanner.jsx`.
  - `BUG-24`: `/verify` rendered double `<Navbar />` and double `<Footer />` inside `PublicLayout` -> Fixed in `VerifyPage.jsx`.
  - `BUG-18` *(Open Config)*: Live repo `Daily expiry check` GitHub Actions workflow failed on 2026-12-05..07 (likely missing/mismatched `BACKEND_URL` or `CRON_SECRET` repo secrets).

---

## 4. Non-Functional Verification: Performance, Load, Explain & Storage

### 4.1 Local Load Benchmark (`backend/scripts/qaLoadAndExplain.mjs`, `NODE_ENV=production`)
- `GET /api/health` (100 conn, 5s): **2,060 req/s**, p50 **46ms**, p95 **105ms**, `2xx: 300`, `4xx (429): 9,996`, **0 5xx / 0 errors**.
- `GET /api/public/verify/:id` (25 conn, 5s, distinct IP): **434 req/s**, p50 **21ms**, p95 **362ms**, **0 5xx**.
- `GET /api/geo/organizations/nearby` (10 conn, 250 reqs): **125 req/s**, p50 **40ms**, p95 **112ms**, **250/250 2xx**.
- `GET /api/admin/analytics/overview` (10 conn, 250 reqs): **125 req/s**, p50 **44ms**, p95 **482ms**, `2xx: 120`, `429: 130` (`analyticsLimiter` 120/min verified), **0 5xx**.
- **Auth Rate Limiter Burst (`POST /api/auth/login`, 20 reqs from 1 IP):** exact **15x `401`** followed by **5x `429`**.
- **Memory Footprint:** Before load **153.3 MB RSS / 59.8 MB heap** -> After load **389.5 MB RSS / 96.3 MB heap** (< 512 MB Render starter envelope).
- **Storage Sizing (Sharp WebP + GridFS):** High-entropy 1200x900 synthetic JPEG (848.6 KB raw) compressed to **614.9 KB** WebP (`~289` worst-case 3-photo donations in Atlas M0 512 MB; typical natural photos ~100–150 KB yield ~1,100–1,600 donations).
- **MongoDB `.explain()` Plans:**
  - `Medicine.find({ status: 'approved' }).sort({ expiryDate: 1 })`: `PROJECTION_DEFAULT -> FETCH -> IXSCAN` (`totalDocsExamined: 40`, `nReturned: 40`, zero `COLLSCAN`).
  - `Organization` `$geoNear`: `$geoNearCursor` (2dsphere index).
  - `AuditLog.find().sort({ createdAt: -1 }).limit(50)`: `LIMIT -> FETCH -> IXSCAN`.

### 4.2 Lighthouse CLI (`e2e/setup/runLighthouse.mjs`)

| Target | Performance | Accessibility | Best Practices | SEO | LCP | CLS | Notes |
|---|---|---|---|---|---|---|---|
| `landing-desktop` (`/`) | 74–95 | **94** | **96** | **100** | 608–635 ms | 0.066 | Production Vite preview |
| `landing-mobile` (`/`) | 64–66 | **94** | **96** | **100** | 2,030–2,064 ms | 0.006–0.098 | Client-side React/Framer Motion mobile CPU throttling |
| `admin-analytics-desktop` (`/admin/analytics`) | **98** | **98** | **96** | 63* | 977 ms | 0 | Authenticated via `mb_token` cookie; *SEO 63 due to intentional `noindex` |

### 4.3 Frontend Bundle Chunks (`npm run build`, 2,711 modules, 16.98s)
- Main CSS: `index.css` 116.52 kB (gzip 16.82 kB); Leaflet CSS: 15.61 kB (gzip 6.46 kB)
- Core app bundle: `index.js` 207.77 kB (gzip 62.58 kB); `react-vendor.js` 182.06 kB (gzip 60.00 kB)
- Lazy-loaded feature chunks: `charts.js` 406.66 kB (111.42 kB gzip), `qr.js` 351.57 kB (106.14 kB gzip), `maps.js` 155.68 kB (45.48 kB gzip), `motion.js` 130.20 kB (42.98 kB gzip)

---

## 5. Security, Dependencies & Live Deployment Smoke Checks

- **OWASP Integration Probes (`security-probes.int.test.js`):** Blocked unauthenticated access (`401`) on all 14 protected prefixes, NoSQL `$ne`/`$gt` rejection, ReDoS `(a+)+$` search (< 1s), mass-assignment field stripping, path traversal rejection, magic-byte MIME spoof (`SVG -> png` rejected `400`), production foreign-origin CORS rejection (`403` + AuditLog `actorType: 'system'`), cross-tenant IDOR (`404`/`403`), internal cron secret check (`401`), and CSV formula neutralization (`=CMD|calc` -> `'=CMD|calc`).
- **Secret Scan:** Clean (`security:check` passed; `git log -G` across commit history and `frontend/dist/assets/*.js` matched zero leaked secrets).
- **`npm audit --omit=dev`:**
  - Backend: **6 vulnerabilities** (3 moderate: `file-type`, `uuid`/`node-cron`; 3 high: `mongoose`, `nodemailer`, `zod`).
  - Frontend: **1 high vulnerability** (`zod < 4.6.6`).
- **`depcheck` Unused Packages:** Backend flagged `json2csv`, `mongodb` (now redundant after `BUG-08` `mongoose.mongo.GridFSBucket`), `morgan`; missing devDep `@jest/globals`. Frontend flagged `tailwindcss` CLI & `@testing-library/user-event`.
- **Safe Deployed-Site Smoke Test:**
  - `https://medibridge-5n0o.onrender.com/api/health`: `200 OK` (28.26 s cold wake -> 0.656 s warm `/api/health/ready`).
  - `/api/admin/analytics/overview` unauthenticated: `401 Unauthorized` (route live).
  - `/api/internal/jobs/expiry` unauthenticated: `401 Unauthorized`.
  - Foreign `Origin` against Render API: `403 Forbidden`, HSTS/CSP/XFO/nosniff present.
  - `https://medi-bridge-taupe.vercel.app`: `200 OK`, `/verify` SPA rewrite `200 OK`, `/robots.txt` `200 OK`, `/sitemap.xml` `200 OK`.

---

## 6. Flake-Free Verification Log

- Consecutive Full Backend Runs (`24 suites, 211 tests`):
  - Run 1 (with `--coverage`): **24/24 suites, 211/211 passed** (150.35 s)
  - Run 2: **24/24 suites, 211/211 passed** (136.38 s)
  - Run 3: **24/24 suites, 211/211 passed** (139.19 s)

## 7. Complete Inventory & Artifacts

- Routes & Endpoints Inventory: [`test/route-inventory.md`](test/route-inventory.md) (120 backend endpoints, 50 frontend routes)
- API Collection: [`api-collection.json`](api-collection.json) (Postman v2.1)
- QA Guide: [`test/README.md`](test/README.md)
- Visual Screenshots: [`test/screenshots/`](test/screenshots/) (`landing.png`, `donor-dashboard.png`, `donate-wizard.png`, `pharmacist-verification.png`, `ngo-dashboard.png`, `ngo-find-medicines.png`, `admin-analytics.png`, `admin-users.png`, `verify-public.png`, `mobile-landing.png`, `mobile-admin-analytics.png`)
