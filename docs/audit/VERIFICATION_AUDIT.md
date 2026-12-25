# Pharmacist Verification Gate Audit (`HEAD = 6fe4bbb`)

**Audit Date:** 2026-12-25 (`Asia/Kolkata`)  
**Scope:** Real current state of pharmacist verification queue sorting & indexes, append-only `Verification` safety & transactions, SLA/overdue tracking & expiry interplay, override/appeal controls, and remaining governance gaps. Zero application code was altered during this audit.

---

## Summary Findings Table

| # | Area | Verdict | Severity | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Queue Sorting (`expiry_soonest`, `risk_first`, `sla_first`, `oldest`, `newest`), Pagination & Indexes | **NOT AN ISSUE** | — | [`verification.service.js:1100-1460`](../../backend/src/services/verification.service.js#L1100-L1460), [`Donation.js:218-224`](../../backend/src/models/Donation.js#L218-L224) |
| 2 | Append-Only `Verification` Records, Decision Flow & Concurrent Conflict Safety | **PARTIAL** (ReplicaSet solid; standalone fallback non-transactional) | **Medium** | [`Verification.js:109-129`](../../backend/src/models/Verification.js#L109-L129), [`verification.service.js:356-710`](../../backend/src/services/verification.service.js#L356-L710), [`consistencyCheck.js:349-364`](../../backend/scripts/consistencyCheck.js#L349-L364) |
| 3 | Verification SLA, `more_info_required` Pause/Resume, Escalation & Expiry Interplay | **PARTIAL** (`oldestWaitingHours` raw wall-clock; multi-item pause nuance) | **Low** | [`verificationSla.service.js`](../../backend/src/services/verificationSla.service.js), [`verificationSla.job.js`](../../backend/src/jobs/verificationSla.job.js), [`verification.service.js:614,1923`](../../backend/src/services/verification.service.js#L614), [`expiry.service.js:254-465`](../../backend/src/services/expiry.service.js#L254-L465) |
| 4 | Admin Override Boundary & Rejection Appeal Path | **PARTIAL** (Eligibility works; no Phase B re-review queue yet) | **Low** | [`appeal.service.js`](../../backend/src/services/appeal.service.js), [`VerificationAppeal.js`](../../backend/src/models/VerificationAppeal.js), [`admin.routes.js:158-171`](../../backend/src/routes/admin.routes.js#L158-L171), [`VERIFICATION_POLICY.md:76`](../VERIFICATION_POLICY.md#L76) |
| 5a | Non-Transactional Standalone `verifyMedicine` Fallback & `respondToMoreInfo` | **CONFIRMED ISSUE** | **Medium** | [`verification.service.js:534-706,845-875`](../../backend/src/services/verification.service.js#L534-L706) |
| 5b | `reapproval_eligible` Appeals Have No Second-Pharmacist Re-Review Flow Yet | **CONFIRMED ISSUE** (Documented Phase B TODO) | **Low** | [`VERIFICATION_POLICY.md:76`](../VERIFICATION_POLICY.md#L76), [`appeal.service.js:365-440`](../../backend/src/services/appeal.service.js#L365-L440) |
| 5c | `force-release` Lacks Reason Validation & Claim-Holder Notification | **CONFIRMED ISSUE** | **Low** | [`admin.routes.js:161`](../../backend/src/routes/admin.routes.js#L161), [`admin.controller.js:491-501`](../../backend/src/controllers/admin.controller.js#L491-L501) |
| 5d | Raw Wall-Clock `oldestWaitingHours` in Admin Summary | **CONFIRMED ISSUE** | **Low** | [`verification.service.js:1915-1926`](../../backend/src/services/verification.service.js#L1915-L1926) |
| 5e | Rejected Conflicts (`409`) & COI Blocks (`403`) Not Written to `AuditLog` | **CONFIRMED ISSUE** | **Low** | [`verification.service.js:210-212,375-377`](../../backend/src/services/verification.service.js#L210-L212) |

---

## Detailed Audit Findings

### 1. Queue Sorting, Pagination & Indexes (`NOT AN ISSUE`)

- **How It Works (`verification.service.js:1100-1460`, `verification.validator.js:50-80`, `verification.controller.js:15-35`):**
  - `queueQuerySchema` validates `tab`, `priority`, `risk`, `sla`, boolean `overdue` / `due_soon`, `search`, `sort` (`oldest`, `newest`, `risk_first`, `expiry_soonest`, `sla_first`), `page`, and `limit` (`max 50`).
  - `getVerificationQueue()` executes a single `Donation.aggregate()` pipeline: initial `$match` on `baseQuery` -> `$lookup` matching `Medicine` items -> `$addFields` computing `earliestExpiryDate`, `effectivePriority` (exact IST calendar-day cutoffs via `nowIST(now).startOf('day')`), `riskScore`, and `effectiveSlaState` -> `$match` for `priority` and `effectiveSla` -> `$facet` applying `$sort`, `$skip`, and `$limit`.

```js
// backend/src/services/verification.service.js:1239-1248, 1387-1393
let sortCriteria = { sortSubmittedAt: 1, _id: 1 };
if (sort === 'newest') sortCriteria = { sortSubmittedAt: -1, _id: -1 };
else if (sort === 'risk_first') sortCriteria = { riskScore: -1, sortSubmittedAt: 1, _id: 1 };
else if (sort === 'expiry_soonest') sortCriteria = { earliestExpiryDate: 1, sortSubmittedAt: 1, _id: 1 };
else if (sort === 'sla_first') sortCriteria = { slaSortRank: 1, computedSlaDeadline: 1, sortSubmittedAt: 1, _id: 1 };
...
pipeline.push({
  $facet: {
    metadata: [{ $count: 'total' }],
    data: [{ $sort: sortCriteria }, { $skip: skip }, { $limit: limitNum }, ...]
  }
});
```

- **Indexes & Query Plan (`Donation.js:218-224`, `Medicine.js:388-390`):**
  - `Donation` indexes: `status_1`, `status_1_submittedAt_1`, `status_1_review.claimedBy_1_review.claimExpiresAt_1_submittedAt_1`, `status_1_slaDeadline_1`, `riskAssessment.level_1_submittedAt_-1`, `donorId_1_status_1_submittedAt_-1`.
  - `Medicine` index used during `$lookup`: `donationId_1_status_1_expiryDate_1`.
  - Live `Donation.collection.aggregate([{ $match: { status: 'under_verification' } }]).explain('executionStats')` winning plan:
    - `stage: "FETCH"` over `inputStage: { stage: "IXSCAN", indexName: "status_1", keyPattern: { status: 1 }, indexBounds: { status: ["[\"under_verification\", \"under_verification\"]"] } }`.
- **Live Reproduction (`medibridge_audit_repro_test`, 25 donations where `DON-AUD-25` is last by `submittedAt` with soonest expiry `112d` & highest risk `95`, `limit=10`, `page=1`):**

| Sort | Total | Page 1 Size | First Code | Last Code (Page 1) | `DON-AUD-25` on Page 1? |
| :--- | :---: | :---: | :--- | :--- | :---: |
| `expiry_soonest` | 25 | 10 | `DON-AUD-25` | `DON-AUD-16` | **Yes (`true`)** |
| `risk_first` | 25 | 10 | `DON-AUD-25` | `DON-AUD-16` | **Yes (`true`)** |
| `oldest` | 25 | 10 | `DON-AUD-01` | `DON-AUD-10` | No (`false`, expected) |
| `newest` | 25 | 10 | `DON-AUD-25` | `DON-AUD-16` | **Yes (`true`)** |

---

### 2. Append-Only Verification Records (`PARTIAL` — Medium Standalone Nuance)

- **Full Decision Flow Trace (`backend/src/services/verification.service.js:356-750`):**
  1. **Conflict of Interest (`line 375`):** Rejects `donation.donorId.equals(pharmacistId)` with `403`.
  2. **Active Claim Check (`lines 380-394`):** Requires `review.claimedBy.equals(pharmacistId)` and `claimExpiresAt > now`, else `409`.
  3. **Status & Checklist Validation (`lines 396-410`):** Requires `medicine.status === 'pending'`; validates 6 checklist booleans (on `approved`), `reasonCode` + 10–500 char note (`rejected`), or `<= 3` rounds + types + question (`more_info_requested`).
  4. **Expiry & Auto-Screening Re-Check (`lines 412-429`):** Runs `assertNotExpired(medicine, now)` and `screenMedicine(medicine, { now, minShelfLifeDays: 90 })`, returning `409` on screening failures when attempting approval.
  5. **Atomic Transactional Write (`lines 528-706`):** When `mongoose.connection` topology supports transactions (`ReplicaSetWithPrimary` / `ReplicaSetNoPrimary` / `Sharded`), `session.withTransaction(...)` executes:
     - Conditional `Medicine.findOneAndUpdate({ _id, status: 'pending', version }, medUpdate)` (`409` on mismatch),
     - `Verification.create([verificationPayload], { session })`,
     - `recordEvent(..., { session })` (`CustodyEvent`), and
     - `donDoc.save({ session })` (`Donation` status rollup, SLA update, and claim release).
  6. **Notifications & Email (`lines 708-790`):** Executed post-commit with best-effort `.catch(() => {})` on email failures so email errors never abort or undo committed clinical decisions. `Verification` documents are never deleted or rolled back.

```js
// backend/src/models/Verification.js:109-129
verificationSchema.pre('save', function blockExistingVerificationSave() {
  if (!this.isNew) {
    throw new Error('Verification records are strictly append-only and immutable.');
  }
});
verificationSchema.pre('updateOne', throwVerificationImmutableError);
verificationSchema.pre('updateMany', throwVerificationImmutableError);
verificationSchema.pre('findOneAndUpdate', throwVerificationImmutableError);
verificationSchema.pre('findByIdAndUpdate', throwVerificationImmutableError);
verificationSchema.pre('replaceOne', throwVerificationImmutableError);
verificationSchema.pre('findOneAndReplace', throwVerificationImmutableError);
verificationSchema.pre('deleteOne', throwVerificationImmutableError);
verificationSchema.pre('deleteMany', throwVerificationImmutableError);
verificationSchema.pre('findOneAndDelete', throwVerificationImmutableError);
verificationSchema.pre('findByIdAndDelete', throwVerificationImmutableError);
```

- **Partial-Failure Behavior & Standalone Gap:**
  - Under replica sets/sharded MongoDB (`supportsTxn === true`), if `Verification.create`, `recordEvent`, or `donDoc.save` throws inside `withTransaction`, the entire transaction aborts cleanly (`Medicine` stays `pending`, `0` `Verification` rows written).
  - Under standalone MongoDB (`supportsTxn === false`), `executeLockAndRecord(null)` runs step-by-step without transaction rollback. If `Verification.create` fails after `Medicine.findOneAndUpdate`, `Medicine` is orphaned without a `Verification` doc (caught offline/scheduled by `ORPHAN_VERIFIED_MEDICINE` in `consistencyCheck.js:349-364`). Similarly, `respondToMoreInfo` (`lines 845-875`) saves `Medicine` and `Donation` outside a transaction.
- **Live Reproduction (`medibridge_audit_repro_test`):**
  - Parallel `verifyMedicine` conflict on `DON-AUD-25`: `fulfilledCount: 1`, `rejectedStatus: 409`, `rejectedMessage: "Conflict: This medicine item was already verified or modified by a concurrent request."`, `verificationCountForMedicine: 1`.
  - Schema immutability hooks: `saveExisting`, `updateOne`, `findOneAndUpdate`, `findByIdAndUpdate`, `replaceOne`, `deleteOne`, `findByIdAndDelete` all rejected with `"BLOCKED: Verification records are strictly append-only and immutable."`.

---

### 3. SLA / Deadline / Overdue & Expiry Interplay (`PARTIAL` — Low Nuances)

- **Claim TTL vs Review SLA:**
  - `VERIFICATION_CLAIM_TTL_MINUTES` (`60`) is the **single-reviewer lock timeout** on `Donation.review`.
  - `VERIFICATION_SLA_HOURS` (`24`, demo config) and `VERIFICATION_DUE_SOON_HOURS` (`4`) define the **end-to-end active waiting target** via pure `getVerificationSla()` (`verificationSla.service.js:150-245`), initialized on submission, paused when a donation enters `more_info_required`, and extended when the donor responds.
  - Escalation sweeps (`verificationSla.job.js`, wired into `hourly.service.js:68-71` and `POST /api/internal/jobs/verification-sla`) use a `JobRun` lock, atomic `slaEscalations` updates, and `Notification.dedupKey` unique partial index to emit one grouped notification per batch/admin and claim-holder reminders without PII or status changes.
- **Metrics (`verification.service.js:886-1090, 1900-2090`):**
  - `decidedToday` and `decisionsToday` use `startOfDayIST(now)` (`dates.js`).
  - `avgReviewHoursLast30Days` computes pause-excluded `activeHours` via `isWithinSla(v.donationId, v.verifiedAt)` (returns `null` when empty, handles missing `submittedAt`). `withinSlaPctLast30Days` / `slaComplianceLast30Days` returns `null` below `5` decided reviews (`approved` / `rejected`).
  - **Nuance 1:** `oldestWaitingHours` in `getAdminVerificationSummary` (`line 1923`) uses raw `(now - submittedAt)` without subtracting `slaPausedMs`.
  - **Nuance 2:** In `verifyMedicine` (`line 614`), `pauseSlaForDonation()` triggers only when `deriveDonationStatus(items)` becomes `more_info_required` (zero `pending` items left). In a multi-item donation with both `pending` and `more_info_required` items, the item's `sla.state` is `paused` (`line 1666`), while the donation-level clock keeps running for the remaining `pending` items.
- **Real Timeline Until Expiry (`expiry.service.js:254-465`, `verification.service.js:416-429`):**
  - `TRACKED_STATUSES` includes `pending`, `approved`, `reserved`, and `more_info_required`.
  - **Example:** Suppose a sealed medicine has `95` calendar days until expiry (`endOfMonthIST`) at submission:
    - **Day 0:** Passes automated screening (`95 >= 90`) and enters `under_verification` (`slaDeadline = T0 + 24h`).
    - **Day 1 (`24h` elapsed without decision):** Donation becomes `overdue` in the queue (`escalation` notification + AuditLog `VERIFICATION_SLA_OVERDUE` only; status remains `under_verification`).
    - **Day 5 (`90` days remaining):** Daily expiry cron (`runExpiryCheck`, `10 0 * * * Asia/Kolkata`) updates `priority` and stamps `expiryAlerts.d90At`, sending a grouped donor alert.
    - **Day 6 (`89` days remaining):** Although `Medicine.status` is still `pending`, attempting `verifyMedicine(..., 'approved')` now throws `409` because `screenMedicine` re-enforces `minShelfLifeDays = 90` (`verification.service.js:416-429`). Thus a donation submitted at `95` days can practically wait at most **5 days** before becoming un-approvable.
    - **Day 65 (`30` days remaining) & Day 88 (`7` days remaining):** Cron updates `priority` (`critical`) and stamps `d30At` / `d7At` alerts.
    - **Day 96 (`daysLeft < 0`):** `runExpiryCheck()` marks `Medicine.status = 'expired'` (`priority = 'critical'`), writes donor expiry notification/email, and if **zero viable items remain**, sets `Donation.status = 'rejected'` with `DONATION_AUTO_CLOSED_EXPIRED`.

---

### 4. Admin Override & Appeal Controls (`PARTIAL` — Phase B Re-Review Pending)

- **Admin Actions (`admin.routes.js:158-171`, `admin.controller.js:491-525`):**
  - Read verification summary & audit logs (`GET /api/admin/verification/summary`, `GET /api/admin/verification/log`).
  - Force-release stuck claims (`POST /api/admin/verification/donations/:id/force-release`).
  - Procedurally inspect donor appeals (`GET /api/admin/verification/appeals`, `PATCH /api/admin/verification/appeals/:appealId/eligibility`), restricted by Zod + service validation to `under_review`, `reapproval_eligible`, or `closed_ineligible` (`never` approving or un-rejecting a medicine).
- **Donor Appeal Route (`donation.routes.js:133-138`):**
  - `POST /api/donations/:id/items/:itemId/appeal` (`appealLimiter`): 1 appeal per item, `pharmacist`-rejected items only, within `14` IST days, `20..500` chars with `assertNoPiiInText` (`422` on phone/email/URL/Aadhaar/profanity), hard exclusions (`<90d`, unsealed, cold-chain, controlled, tampered) blocked (`409`).
- **Rejection Status Exit Inventory:**
  - Verified across `backend/src/`: **zero endpoints or UI controls change `Medicine.status` away from `rejected`.** Appeals marked `reapproval_eligible` remain in `rejected` status until the future Phase B independent second-pharmacist re-review workflow is built ([VERIFICATION_POLICY.md:76](../VERIFICATION_POLICY.md#L76)).

---

### 5. Other Governance Gaps

1. **[MEDIUM] Non-Transactional Standalone Decision Fallback & `respondToMoreInfo`:** When `supportsTxn === false` on standalone MongoDB hosts, `verifyMedicine` (`verification.service.js:534-706`) has no multi-document rollback (mitigated by `ORPHAN_VERIFIED_MEDICINE` consistency check), and `respondToMoreInfo` (`lines 845-875`) persists `Medicine` and `Donation` separately.
2. **[LOW] Phase B Appeal Re-Review Execution Not Yet Implemented:** `reapproval_eligible` appeals cannot yet re-enter an independent pharmacist queue ([VERIFICATION_POLICY.md:76](../VERIFICATION_POLICY.md#L76)).
3. **[LOW] Admin `force-release` Route Lacks Body/Param Validator & Pharmacist Notification:** `POST /api/admin/verification/donations/:id/force-release` (`admin.routes.js:161`) has no Joi/Zod param/reason validator and writes `AuditLog` without notifying the displaced claim holder.
4. **[LOW] Raw Wall-Clock `oldestWaitingHours` Metric:** `getAdminVerificationSummary` (`verification.service.js:1923`) ignores `slaPausedMs` when computing `oldestWaitingHours`.
5. **[LOW] Missing `AuditLog` on Denied Claim / Decision Races (`403` COI / `409` Conflict):** Security/governance monitoring would benefit from auditing COI (`403`) or concurrent decision collisions (`409`) without failing the HTTP response.

---

### 6. What Already Exists (Verification Gate Infrastructure Inventory)

| Feature | Status | Reference |
| :--- | :--- | :--- |
| 6-Point Clinical Checklist (`CHECKLIST_KEYS`) & Server Validation | Implemented | [`constants.js`](../../backend/src/config/constants.js), [`verification.service.js:140-175`](../../backend/src/services/verification.service.js#L140-L175) |
| Structured Rejection Reason Codes (`REJECTION_REASON_CODES`) | Implemented | [`constants.js`](../../backend/src/config/constants.js) |
| 60-Minute Exclusive Claim Lock & Takeover + Conflict-of-Interest Guard | Implemented | [`verification.service.js:205-355`](../../backend/src/services/verification.service.js#L205-L355) |
| Admin Block/Suspend Auto-Release of `'review.claimedBy'` | Implemented | [`admin.controller.js:1089-1115`](../../backend/src/controllers/admin.controller.js#L1089-L1115) |
| 90-Day Minimum Shelf Life + Re-Screening Before Approval | Implemented | [`verification.service.js:412-429`](../../backend/src/services/verification.service.js#L412-L429) |
| Strict PII Stripping on Pharmacist & Appeal Payloads | Implemented | [`verification.service.js:1380-1750`](../../backend/src/services/verification.service.js#L1380-L1750), [`piiFilter.js`](../../backend/src/utils/piiFilter.js) |
| Global Aggregation Queue Sorting (`expiry_soonest`, `risk_first`, `sla_first`, `oldest`, `newest`) | Implemented | [`verification.service.js:1100-1460`](../../backend/src/services/verification.service.js#L1100-L1460) |
| Transactional Lock + Append-Only `Verification` Schema Hooks + `ORPHAN_VERIFIED_MEDICINE` | Implemented | [`Verification.js:109-129`](../../backend/src/models/Verification.js#L109-L129), [`consistencyCheck.js:349-364`](../../backend/scripts/consistencyCheck.js#L349-L364) |
| End-to-End SLA Calculator, Pause/Resume Log, IST Daily Metrics & Compliance (`>= 5` gate) | Implemented | [`verificationSla.service.js`](../../backend/src/services/verificationSla.service.js), [`Donation.js:176-204`](../../backend/src/models/Donation.js#L176-L204) |
| Idempotent SLA Escalation Job (`JobRun` Lock + `Notification.dedupKey` + Admin Reassign UI) | Implemented | [`verificationSla.job.js`](../../backend/src/jobs/verificationSla.job.js), [`Notification.js`](../../backend/src/models/Notification.js), [`AdminVerification.jsx`](../../frontend/src/pages/admin/AdminVerification.jsx) |
| Eligibility-Only Donor Verification Appeals (`VerificationAppeal`) | Implemented | [`appeal.service.js`](../../backend/src/services/appeal.service.js), [`VerificationAppeal.js`](../../backend/src/models/VerificationAppeal.js) |

---

### Existing Verification Test Run Output

Executed `npm --prefix backend test -- tests/verification.test.js tests/verificationRules.test.js tests/verificationSla.unit.test.js tests/verification-queue-sort.int.test.js tests/verification-append-only.int.test.js tests/verification-sla.int.test.js tests/verification-sla-job.int.test.js tests/verification-appeals.int.test.js tests/integration/donations-verification-expiry.int.test.js`:
- **Result:** **`9` passed, `9` total suites** (`59` passed, `59` total tests, `0` failed, `83.124s`).

---

### Recommended Fix List (Ordered by Priority)

| Priority | Recommendation | Estimate |
| :---: | :--- | :--- |
| **1 (Medium)** | Document/enforce replica-set requirement in production (already true on MongoDB Atlas) and wrap `respondToMoreInfo` `Medicine` + `Donation` saves in a conditional session transaction like `verifyMedicine`. | **Small** (1–2h) |
| **2 (Low)** | Add `validate(objectIdParam + optionalReasonSchema)` on `POST /api/admin/verification/donations/:id/force-release` and notify the released pharmacist via `Notification.create`. | **Small** (< 1h) |
| **3 (Low)** | Adjust `oldestWaitingHours` in `getAdminVerificationSummary` (`verification.service.js:1923`) using `isWithinSla()` / `slaPausedMs` so paused clarification windows do not inflate oldest wait metrics. | **Small** (< 1h) |
| **4 (Low)** | Implement Phase B second-pharmacist re-review workflow (excluding the original `pharmacistId`) for `reapproval_eligible` appeals, preserving the immutable first `Verification` row. | **Large** (1–2 days) |
| **5 (Low)** | Log `AuditLog` entries on COI (`403`) or optimistic conflict (`409`) rejections in `claimDonation` / `verifyMedicine` for security monitoring. | **Small** (< 1h) |
