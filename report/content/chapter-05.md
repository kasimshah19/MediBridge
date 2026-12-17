# CHAPTER 5: IMPLEMENTATION

This chapter covers our concrete repository implementation across all phases and feature packs, provides sanitized code snippets from core services led by **[CFG:shortName0]** (Backend) and **[CFG:shortName1]** (Frontend), discloses AI coding assistant usage transparently, and explains cloud deployment mechanics.

## 5.1 Project Structure

**Table 5.1** summarizes verified source counts across monorepo folders, while **Figure 5.1** maps the implemented end-to-end transaction flow from intake to dispensary dispensing or municipal disposal.

[TABLE src="tables/table_24_project_structure.csv" num="5.1" caption="Repository Directory Inventory, File Counts, and Lines of Code"]

[FIG src="diagrams/png/07-end-to-end-workflow.png" num="5.1" width="10.0" caption="End-to-End Implemented Redistribution Pipeline Across Workflows"]

## 5.2 Module-Wise Implementation

1. **Auth, Roles & Org Onboarding (`Phase 1–2`):** `auth.routes.js` issues 15-minute access JWTs alongside HttpOnly cookies (`Remember Me` `30d` vs session `24h`). Pharmacists submit license numbers (`approvalStatus: 'pending'`), and NGOs/clinics (`organization.controller.js`) must upload `registration_certificate`, `id_proof`, and `clinic_license` (if `charitable_clinic`) before admin verification unlocks portal privileges.
2. **Donations & Deterministic Screening (`Phase 3`):** `screenMedicine()` (`backend/src/services/screening.service.js`) aggregates all `11` exclusion violations (`Table 5.2`) without early exit so donors receive complete diagnostic feedback:

```javascript
// backend/src/services/screening.service.js
export const screenMedicine = (medicine, { now = new Date(), minShelfLifeDays = 90 } = {}) => {
  const reasons = [];
  const normalizedExpiry = medicine.expiryDate ? normalizeExpiryDate(medicine.expiryDate) : null;
  if (!normalizedExpiry) reasons.push({ code: SCREENING_CODES.EXPIRED, message: 'Valid expiry required.' });
  else if (calculateRemainingDays(normalizedExpiry, now) <= 0)
    reasons.push({ code: SCREENING_CODES.EXPIRED, message: 'Medicine expired.' });
```

[TABLE src="tables/table_10_screening_rules.csv" num="5.2" caption="Deterministic Screening Codes, Pharmacist Rejection Codes, and Receipt Rejection Codes"]

3. **Expiry Tracker & Scheduled Jobs (`Phase 4` & `Hourly Jobs`):** `calculatePriority()` (`backend/src/services/expiry.service.js`) classifies shelf life in `Asia/Kolkata` timezone across four thresholds (`normal > 180d`, `medium 91–180d`, `high 31–90d`, `critical 0–30d`). `hourly.service.js` and `expiry.job.js` (**Figure 5.2**) use `JobRun` locks (`10`-minute window) plus `startupCatchup` hooks to prevent missed tasks after free-tier container sleep:

```javascript
// backend/src/services/expiry.service.js
export const calculatePriority = (expiryDate, now = new Date()) => {
  const daysLeft = getDaysLeft(expiryDate, now);
  if (daysLeft > EXPIRY_THRESHOLDS.medium) return PRIORITY_LEVELS.NORMAL;
  if (daysLeft > EXPIRY_THRESHOLDS.high) return PRIORITY_LEVELS.MEDIUM;
  if (daysLeft > EXPIRY_THRESHOLDS.critical) return PRIORITY_LEVELS.HIGH;
  return PRIORITY_LEVELS.CRITICAL;
};
```

4. **Pharmacist Verification (`Phase 5`):** `verification.service.js` locks one donation claim per reviewer (`unclaimed -> under_verification`) and requires explicit completion of the 6-point physical checklist (`packagingIntact`, `batchReadable`, `expiryValid`, `storageReliable`, `authenticityEstablished`, `policyEligible`) prior to issuance.
5. **Geo-Matching, Behaviour Ranking & Claims (`Phase 6` + `AI Assist Parts 5–6`):** `findNearbyOrganizations()` (`backend/src/services/geo.service.js`) runs MongoDB `$geoNear` bounded up to `500 km` (projecting away NGO owner credentials/PII), while `scoreMatch()` ranks candidates `0..100` using **`45/15/15/15/10`** default weights (**Table 5.3**, **Figure 5.2b**) backed by precomputed 180-day `OrgStats` (`5/10` neutral below `5` decided claims):

```javascript
// backend/src/services/geo.service.js
const pipeline = [{
  $geoNear: {
    near: { type: 'Point', coordinates: [lng, lat] },
    distanceField: 'distanceMeters', maxDistance: maxDistanceMeters,
    spherical: true, key: 'location', query: matchFilter,
  },
}];
```

[FIG_PAIR src1="diagrams/png/16-expiry-job-flow.png" src2="diagrams/png/15-geo-matching-flow.png" num="5.2" caption="Automation & Matching Pipelines: (a) Cron Expiry & Maintenance Flow; (b) 2dsphere Geo-Matching"]

[TABLE src="tables/table_12_match_weights.csv" num="5.3" caption="Match Scoring Weight Comparison and Fairness Sample Guards"]

6. **QR Passports & Hash-Chained Custody (`Phase 7`):** Approved items acquire `MED-YYYY-NNNNNN` codes and open a linked SHA-256 chain across `17` event types (`CustodyEvent.js`, **Figure 5.3**). Claim handovers enforce atomic token redemption (`handoverToken.usedAt: null`) before updating `Transfer` and creating `InventoryLot` records (`transfer.service.js`):

```javascript
// backend/src/models/CustodyEvent.js
const payloadString = canonicalJSON(canonicalPayload);
return crypto.createHash('sha256').update(`${prevHash}|${payloadString}`).digest('hex');
```

```javascript
// backend/src/services/transfer.service.js
if (decision === RECEIPT_DECISION.RECEIVED) {
  const checklistPassed = RECEIPT_CHECKLIST_KEYS.every((key) => checklist && checklist[key] === true);
  if (!checklistPassed) throw new ApiError(422, 'All 4 receipt checks required.');
```

[FIG src="diagrams/png/14-hash-chain-custody.png" num="5.3" width="10.8" caption="SHA-256 Hash-Chained Custody Verification Across All 17 Event Types"]

7. **Analytics, Storage (`sharp`) & Maps (`Phase 8` + Maps Refactor):** `analytics.service.js` and `report.service.js` stream BOM-safe CSV (`=,+,-,@` prefixing) and vector `PDFKit` charts. `storage.service.js` strips EXIF/GPS, auto-rotates, resizes (`max 1600px`), and compresses uploads to progressive `JPEG (q=80)` in local storage or MongoDB `GridFSBucket` (`medibridge_files`); Leaflet/OSM acts as default map with optional Google Maps upgrade:

```javascript
// backend/src/services/storage.service.js
const processed = await sharp(buffer).rotate()
  .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
  .jpeg({ quality: 80, progressive: true }).toBuffer();
```

8. **Vision OCR, Risk Detection, Forecast & AI Assist Pack (`Parts 0–11`):** Nine risk signals (`RISK_PHASH_MAX_DISTANCE=5`) and `7` hourly anomaly detectors (`z >= 3`, MAD fallback) flag patterns for human inspection (**Table 5.4**, **Figure 5.4**). Pure JS handles Jaro-Winkler/Levenshtein medicine resolution (`28` mappings + `NameAlias`), donor duplicate warnings, `640px` blur/glare hints (**Table 5.5**), lazy `Tesseract.js` (`eng/hin/mar` + `6` Devanagari groups), `28` therapeutic classes, top-3 `<=45d` routing hints, rule-based FAQ Help (`13` intents, `49` medical/`34` emergency guards), and Admin photo comparison. **Gemini Vision stays disabled (`OCR_GEMINI_ENABLED=false`)** via placeholder docs only.

[FIG_PAIR src1="diagrams/png/17-risk-scoring-flow.png" src2="diagrams/png/18-ocr-assist-flow.png" num="5.4" caption="Assistive Pipelines: (a) Risk & Anomaly Flow; (b) On-Device Multilingual OCR & Assist Flow"]

[TABLE src="tables/table_13_risk_signals.csv" num="5.4" caption="Nine Fraud Risk Signals and Seven Hourly Statistical Anomaly Detectors"]

[TABLE src="tables/table_14_image_quality_thresholds.csv" num="5.5" caption="Calibrated Image Quality Thresholds Shared Across Canvas and Server Sharp"]

9. **Tier-2 Operational Pack (`Parts 1–8`):** Adds `en`/`hi`/`mr` `i18next` bundles (`4,636` keys each), Workbox PWA caching (`272` entries excluding `/api` & `/ocr`), Web Push (`web-push` VAPID) + daily digest (`08:00 IST`), pickup slot negotiation (`.ics` export + no-show handling), clinic FEFO inventory lots requiring `practitionerConfirmed: true` to dispense, bilateral handover ratings & safety reports, self-declared municipal disposal logs, and public `/impact` metrics.

## 5.3 Use of AI Coding Tools

**The team** used AI coding assistants (**Google Antigravity** and related tools) incrementally phase-by-phase for boilerplate scaffolding, schema templates, translation syncing, test authoring, and report automation. All clinical rules (*"Pharmacist-First"* and *"AI Assists, Human Decides"*), code diffs, security audits, Jest/Vitest/Playwright runs, and live cloud configuration (`Render`, `Vercel`, `MongoDB Atlas`) were designed, reviewed, and verified directly by the team.

## 5.4 Deployment Architecture

Vercel Edge static hosting (caching `/ocr/*` assets via `vercel.json`) decouples cleanly from Render's Singapore free-tier Node API (`render.yaml`, `512 MB` RAM) and MongoDB Atlas Cluster0 (**Figure 5.5**). Free-tier constraints—Render cold starts (`30–60s` wake banner), Atlas M0 `512 MB` storage, and daily SMTP caps—are mitigated by UI wake retries, `1600px` JPEG compression, and `startupCatchup` + GitHub Actions cron triggers.

[FIG src="diagrams/png/02-deployment-diagram.png" num="5.5" width="14.2" caption="Decoupled Production Cloud Deployment Topology and Cron Automation"]

In summary, all core clinical phases, Tier-2 operational modules, and all 11 zero-cost AI Assist components are implemented cleanly with verifiable human safeguards.
