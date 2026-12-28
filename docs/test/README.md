# MediBridge Quality Assurance & Testing Guide

How to run every automated test, accessibility audit, security check, performance audit, database consistency check, and read-only live smoke test safely without touching production data.

---

## 1. Prerequisites

- **Node.js:** `v24.x` (tested on `v24.19.0`) and `npm`
- **Install dependencies across all workspaces:**
  ```bash
  npm --prefix backend ci
  npm --prefix frontend ci
  npm --prefix e2e ci
  npx --prefix e2e playwright install
  ```
- **MongoDB / Test Database Setup:**
  - Zero local external `mongod` service is required for default runs: backend Jest suites (`backend/tests/helpers/mongoTestDb.js`), E2E (`e2e/setup/startQaServers.mjs`), load tests (`backend/scripts/qaLoadAndExplain.mjs`), Lighthouse (`e2e/setup/runLighthouse.mjs`), and root `qa:consistency` / `qa:custody` (`backend/scripts/qaVerifyDb.mjs`) automatically spin up isolated ephemeral `MongoMemoryReplSet` / `MongoMemoryServer` instances with `"test"` database names (`medibridge_test`, `medibridge_e2e_test`, `medibridge_load_test`, `medibridge_perf_test`, `medibridge_qa_verify_test`).
  - Optional external test database: set `TEST_MONGODB_URI` / `E2E_MONGODB_URI` containing `"test"` or `"e2e"` in its database name. Safety guards refuse any URI that omits `"test"` / `"e2e"` so `backend/.env` production Atlas (`medibridge`) is never modified or wiped.
- **Test Secrets:** Test runners inject isolated dummy secrets (`JWT_SECRET`, `CRON_SECRET`, `QR_SIGNING_SECRET`) automatically in memory. Never commit `.env` files or print production credentials.
- **Encrypted Backups & Restore Drills (Phase C):**
  - `npm --prefix backend run backup:encrypted -- --out <path.mbkp.enc>` exports all collections (including GridFS files/chunks & indexes) using gzip + AES-256-GCM + SHA-256 integrity (`BACKUP_PASSPHRASE` >= 12 chars required).
  - `npm --prefix backend run restore:test -- --in <path.mbkp.enc> --uri <TEST_MONGODB_URI>` strictly refuses any target URI whose database name does not contain `"test"`.
  - Scheduled daily workflow: [`.github/workflows/backup-encrypted.yml`](../../.github/workflows/backup-encrypted.yml).
- **Optional Free Error Monitoring:** Set `SENTRY_DSN` (free Sentry tier) in deployment environment to enable PII-scrubbed 5xx server error reporting; remains completely disabled when unset.

---

## 2. Root QA Commands

Run from repository root (`d:\MediBridge`):

```bash
npm run qa:all          # Backend Jest (+coverage), Frontend Vitest/i18n/lint/build, Consistency, Custody, i18n, Security
npm run qa:backend      # Backend Jest unit & integration suite with coverage report
npm run qa:frontend     # Frontend Vitest suite + i18n:check + ESLint + production build
npm run qa:i18n         # Verify en/hi/mr/en-XA translation keys, placeholders, and backend ERROR_CODES
npm run qa:security     # Verify git hygiene (zero tracked .env/secrets/media)
npm run qa:consistency  # Run 12 referential/state-machine checks in isolated test DB (or TEST_MONGODB_URI)
npm run qa:custody      # Verify SHA-256 hash chains in isolated test DB (or TEST_MONGODB_URI)
npm run qa:e2e          # Self-contained Chromium Playwright E2E suite (33 specs, 88 tests)
npm run qa:e2e:matrix   # Cross-browser & mobile Playwright E2E across Chromium, Firefox, WebKit, Pixel 5, iPhone 12, mobile-360
npm run qa:a11y         # WCAG 2.1 AA automated audit via @axe-core/playwright
npm run qa:perf         # Lighthouse desktop & mobile performance, accessibility, SEO, Best Practices & PWA audit
npm run qa:load         # Local autocannon throughput/429 rate-limit burst, Sharp sizing, Mongo explain(), consistency
npm run qa:smoke        # Safe read-only deployed-site smoke test (Render + Vercel; zero DB writes)
```

> Override live targets for `qa:smoke` if needed using `QA_FRONTEND_URL` and `QA_BACKEND_URL`.

---

## 3. QA Documentation & Artifacts

- [`../TEST_REPORT_PHASE_B.md`](../TEST_REPORT_PHASE_B.md) — Phase B final stabilization & QA report, executive summary, metrics, full bug list, and GO / NO-GO decision.
- [`../TEST_REPORT.md`](../TEST_REPORT.md) — Baseline Phases 0–8 QA report.
- [`BUGS.md`](BUGS.md) — Complete defect log (`BUG-01`–`BUG-59`) with root causes, fixes, and statuses.
- [`MANUAL_TEST_MATRIX.md`](MANUAL_TEST_MATRIX.md) — 122-row three-language (`en`/`hi`/`mr`) manual and automated matrix across all roles and journeys.
- [`QA_RUN_LOG.md`](QA_RUN_LOG.md) — Full raw/trimmed chronological test outputs across Sections A–G.
- [`route-inventory.md`](route-inventory.md) — Verified inventory of all 237 backend API endpoints and 65 frontend routes.
- [`feature-inventory.md`](feature-inventory.md) — Feature flags (`FEATURE_*`), env vars, crons, workflows, and CLI scripts.
- [`baseline-snapshot.md`](baseline-snapshot.md) — Pre-fix baseline flakiness, coverage, and bundle size snapshot.
- [`screenshots/`](screenshots/) — Desktop & 360px mobile visual captures across `en`, `hi`, and `mr`.
