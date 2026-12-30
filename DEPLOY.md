# 🚀 MediBridge Production Deployment Guide

This document provides a production deployment guide for **MediBridge** across MongoDB Atlas, Render (Backend API), and Vercel (Frontend Client).

---

## 1. Architecture & Live Endpoints

| Component | Platform | Region | Live URL |
| :--- | :--- | :--- | :--- |
| **Frontend Web App** | Vercel | Global CDN | [https://medi-bridge-taupe.vercel.app](https://medi-bridge-taupe.vercel.app) |
| **Backend API** | Render | Singapore (ap-southeast-1) | [https://medibridge-5n0o.onrender.com](https://medibridge-5n0o.onrender.com) |
| **Database & GridFS** | MongoDB Atlas | AWS / Mumbai (`ap-south-1`) | Cloud Replica Set (`Cluster0`) |
| **Health / Ready Probe** | Render | Singapore | `GET /api/health/ready` |

---

## 2. Pre-Deployment Setup: MongoDB Atlas

1. **Create Cluster**:
   - Create a free (M0) or production (M20+) cluster in AWS `ap-south-1` (Mumbai) or nearest region for lowest latency to India/Singapore.
2. **Network Access / IP Whitelist**:
   - Add Render outbound IP addresses or allow `0.0.0.0/0` (secured with strong password and database-level user authentication).
3. **Database Users**:
   - **Application User (`MONGODB_URI`)**: Create a dedicated database user with scoped `readWrite` permissions on the `medibridge` database.
   - **Read-Only Backup User (`MONGODB_URI_BACKUP`)**: In **Atlas -> Database Access -> Add New Database User**, create a separate user (e.g. `medibridge_backup`) with **Built-in Role -> Only read any database** or **Specific Privileges -> `read` on database `medibridge`**. Store its `mongodb+srv://...` connection string in GitHub Secrets as `MONGODB_URI_BACKUP` so scheduled backup runners never hold write access.
4. **Connection String**:
   - Obtain connection URI:
     ```
     mongodb+srv://<username>:<password>@cluster0.xxxx.mongodb.net/medibridge?retryWrites=true&w=majority&appName=Cluster0
     ```
5. **Geospatial & Search Indexes**:
   - MediBridge automatically ensures 2dsphere indexes on boot via Mongoose:
     - `donations.location.coordinates: "2dsphere"`
     - `organizations.address.coordinates: "2dsphere"`
     - `requirements.location.coordinates: "2dsphere"`

---

## 3. Backend Deployment: Render

### Option A: Using Blueprint (`render.yaml`)
1. In the Render Dashboard, click **New +** -> **Blueprint**.
2. Connect the GitHub repository: `kasimshah19/MediBridge`.
3. Render automatically reads `render.yaml` and provisions the web service with health checks and environment settings.

### Option B: Manual Web Service Setup
1. Click **New +** -> **Web Service**.
2. Connect `kasimshah19/MediBridge`.
3. Set the following configuration:
   - **Root Directory**: `backend`
   - **Environment**: `Node`
   - **Region**: `Singapore`
   - **Branch**: `main`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health/ready`
4. Add the following **Environment Variables**:

| Variable | Recommended Production Value | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables strict security & error filtering |
| `PORT` | `5000` | Render dynamically binds or defaults to 5000 |
| `MONGODB_URI` | `mongodb+srv://...` | MongoDB Atlas production connection URI |
| `CLIENT_URL` | `https://medi-bridge-taupe.vercel.app` | Production Frontend origin for CORS & Cookies |
| `JWT_SECRET` | *(64-char random hex string)* | Signs authentication tokens (min 32 chars) |
| `CRON_SECRET` | *(32-char random hex string)* | Authenticates scheduled expiry jobs (min 24 chars) |
| `QR_SIGNING_SECRET` | *(64-char random hex string)* | Cryptographic HMAC secret for medicine QR passports |
| `STORAGE_DRIVER` | `gridfs` | Stateless cloud storage via MongoDB GridFS |
| `TRUST_PROXY_HOPS` | `2` | Reverse proxy trust level for Render / Cloudflare |
| `ANALYTICS_CACHE_SECONDS` | `60` | In-memory TTL cache for admin analytics aggregations |
| `REPORT_MAX_ROWS_CSV` | `5000` | Streamed export row cap for audit & transaction reports |
| `REPORT_MAX_ROWS_PDF` | `500` | Table row limit for generated PDF summaries |
| `NOTIFICATION_RETENTION_DAYS`| `90` | Automatic retention purge & partial TTL (`isRead: true`) for read notifications |
| `AUDIT_LOG_RETENTION_DAYS` / `JOBRUN_RETENTION_DAYS` | `365` / `90` | Automatic TTL retention windows for `auditlogs` and `jobruns` (`custodyevents` & `verifications` never expire) |
| `STORAGE_PLAN_LIMIT_MB` / `STORAGE_WARN_PERCENT` / `STORAGE_CRITICAL_PERCENT` | `512` / `70` / `85` | Atlas M0 free-tier storage budget ceiling and weekly admin alert thresholds |
| `SENTRY_DSN` / `SENTRY_ENVIRONMENT` / `SENTRY_TRACES_SAMPLE_RATE` | *(optional)* | Optional backend `@sentry/node` monitoring (`sync: false` in `render.yaml`; set `SENTRY_ENVIRONMENT=production`, `SENTRY_TRACES_SAMPLE_RATE=0`, `SENTRY_TEST_ROUTE=false`) |
| `LOG_LEVEL` | `info` | Structured logging verbosity (Pino) |
| `GEO_RADII_KM` | `5,10,20,50,100,150,200,300,400,500` | Allowed nearby search radius options in km (max value sets claim distance cap). **Note:** If `GEO_RADII_KM` is already set manually in Render's Environment tab, it overrides defaults and must be updated or removed. |
| `DEFAULT_RADIUS_KM` | `10` | Default selected nearby radius in km |
| `FEATURE_PUSH` / `FEATURE_EMAIL_DIGEST` / `FEATURE_PICKUPS` / `FEATURE_INVENTORY` / `FEATURE_RATINGS` / `FEATURE_ABUSE_REPORTS` / `FEATURE_DISPOSAL` / `FEATURE_IMPACT_PUBLIC` | `true` | Optional boolean feature toggles exposed under `/api/public/config` (`features`) and enforced via `404` when `false` |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | *(generated via `npm run push:keys`)* | Self-hosted Web Push keypair (leave unset to disable browser push cleanly; never commit keys) |
| `VAPID_SUBJECT` | `mailto:support@medibridge.org` | Contact URI included in VAPID Web Push headers |
| `PUSH_MAX_DEVICES_PER_USER` | `5` | Maximum concurrent browser subscriptions stored per user |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | *(optional SMTP credentials)* | Free/custom SMTP transport for password resets, urgent alerts, and opt-in daily digest |
| `EMAIL_DAILY_LIMIT` / `DIGEST_SEND_HOUR_IST` | `250` / `8` | Global daily outbound digest cap and preferred IST morning hour |
| `HANDOVER_SCAN_HOLD_MINUTES` | `10` | Verification window after NGO scans donor handover QR |
| `RATING_MIN_PUBLIC` / `RATING_WINDOW_DAYS` / `RATING_EDIT_WINDOW_HOURS` | `3` / `14` / `24` | Minimum public rating threshold, post-handover rating window, and edit window |
| `ABUSE_REPORT_DAILY_LIMIT` | `5` | Maximum safety reports per user per IST day |
| `DISPOSAL_POINT_STALE_DAYS` / `DISPOSAL_REMINDER_AFTER_DAYS` | `180` / `14` | Disposal point re-verification interval and donor reminder threshold |
| `ASSIST_TIMEOUT_MS` | `300` | Timeout budget in ms for synchronous AI Assist hints |
| `FEATURE_NAME_NORMALIZATION` / `FEATURE_DUP_WARNING` / `FEATURE_PHARMACIST_ASSIST` / `FEATURE_IMAGE_QUALITY` / `FEATURE_MATCH_RANKING` / `FEATURE_ROUTING_SUGGESTIONS` / `FEATURE_ANOMALY_ALERTS` / `FEATURE_LABEL_LANG` / `FEATURE_CATEGORIES` / `FEATURE_HELP_ASSISTANT` / `FEATURE_PHOTO_COMPARE` | `true` | Optional toggles for AI Assist Pack modules (`404` & UI hidden when `false`) |

---

## 4. Frontend Deployment: Vercel

1. In the Vercel Dashboard, import Git Repository `kasimshah19/MediBridge`.
2. Configure Project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `frontend`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Install Command**: `npm install`
3. Set Environment Variables:
   - `VITE_API_URL`: `https://medibridge-5n0o.onrender.com/api` (Type: `Config`)
   - **Maps Default:** No map keys are required! MediBridge uses **Leaflet + OpenStreetMap** (with our backend Nominatim proxy) as the free primary map solution across the entire app when Google variables are omitted or empty.
   - `VITE_GOOGLE_MAPS_API_KEY` *(Optional)*: Only needed if you have a Google Cloud billing account and want to enable Google Maps Platform instead of Leaflet.
   - `VITE_GOOGLE_MAPS_MAP_ID` *(Optional)*: Companion Google Cloud light Map ID for `AdvancedMarkerElement` when enabling Google Maps.
   - **Optional Free Error Monitoring (Sentry — disabled unless DSN set):**
     - **Render Backend Environment Variables:** Set `SENTRY_DSN` (secret, `sync: false`), `SENTRY_ENVIRONMENT=production`, `SENTRY_TRACES_SAMPLE_RATE=0`, `SENTRY_RELEASE` (optional git SHA), and keep `SENTRY_TEST_ROUTE=false`.
     - **Vercel Frontend Environment Variables:** Set `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT=production`, `VITE_SENTRY_TRACES_SAMPLE_RATE=0`, `VITE_SENTRY_SAMPLE_RATE=1`, and optionally `VITE_SENTRY_RELEASE`.
     - **Optional Hidden Source Maps Upload (Vercel Build Environment):** Build generates `sourcemap: 'hidden'` files and strips them from `dist/` so `.map` files are never publicly exposed. To upload them cleanly during build, also set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` in Vercel's build environment variables.
     - **Verifying Integration:** In development or after temporarily setting `SENTRY_TEST_ROUTE=true` + `ADMIN` login, trigger `POST /api/admin/system/sentry-test` (or click `"Send test error"` in the Admin Dashboard storage footer) and confirm an anonymized `SENTRY_TEST_ERROR` event with `requestId` arrives in Sentry with zero PII, then revert `SENTRY_TEST_ROUTE=false`.

> **Security Note (if optional `VITE_GOOGLE_MAPS_*` keys are ever set):** Vite bundles all `VITE_*` variables into client-side JavaScript. Only add Google keys if you apply strict **HTTP Referrer restrictions** (`https://medi-bridge-taupe.vercel.app/*`), **API restrictions** (**Maps JavaScript API**, **Places API (New)**, **Geocoding API**), and Google Cloud **quotas & billing budget alerts**. Leave them blank to use free Leaflet + OpenStreetMap.

4. Click **Deploy**. Vercel will bundle the React application and deploy to edge locations.

> **Localization & Fonts Note:** Self-hosted `@fontsource/noto-sans-devanagari` font subsets and lazy JSON bundles under `frontend/src/locales/{en,hi,mr}/` are bundled directly in `dist/` — no external Google Fonts or i18n CDN requests are made. CI runs `npm --prefix frontend run i18n:check` and `npm --prefix frontend run lint` (enforcing zero hardcoded JSX UI text) before builds.

> **PWA & Vercel Routing Note:** [frontend/vercel.json](frontend/vercel.json) serves `/sw.js` (`Cache-Control: no-cache, no-store, must-revalidate`), `/manifest.webmanifest` (`application/manifest+json`), `/icons/*`, and `/ocr/*` directly before the SPA catch-all rewrite, while `/api/:path*` stays first and un-cached.

---

## 5. Post-Deployment Verification & First-Time Boot

1. **Seed Administrator**:
   In Render's **Shell** tab (or via authenticated CLI):
   ```bash
   node src/scripts/seedAdmin.js
   ```
2. **Verify Health Probes**:
   - `curl -i https://medibridge-5n0o.onrender.com/api/health` -> Expect HTTP 200 with uptime and status.
   - `curl -i https://medibridge-5n0o.onrender.com/api/health/ready` -> Expect HTTP 200 with MongoDB connected and storage driver active.
3. **Storage Migration (Optional)**:
   If migrating existing disk uploads from previous local runs to GridFS:
   ```bash
   npm run storage:migrate
   ```
4. **Cryptographic Chain of Custody Audit**:
   Verify integrity of all historical custody ledgers in the database:
   ```bash
   npm run custody:verify
   ```
5. **Backfill Historical Inventory & Analytics Keys (Upgrade from Earlier Releases)**:
   When deploying updates onto an existing MongoDB Atlas database from your local machine (or Render Shell):
   ```bash
   # Idempotently create NGO inventory lots & initial received movements for past handovers
   MONGODB_URI="mongodb+srv://..." npm --prefix backend run backfill:inventory

   # Optional historical key / photo hash backfills (idempotent)
   MONGODB_URI="mongodb+srv://..." npm --prefix backend run backfill:forecast
   MONGODB_URI="mongodb+srv://..." npm --prefix backend run backfill:phash
   ```
6. **Database Consistency Audit (`qa:consistency`)**:
   ```bash
   MONGODB_URI="mongodb+srv://..." npm --prefix backend run qa:consistency
   ```

---

## 6. Automated Scheduled Jobs (Cron & GitHub Actions)

Render free/starter web services sleep if inactive. MediBridge includes three scheduled internal job workflows under `.github/workflows/` (all sharing the **same two GitHub Repository Secrets**: `BACKEND_URL` without trailing slash or `/api`, and `CRON_SECRET` matching Render's `CRON_SECRET`):
- **`POST /api/internal/jobs/expiry`** (`.github/workflows/expiry-check.yml`, daily `18:35 UTC` / `00:05 IST`): Expiry priority transitions and retention alerts.
- **`POST /api/internal/jobs/hourly`** (`.github/workflows/hourly-jobs.yml`, `7 * * * *` hourly): Due Web Push retries, pickup 24h/2h reminders & post-slot prompts, NGO inventory expiry alerts, and 14-day disposal reminders.
- **`POST /api/internal/jobs/daily-digest`** (`.github/workflows/daily-digest.yml`, `30 2 * * *` / `08:00 IST`): Idempotent role-scoped daily summary emails (capped by `EMAIL_DAILY_LIMIT=250`).

> **Startup Catch-Up After Cold Starts:** Both `runStartupCatchupIfRequired()` (expiry checks) and `runHourlyStartupCatchupIfRequired()` (pickup reminders, overdue prompts, push retries) execute automatically non-blockingly at server boot if a Render free instance woke up after missing a scheduled window.
> **VAPID Web Push Keys:** Generate a keypair once locally via `npm --prefix backend run push:keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:...`) in Render Environment Variables. Leave them unset to keep browser push disabled cleanly with zero errors. Notice iOS Web Push requires iOS 16.4+ and opening MediBridge from the iOS **Home Screen** standalone PWA.
> **GitHub Actions Note:** Free GitHub scheduled crons may experience minor queue delays at the top of the hour and repositories inactive for 60+ days pause scheduled workflows until manually re-enabled. Set `ENABLE_INTERNAL_CRON=true` only on always-on hosts to run matching `node-cron` schedules in-process.

### Encrypted Scheduled Backups (Weekly GitHub Actions)
- Workflow: `.github/workflows/backup.yml` (schedule `40 20 * * 0` UTC + `workflow_dispatch` with `mode=full|critical_only`).
- **Private Repository Requirement (Mandatory):** The workflow enforces `private === true` (via event payload and GitHub REST API) and refuses to run on public repositories because even encrypted archives expose repository workflow metadata and artifacts to fork/public viewers.
  - **Alternative if the GitHub repository must stay public:** Do **not** enable GitHub Action backup artifacts. Instead, run `BACKUP_PASSPHRASE="<strong-passphrase>" npm --prefix backend run backup:local -- --uri="$MONGODB_URI_BACKUP" --i-know-this-is-production` manually from a trusted encrypted workstation and store the `.mbkp.enc` archive offline / in a private encrypted cloud vault.
- **Required GitHub Secrets (`Settings -> Secrets and variables -> Actions`):**
  - `MONGODB_URI_BACKUP`: The read-only MongoDB Atlas `medibridge_backup` user URI created in Section 2.
  - `BACKUP_PASSPHRASE`: High-entropy passphrase (`>= 24` chars) stored in your team password manager (never in git) used for symmetric AES-256 encryption before artifacts leave the runner.
- **First Backup Run & Local Restore Drill:**
  1. Confirm the repository is **Private** and both `MONGODB_URI_BACKUP` and `BACKUP_PASSPHRASE` secrets are set.
  2. Open **GitHub -> Actions -> MediBridge Encrypted Scheduled Backups -> Run workflow** (`mode=full`). Confirm green completion and download the `medibridge-backup-full-*` artifact onto a trusted machine.
  3. Test-restore locally against a throwaway local `*_restore-test` database via `BACKUP_PASSPHRASE="..." npm --prefix backend run backup:restore-drill -- --in="path/to/archive.gz.gpg" --uri="mongodb://127.0.0.1:27017/medibridge_restore-test"` and delete temporary decrypted files afterward.
- See [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md) for retention policy (30 days), size limits (400 MB guard), and full disaster-recovery restore steps.

---

## 7. Cold Start Mitigation

Render free/starter tier spins down after 15 minutes of inactivity:
1. **Health Keep-Alive**:
   Add a free monitor (e.g., [UptimeRobot](https://uptimerobot.com) or [BetterStack](https://betterstack.com)) pinging `https://medibridge-5n0o.onrender.com/api/health` every 10 minutes.
2. **Graceful User Experience**:
   The MediBridge frontend includes built-in Axios interceptors and a `ServerWakingBanner` component that automatically detects 502/503/504 cold starts, shows an animated waking banner, and auto-retries requests every 5 seconds until the server responds.

---

## 8. AI Assist Pack Operations & One-Time Backfills

- **Part 1 Name Normalization Backfill:** When upgrading an environment with existing `Medicine` or `Request` records, run `npm --prefix backend run backfill:medicine-keys` (idempotent) to populate `medicineKey` and `genericKey` indexes. Sync the mirrored pure library before frontend builds with `npm --prefix frontend run sync:medicine-names`.
- **Per-Feature Emergency Disable:** Any assistive feature can be toggled off via Render environment variables (e.g., `FEATURE_NAME_NORMALIZATION=false`), immediately returning `404` on its endpoints and hiding its UI controls without affecting core workflows.

AI assists, human decides.
