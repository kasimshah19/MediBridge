# MediBridge Quality Assurance & Testing Guide

How to run every automated test, security check, performance audit, and consistency verification safely against isolated test databases.

## Database Safety Guarantee

- **Backend unit & integration tests** (`backend/tests/helpers/mongoTestDb.js`) start an ephemeral in-memory MongoDB replica set (`MongoMemoryReplSet`, `dbName: 'medibridge_test'`). They never read or write to `backend/.env` (`medibridge` production Atlas database).
- **Playwright E2E runner** (`e2e/setup/startQaServers.mjs`) starts an isolated `MongoMemoryReplSet` (`dbName: 'medibridge_e2e_test'`, `STORAGE_DRIVER=gridfs`), seeds `admin@medibridge.local`, builds `frontend/dist-e2e` pointing exclusively to `http://127.0.0.1:5055/api`, and tears everything down cleanly on exit.
- **Load & index explain runner** (`backend/scripts/qaLoadAndExplain.mjs`) starts an isolated `MongoMemoryReplSet` (`dbName: 'medibridge_load_test'`) with dummy test secrets.
- **Standalone E2E DB seed** (`e2e/setup/seedE2E.js`) refuses to run unless `E2E_MONGODB_URI` database name contains `"e2e"` or `"test"`.

## Root Commands

Run from repository root (`d:\MediBridge`):

```bash
npm run qa:backend      # Backend Jest unit + real-DB integration suite with coverage
npm run qa:frontend     # Frontend Vitest component/form tests + ESLint + production build
npm run qa:security     # Backend security header/secret/middleware script checks
npm run qa:e2e          # Self-contained Chromium E2E + Axe accessibility + visual sweep
npm run qa:e2e:matrix   # Cross-browser (Chromium, Firefox, WebKit) & mobile (Pixel 5, iPhone 12, 360px)
npm run qa:a11y         # WCAG 2.1 AA automated audit via @axe-core/playwright
npm run qa:load         # Local autocannon throughput/rate-limit, Sharp sizing, Mongo explain(), consistency
npm run qa:perf         # Lighthouse CLI desktop & mobile audit against local vite preview
npm run qa:consistency  # DB referential/state-machine & SHA-256 custody hash-chain verification
npm run qa:all          # Full backend + frontend + security + Chromium E2E + load suite
```

## QA Artifacts

- [`../TEST_REPORT.md`](../TEST_REPORT.md) — Executive QA pass/fail verdict, coverage, metrics, and Go/No-Go sign-off.
- [`BUGS.md`](BUGS.md) — Full defect log with root causes, fixes, changed files, and verification status.
- [`MANUAL_TEST_MATRIX.md`](MANUAL_TEST_MATRIX.md) — Phase 0–8 feature verification matrix across every route and workflow.
- [`route-inventory.md`](route-inventory.md) — Complete backend (120 endpoints) and frontend (50 routes) inventory.
- [`../api-collection.json`](../api-collection.json) — Postman v2.1 API collection for manual verification.
- [`screenshots/`](screenshots/) — Full-page Playwright visual screenshots (desktop & 360px mobile).
