# MediBridge Feature, Env, Job, Workflow & Script Inventory

Generated from direct inspection of `backend/src/config/env.js`, `backend/src/middleware/featureFlag.middleware.js`, `backend/src/jobs/*.js`, `backend/src/services/{hourly,digest,expiry,anomaly}.service.js`, `backend/src/routes/internal.routes.js`, `.github/workflows/*.yml`, `frontend/vite.config.js`, `frontend/src/hooks/usePublicConfig.js`, `package.json`, `backend/package.json`, and `frontend/package.json`.

---

## 1. Platform Feature Flags (`FEATURE_*` & Engine Toggles)

### 1.1 Route & UI Feature Flags (19 `FEATURE_*` flags)
All 19 flags default to `'true'` (`val !== 'false'`) in `backend/src/config/env.js`, map in `backend/src/middleware/featureFlag.middleware.js` (`FEATURE_ENV_KEYS`), and are exposed publicly in `GET /api/public/config` (`features.*`). Disabling any flag (`=false`) causes `requireFeature(key)` to return `404 Not Found` and `usePublicConfig()` / `isFeatureEnabled()` to hide the gated UI.

| Env Variable | Public Config Key | Default | Backend Gated Routes / Behavior | Frontend UI Consumer(s) |
|---|---|---|---|---|
| `FEATURE_PUSH` | `features.push` | `true` (effectively `false` unless VAPID keys set) | `/api/push/*`; hourly push retries (`push.service.js`) | `NotificationsSettingsTab.jsx` |
| `FEATURE_EMAIL_DIGEST` | `features.emailDigest` | `true` | Daily digest mail dispatch (`digest.service.js`) | `NotificationsSettingsTab.jsx` |
| `FEATURE_PICKUPS` | `features.pickups` | `true` | `/api/pickups/*`, `/api/admin/pickups` | Pickup scheduling widgets / `DonorHandoverDetailPage.jsx`, `NgoHandoverDetailPage.jsx` |
| `FEATURE_INVENTORY` | `features.inventory` | `true` | `/api/inventory/*`, `/api/admin/inventory/overview` | `NgoDashboard.jsx`, `NgoInventoryPage.jsx`, `AdminInventoryPage.jsx` |
| `FEATURE_RATINGS` | `features.ratings` | `true` | `/api/ratings/*`, `/api/admin/ratings*` | `HandoverRatingCard.jsx`, `NgoFeedbackPanel.jsx`, `OrgRatingBadge.jsx`, `PendingRatingsBanner.jsx`, `NgoDashboard.jsx` |
| `FEATURE_ABUSE_REPORTS` | `features.abuseReports` | `true` | `/api/abuse-reports/*`, `/api/safety-reports/*`, `/api/admin/abuse-reports*`, `/api/admin/safety-reports*` | `ReportProblemButton.jsx`, `AdminSafetyPage.jsx` |
| `FEATURE_DISPOSAL` | `features.disposal` | `true` | `/api/disposal/*`, `/api/public/disposal-points`, `/api/admin/disposal*` | `SafeDisposalCard.jsx`, `DisposalPage.jsx`, `AdminDisposalPage.jsx` |
| `FEATURE_IMPACT_PUBLIC` | `features.impactPublic` | `true` | `/api/public/impact`, `/api/public/impact.csv` | `ImpactPage.jsx` |
| `FEATURE_NAME_NORMALIZATION` | `features.nameNormalization` | `true` | `/api/requests/suggest`, `/api/requirements/suggest`, `/api/admin/name-aliases*` | `Sidebar.jsx`, `SearchAssistChip.jsx`, `DonateWizard.jsx`, `NgoRequirements.jsx`, `AdminNamesPage.jsx` |
| `FEATURE_DUP_WARNING` | `features.dupWarning` | `true` | `/api/donations/duplicate-check` | `DuplicateWarningNotice.jsx`, `DonateWizard.jsx` |
| `FEATURE_PHARMACIST_ASSIST` | `features.pharmacistAssist` | `true` | `/api/verification/assist-used`, `/api/verifications/assist-used` | `PharmacistAssistPanel.jsx` |
| `FEATURE_IMAGE_QUALITY` | `features.imageQuality` | `true` | Image quality scoring / telemetry (`imageQualityCore.js`) | `ImageQualityNotice.jsx`, `OcrScanPanel.jsx`, `ItemReviewCard.jsx`, `PharmacistAssistPanel.jsx`, `DonateWizard.jsx` |
| `FEATURE_MATCH_RANKING` | `features.matchRanking` | `true` | `/api/ngo/response-stats`; `orgStats.service.js` match ranking weights | `OrgResponsivenessBadge.jsx`, `AdminAnalyticsPage.jsx`, `NgoDashboard.jsx` |
| `FEATURE_ROUTING_SUGGESTIONS` | `features.routingSuggestions` | `true` | `/api/routing/suggestions/:donationId`, `/api/admin/routing/worklist` | `ExpiringSoonRoutingCard.jsx`, `AdminExpiry.jsx`, `NgoFindMedicines.jsx` |
| `FEATURE_ANOMALY_ALERTS` | `features.anomalyAlerts` | `true` | `/api/admin/anomalies*`; hourly anomaly detector notifications | `Sidebar.jsx`, `AdminAnomaliesPage.jsx` |
| `FEATURE_LABEL_LANG` | `features.labelLang` | `true` | Multi-language OCR hints metadata | `OcrScanPanel.jsx`, `OcrResultCard.jsx`, `useOcrEngine.js` |
| `FEATURE_CATEGORIES` | `features.categories` | `true` | `/api/medicines/category-suggest`, `/api/admin/analytics/categories` | `DonateWizard.jsx`, `OcrScanPanel.jsx`, `OcrResultCard.jsx`, `NgoFindMedicines.jsx`, `AdminAnalyticsPage.jsx`, `ItemReviewCard.jsx` |
| `FEATURE_HELP_ASSISTANT` | `features.helpAssistant` | `true` | `/api/help/ask`, `/api/help/feedback`, `/api/admin/help/stats` | `HelpWidget.jsx`, `AdminAnalyticsPage.jsx` |
| `FEATURE_PHOTO_COMPARE` | `features.photoCompare` | `true` | `/api/admin/risk/donations/:id/similar-photos`, `/api/admin/risk/donations/:donationId/items/:itemId/photos/:photoId/file` | `SimilarPhotosPanel.jsx` |

### 1.2 Engine & Runtime Toggles
| Env Variable | Default | Purpose |
|---|---|---|
| `ENABLE_INTERNAL_CRON` | `true` | Enables internal `node-cron` schedulers (`initExpiryJob`, `initNotificationJobs`) on server boot |
| `ALLOW_DEV_TIME_TRAVEL` | `false` | Enables `asOf` override & `/api/internal/test/backdate-*` endpoints in non-production only |
| `OCR_GEMINI_ENABLED` | `false` | Reserved future option (`getPublicConfig` currently always sets `ocr.geminiAvailable: false`) |
| `RISK_ENABLED` | `true` | Enables rule-based fraud/risk scoring (`risk.service.js`, advisory flags only) |
| `FORECAST_ENABLED` | `true` | Enables statistical demand forecasting (`forecast.service.js`, advisory only) |

---

## 2. Environment Variables Inventory

### 2.1 Backend `env.js` Zod Schema (`133` validated keys)
**Core & Auth (`11`):** `NODE_ENV` (`development`), `PORT` (`5000`), `MONGODB_URI` (**required**), `JWT_SECRET` (**required**, `>=32` chars in prod), `JWT_EXPIRES_IN` (`7d`), `REMEMBER_ME_DAYS` (`30`), `SESSION_TOKEN_HOURS` (`24`), `REMEMBER_RENEW_THRESHOLD_DAYS` (`15`), `CLIENT_URL` (`http://localhost:5173`), `COOKIE_SECURE` (optional bool), `ADMIN_NAME` (`System Administrator`), `ADMIN_EMAIL` (`admin@medibridge.local`), `ADMIN_PASSWORD` (`Admin@12345`). *(13 core/auth/admin keys)*

**Cron & Verification SLA (`7`):** `CRON_SECRET` (optional; `>=24` chars in prod), `ENABLE_INTERNAL_CRON` (`true`), `EXPIRY_CRON_SCHEDULE` (`10 0 * * *`), `ALLOW_DEV_TIME_TRAVEL` (`false`), `VERIFICATION_CLAIM_TTL_MINUTES` (`60`), `VERIFICATION_SLA_HOURS` (`24`), `VERIFICATION_DUE_SOON_HOURS` (`4`), `APPEAL_WINDOW_DAYS` (`14`). *(8 keys)*

**Matching, Geo & Handover Custody (`11`):** `CLAIM_RESPONSE_TTL_HOURS` (`72`), `MAX_OPEN_REQUIREMENTS_PER_ORG` (`10`), `MAX_PENDING_CLAIMS_PER_ORG` (`5`), `GEO_RADII_KM` (`5,10,20,50,100,150,200,300,400,500`), `DEFAULT_RADIUS_KM` (`10`), `QR_SIGNING_SECRET` (dev default; `>=32` chars in prod), `HANDOVER_TOKEN_TTL_MINUTES` (`15`), `HANDOVER_SCAN_HOLD_MINUTES` (`10`), `HANDOVER_REMINDER_DAYS` (`3`), `HANDOVER_AUTO_CANCEL_DAYS` (`14`), `HANDOVER_TOKEN_MAX_ATTEMPTS` (`5`).

**Screening, Email, Push, Storage, Retention & Analytics (`21`):** `MIN_REMAINING_SHELF_LIFE_DAYS` (`90`), `MAX_ITEMS_PER_DONATION` (`10`), `MAX_PHOTOS_PER_MEDICINE` (`4`), `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_DAILY_LIMIT` (`250`), `DIGEST_SEND_HOUR_IST` (`8`), `VAPID_PUBLIC_KEY` (`''`), `VAPID_PRIVATE_KEY` (`''`), `VAPID_SUBJECT` (`mailto:support@medibridge.org`), `PUSH_MAX_DEVICES_PER_USER` (`5`), `STORAGE_DRIVER` (`gridfs` in prod / `local`), `TRUST_PROXY_HOPS` (`2`), `ANALYTICS_CACHE_SECONDS` (`60`), `REPORT_MAX_ROWS_CSV` (`5000`), `REPORT_MAX_ROWS_PDF` (`500`), `NOTIFICATION_RETENTION_DAYS` (`90`), `LOG_LEVEL` (`info`).

**Reserved Gemini OCR (`5`):** `OCR_GEMINI_ENABLED` (`false`), `GEMINI_API_KEY` (`''`), `GEMINI_MODEL` (`''`), `OCR_GEMINI_DAILY_LIMIT_PER_USER` (`10`), `OCR_GEMINI_DAILY_LIMIT_GLOBAL` (`200`), `OCR_GEMINI_TIMEOUT_MS` (`20000`). *(6 keys)*

**Risk Scoring (`20`):** `RISK_ENABLED` (`true`), `RISK_LEVEL_MEDIUM` (`30`), `RISK_LEVEL_HIGH` (`60`), `RISK_MODEL_VERSION` (`1`), `RISK_LOOKBACK_DAYS` (`30`), `RISK_PHOTO_LOOKBACK_DAYS` (`180`), `RISK_PHASH_MAX_DISTANCE` (`5`), `RISK_VELOCITY_24H_MED` (`3`), `RISK_VELOCITY_24H_HIGH` (`5`), `RISK_VELOCITY_7D_MED` (`8`), `RISK_REJECTION_MIN_ITEMS` (`5`), `RISK_REJECTION_RATIO_MED` (`0.5`), `RISK_REJECTION_RATIO_HIGH` (`0.75`), `RISK_RESTRICTED_MED` (`2`), `RISK_RESTRICTED_HIGH` (`4`), `RISK_CONTROLLED_WEIGHT` (`1.5`), `RISK_NEW_ACCT_24H_ITEMS` (`5`), `RISK_NEW_ACCT_24H_QTY` (`100`), `RISK_NEW_ACCT_7D_ITEMS` (`8`), `RISK_SHARED_BATCH_DONORS_MED` (`3`), `RISK_SHARED_BATCH_DONORS_HIGH` (`5`), `RISK_SHARED_BATCH_DAYS` (`14`), `RISK_PHARM_REJECTIONS_MED` (`3`), `RISK_MAX_NORMAL_QUANTITY` (`60`). *(24 keys)*

**Forecasting (`8`):** `FORECAST_ENABLED` (`true`), `FORECAST_MIN_MONTHS` (`6`), `FORECAST_MIN_NONZERO_MONTHS` (`4`), `FORECAST_MIN_WEEKS` (`8`), `FORECAST_MIN_NONZERO_WEEKS` (`5`), `FORECAST_SEASONAL_MIN_MONTHS` (`24`), `FORECAST_MAX_MEDICINES` (`50`), `FORECAST_CACHE_SECONDS` (`300`), `FORECAST_MIN_CITY_CONTRIBUTORS` (`3`). *(9 keys)*

**Ratings, Abuse & Disposal (`6`):** `RATING_MIN_PUBLIC` (`3`), `RATING_WINDOW_DAYS` (`14`), `RATING_EDIT_WINDOW_HOURS` (`24`), `ABUSE_REPORT_DAILY_LIMIT` (`5`), `DISPOSAL_POINT_STALE_DAYS` (`180`), `DISPOSAL_REMINDER_AFTER_DAYS` (`14`).

**AI Assist Thresholds & Weights (`16`):** `ASSIST_TIMEOUT_MS` (`300`), `MATCH_WEIGHT_NAME` (`45`), `MATCH_WEIGHT_URGENCY` (`15`), `MATCH_WEIGHT_DISTANCE` (`15`), `MATCH_WEIGHT_SHELF_LIFE` (`15`), `MATCH_WEIGHT_RESPONSIVENESS` (`10`), `MATCH_RESPONSIVENESS_MIN_SAMPLE` (`5`), `MATCH_STATS_WINDOW_DAYS` (`180`), `MATCH_STATS_STALE_HOURS` (`6`), `ROUTING_URGENT_DAYS` (`45`), `ROUTING_PICKUP_MARGIN_HOURS` (`24`), `ANOMALY_BASELINE_DAYS` (`28`), `ANOMALY_MIN_BASELINE_DAYS` (`14`), `ANOMALY_Z_THRESHOLD` (`3`), `ANOMALY_QUEUE_BACKLOG_HOURS` (`48`), `ANOMALY_RESOLVED_TTL_DAYS` (`180`).
*(Note: `15` of these AI Assist weight/threshold keys — `MATCH_*`, `ROUTING_*`, `ANOMALY_*` — exist in `env.js` but are missing from `backend/.env.example`.)*

**Feature Flags (`19`):** All 19 `FEATURE_*` keys listed in Section 1.1.

### 2.2 Extra `process.env` & Frontend `VITE_*` Variables
- **Backend outside `env.js`:** `APP_VERSION`, `RENDER_GIT_COMMIT`, `GITHUB_SHA` (`controllers/public.controller.js`), `TEST_MONGODB_URI` (`scripts/qaMyDonations.js`, `backend/scripts/consistencyCheck.js`).
- **Frontend (`frontend/src` & `vite.config.js`):** `VITE_API_URL` (`http://localhost:5000/api`), `VITE_APP_VERSION`, `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAPS_MAP_ID` (plus Vite build env `VERCEL_GIT_COMMIT_SHA`, `GITHUB_SHA`).
- **Documentation drift check:** `MATCH_WEIGHT_*`, `MATCH_STATS_*`, `MATCH_RESPONSIVENESS_MIN_SAMPLE`, `ROUTING_*`, and `ANOMALY_*` (`15` keys) are validated in `backend/src/config/env.js` but absent from `backend/.env.example`.

---

## 3. Cron Jobs, Scheduled Sweepers & GitHub Workflows

### 3.1 Scheduled Jobs & Lock Mechanisms (`Asia/Kolkata`)
| Job / Sweeper | Internal Cron (`node-cron`) | Startup Catchup | External Webhook Route | GitHub Workflow | Lock / Window | Scope & Actions |
|---|---|---|---|---|---|---|
| **Daily Expiry Check** (`expiry-check`) | `EXPIRY_CRON_SCHEDULE` (`10 0 * * *` IST) in `jobs/expiry.job.js` | Last 24h check in `server.js` | `POST /api/internal/jobs/expiry` | `.github/workflows/expiry-check.yml` (`35 18 * * *` UTC / `00:05 IST`) | `JobRun` lock | Updates medicine expiry priorities, transitions expired stock, cancels invalid claims/pickups, dispatches expiry notifications |
| **Hourly Maintenance** (`hourly_maintenance`) | `7 * * * *` IST in `jobs/notification.job.js` | Last 55m check in `server.js` | `POST /api/internal/jobs/hourly` | `.github/workflows/hourly-jobs.yml` (`7 * * * *` UTC) | `JobRun` lock (10 min window) | Orchestrates: push retries, pickup reminders/no-show prompts, NGO inventory alerts, disposal reminders, `OrgStats` refresh, routing alerts, **anomaly alerts**, and **verification SLA escalation** |
| **Daily Email Digest** (`daily_digest`) | `0 {DIGEST_SEND_HOUR_IST} * * *` (`0 8 * * *` IST) in `jobs/notification.job.js` | No (idempotent `User.lastDigestDate`) | `POST /api/internal/jobs/daily-digest` | `.github/workflows/daily-digest.yml` (`30 2 * * *` UTC / `08:00 IST`) | `JobRun` lock (15 min window) | Sends actionable role digest emails up to `EMAIL_DAILY_LIMIT` (skips empty & already-sent users) |
| **Verification SLA Escalation** (`verification_sla_escalation`) | Invoked hourly inside `hourly.service.js` | Inherited via hourly catchup | `POST /api/internal/jobs/verification-sla` *(standalone webhook)* | None separate *(runs via `hourly-jobs.yml`)* | `JobRun` lock (10 min) + atomic `slaEscalations.*` stamps | Escalates due-soon & overdue `UNDER_VERIFICATION` donations for admin & claim-holder visibility only (never alters medicine status) |
| **Admin Anomaly Detectors** (`anomaly.service.js`) | Invoked hourly via `processHourlyAnomalyAlerts()` inside `hourly.service.js` | Inherited via hourly catchup | Included in `/api/internal/jobs/hourly` | Triggered via `hourly-jobs.yml` | Daily `(type, subject, day)` dedup key | Runs 7 statistical/queue detectors (submission spike, rejection jump, requirement spike, slow org, queue backlog, handover overdue, failed-login spike); flags only |

### 3.2 GitHub Workflows (`.github/workflows/`)
| Workflow | Trigger | Jobs / Notes |
|---|---|---|
| `ci.yml` | `push`/`PR` on `main`, `workflow_dispatch` | `backend-test` (`mongo:7.0`, `security:check`, non-blocking `audit --omit=dev`, `npm test`), `frontend-build` (`test`, `i18n:check`, `lint`, `build`), `e2e-suite` (manual dispatch Playwright Chromium) |
| `expiry-check.yml` | Cron `35 18 * * *` UTC + manual dispatch | `curl -fsS --retry 5` to `${BACKEND_URL}/api/internal/jobs/expiry` with `x-cron-secret` |
| `hourly-jobs.yml` | Cron `7 * * * *` UTC + manual dispatch | `curl -fsS --retry 5` to `${BACKEND_URL}/api/internal/jobs/hourly` with `x-cron-secret` |
| `daily-digest.yml` | Cron `30 2 * * *` UTC + manual dispatch | `curl -fsS --retry 5` to `${BACKEND_URL}/api/internal/jobs/daily-digest` with `x-cron-secret` |

---

## 4. NPM & Standalone Scripts Verification

| Scope | Script / File | Command / Entry | Documented in Markdown? | Execution / Baseline Status | Notes |
|---|---|---|---|---|---|
| Backend | `security:check` | `node src/scripts/securityCheck.js` | Yes | **PASS** (Exit 0) | Git hygiene & placeholder secret scan |
| Backend | `custody:verify` | `node src/scripts/verifyCustody.js` | Yes | **PASS** on isolated test DB (`Exit 0`); **BLOCKED** against `.env` Atlas URI | Verified against `MongoMemoryServer` (`medibridge_scripts_test`) |
| Backend | `qa:consistency` | `node scripts/consistencyCheck.js` | Yes | **PASS** on isolated test DB (`Exit 0`); **BLOCKED** against `.env` Atlas URI | Verified via `TEST_MONGODB_URI` (`anomalies: []`) and `qa:load` |
| Backend | `geo:check` | `node src/scripts/geoCheck.js` | Yes | **PASS** on synced test DB (`Exit 0`); **FAIL** on empty un-synced DB (`ns does not exist: test.organizations`) | Requires collections/indexes to exist first (`syncDatabaseCollections()`) |
| Backend | `push:keys` | `node src/scripts/generateVapidKeys.js` | Yes | **PASS** (Exit 0) | Generates ephemeral VAPID keypair to stdout |
| Backend | `backfill:inventory` | `node src/scripts/backfillInventory.js` | Yes | **FAIL (Code Defect)** | `SyntaxError`: imports `{ disconnectDB }` from `../config/db.js`, which only exports `connectDB` (default) & `getDBState` |
| Backend | `backfill:medicine-keys` | `node src/scripts/backfillMedicineKeys.js` | Yes | **PASS** on isolated test DB (`Exit 0`) | Backfills `medicineKey` and `genericKey` from aliases (`medicinesSkipped`/`requestsSkipped` logged) |
| Backend | `backfill:phase7` | `node src/scripts/backfillPhase7.js` | Yes | **PASS** on isolated test DB (`Exit 0`) | Idempotent Phase 7 QR/custody/transfer backfill |
| Backend | `backfill:phash` | `node src/scripts/backfillPhash.js` | Yes | **PASS** on isolated test DB (`Exit 0`) | Cursor dHash backfill for medicine photos |
| Backend | `backfill:forecast` | `node src/scripts/backfillForecast.js` | Yes | **PASS** on isolated test DB (`Exit 0`) | Cursor name normalization for forecasting |
| Backend | `list:collections`, `seed:admin` | `src/scripts/{listCollections,seedAdmin}.js` | Yes | **PASS** on isolated test DB (`Exit 0`) | `list:collections` lists `25` synced collections; `seed:admin` seeds `admin@medibridge.local` |
| Backend | `storage:orphans` | `node src/scripts/cleanupOrphanFiles.js` | Yes | **PASS** on isolated test DB (`Exit 0`) | Dry-run orphan scan completed cleanly (`Found orphans: 3` on dev uploads) |
| Backend | `verify:phase6` | `node src/scripts/verifyPhase6.js` | Yes | **FAIL (Code Defect)** (`Exit 1`) | Fails at Step 2 (`verifyPhase6.js:157`): `TypeError: res5km.map is not a function` (`findAvailableMedicinesNear` / nearby helper now returns paginated object instead of flat array) |
| Backend | `storage:migrate`, `dev:set-expiry`, `dev:set-location`, `qa:my-donations` | `src/scripts/*.js` | Yes | Documented; not executed in automated baseline (interactive/migration helpers) | `qa:my-donations` supports `TEST_MONGODB_URI` |
| Backend (standalone) | `benchmarkRiskScale.js`, `resetAdminPassword.js`, `verifyPhase1.js`, `verifyPhase5.js` | Direct `node src/scripts/*.js` | **UNDOCUMENTED** (not in `backend/package.json` or `.md` docs) | Verified present on disk (`benchmarkRiskScale.js` uses `startTestDb()`) | Flagged as undocumented standalone scripts |
| Frontend | `i18n:check` | `node scripts/i18n-check.mjs` | Yes | **PASS** (Exit 0) | Checked 10 namespaces (`hi`, `mr`, `en-XA`) + `ERROR_CODES` (`18` warnings) |
| Frontend | `ocr:assets` | `node scripts/copy-ocr-assets.mjs` | Yes | **PASS** (Exit 0) | Copied `worker.min.js`, 18 core files, `eng` (2883.7 KB), `hin` (1357.1 KB), `mar` (1920.1 KB) to `public/ocr/` |
| Frontend | `pwa:icons` | `node scripts/generate-pwa-icons.mjs` | Yes | **PASS** (Exit 0) | Generated 5 PNG icons in `frontend/public/icons/` from `favicon.svg` |
| Frontend | `sync:medicine-names` | `node scripts/sync-medicine-names.mjs` | Yes | **IN SYNC** (verified read-only against all 5 mirrored files) | Backend sources match frontend mirrors byte-for-byte |
| Frontend | `i18n:pseudo`, `dev`, `build`, `preview`, `lint`, `test`, `test:watch` | `frontend/package.json` | All except `test:watch` documented | `lint`/`test`/`build` **PASS**; `test:watch` **UNDOCUMENTED** | `vitest` interactive watch mode |
| Root | `qa:consistency`, `qa:load`, `qa:perf`, `qa:backend`, `qa:frontend`, `qa:security`, `qa:e2e`, `qa:e2e:matrix`, `qa:a11y`, `qa:all` | Root `package.json` | All except `qa:geo`, `qa:custody` documented in `docs/test/README.md` | `qa:geo`, `qa:custody` **UNDOCUMENTED** in `.md` docs | Alias wrappers for `backend` `geo:check` and `custody:verify` |
| Root | `shots:seed`, `shots:capture`, `shots:check` | `tools/screenshots/*.mjs` | **UNDOCUMENTED** in `.md` docs | Present in root `package.json` | Screenshot gallery automation helpers |
