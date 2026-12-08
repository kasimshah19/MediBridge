# MediBridge Manual & Automated QA Verification Matrix (Phases 0–8)

Every route, user role, state machine, security boundary, and UX surface verified systematically during the QA pass.

## Per-Phase Summary Counts

| Phase | Scope | Total Cases | Pass | Fail | Blocked | Notes |
|---|---|---|---|---|---|---|
| **Phase 0** | App Boot, Security Headers, CORS, Health & Config | 10 | 10 | 0 | 0 | Verified locally & on Render/Vercel |
| **Phase 1** | Authentication, Sessions, Lockout, RBAC & Profile | 15 | 14 | 0 | 1 | Password reset SMTP email delivery `BLOCKED` (no live SMTP inbox in test harness; reset token DB/unit verified) |
| **Phase 2** | Organization Onboarding, Docs & Admin Review | 10 | 10 | 0 | 0 | Magic-byte filter, 6-doc limit, RBAC streaming |
| **Phase 3** | Donations, Screening Engine, Photos & Storage | 12 | 12 | 0 | 0 | Local & GridFS verified (`BUG-08` fixed) |
| **Phase 4** | Pharmacist Verification Queue, 6-Check & More Info | 11 | 11 | 0 | 0 | Concurrency claim lock & PII isolation verified |
| **Phase 5** | Geospatial Matching, NGO Demands & Claims | 14 | 14 | 0 | 0 | `BUG-09` & `BUG-15` fixed, 20x race 1-winner |
| **Phase 6** | QR Custody Chain, Handover Pass, PDFs & Verify Page | 14 | 13 | 0 | 1 | Live mobile phone hardware camera scan `BLOCKED` (covered via headless QR mock + manual code + image upload) |
| **Phase 7** | Expiry Tracking, Reminders, Cron & Catch-Up Jobs | 11 | 10 | 0 | 1 | GitHub Actions `Daily expiry check` fails on live repo due to missing/mismatched secrets (`BUG-18`) |
| **Phase 8** | Analytics, Reports, Users, Audit & UI Polish | 13 | 12 | 0 | 1 | External SendGrid/Render dashboard UI settings inspection `BLOCKED` (no operator credentials) |
| **Total** | **All Phases (0–8)** | **110** | **106** | **0** | **4** | All interactive software behaviors verified; 4 items blocked strictly on external infra/hardware |

---

## Detailed Feature Verification Table

### Phase 0: Platform Boot, Security Hygiene & Health

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P0-01 | `GET /api/health` returns environment, uptime, DB state | Backend Int / E2E / Live | `health.test.js`, `autocannon`, Render smoke | **PASS** |
| P0-02 | `GET /api/health/ready` returns 200 ready when DB connected | Backend Int / E2E / Live | `health.test.js`, `security.spec.js`, Render smoke | **PASS** |
| P0-03 | `GET /api/public/config` & `/api/public/impact` return safe public counters | Backend Int / E2E | `auth-org-users.int.test.js`, `landing.png` | **PASS** |
| P0-04 | `npm run security:check` passes with zero tracked `.env` or media secrets | CLI Script | `backend/src/scripts/securityCheck.js` | **PASS** |
| P0-05 | Git history & `frontend/dist` secret scan | Security Scan | `git log -G`, `Select-String dist` | **PASS** |
| P0-06 | Production Helmet headers (`HSTS`, `X-Frame-Options: DENY`, `nosniff`, `CSP`) | Backend / Live Smoke | `curl.exe -sI` Render & Vercel | **PASS** |
| P0-07 | Foreign `Origin` CSRF blocked with 403 & no `ACAOrigin` in production | Backend Int / Live | `security-probes.int.test.js`, Render curl | **PASS** |
| P0-08 | Request ID header (`X-Request-Id`) attached & error stack hidden in prod | Backend Int / ErrorHandler | `security.test.js`, `services-depth.int.test.js` | **PASS** |
| P0-09 | `vite build` code splitting chunks lazy-loaded safely (`charts`, `maps`, `qr`, `motion`) | Frontend Build | `frontend npm run build` | **PASS** |
| P0-10 | SPA deep-link rewrite on `/verify` & `/admin/analytics` on Vercel (`200 OK`) | Live Smoke | `curl.exe` Vercel SPA check | **PASS** |

### Phase 1: Auth, Account Lifecycle, RBAC & Profile

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P1-01 | Register Donor, Pharmacist (pending), and NGO (pending) | Backend Int / E2E | `auth-org-users.int.test.js`, `happy-path.spec.js` | **PASS** |
| P1-02 | Block Admin self-registration (`400` Zod / `403` controller) & duplicate email (`409`) | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P1-03 | Cookie security flags (`httpOnly`, `sameSite`, `secure` in prod) on login | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P1-04 | Generic wrong-password message & lockout after 5 failures (`423` / `401`) | Backend Int / E2E | `auth-org-users.int.test.js`, `validation.spec.js` | **PASS** |
| P1-05 | Account unlock after 15-min lockout window | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P1-06 | Password change invalidates prior JWTs via `tokenVersion` | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P1-07 | Forgot/reset password token hash, single-use expiry & generic email response | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P1-08 | Live SMTP password-reset inbox email delivery end-to-end | External Infra | No test SMTP mailbox credentials | **BLOCKED** |
| P1-09 | Unauthenticated access returns 401 across all protected routes & redirects UI | Backend Int / E2E | `security-probes.int.test.js`, `rbac.spec.js` | **PASS** |
| P1-10 | Pending Pharmacist/NGO routed to `/approval-pending` with status banner | E2E | `resilience.spec.js` | **PASS** |
| P1-11 | Admin suspend/block/reactivate revokes session immediately (`401`/`403`) | Backend Int / E2E | `security.spec.js`, `auth-org-users.int.test.js` | **PASS** |
| P1-12 | Deep-link `?next=` preservation & open-redirect `//evil.com` sanitization | Frontend Unit | `routes-auth-forms.test.jsx` (`BUG-05`) | **PASS** |
| P1-13 | `PATCH /api/users/me` updates nested fields & ignores mass assignment | Backend Int / Security | `security-probes.int.test.js`, `BUG-03` | **PASS** |
| P1-14 | Axios 401/429 & `server-waking` banner events + session modal | Frontend Unit | `ui-components.test.jsx`, `wizards-and-axios.test.jsx` | **PASS** |
| P1-15 | Strict `/api/auth/*` rate limiter (`15 req/15m` login, `5 req/hr` reset `BUG-17`) | Load / Burst Probe | `qaLoadAndExplain.mjs` (`15x 401 -> 5x 429`) | **PASS** |

### Phase 2: Organization Onboarding & Admin Review

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P2-01 | 4-step `NgoOnboarding` wizard validation & Leaflet map mock | Frontend Unit / E2E | `wizards-and-axios.test.jsx`, `full-roles-and-visuals.spec.js` | **PASS** |
| P2-02 | `POST /api/organizations` enforces single org per NGO (`409` duplicate) | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P2-03 | Document upload validates magic bytes (rejects SVG/EXE spoofs, `415`/`400`) | Backend Int / Security | `auth-org-users.int.test.js`, `security-probes.int.test.js` | **PASS** |
| P2-04 | Enforces max 5MB file size limit & max 6 documents per org | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P2-05 | Document download stream enforces owner/admin RBAC (`403` cross-tenant) | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P2-06 | Submit requires both `registration_certificate` & `id_proof` | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P2-07 | Admin reject with clinical note allows NGO edit & resubmit | Backend Int | `auth-org-users.int.test.js` | **PASS** |
| P2-08 | Admin verify marks `organization.verificationStatus = verified` & user approved | Backend Int / E2E | `happy-path.spec.js` | **PASS** |
| P2-09 | Unverified/pending/rejected NGOs hidden from public & donor geo searches | Backend Int | `geo-claims-custody.int.test.js` | **PASS** |
| P2-10 | Nominatim `/api/geocode/search` & `/reverse` proxied cleanly (`nock` verified) | Backend Int | `services-depth.int.test.js` | **PASS** |

### Phase 3: Donations, Screening Engine & Storage

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P3-01 | `DonateWizard` multi-step form & empty-medicine toast guard | Frontend Unit / E2E | `wizards-and-axios.test.jsx`, `full-roles-and-visuals.spec.js` | **PASS** |
| P3-02 | `POST /api/donations` draft CRUD (owner-only, `404` cross-tenant IDOR) | Backend Int / Security | `donations-verification-expiry.int.test.js`, `security-probes` | **PASS** |
| P3-03 | Automated screening rejects <60d expiry, opened pack, cold-chain, injections, narcotics | Backend Unit/Int / E2E | `screening.test.js`, `validation.spec.js` | **PASS** |
| P3-04 | Mixed compliant + unsafe donation passes compliant items & rejects unsafe items | Backend Int / E2E | `donations-verification-expiry.int.test.js`, `validation.spec.js` | **PASS** |
| P3-05 | Photo upload enforces magic bytes, 5MB cap, 4-photo limit & strips EXIF metadata | Backend Int | `geo-claims-custody.int.test.js`, `donations-verification-expiry` | **PASS** |
| P3-06 | `STORAGE_DRIVER=local` save, stream, path-traversal guard & delete | Backend Int | `services-depth.int.test.js` | **PASS** |
| P3-07 | `STORAGE_DRIVER=gridfs` save, stream & delete via Mongoose 8 (`BUG-08` fixed) | Backend Int / E2E | `geo-claims-custody.int.test.js`, E2E (`gridfs`) | **PASS** |
| P3-08 | Non-India coordinates (`lat`/`lng` outside bbox) rejected cleanly | Backend Int | `geo-claims-custody.int.test.js` | **PASS** |
| P3-09 | Donor cancellation sets `donor_cancelled` & writes immutable custody event | Backend Int / E2E | `donations-verification-expiry.int.test.js`, `resilience.spec.js` | **PASS** |
| P3-10 | `MonthYearPicker` accessible select labels (`BUG-19` fixed) | Accessibility E2E | `accessibility.spec.js` (`/donor/donate`) | **PASS** |
| P3-11 | `GET /api/donations/:id/labels.pdf` generates 2x4 QR PDF for approved items | Backend Int | `donations-verification-expiry.int.test.js` | **PASS** |
| P3-12 | Sharp WebP compression ratio & Atlas M0 storage capacity calculated | Load / Storage Script | `qaLoadAndExplain.mjs` | **PASS** |

### Phase 4: Pharmacist Verification & Clinical Safety

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P4-01 | Pharmacist queue tabs (`awaiting`, `mine`, `needs_info`, `all`) & priority sorting | Backend Int / E2E | `services-depth.int.test.js`, `full-roles-and-visuals.spec.js` | **PASS** |
| P4-02 | Concurrent donation verification claim lock prevents double-claim (`409`) | Backend Int | `donations-verification-expiry.int.test.js` | **PASS** |
| P4-03 | `ChecklistToggle` & `VerificationPanel` disable Approve until all 6 checks checked | Frontend Unit | `ui-components.test.jsx`, `routes-auth-forms.test.jsx` | **PASS** |
| P4-04 | Reject decision enforces reasonCode & min 10-char note | Frontend Unit / Backend | `routes-auth-forms.test.jsx`, `services-depth.int.test.js` | **PASS** |
| P4-05 | More Info (`MORE_INFO_REQUIRED`) request + donor clarification response (max 2 rounds) | Backend Int | `donations-verification-expiry.int.test.js` | **PASS** |
| P4-06 | Release claim returns donation to `submitted` pool & clears lock | Backend Int | `services-depth.int.test.js` | **PASS** |
| P4-07 | Pharmacist screens & verification responses omit donor phone & street address | Backend Int / E2E | `security.spec.js` | **PASS** |
| P4-08 | Verification assigns unique `MED-YYYY-XXXXXX` ID & HMAC QR payload (`BUG-08`/QR) | Backend Int / E2E | `happy-path.spec.js` | **PASS** |
| P4-09 | Pharmacist approval gate blocks pending/rejected pharmacists (`403`) | Backend Int | `services-depth.int.test.js` | **PASS** |
| P4-10 | Pharmacist inspection history filterable by decision | E2E | `full-roles-and-visuals.spec.js` (`/pharmacist/history`) | **PASS** |
| P4-11 | Admin verification audit log lists clinical decisions without raw PII | E2E | `full-roles-and-visuals.spec.js` (`/admin/verification`) | **PASS** |

### Phase 5: Geospatial Matching, Requirements & Claims

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P5-01 | `npm run geo:check` confirms `2dsphere` indexes & `$geoNearCursor` explain stage | CLI / Mongo Explain | `geoCheck.js`, `qaLoadAndExplain.mjs` | **PASS** |
| P5-02 | Radii filters (2, 8, 15, 30 km vs 5/10/20 km) filter organizations accurately | Backend Int | `geo-claims-custody.int.test.js` | **PASS** |
| P5-03 | `GET /api/ngo/available` & `GET /api/ngo/summary` return real matches (`BUG-09`) | Backend Int / E2E | `geo-claims-custody.int.test.js`, `ngo-find-medicines.png` | **PASS** |
| P5-04 | `GET /api/donations/:id/nearby-organizations` works cleanly (`BUG-15`) | Backend Int | `services-depth.int.test.js` | **PASS** |
| P5-05 | NGO privacy grid approximation (~1km) applied until claim accepted | E2E / Visual | `ngo-find-medicines.png` | **PASS** |
| P5-06 | `NgoRequirements` blocks controlled narcotics & cold-chain keywords client & server | Frontend Unit / Backend | `wizards-and-axios.test.jsx`, `geo-claims-custody.int.test.js` | **PASS** |
| P5-07 | Multi-factor matching scorer ranks urgency, expiry, name similarity & distance | Backend Unit / Int | `matching.test.js`, `services-depth.int.test.js` | **PASS** |
| P5-08 | Both NGO-initiated & Donor-initiated claims create, decline (24h cooldown) & accept | Backend Int | `services-depth.int.test.js`, `geo-claims-custody.int.test.js` | **PASS** |
| P5-09 | Parallel `acceptClaim` on overlapping differently ordered IDs: 20x consecutive races = strictly 1 winner (`BUG-07`) | Concurrency Int | `geo-claims-custody.int.test.js` | **PASS** |
| P5-10 | Cancelling accepted claim BEFORE handover releases reserved medicines & cancels transfer | Backend Int | `services-depth.int.test.js` | **PASS** |
| P5-11 | Cancelling completed claim AFTER receipt blocked with `409 Conflict` (`BUG-11`) | Backend Int | `geo-claims-custody.int.test.js` | **PASS** |
| P5-12 | ExpiryCountdown on `/ngo/find` & `ItemSelectList` renders real days remaining (`BUG-21`) | Visual / E2E | `ngo-find-medicines.png` (`235 days left`) | **PASS** |
| P5-13 | `DonorNearby` select accessible & matching flow navigates cleanly | E2E | `full-roles-and-visuals.spec.js` (`/donor/nearby`) | **PASS** |
| P5-14 | Pending/unverified NGOs blocked from creating claims/requirements (`403`) | Backend Int | `services-depth.int.test.js` | **PASS** |

### Phase 6: Custody Chain, QR Handover Pass & Verification

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P6-01 | SHA-256 hash chain recorded at submit, verify, match, handover & expiry | Backend Int | `geo-claims-custody.int.test.js`, `verifyCustody.js` | **PASS** |
| P6-02 | `npm run custody:verify` validates all 15 DB custody chains (0 broken) | CLI Script | `backend/src/scripts/verifyCustody.js` | **PASS** |
| P6-03 | Tampered custody event detected immediately (`chainValid: false` + broken seq) | Backend Int | `geo-claims-custody.int.test.js` | **PASS** |
| P6-04 | HMAC QR signing rejects altered expiry/batch/ID tokens cleanly | Backend Unit / Int | `qr.test.js`, `geo-claims-custody.int.test.js` | **PASS** |
| P6-05 | Handover token single-use, 5-attempt lockout (`429`) & atomic consumption (`BUG-06`) | Backend Int | `geo-claims-custody.int.test.js`, `services-depth.int.test.js` | **PASS** |
| P6-06 | Parallel `receiveTransferItems` on same token: strictly 1 succeeds (`[200, 400]`) | Concurrency Int | `geo-claims-custody.int.test.js` | **PASS** |
| P6-07 | Partial/mixed item receipt (`received` + `rejected` + `not_presented`) sets `partially_completed` | Backend Int | `services-depth.int.test.js`, `geo-claims-custody.int.test.js` | **PASS** |
| P6-08 | Handover UI manual code lookup & item verification on WebKit/Firefox/Chromium (`BUG-22`) | E2E Cross-Browser | `happy-path.spec.js` (Chromium, Firefox, WebKit, Pixel 5, iPhone 12) | **PASS** |
| P6-09 | Live physical device camera QR scan | Hardware Camera | No physical mobile camera stream in headless environment | **BLOCKED** |
| P6-10 | Receipt PDF downloads for authorized NGO/Donor (`403` cross-tenant) | Backend Int / E2E / Sec | `happy-path.spec.js`, `security-probes.int.test.js` | **PASS** |
| P6-11 | Public `/verify/:medicineId` displays verified inspection & custody timeline | E2E | `happy-path.spec.js` | **PASS** |
| P6-12 | Public `/verify` renders single Navbar & Footer inside `PublicLayout` (`BUG-24`) | Visual / E2E | `verify-public.png`, `full-roles-and-visuals.spec.js` | **PASS** |
| P6-13 | `CustodyTimeline` role redaction omits actor email/phone on public & cross-role views | Backend Int | `services-depth.int.test.js` | **PASS** |
| P6-14 | Custody `/api/custody/donations/:id` blocks unrelated NGOs (`403`) cleanly | Backend Int | `services-depth.int.test.js` | **PASS** |

### Phase 7: Automated Expiry, Alerts & Cron Jobs

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P7-01 | Expiry alerts generated idempotently at d90, d30 & d7 without duplicate notifications | Backend Int | `donations-verification-expiry.int.test.js`, `services-depth.int.test.js` | **PASS** |
| P7-02 | Dynamic priority elevation (`normal -> medium -> high -> critical`) as expiry approaches | Backend Int | `donations-verification-expiry.int.test.js` | **PASS** |
| P7-03 | Newly expired stock leaves approved inventory, cancels pending claims & records `EXPIRED` | Backend Int | `services-depth.int.test.js` | **PASS** |
| P7-04 | 48h expired claim cleanup releases reserved stock & notifies initiator | Backend Int | `services-depth.int.test.js` | **PASS** |
| P7-05 | 3-day uncollected transfer reminder (`reminderSentAt`) & 14-day stale transfer auto-cancel | Backend Int | `services-depth.int.test.js` | **PASS** |
| P7-06 | `POST /api/internal/jobs/expiry` rejects missing/wrong `x-cron-secret` (`401`) | Backend Int / Live | `security-probes.int.test.js`, Render smoke | **PASS** |
| P7-07 | Live GitHub Actions `Daily expiry check` workflow health | CI / Production Cron | Failed 2026-12-05..07 (`BUG-18`: verify repo secrets `BACKEND_URL`/`CRON_SECRET`) | **BLOCKED (BUG-18)** |
| P7-08 | Timezone determinism across `TZ=UTC`, `TZ=Asia/Kolkata`, `TZ=America/Los_Angeles` | Backend Unit/Int | 29/29 tests passed in each of 3 timezones | **PASS** |
| P7-09 | `DonorExpiry`, `PharmacistExpiry`, `AdminExpiry` filters & summary endpoints (`400` bad preset) | Backend Int / E2E | `full-roles-and-visuals.spec.js`, `analytics-reports-security.int.test.js` | **PASS** |
| P7-10 | `qa:consistency` DB state/custody/orphan check exits 0 with 0 anomalies | CLI Diagnostic | `backend/scripts/consistencyCheck.js` | **PASS** |
| P7-11 | Admin manual expiry sweep button & job history modal UI render cleanly | E2E | `full-roles-and-visuals.spec.js` (`/admin/expiry`) | **PASS** |

### Phase 8: Analytics, Compliance Reports, Users, Audit & Polish

| ID | Feature / Scenario | Layer Verified | Evidence / Command | Result |
|---|---|---|---|---|
| P8-01 | `GET /api/admin/analytics/overview` returns real wastage units (`BUG-10`) & 0 PII | Backend Int / E2E / Sec | `analytics-reports-security.int.test.js`, `security.spec.js` | **PASS** |
| P8-02 | Timeseries zero-filling in `Asia/Kolkata` across `day`, `week`, `month` | Backend Unit / Int | `analytics-reports-security.int.test.js`, `analytics.test.js` | **PASS** |
| P8-03 | Funnel counts (`submitted -> screening -> approved -> matched -> transferred`), rejections & geo clusters | Backend Int / E2E | `analytics-reports-security.int.test.js`, `mobile-admin-analytics.png` | **PASS** |
| P8-04 | PDF summary & streamed CSV reports across all 6 report types + CSV formula escaping | Backend Int / Security | `analytics-reports-security.int.test.js`, `security-probes.int.test.js` | **PASS** |
| P8-05 | `AdminUsersPage` search, filter, suspend, reactivate, block & RBAC protection (`403`) | Backend Int / E2E | `auth-org-users.int.test.js`, `full-roles-and-visuals.spec.js` | **PASS** |
| P8-06 | `AdminAuditPage` masked IP, filterable actions & CSV export | Backend Int / E2E | `auth-org-users.int.test.js`, `full-roles-and-visuals.spec.js` | **PASS** |
| P8-07 | Zero leftover `Roadmap`, `Phase 8`, or `Coming soon` badges in Admin/Role sidebars | E2E / Visual | `full-roles-and-visuals.spec.js`, `admin-analytics.png` | **PASS** |
| P8-08 | Light UI surface parity enforced (zero dark mode surfaces) | E2E Visual Check | `full-roles-and-visuals.spec.js` | **PASS** |
| P8-09 | WCAG 2.1 AA critical axe-core audit (`chromium` + `firefox` + `webkit` + `mobile-360`) | E2E Accessibility | `accessibility.spec.js` (0 critical violations post `BUG-19`) | **PASS** |
| P8-10 | 360px / 768px / 1280px responsive grid & touch target checks (`Pixel 5`, `iPhone 12`, `mobile-360`) | E2E Mobile Matrix | `responsive.spec.js`, `mobile-landing.png` | **PASS** |
| P8-11 | Lighthouse Desktop (`/` Perf 74–95, `/admin/analytics` Perf 98 / A11y 98) & Mobile (`/` Perf 64–66 / SEO 100) | Performance Audit | `runLighthouse.mjs` | **PASS** |
| P8-12 | ESLint (`0` errors on source files) & 18/18 Vitest frontend tests | Frontend Static & Unit | `npm run lint`, `npm test` | **PASS** |
| P8-13 | Render & Vercel operator dashboard settings inspection (plan limits, private env vars) | Platform Console | Requires account owner login | **BLOCKED** |
