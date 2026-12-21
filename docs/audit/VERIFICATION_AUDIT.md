# Pharmacist Verification Gate Audit (`HEAD = c8da976`)

**Audit Date:** 2026-12-21 (`Asia/Kolkata`)  
**Scope:** Real current state of pharmacist verification queue sorting, append-only `Verification` safety, SLA/overdue tracking & expiry interplay, override/appeal controls, and remaining governance gaps. Zero application code was altered during this audit.

---

## Summary Findings Table

| # | Area | Verdict | Severity | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Queue Sorting (`expiry_soonest`, `risk_first`, `sla_first`) & Pagination | **NOT AN ISSUE** | — | [`verification.service.js:1166-1370`](../../backend/src/services/verification.service.js#L1166-L1370) |
| 2 | Append-Only `Verification` Creation & Conflict Handling | **PARTIAL** | **Medium** | [`Verification.js:105-120`](../../backend/src/models/Verification.js#L105-L120), [`verification.service.js:518-663`](../../backend/src/services/verification.service.js#L518-L663) |
| 3 | Verification SLA, Pause/Resume & Escalation | **PARTIAL** | **Low** | [`verificationSla.service.js`](../../backend/src/services/verificationSla.service.js), [`verificationSla.job.js`](../../backend/src/jobs/verificationSla.job.js), [`verification.service.js:887,966-990`](../../backend/src/services/verification.service.js#L887) |
| 4 | Admin Override Boundary & Rejection Appeal Path | **NOT AN ISSUE** | — | [`appeal.service.js`](../../backend/src/services/appeal.service.js), [`VerificationAppeal.js`](../../backend/src/models/VerificationAppeal.js), [`admin.routes.js:158-167`](../../backend/src/routes/admin.routes.js#L158-L167) |
| 5a | Blocking Pharmacist Fails to Release Active Claims (Broken Query Field) | **CONFIRMED ISSUE** | **High** | [`admin.controller.js:1073-1085`](../../backend/src/controllers/admin.controller.js#L1073-L1085) |
| 5b | Downstream Custody / Donation Status Outside Decision Transaction | **CONFIRMED ISSUE** | **Medium** | [`verification.service.js:590-663`](../../backend/src/services/verification.service.js#L590-L663) |
| 5c | `Verification.js` Missing `save()` / `replaceOne` / `findByIdAndUpdate` Guards | **CONFIRMED ISSUE** | **Medium** | [`Verification.js:105-120`](../../backend/src/models/Verification.js#L105-L120) vs [`CustodyEvent.js:154-164`](../../backend/src/models/CustodyEvent.js#L154-L164) |
| 5d | Missing Self-Review Conflict-of-Interest Check (`donorId === pharmacistId`) | **CONFIRMED ISSUE** | **Low** | [`verification.service.js:205-290,330-375`](../../backend/src/services/verification.service.js#L205-L290) |
| 5e | Local Timezone `startOfToday` & Raw-Elapsed Turnaround Metric | **CONFIRMED ISSUE** | **Low** | [`verification.service.js:887,966-990,1797`](../../backend/src/services/verification.service.js#L887) |

---

## Detailed Audit Findings

### 1. Queue Sorting and Pagination (`NOT AN ISSUE`)

- **How It Works (`verification.service.js:1166-1370`, `verification.validator.js:58-77`, `verification.controller.js:18-32`):**
  - `queueQuerySchema` validates `tab`, `priority`, `risk`, `sla`, `search`, `sort` (`oldest`, `expiry_soonest`, `newest`, `risk_first`, `sla_first`), `page`, and `limit` (`max 50`).
  - `getVerificationQueue()` runs a MongoDB `Donation.aggregate()` pipeline that matches `baseQuery`, `$lookup`s all `Medicine` items for each donation, computes `earliestExpiryDate`, `effectivePriority` (exact IST calendar-day cutoffs via `nowIST(now).startOf('day')`), `riskScore`, and `effectiveSlaState`, pushes `$match` stages for `priority` and `sla`, and applies `$sort`, `$skip`, and `$limit` inside `$facet.data`. Ordering is strictly global before pagination.

```js
// backend/src/services/verification.service.js:1166-1174, 1300-1315
let sortCriteria = { sortSubmittedAt: 1, _id: 1 };
if (sort === 'newest') sortCriteria = { sortSubmittedAt: -1, _id: -1 };
else if (sort === 'risk_first') sortCriteria = { riskScore: -1, sortSubmittedAt: 1, _id: 1 };
else if (sort === 'expiry_soonest') sortCriteria = { earliestExpiryDate: 1, sortSubmittedAt: 1, _id: 1 };
else if (sort === 'sla_first') sortCriteria = { slaSortRank: 1, computedSlaDeadline: 1, sortSubmittedAt: 1, _id: 1 };
...
$facet: { metadata: [{ $count: 'total' }], data: [{ $sort: sortCriteria }, { $skip: skip }, { $limit: limitNum }, ...] }
```

- **Indexes (`Donation.js:214-219`, `Medicine.js:387-388`):**
  - `Donation`: `{ status: 1, submittedAt: 1 }`, `{ status: 1, 'review.claimedBy': 1, 'review.claimExpiresAt': 1, submittedAt: 1 }`, `{ status: 1, slaDeadline: 1 }`, `{ 'riskAssessment.level': 1, submittedAt: -1 }`.
  - `Medicine`: `{ donationId: 1, status: 1, expiryDate: 1 }`.
  - Note: Initial `$match` on `Donation` uses `status_1_submittedAt_1`; final `$sort` runs post-`$lookup`/`$addFields` in memory across active queue records.
- **Live Reproduction (25 seeded donations in `medibridge_audit_repro_test`, `DON-AUD-25` newest by `submittedAt`, earliest expiry + highest risk = `95`, `limit=10`, `page=1`):**

| Sort | Total | Page 1 Size | First Code | Last Code (Page 1) | `DON-AUD-25` on Page 1? |
| :--- | :---: | :---: | :--- | :--- | :---: |
| `expiry_soonest` | 25 | 10 | `DON-AUD-25` | `DON-AUD-09` | **Yes (`true`)** |
| `risk_first` | 25 | 10 | `DON-AUD-25` | `DON-AUD-09` | **Yes (`true`)** |
| `oldest` | 25 | 10 | `DON-AUD-01` | `DON-AUD-10` | No (`false`, expected) |
| `newest` | 25 | 10 | `DON-AUD-25` | `DON-AUD-16` | **Yes (`true`)** |
| `sla_first` | 25 | 10 | `DON-AUD-01` | `DON-AUD-09` | **Yes (`true`)** |

- **`explain('executionStats')` Output:** `winningPlanStage: "PROJECTION_SIMPLE"`, `inputStage: "FETCH"`, `indexName: "status_1_submittedAt_1"`, `totalDocsExamined: 25`.

---

### 2. Append-Only Verification Records (`PARTIAL` — Medium Gap Remains)

- **Decision Flow Trace (`backend/src/services/verification.service.js:330-745`):**
  1. **Load & Claim Check (`lines 369-382`):** Verifies active claim (`claimedBy.equals(pharmacistId)` and `claimExpiresAt > now`), else `409`.
  2. **Status & Checklist Validation (`lines 385-400`):** Verifies `medicine.status === 'pending'`, 6 checklist booleans (for `approved`), valid reasonCode + 10–500 char note (`rejected`), or <=3 rounds + types + question (`more_info_requested`).
  3. **Expiry & Screening Re-check (`lines 403-420`):** `assertNotExpired(medicine, now)` + `screenMedicine(medicine, { now, minShelfLifeDays: 90 })`.
  4. **Optimistic Lock + Append-Only Write (`lines 518-587`):** Pre-allocates `verificationId`, executes `Medicine.findOneAndUpdate({ _id, status: 'pending', version }, medUpdate)` **before** `Verification.create()`, wrapped in `session.withTransaction()` when topology is ReplicaSet/Sharded. Never deletes `Verification`.

```js
// backend/src/services/verification.service.js:526-548
const medRes = await Medicine.findOneAndUpdate(
  { _id: medicine._id, status: MEDICINE_STATUS.PENDING, version: medicine.version || 0 },
  medUpdate,
  findOpts
);
if (!medRes) {
  throw new ApiError(409, 'Conflict: This medicine item was already verified or modified by a concurrent request.');
}
verDoc = session
  ? (await Verification.create([verificationPayload], { session }))[0]
  : await Verification.create(verificationPayload);
```

- **Partial-Failure Risks (Medium Finding):**
  - **Outside Transaction (`lines 590-739`):** Custody ledger writes (`recordEvent`), `Donation` status derivation + SLA update + claim release (`donation.save()`), `recordAuditLog()`, and `notify()`/`email` execute **after** `session.withTransaction()` commits. A failure in `recordEvent()` or `donation.save()` leaves `Medicine` updated and `Verification` committed while `Donation.status` / `Donation.review` claim lock / `CustodyEvent` remain out of sync.
  - **Standalone MongoDB (`supportsTxn === false`):** If `Verification.create()` throws after `Medicine.findOneAndUpdate()`, `Medicine` advances without a `Verification` document.
- **Schema Immutability Check & Live Conflict Reproduction (`Verification.js:105-120` vs `CustodyEvent.js:154-164`):**
  - Parallel reproduction on `DON-AUD-24` yielded: `fulfilledCount: 1`, `rejectedErrors: ["Conflict: This medicine item was already verified or modified by a concurrent request."]`, `verifCountAfterConflict: 1`.
  - Schema hooks blocked `Verification.updateOne` (`updateOneBlocked: true`) and `Verification.findByIdAndDelete` (`findByIdAndDeleteBlocked: true`), **HOWEVER**: `existingV.save()` succeeded (`docSaveBlocked: false`) because `Verification.js` omits a `pre('save', { isNew: false })` guard and `replaceOne` / `findOneAndReplace` / `findByIdAndUpdate` query hooks present on `CustodyEvent.js:154-164`.

---

### 3. SLA / Deadline / Overdue & Expiry Interplay (`PARTIAL` — Minor Gaps Remain)

- **Claim TTL vs Verification SLA:**
  - `VERIFICATION_CLAIM_TTL_MINUTES` (`60`) governs **exclusive single-reviewer lock duration** on `Donation.review` (claim auto-expires lazily when unclaimed after 60m).
  - `VERIFICATION_SLA_HOURS` (`24`, configurable demo value) and `VERIFICATION_DUE_SOON_HOURS` (`4`) govern **end-to-end active waiting duration** (`verificationSla.service.js`, initialized on submission via `initSlaForDonation`, paused on `more_info_requested` via `pauseSlaForDonation`, and shifted forward on donor response via `resumeSlaForDonation`). Overdue/due-soon states raise visibility and emit idempotent notifications (`verificationSla.job.js` via `JobRun` lock + `hourly.service.js` + `POST /api/internal/jobs/verification-sla`) without ever changing any medicine or donation status.
- **Metrics & Edge Cases (`verification.service.js:887-1035`):**
  - Computes `awaitingReview`, `inReviewByMe`, `awaitingDonorInfo`, `decidedToday`, `approvedByMe`, `rejectedByMe`, `criticalExpiryInQueue`, `overdueInQueue`, `dueSoonInQueue`, `flaggedInQueue`, `avgReviewHoursLast30Days`, `withinSlaPctLast30Days` (`null` when `slaComplianceSampleSize < 5`), and `avgWaitingHours` / `oldestWaitingHours`.
  - **Low Gaps Observed:**
    1. `startOfToday` at `verification.service.js:887` and `verification.service.js:1797` uses `new Date(now.getFullYear(), now.getMonth(), now.getDate())` (host local TZ) instead of `startOfDayIST(now)` from `dates.js`.
    2. `avgReviewHoursLast30Days` (`verification.service.js:972`) averages raw `(verifiedAt - submittedAt)` without subtracting `slaPausedMs`, while `withinSlaPctLast30Days` (`line 980`) subtracts paused intervals via `isWithinSla()`.
- **Expiry Timeline While Waiting (`expiry.service.js:254-465`):**
  - `TRACKED_STATUSES` includes `pending` and `more_info_required`. Daily cron (`runExpiryCheck`, `10 0 * * * Asia/Kolkata`) scans every tracked medicine, stamps `d90` / `d30` / `d7` grouped donor alerts, and when `isExpired(expiryDate)` becomes true, transitions `Medicine.status -> 'expired'` (`expiryAlerts.expiredAt` stamped) and updates `Donation`:
    - If **0 viable items remain**, donations in `under_verification`, `more_info_required`, or `approved` auto-close to `Donation.status = 'rejected'` (`DONATION_AUTO_CLOSED_EXPIRED`).
    - **Timeline example:** Donation submitted with 95 days remaining -> safe today (`>= 90` days). If it stalls unclaimed or unverified for 96 days (e.g., overdue beyond 24h without escalation action), day 96 crosses month-end IST expiry; `runExpiryCheck()` marks all items `expired` and closes the donation as `rejected` before any patient benefit occurs.

---

### 4. Admin Override & Appeal Controls (`NOT AN ISSUE`)

- **Admin Capabilities (`admin.routes.js:155-167`, `admin.controller.js:474-519`, `AdminVerification.jsx`):**
  - Admins can inspect active claims and logs (`GET /api/admin/verification/summary`, `/log`), manually force-release stuck review claims (`POST /api/admin/verification/donations/:id/force-release`), and check eligibility of donor appeals (`GET /api/admin/verification/appeals`, `PATCH /api/admin/verification/appeals/:appealId/eligibility` accepting strictly `reapproval_eligible | closed_ineligible`).
  - Admins **cannot** approve, reject, or reverse a pharmacist decision anywhere in backend routes or UI.
- **Rejection Status Exit Inventory:**
  - Verified across all `backend/src/` files using `MEDICINE_STATUS` transitions: **zero endpoints or UI controls can change a medicine from `rejected` to `pending` or `approved`.** (`submitDonation` runs only on drafts; `verifyMedicine` requires `status === 'pending'`; `respondToMoreInfo` requires `status === 'more_info_required'`; `updateVerificationAppealEligibility` updates only `VerificationAppeal`).

---

### 5. Other Governance Gaps Discovered

1. **[HIGH] Blocking a Pharmacist Does Not Release Active Review Claims (`backend/src/controllers/admin.controller.js:1073-1085`):**
   - `updateUserStatus` (`action === 'block'`) queries `{ 'verificationClaim.pharmacistId': targetUser._id }` and sets `status: DONATION_STATUS.SUBMITTED, verificationClaim: null`. Both fields are obsolete (`review.claimedBy` is the real schema path, and valid queue status is `UNDER_VERIFICATION`), leaving active claims locked on blocked pharmacists until TTL expiry; `action === 'suspend'` also omits claim release.
2. **[MEDIUM] Downstream Ledger & Donation Save Outside Verification Transaction (`backend/src/services/verification.service.js:590-663`):**
   - `CustodyEvent` writes and `donation.save()` happen after `withTransaction()` commits.
3. **[MEDIUM] Partial Missing Schema Guards on `Verification` (`backend/src/models/Verification.js:105-120`):**
   - Confirmed via script: `doc.save()` on a loaded existing `Verification` document succeeds (`docSaveBlocked: false`), and `replaceOne` / `findOneAndReplace` / `findByIdAndUpdate` hooks are missing compared to `CustodyEvent.js:154-164`.
4. **[LOW] Missing Self-Review Conflict-of-Interest Check (`backend/src/services/verification.service.js:205-290, 330-375`):**
   - Neither `claimDonation` nor `verifyMedicine` rejects `donation.donorId.equals(pharmacistId)` as defense-in-depth if an account's role changes later.
5. **[LOW] Server-Local Midnight & Raw-Elapsed Turnaround Metric (`verification.service.js:887, 972, 1797`):**
   - `decidedToday` / `decisionsToday` use host local midnight rather than `startOfDayIST(now)`, and `avgReviewHoursLast30Days` does not subtract `slaPausedMs`.

---

### 6. Existing Governance Infrastructure Inventory

| Feature | Status | Code Reference |
| :--- | :--- | :--- |
| 6-Point Clinical Checklist (`CHECKLIST_KEYS`) & Server Validation | Implemented | [`constants.js:431-447`](../../backend/src/config/constants.js#L431-L447), [`verification.service.js:140-156`](../../backend/src/services/verification.service.js#L140-L156) |
| Structured Rejection Reason Codes (`REJECTION_REASON_CODES`) | Implemented | [`constants.js:387-407`](../../backend/src/config/constants.js#L387-L407) |
| 60-Minute Exclusive Claim Lock & Lazy Expiry (`VERIFICATION_CLAIM_TTL_MINUTES`) | Implemented | [`verification.service.js:205-320`](../../backend/src/services/verification.service.js#L205-L320) |
| 90-Day Minimum Shelf Life + Re-Screening Before Approval | Implemented | [`verification.service.js:403-420`](../../backend/src/services/verification.service.js#L403-L420), [`screening.service.js`](../../backend/src/services/screening.service.js) |
| Strict PII Stripping on Pharmacist & Donor Payloads | Implemented | [`verification.service.js:1381-1660`](../../backend/src/services/verification.service.js#L1381-L1660), [`donation.controller.js:65-120`](../../backend/src/controllers/donation.controller.js#L65-L120) |
| Global Aggregation Queue Sorting & `risk_first` / `sla_first` / `expiry_soonest` | Implemented | [`verification.service.js:1166-1370`](../../backend/src/services/verification.service.js#L1166-L1370) |
| Append-Only `Verification` Write Ordering + Replica-Set Transaction | Implemented | [`verification.service.js:518-587`](../../backend/src/services/verification.service.js#L518-L587), [`Verification.js:105-120`](../../backend/src/models/Verification.js#L105-L120) |
| End-to-End Verification SLA, Pause/Resume Log & Dashboard Compliance (`>= 5` gate) | Implemented | [`verificationSla.service.js`](../../backend/src/services/verificationSla.service.js), [`Donation.js:160-198`](../../backend/src/models/Donation.js#L160-L198) |
| Idempotent SLA Escalation Job (`JobRun` Lock + Admin Reassign) | Implemented | [`verificationSla.job.js`](../../backend/src/jobs/verificationSla.job.js), [`AdminVerification.jsx`](../../frontend/src/pages/admin/AdminVerification.jsx) |
| Minimal Donor Appeal Request (`VerificationAppeal`, Eligibility-Only Admin Check) | Implemented | [`appeal.service.js`](../../backend/src/services/appeal.service.js), [`VerificationAppeal.js`](../../backend/src/models/VerificationAppeal.js) |

---

### Existing Verification Test Run Output

Executed `npm --prefix backend test -- tests/verification.test.js tests/verificationRules.test.js tests/verificationSla.unit.test.js tests/verification-queue-sort.int.test.js tests/verification-append-only.int.test.js tests/verification-sla.int.test.js tests/verification-sla-job.int.test.js tests/verification-appeals.int.test.js`:
- **Result:** **`8` passed, `8` total suites** (`50` passed, `50` total tests, `0` failed, `65.085s`).

---

### Recommended Fix List (Ordered by Priority)

| Priority | Fix | Estimate |
| :---: | :--- | :--- |
| **1 (High)** | Fix `admin.controller.js:1073-1085` on user `block`/`suspend` to release `review.claimedBy` / `review.claimedAt` / `review.claimExpiresAt` without changing `status` to `submitted` (and record `VERIFICATION_ADMIN_FORCE_RELEASE` audit logs). | **Small** (< 1h) |
| **2 (Medium)** | Align `Verification.js` immutability hooks with `CustodyEvent.js`: add `pre('save')` rejecting `!this.isNew`, plus `replaceOne`, `findOneAndReplace`, `findByIdAndUpdate`. | **Small** (< 1h) |
| **3 (Medium)** | Move `donation.save()` and `CustodyEvent` insertion inside the `verifyMedicine()` MongoDB transaction (or add explicit idempotent reconciliation/compensation on standalone hosts). | **Medium** (2–4h) |
| **4 (Low)** | Switch `startOfToday` in `getPharmacistSummary` / `getAdminVerificationSummary` (`verification.service.js:887, 1797`) to `startOfDayIST(now)` and compute pause-adjusted `avgReviewHoursLast30Days` alongside raw time. | **Small** (< 1h) |
| **5 (Low)** | Add `if (donation.donorId.equals(pharmacistId)) throw 403` conflict-of-interest check inside `claimDonation` and `verifyMedicine`. | **Small** (< 1h) |
