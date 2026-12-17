# CHAPTER 5: CORE WORKFLOWS AND ASSISTIVE INTELLIGENCE DESIGN

## 5.1 End-to-End Workflows and Screening Gates

Every batch moves strictly from donor draft through deterministic auto-screening, licensed pharmacist review, clinic matching, ephemeral QR handover, receipt checklist, and dispensary FEFO dispensing or disposal (**Figure 5.1**). Across **11 donation statuses** and **8 medicine statuses**, items never enter discoverable clinic listings until approved (**Figure 5.2**, **Figure 5.3**).

[FIG src="diagrams/png/07-end-to-end-workflow.png" num="5.1" width="10.2" caption="End-to-End Medicine Redistribution Lifecycle from Submission to Custody Completion"]

[FIG src="diagrams/png/08-donation-status-fsm.png" num="5.2" width="13.8" caption="Donation Document Finite State Machine with Automated Screening and Pharmacist Gates"]

[FIG src="diagrams/png/12-sequence-submit-verify.png" num="5.3" width="13.8" caption="Sequence Diagram: Submission, Automated Screening, and Pharmacist Approval"]

At submission, `screenMedicine()` evaluates all `11` disqualifying rules without early return (**Table 5.1**), after which claimed batches undergo the mandatory human **6-point checklist** and structured rejection taxonomy (`7` pharmacist codes, `6` NGO receipt codes):

```javascript
export const screenMedicine = (medicine, { now = new Date(), minShelfLifeDays = 90 } = {}) => {
  const reasons = [];
  const exp = medicine.expiryDate ? normalizeExpiryDate(medicine.expiryDate) : null;
  if (!exp || calculateRemainingDays(exp, now) <= 0) {
    reasons.push({ code: SCREENING_CODES.EXPIRED, message: 'Medicine expired or invalid date.' });
  }
```

[TABLE src="tables/table_10_screening_rules.csv" num="5.1" caption="Deterministic Screening Rules, Pharmacist Rejection Codes, and NGO Receipt Rejection Codes"]

## 5.2 Tamper-Evident Hash-Chained Custody

Upon pharmacist sign-off, each batch acquires a `MED-*` passport identifier linked through an append-only **SHA-256 hash chain** across **`17` custody event types** (**Figure 5.4**, **Table 5.2**). Canonical lexicographic key sorting ensures deterministic serialization before linking `prevHash`:

```javascript
const payloadString = canonicalJSON(canonicalPayload);
return crypto.createHash('sha256').update(`${prevHash}|${payloadString}`).digest('hex');
```

[FIG src="diagrams/png/14-hash-chain-custody.png" num="5.4" width="11.2" caption="SHA-256 Cryptographic Hash Chain Verification Across Custody Events"]

[TABLE src="tables/table_11_custody_events.csv" num="5.2" caption="Immutable Custody Event Types Recorded Across Medicine Lifecycle"]

## 5.3 Geo-Matching and Behaviour-Aware Ranking

Verified clinics discover approved stock over India-bounded `2dsphere` `$geoNear` queries (up to `500 km`) scored on `0..100` inside `scoreMatch()` (**Figure 5.5**, **Table 5.3**). Replacing static `50/20/15/15` weights with `45/15/15/15/10` integrates precomputed 180-day clinic responsiveness (`OrgStats`), while safeguarding new clinics (`<5` decided claims receive neutral `5/10` and never face raw-rate penalties).

[FIG src="diagrams/png/15-geo-matching-flow.png" num="5.5" width="13.2" caption="Geospatial Nearest-Clinic Search and Behaviour-Aware Match Scoring Flow"]

[TABLE src="tables/table_12_match_weights.csv" num="5.3" caption="Match Scoring Weight Comparison and Sample-Size Fairness Guards"]

## 5.4 Zero-Cost Explainable AI Assist Pack and Automation

All **11 AI Assist modules** (**Table 5.4**) execute strictly offline/locally via Jaro-Winkler/Levenshtein similarity (`28` brand-generic mappings, `28` therapeutic classes, `13` FAQ intents), on-device **Tesseract.js (`eng`, `hin`, `mar`)** with `6` Devanagari packaging keyword groups (**Figure 5.6**), and calibrated pixel quality metrics (**Table 5.5**) shared across browser canvas and server `sharp` without ever blocking uploads.

[TABLE src="tables/table_15_ai_assist_summary.csv" num="5.4" caption="Eleven Zero-Cost Assistive Intelligence Modules and Human-Decision Invariants"]

[FIG src="diagrams/png/18-ocr-assist-flow.png" num="5.6" width="13.8" caption="On-Device Multilingual OCR (en/hi/mr), Image Quality Check, and Pharmacist Diff Flow"]

[TABLE src="tables/table_14_image_quality_thresholds.csv" num="5.5" caption="Calibrated Image Quality Thresholds Shared Across Browser Canvas and Server Sharp"]

On the governance plane (**Figure 5.7**), hourly cron jobs (`hourly-jobs.yml`) refresh `OrgStats`, manage expiry transitions and idempotent unmatched-expiry alerts, score `9` fraud risk signals (`phash` Hamming distance), and evaluate `7` daily anomaly detectors (`z >= 3` over 28-day baselines with MAD fallback, **Table 5.6**). Localization spans **`4,636` verified keys** identically across `en`, `hi`, and `mr` with Workbox PWA caching.

[FIG src="diagrams/png/17-risk-scoring-flow.png" num="5.7" width="13.6" caption="Fraud Risk Signal Scoring, Perceptual Hashing, and Anomaly Alert Flow"]

[TABLE src="tables/table_13_risk_signals.csv" num="5.6" caption="Nine Fraud Risk Signal Codes and Seven Hourly Platform Anomaly Detectors"]
