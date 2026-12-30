# 🏛️ MediBridge System Architecture

MediBridge is an enterprise-grade medicine donation, verification, and redistribution management platform designed with cryptographic chain of custody, role-based access control, automated expiry protection, and real-time administrative analytics.

---

## 1. High-Level System Context

```mermaid
flowchart TB
    subgraph Users["Platform Stakeholders"]
        Donor["👤 Donor\n(Individual / Clinic)"]
        Pharmacist["🩺 Licensed Pharmacist\n(Inspection Specialist)"]
        NGO["🏢 Verified NGO\n(Beneficiary Representative)"]
        Admin["🛡️ Platform Admin\n(Compliance & Operations)"]
    end

    subgraph ClientLayer["Edge & Presentation Layer (Vercel)"]
        SPA["React 18 + Vite SPA\nTailwind CSS v4 + Recharts\nLeaflet Geo Mapping + Html5Qrcode"]
        EdgeCDN["Vercel Global Edge Network\nSecurity Headers & HTTPS"]
    end

    subgraph APILayer["Application & Service Layer (Render Singapore)"]
        API["Express.js REST Engine (Node 20+)\nZod Validation & Pino Structured Logging"]
        SecurityMW["Security Middleware\nHelmet CSP + HPP + MongoSanitize\nCentralized Rate Limiters + Origin Check"]
        AuthMW["JWT & Session Verification\ntokenVersion Immediate Revocation"]
        AnalyticsEng["Admin Analytics Engine\nMongoDB Aggregation Pipelines\nIn-Memory TTL Caching (60s)"]
        ReportEng["Report Generation Engine\nPDFKit (Vector Charts) + Streamed CSV (BOM)"]
        StorageSvc["Dual-Driver Storage Service\nSharp Image Pipeline (EXIF GPS Strip, 1600px)\nLocal Filesystem <-> GridFS Bucket"]
        CustodySvc["Cryptographic Custody Engine\nSHA-256 Hash Chaining & HMAC-SHA256 Passports"]
        ExpiryJob["Automated Expiry & Retention Engine\nDaily TTL Cleanup & Notification Purge"]
    end

    subgraph DataLayer["Persistence Layer (MongoDB Atlas Cluster0)"]
        MongoCollections[("Mongoose Document Store\nUsers, Donations, Medicines,\nClaims, Transfers, CustodyEvents,\nAuditLogs, Notifications, JobRuns")]
        GridFSBucket[("GridFS Bucket: medibridge_files\nMedicine Photos, Rx Scripts,\nVerification Proofs, Org Licenses")]
    end

    subgraph ExternalServices["External Infrastructure"]
        Nominatim["OpenStreetMap Nominatim\n(Geocoding & Reverse Geocoding)"]
        SMTP["Nodemailer / SMTP Provider\n(Transactional Notifications)"]
    end

    Donor --> SPA
    Pharmacist --> SPA
    NGO --> SPA
    Admin --> SPA

    SPA --> EdgeCDN
    EdgeCDN --> SecurityMW
    SecurityMW --> AuthMW
    AuthMW --> API

    API --> AnalyticsEng
    API --> ReportEng
    API --> StorageSvc
    API --> CustodySvc
    API --> ExpiryJob

    StorageSvc --> GridFSBucket
    StorageSvc -.-> MongoCollections
    AnalyticsEng --> MongoCollections
    CustodySvc --> MongoCollections
    ExpiryJob --> MongoCollections

    API --> Nominatim
    API --> SMTP
```

---

## 2. Donation & Medicine Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> Draft: Donor creates listing
    Draft --> Submitted: Donor clicks Submit

    state Submitted {
        [*] --> AutoScreening
        AutoScreening --> AutoRejected: Expiry < 30d / Unsealed / High Risk
        AutoScreening --> PendingVerification: Passes safety filters
    }

    AutoRejected --> [*]: Terminal

    state PendingVerification {
        [*] --> Unclaimed: Listed in verification queue
        Unclaimed --> ClaimedByPharmacist: Pharmacist locks item (1 hr TTL)
        ClaimedByPharmacist --> Unclaimed: Claim expires or released
        ClaimedByPharmacist --> MoreInfoRequired: Clarification requested
        MoreInfoRequired --> ClaimedByPharmacist: Donor uploads clarification
        ClaimedByPharmacist --> PharmacistApproved: Passed 6-point checklist
        ClaimedByPharmacist --> PharmacistRejected: Rejection code assigned
    }

    PharmacistRejected --> [*]: Terminal

    state PharmacistApproved {
        [*] --> DigitalPassportIssued: QR HMAC-SHA256 signed
        DigitalPassportIssued --> AvailableForMatching: Searchable by verified NGOs
        AvailableForMatching --> ReservedByNGO: NGO claims match (48 hr hold)
        ReservedByNGO --> AvailableForMatching: Claim expires or released
    }

    ReservedByNGO --> HandoverScheduled: Transfer manifest generated

    state HandoverScheduled {
        [*] --> HandoverPassGenerated: Donor requests OTP / QR token
        HandoverPassGenerated --> PhysicalInspection: NGO inspects 4-point physical criteria
        PhysicalInspection --> AcceptedAtReceipt: Verified sealed, intact & matching
        PhysicalInspection --> RejectedAtReceipt: Damaged / seal compromised
    }

    AcceptedAtReceipt --> Transferred: Custody transferred
    RejectedAtReceipt --> [*]: Terminal
    Transferred --> Completed: Final delivery confirmed
    Completed --> [*]
```

---

## 3. Cryptographic Chain of Custody & Hash Linking

Every custody event is recorded in an immutable, append-only collection (`CustodyEvent`). Each record is cryptographically linked to its predecessor via SHA-256 hash chaining:

$$H_0 = \text{"GENESIS"}$$

$$H_n = \text{SHA-256}\Big(H_{n-1} \mathbin{\Vert} \text{"|"} \mathbin{\Vert} \text{canonicalJSON}(\text{payload})\Big)$$

```mermaid
sequenceDiagram
    autonumber
    participant D as Donor
    participant P as Pharmacist
    participant N as NGO
    participant C as Custody Service
    participant DB as Immutable Ledger

    Note over C,DB: Genesis Event Created on Submission
    D->>C: Submit Medicine M1
    C->>C: Calculate H1 = SHA-256("GENESIS" | canonicalJSON(SUBMISSION_EVENT))
    C->>DB: Write CustodyEvent(seq: 1, prevHash: "GENESIS", hash: H1)

    Note over C,DB: Pharmacist Verification
    P->>C: Approve 6-point Checklist
    C->>C: Read Last Event (H1)
    C->>C: Calculate H2 = SHA-256(H1 | canonicalJSON(VERIFICATION_EVENT))
    C->>DB: Write CustodyEvent(seq: 2, prevHash: H1, hash: H2)
    C-->>P: Issue QR Passport (HMAC-SHA256 signature)

    Note over C,DB: NGO Handover Reception
    N->>C: Submit 4-point Physical Checklist + Handover Pass
    C->>C: Read Last Event (H2)
    C->>C: Calculate H3 = SHA-256(H2 | canonicalJSON(HANDOVER_EVENT))
    C->>DB: Write CustodyEvent(seq: 3, prevHash: H2, hash: H3)
    C-->>N: Issue Handover Receipt PDF with H3 Hash Prefix
```

### Deterministic Payload Canonicalization
To guarantee identical hash evaluation across different machines, runtimes, and operating systems:
- All JSON object keys are recursively sorted in lexicographical order.
- Date instances are converted to ISO 8601 UTC strings (`YYYY-MM-DDTHH:mm:ss.sssZ`).
- Primitive types are cast to uniform string representations.
- PII (donor phone numbers, street addresses, exact coordinates) is strictly omitted prior to payload hashing.

---

## 4. Dual-Driver Storage Architecture

MediBridge abstracts file persistence behind a unified `StorageService` interface, seamlessly supporting both zero-dependency local disk storage for local development and scalable MongoDB GridFS for production deployments on Render.

```mermaid
flowchart TD
    UploadReq["Incoming File Upload\n(multipart/form-data via Multer)"] --> MIMECheck{"Allowed MIME & Size?\n(image/jpeg, png, webp, pdf < 10MB)"}
    MIMECheck -- No --> Reject["400 Bad Request / ApiError"]
    MIMECheck -- Yes --> TypeBranch{"File Kind"}

    TypeBranch -- "PDF Document\n(Rx Script, NGO License)" --> PipelineBypass["Bypass Transformation"]
    TypeBranch -- "Medicine Photo\n(jpg, png, webp)" --> SharpPipeline["Sharp Image Processing Pipeline\n1. Auto-orient based on EXIF\n2. Strip EXIF Metadata (Removes GPS coordinates)\n3. Constrain max dimension to 1600px\n4. Re-compress as JPEG quality 80"]

    SharpPipeline --> DriverCheck{"STORAGE_DRIVER"}
    PipelineBypass --> DriverCheck

    DriverCheck -- "local" --> LocalDriver["Disk Storage Driver\nWrites to uploads/ directory\nServes via Express static"]
    DriverCheck -- "gridfs" --> GridFSDriver["GridFS Storage Driver\nStreams to medibridge_files bucket\nServes via stream from GridFSBucket"]
```

---

## 5. Role Hierarchy & Access Boundaries

| Role | Permitted Actions | Privacy Boundaries & PII Redaction |
| :--- | :--- | :--- |
| **Public / Anonymous** | View landing page, verify QR passport authenticity via signed token, check system readiness (`/api/health/ready`). | No access to user directories, donations, or contact info. |
| **Donor** | Create listings, edit drafts, upload medicine photos, respond to clarification requests, view donation status, generate rolling handover pass, download medicine labels PDF. | Receives pharmacist first name & pharmacy name; never pharmacist email or phone. |
| **Pharmacist** | Browse unclaimed verification queue, lock claims (1-hr TTL), review medicine photos, request clarification, approve/reject with reason codes, view issued QR passport. | Receives donor first name, city, state, and pincode only; **phone number, email, and exact street address are strictly stripped**. |
| **NGO** | Post medicine requirements, browse geo-matched medicine pool within radius, reserve matched medicines (48-hr hold), verify handover passes, submit 4-point physical reception checklist, download handover receipts. | Receives donor contact coordinates only upon confirmed handover pass validation. |
| **Admin** | Access Executive Analytics Dashboard, inspect aggregated timeseries and funnel metrics, generate PDF/CSV audit reports, manage user accounts (suspend, reactivate, block), view system audit logs with masked IPs. | Never exposed to unmasked IP addresses, plain text passwords, or private cryptographic secrets. |

---

## 6. AI Vision Screening (On-Device OCR & Engine Registry)

All packaging OCR runs **100% locally in the browser** via `src/utils/ocr/engines/` (currently registering **only** `"device"`, powered by `Tesseract.js` in a lazy Web Worker with self-hosted `/ocr/` assets). A future `"gemini"` cloud engine placeholder is documented in `docs/GEMINI_FUTURE.md` and `src/utils/ocr/engines/geminiEngine.placeholder.md` (`geminiAvailable: false` hardcoded on `GET /api/public/config`).

```mermaid
flowchart LR
    Photo["Donor Packaging Photo(s)\n(Up to 3 Sides / Step 2 Blob)"] --> Preproc["Client Preprocessing\n(OffscreenCanvas, EXIF orient, <=1600px, Otsu, Invert, Crop)"]
    Preproc --> Registry["useOcrEngine + Engine Registry\n(Active: 'device' Single Tesseract Worker using /ocr/)"]
    Registry --> Parser["parseMedicineText() + mergeParsedMedicineResults()\n(Full Form, Generic List Fuzzy Match, Multi-Photo Boost)"]
    Parser --> Confirm["OcrResultCard Review Table -> Donor Confirms\n(Per-field conflict prompt; qty & packaging manual only)"]
    Confirm --> Pharm["Pharmacist Verification UI\n(Extended 'Prefilled by scan' chips; human review stays final)"]
```

---

## 7. Smart Fraud Detection & Perceptual dHash Lookup

On donation submission and clarification responses, `assessAndSaveDonationRisk()` computes an explainable heuristic risk score (`0–100`) using purely activity-based signals stored inside `Donation.riskAssessment` (`select: false`).

- **64-bit Perceptual dHash & Chunk Index:** During `saveMedicinePhoto()`, `sharp` converts images to grayscale `9x8`, checks luminance variance (`>= 4` to skip blank/flat images), and derives a 64-bit horizontal gradient hash (`phash`, 16 hex chars) plus four 16-bit indexed chunks (`phashChunks` of 4 hex chars each). Candidate lookup queries `{ 'photos.phashChunks': { $in: chunks } }` via an index and filters in JavaScript by exact Hamming distance (`<= 5`). By the pigeonhole principle, splitting 64 bits into 4 chunks guarantees at least one shared chunk for Hamming distance `<= 3` (near-exact resizes/compressions); extreme shifts of 4–5 bits spread across all 4 chunks are a deliberate, zero-cost scalability trade-off vs. full collection scans.
- **Fail-Safe Boundary:** Risk scoring wraps all DB lookups in a defensive `try/catch`; failures log only `donationCode` and store `riskAssessment = null` without ever blocking submissions or changing `status`.

---

## 8. Statistical Demand Forecast & TTL Caching

- **IST Bucket Aggregation (`forecast.service.js`):** Uses MongoDB `$dateTrunc` (`timezone: 'Asia/Kolkata'`) across `Request` (requirements), `Medicine` (approved/reserved/transferred supply), and `Transfer` (`items.status = 'received'`) keyed by `normalizeMedicineName()` from `utils/geo.js`. Series are zero-filled between the first and last observed period.
- **Pure Statistical Estimator (`MA(3)`, `WMA(3)`, OLS Trend, Ratio-to-Average Seasonal Index):** Computes next-period statistical estimates (`estimate`, optional 80% `[low, high]` interval from `1.28 * errorStdDev`) and rolling one-step-ahead backtest metrics (`MAE`, `MAPE`, `sMAPE`, `beatsNaive`) with strict minimum-data gates (`FORECAST_MIN_MONTHS`, `FORECAST_MIN_WEEKS`) and zero-cost in-memory TTL caching (`FORECAST_CACHE_SECONDS=300`).
- **Privacy & Advisory Isolation:** Read-only across all database models (never mutates requests, claims, or donations). NGO routes (`/api/forecast/ngo/*`) filter strictly by `req.user.organizationId`; Admin geo analytics (`/api/admin/forecast/geo`) suppress any city with fewer than `FORECAST_MIN_CITY_CONTRIBUTORS` (`3`) contributing organizations; CSV exports audit via `REPORT_GENERATED` and escape formula prefixes (`=`, `+`, `-`, `@`).

---

## 9. Shared Platform Foundation (Part 0: Feature Flags & I18n Notifications)

- **Feature Flags (`config/env.js` -> `/api/public/config` -> `requireFeature()`):** All modular expansion capabilities (`FEATURE_PUSH`, `FEATURE_EMAIL_DIGEST`, `FEATURE_PICKUPS`, `FEATURE_INVENTORY`, `FEATURE_RATINGS`, `FEATURE_ABUSE_REPORTS`, `FEATURE_DISPOSAL`, `FEATURE_IMPACT_PUBLIC`, defaulting to `true`) are validated in Zod, published cleanly via `GET /api/public/config` under `features`, enforced with HTTP `404` via `requireFeature()`, and consumed on the React client via `useFeatureEnabled()`.
- **Centralized Notifications (`notification.service.js` & `Notification.i18n`):** All notification writes flow through `notify(userId, { type, i18nKey, params, title, message, link, push, session })` (and `notifyMany()` for bulk admin alerts). `Notification` documents persist an additive `i18n: { key, params }` subdocument with sanitized non-PII parameters alongside the English `title`/`message` fallback, providing a single integration point for localized rendering and optional push dispatch.

---

## 10. Multi-Language & Script Rendering Architecture (Part 1)

- **Lazy Namespaced Bundles (`frontend/src/i18n/index.js`):** 10 JSON namespaces (`common`, `auth`, `donor`, `pharmacist`, `ngo`, `admin`, `public`, `errors`, `notifications`, `emails-preview`) across `en`, `hi`, `mr`, and QA pseudo-locale `en-XA` load via `import.meta.glob('../locales/*/*.json')` so landing and unvisited role chunks stay small.
- **Detection & Account Sync:** Precedence follows `user.preferredLanguage` > `localStorage` (`mb_lang`) > browser `navigator` > `en`. Switching via `LanguageSwitcher` updates `i18next`, `<html lang>`, `localStorage`, and `PATCH /api/users/me` (`preferredLanguage`) without reloading.
- **Typography & Intl Formatting:** Self-hosted `@fontsource/noto-sans-devanagari` (weights 400–700) is layered into CSS font stacks with `line-height: 1.45`–`1.72` rules on `html:lang(hi)` / `html:lang(mr)` so Devanagari matras are never clipped. Numbers and dates format via `Intl` with Latin numerals (`en-IN`, `hi-IN-u-nu-latn`, `mr-IN-u-nu-latn`).
- **Backend Localization:** Structured error responses include machine-readable `code` from `backend/src/config/errorCodes.js` (46 codes), transactional emails honor `user.preferredLanguage`, and PDF receipts / audit CSV exports remain canonical English (because complex-script Devanagari conjunct/matra shaping in PDF libraries such as PDFKit is unreliable) with UI notices when the active UI language is non-English.

---

## 11. Installable PWA & Privacy-First Service Worker (Part 2)

- **Custom Workbox SW (`frontend/src/sw.js` + `vite-plugin-pwa` `injectManifest`):** Precaches versioned app shell and hashed Vite assets; routes SPA navigations to `/index.html` while excluding `/api/*`, `/sw.js`, `/manifest*`, `/ocr/*`, and files with extensions. Extends cleanly with `// PART 3 PUSH HANDLERS HOOK`.
- **Bounded Runtime Caching & Never-Cache Boundary:** Uses `CacheFirst` with `ExpirationPlugin` for self-hosted `/ocr/*` (`medibridge-ocr-v1`) and font files (`medibridge-fonts-v1`). Never intercepts or caches `/api/*`, authenticated media/documents/receipts/labels, OSM/Google map tiles, or responses carrying `Set-Cookie` / `Authorization` / `Cache-Control: no-store|private`.
- **Safe Lifecycle, Version Guard & Offline Semantics:** Uses `registerType: 'prompt'` (`SKIP_WAITING` only on user action), compares client `__APP_VERSION__` against `GET /api/public/config` `appVersion`, clears runtime caches via `CLEAR_RUNTIME_CACHES` on logout without unregistering `/sw.js`, disables write actions when offline (rejecting non-GET requests with `OFFLINE_ACTION_BLOCKED` — never queuing writes), and shows [InstallPrompt.jsx](file:///d:/MediBridge/frontend/src/components/pwa/InstallPrompt.jsx) post-first-action.

---

## 12. Web Push Outbox, Daily Email Digest & Cron Orchestration (Part 3)

- **Privacy-Safe Push Delivery Outbox (`Delivery` + `PushSubscription`):** Every notification write in `notify()` / `notifyMany()` enqueues a `Delivery` outbox record (`channel: 'push'`, TTL 14 days) when push is enabled and the user's category filter allows it, then triggers asynchronous `dispatchDelivery()` without blocking HTTP responses.
- **VAPID & Lock-Screen Redaction (`push.service.js` + `pushDictionaries.js`):** Uses `web-push` directly (zero third-party broker). Lock-screen notification text renders from generic `en`/`hi`/`mr` templates with relative `/...` deep links and no PII/codes; HTTP `404`/`410` deletes dead subscriptions immediately and transient failures back off `[5, 30, 120]` minutes up to 3 attempts via `/api/internal/jobs/hourly`.
- **Actionable Daily Digest (`digest.service.js` + `DailyEmailQuota`):** Computes role-scoped actionable counts once per IST day (`User.lastDigestDate`), skips zero-action users, caps outbound volume at `EMAIL_DAILY_LIMIT=250`, signs 30-day HMAC unsubscribe tokens, and locks concurrent job execution via `JobRun`.

---

## 13. Pickup Scheduling State Machine & Hourly Reminders (Part 4)

- **`Pickup` Aggregate (`backend/src/models/Pickup.js`):** 1:1 with `Transfer` (`transferId` unique, `pickupCode` `PKP-YYYY-000001`), initialized alongside `createTransferForClaim()` and kept synchronized on transfer completion (`completed`) and claim/expiry cancellation (`cancelled`). Confirmed pickup timestamps do not alter `Transfer.status` or extend `HANDOVER_AUTO_CANCEL_DAYS` (`14` days).
- **Concurrency-Safe Confirmation & Boundary Enforcement (`pickup.service.js`):** Enforces IST windows (`07:00–21:00 IST`), `30–180` minute duration, `2h` minimum lead time, `14`-day horizon, non-overlapping slots, `MAX_PROPOSAL_ROUNDS=3`, and `MAX_RESCHEDULE_COUNT=2`. `confirmPickupSlot()` uses an atomic `findOneAndUpdate` predicate (`activeRoundBy`, `proposals._id`) so concurrent confirmations have strictly one `200` winner and a `409` loser.
- **Hourly Automation & Privacy-Safe Calendar (`hourly.service.js`):** Sends `24h` and `2h` reminders atomically via `remindersSent.{h24At,h2At}`, fires `"Did the handover happen?"` (`promptSentAt`) 2h after slot end, computes 60-day no-show counters (notifying admins once at `>= 3`, zero automatic suspension), and streams RFC 5545 `.ics` events containing only title, UTC timestamps, and handover link.

---

## 14. NGO Inventory & Append-Only Movement Ledger (Part 5)

- **Lot & Ledger Models (`InventoryLot`, `InventoryMovement`):** `InventoryLot` (`inventorylots`, unique `(organizationId, medicineCode)`) tracks `qtyReceived`, `qtyRemaining`, `status` (`in_stock` | `empty` | `expired_stock`), FEFO expiry attributes, and idempotent `alertsSent.{d30At,d7At,expiredAt}` flags. `InventoryMovement` (`inventorymovements`) is strictly append-only at the Mongoose schema level (`update*`, `replaceOne`, and `delete*` hooks throw `SECURITY_VIOLATION`) and enforces single-reversal uniqueness via a partial unique index on `reversalOfId`.
- **Concurrency & Expiry Integrity (`inventory.service.js`):** `dispenseFromLot()` and `writeOffLot()` execute atomic pipeline `findOneAndUpdate` transitions (`qtyRemaining >= qty`, `expiryDate >= startOfDayIST(now)` for dispenses) so concurrent requests never oversell or dispense expired lots. `reverseInventoryMovement()` validates the 48-hour window (`INVENTORY_REVERSAL_WINDOW_HOURS=48`) and appends a compensating `reversal` entry.
- **Privacy-Preserving Custody & Oversight (`custody.service.js`, `piiFilter.js`):** `DISPENSED` and `WRITTEN_OFF` extend `CustodyEvent` hashes with numeric `{ quantity, remaining }` metadata (`verifyChain()` verifies full integrity), while `buildTrace()` filters those events out for `'public'` viewers. `assertNoPiiInText()` rejects contact/identity strings in movement notes, CSV/PDF reports strip formula prefixes and donor PII, and `/api/admin/inventory/overview` aggregates counts per organization with zero patient data.

---

## 15. Ratings, Feedback & Confidential Safety Reporting (Part 6)

- **Ratings Architecture (`Rating`, `rating.service.js`, `Organization.ratingSummary`):** `Rating` (`ratings` collection, unique `(transferId, raterUserId)`) stores `donor_to_org` and `ngo_to_donor` evaluations for transfers with `>= 1` received item inside a 14-day window and 24-hour edit window. `recomputeOrganizationRatingSummary()` updates `Organization.ratingSummary { avg, count }` atomically on create, edit, and admin hide/unhide, while `formatPublicOrgRatingSummary()` suppresses averages below `RATING_MIN_PUBLIC` (`3`). NGO -> donor records are filtered exclusively to admin endpoints (`/api/admin/ratings*`).
- **Safety Reports & Moderation Desk (`AbuseReport`, `abuseReport.service.js`, `/admin/safety`):** `AbuseReport` (`abusereports`, `ABR-YYYY-XXXXXX`) links `targetType` (`user`, `organization`, `donation`, `claim`, `transfer`, `pickup`, `rating`, `disposalpoint`) after verifying reporter visibility via `resolveVisibleReportTarget()`. Urgent categories (`unsafe_or_fake_medicine`, `harassment`) dispatch one grouped admin notification, while `/api/admin/safety-reports*` manages `internalNotes[]`, `history[]`, generic reporter completion notices, and `/admin/users|organizations|matching|donations` review links.

---

## 16. Safe Disposal & Take-Back Architecture (Part 7)

- **Curated Take-Back Directory (`DisposalPoint`, `disposalpoints`):** Contains a `2dsphere` index on `location`, stores zero seeded entries on boot/sync, tracks `verificationNotes` (`select: false`), optional `optedInOrganizationId`, and `lastVerifiedAt` (`180`-day staleness threshold). `searchPublicDisposalPoints()` places `$geoNear` first when coordinates are supplied, validates `GEO_RADII_KM`, caps results at `50`, and omits admin-only fields.
- **Append-Only Disposal Ledger & Reminders (`DisposalRecord`, `disposalrecords`, `disposal.service.js`):** Schema pre-hooks block `update*`/`replace*`/`delete*` (`SECURITY_VIOLATION`). `createDonorDisposalRecord()` atomically transitions donor-owned `rejected`/`expired` items to `disposed` (`409` otherwise), writes `CUSTODY_EVENT_TYPES.DISPOSED` (`meta: { method }`), and `createOrgWriteOffDisposalRecord()` links NGO inventory write-offs (`InventoryMovement.disposalRecordId`). `processDisposalReminders()` sends one `DISPOSAL_REMINDER` notification per donor after `14` undisposed days inside `hourly.service.js`.

---

## 17. Public Impact Dashboard & Aggregation Pipeline (Part 8)

- **Aggregates & Small-Cell Privacy (`backend/src/services/impact.service.js`):** Computes real counts across `Transfer`, `Organization`, `Donation`, `Medicine`, `Verification`, net `InventoryMovement` (dispenses minus reversals), and `DisposalRecord` with zero seeded placeholders, zero rupee/lives-saved estimates, zero names/codes/coordinates, `>= 3` city contributor threshold, `>= 5` completed handovers gate before exposing `averageDaysSubmitToHandover`, and deduplicated safety rejections (`auto_screening` + `pharmacist` + `receiving_org` excluding `donor_cancelled`).
- **IST Monthly Series, Caching & CSV (`GET /api/public/impact`, `/api/public/impact.csv`):** Zero-fills buckets in `Asia/Kolkata` (IST) strictly between the earliest real activity month and today bounded by `?months=1..36`, caches responses in-memory for 10 minutes (`600s` + `Cache-Control: public, max-age=600`), enforces `publicVerifyLimiter` + `FEATURE_IMPACT_PUBLIC` gating, and exports UTF-8 BOM formula-neutralized CSV.
- **Public UI (`/impact` & `Home.jsx` Live Strip):** `Home` Live Impact strip and `/impact` (`ImpactPage.jsx`, lazy-loaded with Recharts and `useCountUp` respecting `useReducedMotion`) share `/api/public/impact`, showing `"We are just getting started. Be among the first to join"` in zero state, donor-declared / self-reported disclosures, `"How we count"` accordion, copy-link share, and CSV download across `en`, `hi`, and `mr`.

---

## 18. Expansion Collections & State Machines (Parts 3–8)

### Collections Overview

| Collection | Model File | Immutability / Key Indexes |
| :--- | :--- | :--- |
| `pushsubscriptions` | `PushSubscription.js` | Unique `endpointHash`; `endpoint` & `keys` (`select: false`); `(userId, createdAt)` |
| `deliveries` | `Delivery.js` | Outbox retries (`pending` / `sent` / `failed` / `skipped`) with 14-day TTL |
| `dailyemailquotas` | `DailyEmailQuota.js` | Unique IST date counter enforcing `EMAIL_DAILY_LIMIT` |
| `pickups` | `Pickup.js` | Unique `transferId`, sequential `pickupCode` (`PKP-YYYY-000001`), `(donorId, status)`, `(organizationId, status)` |
| `inventorylots` | `InventoryLot.js` | Unique `(organizationId, medicineCode)`, `qtyRemaining >= 0` |
| `inventorymovements` | `InventoryMovement.js` | **Append-only** (schema hooks throw `SECURITY_VIOLATION`); partial unique `reversalOfId` |
| `ratings` | `Rating.js` | Unique `(transferId, raterUserId)`; 14d submit & 24h edit windows |
| `abusereports` | `AbuseReport.js` | Sequential `reportCode` (`ABR-YYYY-XXXXXX`); append-only `history[]` & admin `internalNotes[]` |
| `disposalpoints` | `DisposalPoint.js` | `2dsphere` index on `location`; `verificationNotes` (`select: false`); `lastVerifiedAt` |
| `disposalrecords` | `DisposalRecord.js` | **Append-only** (schema hooks throw `SECURITY_VIOLATION`); `DSP-YYYY-XXXXXX` |

### State Machines

```mermaid
stateDiagram-v2
    state "Pickup Scheduling (pickups)" as PKP {
        [*] --> proposed
        proposed --> confirmed : counterparty confirms slot
        proposed --> cancelled : claim or transfer cancelled
        proposed --> expired : transfer auto-cancelled
        confirmed --> reschedule_requested : propose reschedule
        reschedule_requested --> confirmed : slot confirmed
        confirmed --> completed : handover QR received
        confirmed --> no_show_donor : slot ended + NGO report
        confirmed --> no_show_org : slot ended + donor report
    }
```

```mermaid
stateDiagram-v2
    state "Inventory Movement Ledger (append-only)" as INV {
        [*] --> received : handover receipt (qtyReceived)
        received --> dispensed : practitionerConfirmed + unexpired + no PII
        received --> written_off : reasonCode + optional DisposalRecord
        dispensed --> reversal : within 48h (single reversal)
        written_off --> reversal : within 48h (single reversal)
    }
```

```mermaid
stateDiagram-v2
    state "Abuse & Safety Report Lifecycle" as ABR {
        [*] --> open : submitted (ABR-YYYY-XXXXXX)
        open --> in_review : admin note / triage
        in_review --> resolved : admin action + generic notice
        in_review --> dismissed : admin closure + generic notice
        open --> resolved
        open --> dismissed
    }
```

---

## 19. AI Assist Pack Architecture & Fail-Safe Guardrails (Part 0)

- **Unified Feature Flags (`env.js` -> `featureFlag.middleware.js` -> `/api/public/config`):** Extends MediBridge's flag map cleanly with 11 granular toggles (`FEATURE_NAME_NORMALIZATION`, `FEATURE_DUP_WARNING`, `FEATURE_PHARMACIST_ASSIST`, `FEATURE_IMAGE_QUALITY`, `FEATURE_MATCH_RANKING`, `FEATURE_ROUTING_SUGGESTIONS`, `FEATURE_ANOMALY_ALERTS`, `FEATURE_LABEL_LANG`, `FEATURE_CATEGORIES`, `FEATURE_HELP_ASSISTANT`, `FEATURE_PHOTO_COMPARE`), enforced identically via `requireFeature()` (`404`) and `useFeatureEnabled()` on React views.
- **Fail-Safe Timeout Wrapper (`backend/src/utils/assistFailSafe.js`):** Every synchronous assistive hint runs via `runAssistiveHint()` with an `ASSIST_TIMEOUT_MS` (`300` ms) budget and exception boundary so core submission, verification, matching, and handover workflows stay unaffected on error or latency spikes.
- **Standardized Assistive Disclosure (`frontend/src/components/ui/AssistHint.jsx`):** Every assistive UI element wraps a shared `"Suggestion"` / `"Hint"` badge + accessible tooltip (`"Automated hint. It can be wrong. A person always decides."`) localized in `en`, `hi`, `mr`, and `en-XA`.
- **Part 1 Name Normalization, Indexed Smart Search & Curated Aliases:** `backend/src/utils/medicineNames.js` (mirrored to `frontend/src/utils/medicineNames.js` via `sync:medicine-names`) computes normalized `medicineKey` and curated/admin `genericKey` values on `Medicine` and `Request` records. `nameAlias.service.js` merges `brandGenericMap.json` and `NameAlias` into a TTL cache invalidated on `/admin/name-aliases` edits, powers `scoreMatch` generic matching and Demand Forecast grouping, and combines `IXSCAN` prefix bounds with `<= 200`-item fuzzy `"Did you mean"` suggestions (`SearchAssistChip`).
- **Part 2 Early Donor Duplicate Warnings:** `duplicateWarning.service.js` (`POST /api/donations/duplicate-check`) indexes the same donor's non-cancelled 12-month items by expiry month and normalized key for fast lookup (`exact`, `likely`, `similar`), paired with `findLocalDraftDuplicates()` and `DuplicateWarningNotice` in `DonateWizard` Step 1 (`submitDonation` `DUPLICATE_ITEM` remains unchanged as submit authority).
- **Part 3 Client + Server Image Quality Hints:** Single-source `backend/src/utils/imageQualityCore.js` (mirrored cleanly to `frontend/src/utils/imageQualityCore.js`) runs Laplacian variance blur, brightness mean, contrast std-dev, clipped highlight glare, original resolution, and edge-density checks at max 640px (`createImageBitmap` + `OffscreenCanvas` on client; pre-compression `sharp` in `storage.service.js` -> `imageQuality.service.js` on server). Flags never reject uploads; they surface advisory `ImageQualityNotice` banners (`"Retake"` / `"Use anyway"`) to donors and coarse `qualityFlags[]` chips to pharmacists (`ItemReviewCard`).
- **Part 4 Pharmacist On-Device Assist Panel:** `PharmacistAssistPanel` inside `ItemReviewCard` lazily reads up to 4 authenticated item photo blobs through the existing client `useOcrEngine` Web Worker (`maxPhotos: 4`), compares fields in memory via `frontend/src/utils/pharmacistAssist.js` (Part 1 `normalizeName` + LCS `computeCharDiff` with `O/0`/`I/1` confusion tagging, low-confidence `"Unclear"` gating, dosage-word & restricted/cold-chain rule hints, and volatile React state with zero browser/DB persistence), and sends only counts-only `VERIFICATION_ASSIST_USED` telemetry (`POST /api/verification/assist-used`).

- **Part 5 Fair Behaviour-Aware Match Ranking:** Precomputed `OrgStats` (`orgstats`, unique `organizationId`, indexed `Claim { organizationId, initiatedBy, createdAt }`) aggregates 180-day donor-initiated claims and handover completion rate via hourly `refreshAllVerifiedOrgStats()` plus 6-hour lazy `getOrgStatsMap()`. `scoreMatch()` weights (`45/15/15/15/10` summing strictly to `100`, falling back to `50/20/15/15/0` when disabled) assign a neutral `5/10` below 5 decided claims, break ties deterministically via `compareRankedOrganizations()`, expose only positive chip keys + `"Why this order"` to donors, and serve full own stats to NGOs (`GET /api/ngo/response-stats`, `NgoDashboard`) and Admins (`analytics.service.js`).
- **Part 6 Expiry-Aware Routing Suggestions:** `routing.service.js` filters strictly for `APPROVED`, unreserved, non-expired items (`0 <= daysLeft <= ROUTING_URGENT_DAYS`), combines `scoreMatch` with `computeUrgencyBoost()`, evaluates `evaluateFeasibility()` against `ROUTING_PICKUP_MARGIN_HOURS` (`24`h) only at `>= 5` decided claims, and serves top-3 suggestions (`GET /api/routing/suggestions/:donationId`), NGO `"Expiring soon"` filtering (`geo.service.js`), read-only Admin worklist (`GET /api/admin/routing/worklist`), and grouped idempotent `processHourlyRoutingAlerts()` notifications via `Medicine.routingAlerts.{d45At,d15At,d7At}`.
- **Part 7 Admin Anomaly Alerts:** `anomaly.service.js` evaluates 7 pure statistical & operational detectors inside `runHourlyMaintenanceJob` (atomic `JobRun` lock), enforcing `ANOMALY_MIN_BASELINE_DAYS` (`14`) + MAD/zero-variance fallbacks, deduplicating via `dedupKey` on `AnomalyAlert` (`anomalyalerts`, 180-day resolved partial TTL index), auto-resolving cleared anomalies, grouping warning/critical admin notifications cleanly, and serving `/admin/anomalies` (`GET /api/admin/anomalies`, `PATCH /api/admin/anomalies/:id`).
- **Part 8 Label Language Support for OCR:** `frontend/scripts/copy-ocr-assets.mjs` copies `@tesseract.js-data/eng`, `@tesseract.js-data/hin`, and `@tesseract.js-data/mar` `.traineddata.gz` packs plus `languages.json` into gitignored `frontend/public/ocr/`, served same-origin with `Cache-Control: immutable` (`vercel.json`) and Workbox `CacheFirst` (`src/sw.js`). `tesseractEngine.js` defaults strictly to `'eng'` and initializes `'eng+hin'` / `'eng+mar'` workers only when explicitly chosen by the user (`FEATURE_LABEL_LANG` in `OcrScanPanel` / `useOcrEngine`), caching packs in IndexedDB via Tesseract `cacheMethod: 'write'`. `parseMedicineText.js` normalizes Devanagari digits (`०-९` -> `0-9`) and editable keyword labels (`frontend/src/data/devanagariLabelKeywords.json`) while capping multi-language confidence at `<= 0.74` (`low_medium_verify`).
- **Part 9 Broad Therapeutic Auto-Categorization:** `backend/src/utils/therapeuticCategories.js` + `backend/src/data/therapeuticClasses.json` (synced to `frontend/src/` via `sync:medicine-names`) provide deterministic, zero-fuzzy category lookup via `brandGenericMap.json` / `NameAlias` into `Medicine { category, categorySource }` (`suggested` | `manual`). `GET /api/medicines/category-suggest` and `/api/medicines/suggest` surface hints to `DonateWizard` & unticked-by-default `OcrResultCard` rows (`FEATURE_CATEGORIES`), `verification.service.js` exposes them read-only to `ItemReviewCard`, `geo.service.js` filters `/api/ngo/available?category=...`, and `analytics.service.js` serves counts-only `GET /api/admin/analytics/categories` with `< 3` cell suppression.
- **Part 10 Rule-Based Help Assistant:** `backend/src/utils/helpMatcher.js` + `backend/src/data/helpIntents.json` rank multi-language keywords & phrasing examples (`en`/`hi`/`mr`) after evaluating `emergencyKeywords` (`"Call 112"`) and `medicalKeywords` (pharmacist/doctor redirect) guardrails. `help.service.js` queries only the caller's own `donorId` records (`Donation`, `Medicine`, `Verification`, `Transfer`, `Claim`), maps stored reason codes cleanly, records anonymous aggregate counts inside `HelpStat` (`helpstats`), and powers `HelpWidget` (`DashboardLayout`) + `GET /api/admin/help/stats` (`FEATURE_HELP_ASSISTANT`).
- **Part 11 Admin Side-by-Side Similar Photos:** `risk.service.js#getAdminRiskSimilarPhotos` reuses `Medicine.photos.phashChunks` and exact `hammingDistance` (`<= RISK_PHASH_MAX_DISTANCE`) to serve up to 6 sorted side-by-side matches on `GET /api/admin/risk/donations/:id/similar-photos` paired with authenticated admin blob streaming on `/api/admin/risk/donations/:donationId/items/:itemId/photos/:photoId/file` (`FEATURE_PHOTO_COMPARE`), lazy-loaded inside `AdminRiskPage` via `SimilarPhotosPanel` (`clip-path` swipe/compare slider + `Lightbox` zoom).

---

## 20. Verification SLA, Global Queue Pipeline & Appeal Governance

- **Global Queue Aggregation (`verification.service.js`):** `getVerificationQueue` computes `earliestExpiryDate`, `effectivePriority` (exact IST cutoffs), and `effectiveSlaState` (`paused | overdue | due_soon | on_track`) inside MongoDB `$lookup` + `$addFields` + `$facet` stages **before** `$sort`, `$skip`, and `$limit`, preventing urgent or overdue donations from remaining stranded on later pages.
- **Verification SLA Service (`verificationSla.service.js`):** Pure `Asia/Kolkata` SLA calculator tracking active waiting time across `more_info_requested` clarification pauses (`Donation.slaPauseLog`, `slaPausedMs`, `slaDeadline`), integrated into `PharmacistDashboard`, `VerificationQueue` (`sla_first`, `"Overdue SLA"` / `?overdue=true` / `?due_soon=true`), `AdminDashboard`, `AdminVerification`, and `SlaBadge`.
- **SLA Clock & Escalation State Flow:**

```text
UNDER_VERIFICATION (on_track, clock running toward submittedAt + VERIFICATION_SLA_HOURS)
   ├── remaining <= dueSoonHours ──> due_soon (SLA sweep: AuditLog + dedupKey Notification)
   ├── active >= targetHours ──────> overdue  (SLA sweep: AuditLog + Admin Reassign visibility)
   │                                            [Never auto-approves or auto-rejects!]
   ├── more_info_requested ────────> paused   (pause timestamp pushed; clock frozen)
   │     └── donor responds ───────> resumed  (pausedMs summed; deadline extended; active status restored)
   └── all items decided ──────────> resolved (AuditLog + Verification append-only + CustodyEvent in txn)
```

- **Escalation Sweep & Appeals:** `verificationSla.job.js` (`hourly.service.js` + `POST /api/internal/jobs/verification-sla`) dispatches idempotent grouped admin notifications + active claim holder reminders with DB-level `Notification.dedupKey` protection and surfaces manual `Reassign` (force-release) controls on `/admin/verification`. `VerificationAppeal` (`verificationappeals`) adds an append-only `history[]` appeal eligibility workflow (`POST /api/donations/:id/items/:itemId/appeal`, `GET /api/admin/verification/appeals`, `PATCH /api/admin/verification/appeals/:appealId/eligibility`) strictly bounded to `under_review | reapproval_eligible | closed_ineligible` without bypassing pharmacist verification. See [docs/VERIFICATION_POLICY.md](VERIFICATION_POLICY.md).

---

## 21. Transactional Integrity, Idempotency & Outbox Flow (Phase C)

MediBridge isolates state-changing multi-collection flows inside `withTransaction()` (`backend/src/utils/withTransaction.js`) and decouples durable external side effects via the `outbox` collection (`OutboxEvent.js`).

### Transaction Boundaries vs. Compensation Mode
- **Startup Capability Probe (`db.js`):** Queries MongoDB `hello` / topology status once on boot to detect replica-set multi-document ACID transaction support (`ReplicaSetWithPrimary` / `Sharded`). Production Atlas M0/M20 clusters run ACID transactions natively with `{ writeConcern: { w: 'majority' } }`; standalone local dev instances log compensation mode explicitly once.
- **Retry & Conflict Resolution:** `withTransaction(fn, { retries })` retries `TransientTransactionError` and `UnknownTransactionCommitResult` transparently and turns unresolved write conflicts into clean `409 Conflict` responses while conditional updates (`qtyRemaining >= quantity`, `status` guards) stay inside the session boundary.
- **Monotonic Counters:** `generateSequentialId()` (`Counter.js`) increments outside rollbackable transaction sessions so rolled-back or aborted requests leave harmless numbering gaps instead of blocking concurrent submissions or risking code reuse.

### Idempotency & Outbox Sequence

```mermaid
sequenceDiagram
    autonumber
    participant UI as Official Client (with UUID Idempotency-Key)
    participant MW as idempotent() Middleware
    participant SVC as Service + withTransaction()
    participant DB as MongoDB Collections + Outbox
    participant CRON as Hourly JobRun Lock

    UI->>MW: POST /api/... + Idempotency-Key
    MW->>DB: Insert IdempotencyRecord (in_progress, reqHash, 24h TTL)
    alt Already completed + same hash
        MW-->>UI: Stored status + body + Idempotent-Replayed: true
    else Different hash or concurrent in_progress
        MW-->>UI: 422 Key Reused or 409 Retry-After: 2
    end
    MW->>SVC: Execute business handler
    SVC->>DB: Atomic updates + CustodyEvent + enqueue OutboxEvent (pending)
    SVC-->>MW: Commit TX & return response (redacted, max 64 KB)
    MW->>DB: Mark IdempotencyRecord completed
    MW-->>UI: 200/201 Response
    Note over SVC,CRON: Post-commit flush runs best-effort; crashed/failed rows retry via hourly JobRun
    CRON->>DB: Pick due pending OutboxEvent rows & dispatch notify()/email
    CRON->>DB: Mark done (14d partial TTL starts on completedAt)
```

AI assists, human decides.
