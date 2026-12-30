# 🔒 MediBridge Security Architecture & Threat Model

This document outlines the security architecture, threat model, cryptographic mechanisms, data privacy policies, and defensive controls implemented across **MediBridge**.

---

## 1. Threat Model & Attack Surface

| Threat Vector | Potential Impact | Defensive Controls in MediBridge |
| :--- | :--- | :--- |
| **Tampering with Medicine Journey** | Malicious actor modifies verification status, batch details, or timestamps. | **Cryptographic Chain of Custody**: Append-only MongoDB collection with Mongoose runtime mutation block (`pre('save')`, `pre('updateOne')` reject edits). Every event is cryptographically bound to its predecessor via SHA-256 hash chaining. |
| **Forged Medicine QR Codes** | Counterfeiter prints arbitrary QR stickers claiming platform approval. | **HMAC-SHA256 Signature**: Medicine passports encode a tamper-proof signature generated using `QR_SIGNING_SECRET`. Verification endpoint verifies cryptographic authenticity before returning details. |
| **Session Hijacking & Zombie Tokens** | Blocked or suspended user continues making requests with active JWT. | **Token Versioning (`tokenVersion`)**: Every user document stores an integer `tokenVersion` included in JWT claims. When an admin suspends, blocks, or resets password, `tokenVersion` increments, immediately revoking existing tokens on the next request. |
| **Donor PII Exposure & Doxxing** | Malicious scraper or rogue pharmacist collects donor phone numbers or home addresses. | **Strict Redaction Middleware & Projections**: Pharmacist queues, custody traces, and public APIs strip phone numbers, email addresses, and line-1 street addresses at query and serialization levels. |
| **Location Tracking & Surveillance** | Metadata embedded in uploaded medicine photos leaks donor home coordinates. | **Sharp Image Pipeline**: All incoming JPEG/PNG/WebP photos are processed with Sharp to auto-rotate, strip EXIF metadata (removing GPS latitude/longitude), downsample to max 1600px, and re-compress. |
| **CSRF / Cross-Origin Attacks** | Third-party website executes unauthorized state mutations on behalf of authenticated users. | **Origin Verification**: State-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) require `Origin` or `Referer` matching `CLIENT_URL` in production; non-matching origins are blocked with 403 and logged to `AuditLog` as `ORIGIN_CHECK_FAILED`. |
| **Spreadsheet Formula Injection (CSV Injection)**| Attacker submits medicine name like `=cmd\|' /C calc'!A0` to compromise admin workstations during export. | **CSV Sanitization**: All cells starting with `=`, `+`, `-`, `@`, or `\t` are prefixed with a single quote (`'`), preventing spreadsheet calculation engines from executing formulas upon opening. |
| **Brute Force & DoS** | Automated bot brute forces login passwords, OTPs, or hammers heavy aggregation endpoints. | **Centralized Rate Limiting**: Scoped rate limiters (Auth: 20 req/hr, Analytics: 120 req/min, Reports: 20 req/hr, Global: 300 req/15min) via `express-rate-limit`. |

---

## 2. Cryptographic Specifications

### 2.1 QR Passport Verification (HMAC-SHA256)
When a medicine passes pharmacist verification, a digital passport is signed using the server's private `QR_SIGNING_SECRET`:

$$\text{Signature} = \text{HMAC-SHA-256}(\text{medicineId}, \text{QR\_SIGNING\_SECRET})[:32]$$

The public verification endpoint (`GET /api/public/verify/:medicineId?token=...`) validates the signature in constant time using `crypto.timingSafeEqual` to prevent timing attacks.

### 2.2 Immutable Custody Hash Chain (SHA-256)
The history of each medicine is tracked via sequential, tamper-evident events:

$$H_0 = \text{"GENESIS"}$$

$$H_n = \text{SHA-256}\Big(H_{n-1} \mathbin{\Vert} \text{"|"} \mathbin{\Vert} \text{canonicalJSON}(\text{payload})\Big)$$

- `canonicalJSON` recursively sorts all object keys lexicographically and formats timestamps as UTC ISO-8601 strings, guaranteeing identical hash calculation across all platforms.
- Database integrity can be audited at any time via `npm run custody:verify` or `GET /api/admin/custody/verify-all`.

### 2.3 Instant Token Revocation via `tokenVersion`
MediBridge implements stateless JWTs with stateful instant revocation:
1. `User` schema contains `tokenVersion: { type: Number, default: 0 }`.
2. `generateToken` embeds `{ id, tokenVersion }` in JWT payload.
3. `protect` middleware compares `decoded.tokenVersion === user.tokenVersion`.
4. On `suspend`, `block`, or password change, `user.tokenVersion++` is saved, causing any active token held by an attacker or suspended user to fail authentication instantly.

---

## 3. Privacy & PII Redaction Policy

MediBridge enforces strict privacy boundaries:
1. **Donor Privacy**:
   - Donors' contact numbers and email addresses are never returned to pharmacists or in public trace endpoints.
   - Exact coordinates (`[longitude, latitude]`) are rounded to 2 decimal places in public maps and admin geo aggregations (~1.1 km precision) to prevent home identification.
2. **IP Masking**:
   - All audit logs and administrative exports mask the last octet of client IP addresses (e.g., `103.21.54.xxx`).
3. **Photo Metadata Sanitation**:
   - Camera model, serial number, focal length, and GPS coordinates are irreversibly stripped before images are saved to disk or GridFS.

---

## 4. Security Headers & Defense in Depth

Configured via `helmet` and custom Express middleware in `src/app.js`:
- **Content-Security-Policy (CSP)**: Restricts scripts to self, inline styles for Tailwind, and OpenStreetMap tile origins.
- **Strict-Transport-Security (HSTS)**: 1 year max-age with preload enabled.
- **X-Content-Type-Options**: `nosniff`.
- **X-Frame-Options**: `DENY` to prevent clickjacking.
- **Parameter Pollution (`hpp`)**: Prevents array parameter pollution attacks.
- **NoSQL Injection (`express-mongo-sanitize`)**: Strips `$` and `.` from request bodies and query parameters.
- **Centralized Structured Logging (`pino`)**: Automatically masks sensitive headers (`Authorization`, `Cookie`) and request bodies containing `password`, `token`, or `secret`.

---

## 5. Smart Fraud Detection Data Exposure & Fairness Controls

- **Projection Isolation (`select: false` + Deep Sanitization):** `Donation.riskAssessment`, `Donation.riskReview`, `Donation.riskReviewHistory`, `Medicine.photos.phash`, and `Medicine.photos.phashChunks` are all marked `select: false` at the Mongoose schema level and stripped defensively by `stripRiskAndHashFields()` on donor endpoints.
- **Role-Based Disclosure:**
  - **Public / Donor / NGO routes & `/api/public/config`:** Zero exposure of risk scores, signals, flags, or perceptual hashes.
  - **Pharmacist queue & detail (`/api/verification/*`):** Queue exposes `{ level, flagged }`; detail exposes only `{ level, signals: [{ code, message }] }` with neutral wording (never raw points, numeric evidence about other donors, user IDs, or hashes).
  - **Admin monitor (`/api/admin/risk/*`):** Restricted via `authorizeRoles(ROLES.ADMIN)` with full breakdown, donor history aggregates, recompute, and human review notes logged to `AuditLog`.
- **Fairness & Non-Automation:** Rules evaluate only platform activity and perceptual image hashes—never name, city, religion, gender, phone, IP, or device traits—and never auto-block users or alter verification outcomes.

---

## 6. Feature Flag Isolation & Notification Parameter Redaction

- **Fail-Closed Feature Gating (`requireFeature`):** Disabled modules (`FEATURE_* = false`) return HTTP `404` cleanly at router boundaries so no disabled endpoints remain reachable.
- **Zero-PII Notification `i18n.params` (`sanitizeNotificationParams`):** All calls through `notify()` strip credentials, emails, phone numbers, street addresses, and raw coordinates before persisting `Notification.i18n.params`, storing only codes, counts, dates, statuses, or public organization/medicine labels.

---

## 7. Translation Safety, Legal Precedence & Locale Validation

- **Allowlisted Locales:** Both backend (`User.preferredLanguage` Zod/Mongoose enum `['en', 'hi', 'mr']`) and frontend (`normalizeLanguageCode`) allowlist supported codes cleanly, preventing prototype-pollution or path-traversal keys in `i18next` resource loading.
- **XSS-Safe Interpolation:** All UI strings rely on React JSX escaping and `i18next` `escapeValue` rather than unsafe HTML injection (`dangerouslySetInnerHTML`), keeping translated notification and error payloads safe from XSS.
- **Legal & Compliance Precedence:** `Terms` (`/terms`) and `Privacy` (`/privacy`) display a clear `"Translations are for convenience. The English version prevails."` notice in non-English locales, while downloadable custody PDF receipts and audit CSVs remain canonical English for regulatory traceability.

---

## 8. PWA Caching Privacy & Cookie Integrity

- **Zero API or Auth Blob Caching:** Service Worker fetch routing never matches `/api/*`, `/photos`, `/documents`, `/receipt`, `/labels`, `/uploads`, map tiles, or requests carrying `Authorization`, and `privacySafeCachePlugin` rejects any response carrying `Set-Cookie` or `Cache-Control: no-store|private`.
- **Session & Logout Cache Hygiene:** `AuthContext.logout()` triggers `clearRuntimeCachesOnLogout()`, deleting runtime caches (`medibridge-ocr-v1`, `medibridge-fonts-v1`, etc.) while leaving the `/sw.js` shell worker intact, and Remember-me HTTP-only cookies pass directly between browser and backend API without SW interception.
- **No Offline Write Queuing:** Non-GET mutations reject cleanly when offline (`OFFLINE_ACTION_BLOCKED`) and offline write buttons are disabled in the UI, eliminating duplicate submissions, stale verification claims, or replay conflicts.

---

## 9. Web Push Privacy, Device Isolation & Digest Token Security

- **At-Rest Encryption Keys Hidden by Default (`select: false`):** `PushSubscription.endpoint` and `PushSubscription.keys` are marked `select: false` on Mongoose schemas; duplicate endpoints deduplicate via SHA-256 `endpointHash`, device lists expose only coarse `browserLabel` + `currentDevice`, and `POST /api/auth/logout` deletes only the signing-out browser's subscription (`pushEndpoint`).
- **Zero-PII Lock Screen & SW Open-Redirect Defense:** Push payloads contain generic localized prompts without medicine names, organization names, phones, or handover PINs, and `frontend/src/sw.js` validates `url` to relative `/...` same-origin paths on `notificationclick`.
- **Signed Unsubscribe & Cron Hardening:** Daily digest one-click unsubscribe links use `timingSafeEqual`-verified HMAC-SHA256 tokens (`30d` TTL), transactional security emails stay non-disableable (`transactionalEmail: true`), and `/api/internal/jobs/{hourly,daily-digest}` enforce `x-cron-secret` timing-safe verification + strict rate limits + `JobRun` locks.

---

## 10. Pickup Scheduling Access Control, ICS Privacy & Fair No-Show Governance

- **Strict Party Isolation:** Only the donor owner and the matched receiving organization's user can schedule, confirm, decline, reschedule, download `.ics`, or report no-shows (`403` otherwise); admins get read-only access on `GET /api/pickups/:transferId` and `GET /api/admin/pickups`.
- **Address/Phone Stripping on ICS & Reminders:** Both `.ics` calendar exports and hourly pickup reminder notifications omit pickup addresses, phone numbers, and personal coordinates so external calendar apps and lock screens never cache sensitive donor locations.
- **Flag-Only No-Show Accountability:** No-show reports require post-slot timestamps (`now >= confirmedSlot.endAt`) + a minimum 10-character explanation, notify the reported party cleanly with dispute instructions, and flag admins at `>= 3` incidents in 60 days without ever triggering automatic account suspension.
- **Append-Only Inventory & Zero Beneficiary PII (Part 5):** `InventoryMovement` blocks all schema-level updates and deletes (`SECURITY_VIOLATION`); errors or adjustments require an append-only `reversal` record within 48 hours (`reversalOfId` partial unique index prevents double reversal). Operational notes reject emails, phone-like digit sequences, URLs, and 12-digit ID numbers via `assertNoPiiInText()`. Verified NGO inventory routes enforce `resolveVerifiedOrgForUser()` organization ownership (`403` across organizations, Donors, and Pharmacists), public medicine QR verification hides internal `DISPENSED`/`WRITTEN_OFF` custody events, and Admin inventory overview exposes only organization-level numerical totals.
- **Confidential Ratings, Minimum-Threshold Aggregation & Passive Safety Review (Part 6):** Public and donor endpoints (`GET /api/geo/organizations/nearby`, `GET /api/claims`, `GET /api/donations/:id`, `GET /api/ratings/my-organization`) omit organization average ratings and anonymous comments unless at least `RATING_MIN_PUBLIC=3` non-hidden ratings exist (`avg: null`). `ngo_to_donor` ratings are isolated exclusively behind `authorize(ROLES.ADMIN)` routes and excluded from risk scoring, matching, and notifications. `piiFilter.js` blocks contact details, Devanagari/Latin phone numbers (`०-९`), Aadhaar-like IDs, and configurable profanity lists in comments (`moderationWords.js`). Safety reports verify target visibility (`404`), disallow targeting administrators (`403`), enforce daily quotas (`429`) and duplicate active checks (`409`), never expose reporter identity to reported parties, and perform zero automatic suspensions or status changes.
- **Curated Disposal Directory, Append-Only Self-Declared Records & Anonymized Summaries (Part 7):** `DisposalPoint` seeds zero records automatically and restricts creation/editing/deletion exclusively to admins (`403` for other roles); public queries filter `status: 'active'`, enforce `publicVerifyLimiter` rate limiting + `GEO_RADII_KM` validation + max `50` results, and project out `verificationNotes` (`select: false`), `createdBy`, and `updatedBy`. `DisposalRecord` enforces schema-level append-only immutability (`SECURITY_VIOLATION`), donor declarations enforce ownership (`403`) + `rejected`/`expired` eligibility (`409`) + `assertNoPiiInText()` on notes + `{ method }` only on `DISPOSED` custody metadata, and `GET /api/admin/disposal/summary` restricts donor actor labels strictly to first name + city.
- **Public Impact Aggregation Privacy & Formula Neutralization (Part 8):** `GET /api/public/impact` and `/api/public/impact.csv` enforce `publicVerifyLimiter` rate limiting, `FEATURE_IMPACT_PUBLIC` feature gating, zero personal names/emails/phones/reference codes/coordinates anywhere in JSON payloads, `< 3` contributor suppression on `citiesCovered` and reporting-org counts, `null` `averageDaysSubmitToHandover` below `5` completed handovers, and `sanitizeCsvCell()` prefix escaping (`=`, `+`, `-`, `@`, `\t`, `\r`) in both backend and browser CSV downloads.

---

## 11. Cross-Feature Privacy & Visibility Matrix (Parts 4–8)

| Feature | Public | Donor | Pharmacist | NGO | Admin |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Pickup Scheduling (`pickups`)** | No access (`401`) | Own transfer proposals, confirmed slot, `.ics` (no NGO/donor address or phone) | No access (`403`) | Own org transfer proposals, confirmed slot, `.ics` (no donor address or phone) | Read-only overview & 60-day no-show counters (`/api/admin/pickups`) |
| **NGO Inventory (`inventorylots`, `inventorymovements`)** | Hidden on `/verify/:medicineId` (no `DISPENSED` / `WRITTEN_OFF` trace exposure) | Hidden (sees custody up to handover only) | No access (`403`) | Own verified organization lots, anonymized dispenses, 48h reversals, CSV/PDF reports | Org-level numeric totals (`/api/admin/inventory/overview`), zero patient/beneficiary PII |
| **Ratings & Feedback (`ratings`)** | Org avg hidden until `>= 3` ratings (`"Not enough ratings yet"`) | Own submitted rating + public org avg (`>= 3` ratings) | No access (`403`) | Anonymized donor feedback only at `>= 3` visible ratings; **never** sees `ngo_to_donor` | Full visibility of both directions + hide/restore moderation; excluded from donor risk score |
| **Safety Reports (`abusereports`)** | No access (`401`) | Own submitted reports (`ABR-...`) & generic resolution status | Own submitted reports (`ABR-...`) | Own submitted reports (`ABR-...`) & safety action on claims/transfers | Full moderation desk (`/admin/safety`), internal notes, never leaks reporter to reported party |
| **Safe Disposal (`disposalpoints`, `disposalrecords`)** | Active curated public facility fields only (no `verificationNotes`, no donor records) | Curated search + report bad info + own self-declared `DSP-...` records | Curated search + report bad info | Curated search + org write-off `DSP-...` records + report bad info | Curated CRUD (with `verificationNotes` & stale check) + anonymized donor `First Name (City)` summary |
| **Public Impact (`/impact`)** | Platform aggregates only (`>= 3` cities, `>= 5` handovers for avg days, `0` PII/codes/coords) | Same public aggregates | Same public aggregates | Same public aggregates | Same public aggregates (full ops metrics stay behind Admin Analytics) |
| **AI Assist Hints (Part 0+ Foundation)** | Disabled when user-scoped | Only logged-in user's own hints & own data | Hints without added donor PII beyond existing queue | Own org routing/ranking hints only | Full platform anomaly alerts without patient PII |

---

## 12. AI Assist Pack Privacy, Non-Automation & Non-Logging Policy (Part 0)

- **Zero External Calls & Strict Scope Isolation:** All assistive modules execute locally using existing Node.js code, `sharp`, MongoDB aggregations, or on-device Tesseract — never external LLMs/APIs. Per-organization insights stay isolated to that organization and admin; pharmacist hints never add donor identity; any help assistant answers strictly from the logged-in user's own authorized scope.
- **No Sensitive Log Payload:** `runAssistiveHint()` and structured Pino logs record only `assistLabel` and non-sensitive error categories — never medicine photos, raw OCR transcripts, or chat/question message bodies.
- **Conservative Curated Data & Human Decision Boundary:** Clinical/pharmacological reference tables remain small, unambiguous, pharmacist-reviewed (`docs/REVIEW_NEEDED_AI_ASSIST.md`), free of dosing/medical advice, and strictly advisory (`"Automated hint. It can be wrong. A person always decides."`).
- **Part 1 Name Normalization & Alias Governance:** `GET /api/medicines/suggest` (Donor-only) and `GET /api/requirements/suggest` (Verified-NGO-only, `requireFeature('nameNormalization')`) apply `medicineSuggestLimiter` and expose only aggregate medicine names and canonical/typo hints with zero donor/org PII. Admin `/api/admin/name-aliases/unmapped` exposes frequency counts only (no donor/NGO IDs), mutations require a review `note` recorded in `AuditLog`, CSV exports pass through `sanitizeCsvCell()`, and fuzzy matches below `0.88` never auto-merge.
- **Part 2 Donor Duplicate Check Isolation:** `POST /api/donations/duplicate-check` (`requireFeature('dupWarning')`, `duplicateCheckLimiter`, `ROLES.DONOR`) scopes queries strictly to the signed-in donor's own `donorId`, skips cancelled/older-than-12m records, never reveals other donors' submissions, and keeps `submitDonation` `DUPLICATE_ITEM` rejection authoritative.
- **Part 3 On-Device & Non-Blocking Image Quality Hints:** Client photo quality evaluation decodes locally in `OffscreenCanvas` / DOM Canvas before OCR or upload; server-side `imageQuality.service.js` stores only coarse `qualityFlags[]` strings (`blurry`, `too_dark`, etc.) via `runAssistiveHint()`, logs zero image bytes or OCR output, never rejects uploads based on quality, and omits flags cleanly when `FEATURE_IMAGE_QUALITY=false`.
- **Part 4 Pharmacist Assist Isolation & Zero Storage:** `PharmacistAssistPanel` fetches photos solely as same-origin authenticated blobs, runs Tesseract OCR strictly on-device (`0` external requests), holds comparison tables/diffs strictly in ephemeral React state cleared on item switch or reload (never `localStorage`, `sessionStorage`, or DB), never toggles checklist items or decisions, and limits backend telemetry (`POST /api/verification/assist-used`, `requireFeature('pharmacistAssist')`, `assistAuditLimiter`) exclusively to `{ donationId, photoCount }` in `AuditLog`.
- **Part 5 Match Ranking Confidentiality & Fairness:** `OrgStats` metrics (`claimsReceived`, `claimsAccepted`, `claimsDeclined`, `claimsExpiredNoResponse`, `acceptanceRate`, `medianResponseHours`, `handoverCompletionRate`) are never returned to donor or public routes (`GET /api/geo/organizations/nearby` and `GET /api/donations/:id/nearby-organizations` emit only positive/neutral chip keys and tie-break weight metadata); new organizations (< 5 decided offers) receive neutral `5/10` without penalty; `/api/ngo/response-stats` strictly scopes to `req.organization._id` (`403` for non-NGO roles); match ranking never hides organizations or modifies approvals.
- **Part 6 Expiry-Aware Routing Access Control & Zero Auto-Contact:** `GET /api/routing/suggestions/:donationId` strictly permits the owning donor or admin (`403` for other donors/NGOs/pharmacists, `404` when `FEATURE_ROUTING_SUGGESTIONS=false`), selects zero donor PII (`contactPhone`, email, or street address), never creates claims or sends NGO notifications automatically (UI prefill strictly opens `SelectedNgoDrawer` awaiting donor submission), and `GET /api/admin/routing/worklist` + grouped `adminRoutingUrgent` notifications expose item/donation codes, bracket counts, and city labels only.
- **Part 7 Anomaly Alerts Zero-PII & Advisory Guarantee:** `anomaly.service.js` aggregates daily counts and response latencies only (e.g. `LOGIN_FAILED` totals without emails, user IDs, or IPs), persists only numbers, codes, and organization/medicine keys in `AnomalyAlert`, restricts `/api/admin/anomalies*` strictly to `ROLES.ADMIN` (`404` when `FEATURE_ANOMALY_ALERTS=false`), and performs zero automatic user suspensions, organization blocks, or donation rejections.
- **Part 8 Self-Hosted Multi-Language OCR & On-Device Privacy:** Hindi (`@tesseract.js-data/hin`) and Marathi (`@tesseract.js-data/mar`) Tesseract models are copied into same-origin `frontend/public/ocr/` (`copy-ocr-assets.mjs`), never fetched from external CDNs, and never downloaded unless explicitly chosen via `"Label language"` (`FEATURE_LABEL_LANG`); all `eng+hin` / `eng+mar` recognition, Devanagari digit normalization (`normalizeDevanagariDigits`), and parsing stay 100% on-device with zero telemetry or raw text uploads and mandatory `"low/medium, please verify"` gating (`<= 0.74`).
- **Part 9 Advisory Category Privacy & Screening Isolation:** `therapeuticClasses.json` contains broad therapeutic class tags only (never indications, doses, or medical advice) and returns `null` for unknowns; stored `Medicine.category` / `categorySource` are strictly optional metadata that never touch auto-screening or pharmacist verification rules; `GET /api/medicines/category-suggest` & `/api/ngo/available?category=...` omit PII and respect `FEATURE_CATEGORIES`; Admin `GET /api/admin/analytics/categories` enforces `ROLES.ADMIN` (`404` when off), exposes aggregate counts only, and suppresses any category or uncategorized cell below `ANALYTICS_CATEGORY_MIN_CELL` (`3`).
- **Part 10 Help Assistant Zero-Text-Storage & Scope Isolation:** `POST /api/help/ask` (`helpAskLimiter`, max `200` chars) queries `Donation`, `Medicine`, `Verification`, `Claim`, and `Transfer` strictly scoped by `{ donorId: req.user._id }` (ignoring unowned `context.donationId`), refuses all medical/dosing/safety queries (`safety_medical_redirect`) and triggers immediate `"Call 112"` emergency alerts (`safety_emergency`), **never stores or logs user message text** anywhere (`HelpStat` records `{ intentId, role, dateKey, askCount, helpfulYes, helpfulNo }` only), and gates both user & `/api/admin/help/stats` routes behind `FEATURE_HELP_ASSISTANT`.
- **Part 11 Admin Side-by-Side Similar Photos Access Control:** `GET /api/admin/risk/donations/:id/similar-photos` and `/api/admin/risk/donations/:donationId/items/:itemId/photos/:photoId/file` are strictly gated to `ROLES.ADMIN` (`403` for pharmacists/donors/NGOs, `404` when `FEATURE_PHOTO_COMPARE=false`, rate limited by `riskLimiter`), cap results at `6`, expose zero matching-donor names/emails/phones/addresses (only `DNR-XXXXXX` internal refs and `/admin/risk/:id` links), never trigger automatic blocks, and never surface side-by-side photos to pharmacists (`ItemReviewCard` retains neutral `qualityFlags` + form compare only).

---

## 13. Verification SLA, Append-Only Records & Appeal Governance Security

- **Append-Only Verification Records & Conflict-of-Interest (`Verification.js` + `verification.service.js`):** Mongoose pre-hooks reject `save` on existing documents (`!this.isNew`), `updateOne`, `updateMany`, `findOneAndUpdate`, `findByIdAndUpdate`, `replaceOne`, `findOneAndReplace`, `deleteOne`, `deleteMany`, `findOneAndDelete`, and `findByIdAndDelete`. Pharmacists cannot claim or decide their own donations (`403 Conflict of interest`), and blocking/suspending a pharmacist releases held `review.claimedBy` locks cleanly with `VERIFICATION_ADMIN_FORCE_RELEASE`. Optimistic `Medicine.findOneAndUpdate` locking, `Verification` creation, `CustodyEvent` appending, and `Donation` rollup execute together inside a MongoDB transaction when supported.
- **Zero Auto-Approval & Zero PII Escalation (`verificationSla.job.js` + `Notification.js`):** Overdue SLA sweeps only write `AuditLog` codes/hours (`VERIFICATION_SLA_DUE_SOON`, `VERIFICATION_SLA_OVERDUE`) and grouped notifications (`donationCode` + counts only, deduplicated via `Notification.dedupKey` unique partial index); no deadline or job ever approves, rejects, or fast-tracks an item.
- **Appeal Ownership, PII Filtering, Exclusions & Non-Override (`appeal.service.js`):** Only the owning donor may appeal eligible `pharmacist`-rejected items within `APPEAL_WINDOW_DAYS=14` (`<= 500` chars, rejecting contact/ID PII via `assertNoPiiInText` with `422`, and `403`/`409` on cross-donor/hard-exclusion/duplicate attempts). `PATCH /api/admin/verification/appeals/:appealId/eligibility` validates `outcome` strictly against `under_review | reapproval_eligible | closed_ineligible` (rejecting any attempt to approve directly) and never changes `Medicine.status` or `Donation.status`. See [docs/VERIFICATION_POLICY.md](VERIFICATION_POLICY.md).

---

## 14. Optional Privacy-First Error Monitoring (Sentry Free Tier)

- **Off by Default (`SENTRY_DSN` / `VITE_SENTRY_DSN`):** Both backend `@sentry/node` and lazy-loaded frontend `@sentry/react` remain completely disabled with zero initialization or network traffic unless a DSN is explicitly configured. Tracing defaults to `0` (`SENTRY_TRACES_SAMPLE_RATE=0`, `VITE_SENTRY_TRACES_SAMPLE_RATE=0`) and session replay / screenshots are permanently disabled.
- **Strict PII & Payload Scrubbing (`beforeSend` / `beforeBreadcrumb`):** Drops HTTP request bodies, cookies, sensitive headers (`authorization`, `cookie`, `x-cron-secret`, `idempotency-key`), token query strings, emails, phone numbers (Latin and Devanagari digits), Aadhaar-like numbers, coordinates, medicine names / batch numbers in free text, handover codes (`TRF-...`), OCR text, image data, chat text, and safety report contents. User context contains only an opaque one-way hashed user ID (`sha256` / client hash) and `role`.
- **Noise & Client-Error Filtering:** Expected `4xx` errors, validation failures, aborted/cancelled requests, offline errors, `ResizeObserver` noise, browser extension scripts, and Service Worker / PWA errors are never reported. Client error reporting enforces a cap of `20` events per session.
- **Hidden Source Maps:** Vite builds produce `sourcemap: 'hidden'` maps that are optionally uploaded only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` are present in the build environment and then moved outside `dist/` so `.map` files are never publicly served.
- **Verification Route Isolation:** `POST /api/admin/system/sentry-test` is strictly gated to Admin users AND disabled (`404`) in production unless `SENTRY_TEST_ROUTE=true`.

---

## 15. Backup Encryption, Idempotency Key Data & Storage Hygiene

- **Symmetric Client-Side Backup Encryption:** Scheduled GitHub backups (`mongodump --archive --gzip`) are encrypted in-runner with `gpg` (`AES256`) using `BACKUP_PASSPHRASE` (`>= 24` chars, masked via `::add-mask::`) prior to artifact upload, while local backups use `AES-256-GCM` with `scrypt` key derivation (`N=16384, r=8, p=1`), auth tags, and payload SHA-256 manifests.
- **Private-Repo Enforcement & Least-Privilege Backup User:** `.github/workflows/backup.yml` validates repository privacy from both GitHub event context and GitHub REST API and aborts loudly if the repo is public. Production backup runs authenticate via `MONGODB_URI_BACKUP` (`read`-only user scoped solely to the platform database).
- **Idempotency Response Sanitization (`IdempotencyRecord.js` & `idempotency.middleware.js`):** Stored replay snapshots (`expiresAt` 24h TTL, max 64 KB) are keyed cleanly by `(userId, key, normalizedRoute)` + SHA-256 canonical body hash, omit `5xx` errors (marked `failed_retryable`), strip sensitive credential/token fields (`password`, `token`, `secret`, `refreshToken`, `handoverToken`), and store only `handoverTokenIssued: true` on `POST /api/transfers/:id/handover-token` so plaintext handover OTP/QR tokens can never be replayed under a reused key (returns `409 Conflict`).
- **Non-Destructive Storage Audits & Retention:** All Atlas M0 quota calculations omit connection strings/PII; `storage:orphans` runs read-only unless `--delete` is explicitly supplied; and append-only compliance collections (`custodyevents`, `verifications`) are strictly excluded from all TTL indexes (see [docs/DATA_RETENTION.md](DATA_RETENTION.md)).

AI assists, human decides.
