# MediBridge Verification SLA & Clinical Governance Policy

> **Human-Only Clinical Authority:** Automation, SLA timers, escalation alerts, and administrative appeal eligibility checks are **visibility and workflow governance tools only**. No script, background job, or administrator can auto-approve, auto-reject, or mutate medicine/donation clinical status because of a deadline or an appeal. Every approved medicine passes full human inspection by an approved licensed pharmacist.

---

## 1. Clinical Acceptance Gate (Preserved Core Rules)

1. **Minimum Remaining Shelf Life (`MIN_REMAINING_SHELF_LIFE_DAYS = 90`):** Evaluated in `Asia/Kolkata` (`Asia/Kolkata` end-of-month normalization via `backend/src/utils/dates.js`).
2. **Six-Point Pharmacist Checklist (`CHECKLIST_KEYS`):**
   - `packagingIntact` — Packaging intact and unopened
   - `batchReadable` — Batch number readable and matches photo
   - `expiryValid` — Expiry valid and readable
   - `storageReliable` — Storage history reliable
   - `authenticityEstablished` — Source and authenticity established
   - `policyEligible` — Eligible under donation policy
3. **Exclusive Claim Lock (`VERIFICATION_CLAIM_TTL_MINUTES = 60`):** Only the pharmacist holding an unexpired claim lock may record a verification decision (`409` on concurrent conflicts).
4. **Strict Append-Only Verification Records (`Verification`):**
   - `Medicine.findOneAndUpdate` optimistic lock (`status: 'pending'`, `version`) executes **before** creating a `Verification` record (and inside a MongoDB transaction on replica-set deployments).
   - Mongoose pre-hooks reject `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, `findOneAndDelete`, and `findByIdAndDelete` on `Verification`.
5. **Global Queue Sorting (`Donation.aggregate`):** Filters (`priority`, `sla`) and sorts (`sla_first`, `expiry_soonest`, `oldest`, `newest`, `risk_first`) execute across the full database collection **before** `$skip` / `$limit` pagination.

---

## 2. Verification SLA Clock & Escalation Rules

### Demo Configuration Disclaimer
> `VERIFICATION_SLA_HOURS=24`, `VERIFICATION_DUE_SOON_HOURS=4`, and `APPEAL_WINDOW_DAYS=14` are configurable **demo operational targets**, not clinically or legally mandated timelines. Real clinical acceptance criteria, override policies, and appeal authorities require qualified pharmacy/healthcare experts and applicable regulatory approval before clinical deployment. Operators may tune these operational targets via environment variables.

### SLA State Machine (`backend/src/services/verificationSla.service.js`)
- **Clock Start:** Initialized when a donation enters `under_verification` (`slaDeadline = submittedAt + VERIFICATION_SLA_HOURS`).
- **Pause on Donor Clarification:** When a pharmacist sets an item to `more_info_required` (`status: 'more_info_required'`), an open entry is appended to `Donation.slaPauseLog` and `slaDeadline` clears (`state = 'paused'`). Elapsed donor response waiting time **never** penalizes turnaround or triggers escalation.
- **Resume on Donor Response:** When the donor submits clarification and the donation returns to `under_verification`, the pause interval closes, `slaPausedMs` accumulates total paused duration, and `slaDeadline = submittedAt + VERIFICATION_SLA_HOURS + slaPausedMs`.
- **States (Server Authority Only):**
  - `on_track`: Active, remaining time `> VERIFICATION_DUE_SOON_HOURS`.
  - `due_soon`: Active, remaining time `<= VERIFICATION_DUE_SOON_HOURS` and `> 0`.
  - `overdue`: Active, `now >= slaDeadline`. Raises queue visibility and triggers escalation **only**; never alters donation or medicine status.
  - `paused`: Awaiting donor clarification (`more_info_required`).
  - `resolved`: Terminal/post-verification status (`approved`, `rejected`, `matched`, etc.).

### Escalation Sweep (`backend/src/jobs/verificationSla.job.js`)
- Executes via `hourly.service.js` and `POST /api/internal/jobs/verification-sla` (`x-cron-secret`) protected by an atomic `JobRun` lock (`verification_sla_escalation`).
- Uses atomic `findOneAndUpdate` stamps (`slaEscalations.dueSoonNotifiedAt`, `slaEscalations.overdueNotifiedAt`) so repeated runs are strictly idempotent.
- Emits **one grouped notification** per run to active admins (deduplicated via `Notification.dedupKey`) and one reminder to any active claim holder — with **zero donor PII** (no email, phone, street address, or coordinates) and **zero status changes**.

### Claim Lock (`review.claimExpiresAt`) vs. SLA Clock (`slaDeadline`)
- **Claim Lock (60 min TTL):** Exclusive short-term mutex preventing two pharmacists from reviewing the same donation concurrently. Auto-expires for takeover or can be force-released by an admin (`Reassign`) without touching donation/medicine statuses.
- **Verification SLA (`VERIFICATION_SLA_HOURS=24`):** End-to-end active queue waiting timer from submission to final decision, pausing automatically during `more_info_requested` donor clarification windows. Reaching `overdue` never clears a valid claim automatically and never changes any clinical status.

---

## 3. Roles, Permissions & Admin Boundaries

| Actor | Can Claim / Review Items | Can Approve / Reject / Request Info | Can Force-Release Claim Lock | Can Inspect Appeals | Can Approve Appeal Directly |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Licensed Pharmacist** (Approved) | Yes (except own donations — `403` COI) | Yes (`6`-point gate + immutable `Verification`) | Releases own lock only | No | No |
| **Admin** | No (`403`) | **Never** (`403` — cannot approve, reject, or override) | Yes (audited `VERIFICATION_ADMIN_FORCE_RELEASE`) | Yes (`under_review`, `reapproval_eligible`, `closed_ineligible`) | **Never** (`400` validation block) |
| **Donor** (Owner) | No (`403`) | Responds to `more_info_required` | No (`403`) | Submits 1 appeal per eligible rejected item (`<= 500` chars, no PII) | No |

- On `/admin/verification`, admins see the **Overdue and Due-Soon Reviews** table highlighting expiring items (`<= ROUTING_URGENT_DAYS`, default `45` days) and active claim holders (first name + minutes remaining).
- Clicking **Reassign** invokes existing `POST /api/admin/verification/donations/:id/force-release`, clearing only the exclusive review lock (`review.claimedBy = null`, audited as `VERIFICATION_ADMIN_FORCE_RELEASE`) so another licensed pharmacist can inspect the donation.
- Admins **cannot** approve or reject medicines on behalf of pharmacists, and all `Verification` records remain strictly append-only (`pre('save')` on existing docs, `update*`, `replace*`, and `delete*` hooks blocked at schema level).

---

## 4. Rejection Appeals (Eligibility Review Only)

- **Donor Entry (`POST /api/donations/:id/items/:itemId/appeal`):** Allowed once per item (`VerificationAppeal.itemId` unique index) by the owning donor for `pharmacist`-rejected items within `APPEAL_WINDOW_DAYS=14` IST calendar days, with a 20–500 character reason (`assertNoPiiInText` rejects emails, phone numbers, URLs, Aadhaar-like digits, and profanity with `422`).
- **Hard Non-Appealable Exclusions:**
  - Items rejected by automated safety screening (`rejectionSource = 'auto_screening'`)
  - Expired items or items below `MIN_REMAINING_SHELF_LIFE_DAYS` (`90` days)
  - Unsealed or damaged packaging (`packagingCondition !== 'sealed'` or `PACKAGING_COMPROMISED`)
  - Controlled / Schedule H or X items
  - Suspected counterfeit or tampered medicines (`SUSPECTED_COUNTERFEIT_OR_TAMPERED`)
- **Admin Eligibility Action (`PATCH /api/admin/verification/appeals/:appealId/eligibility`):** Admins may transition open appeals through `under_review` and strictly resolve as `reapproval_eligible` or `closed_ineligible` with a required audit note (`history[]` append-only log, delete-protected). Neither action approves the medicine or bypasses pharmacist verification.
- **Future Governance TODO (Phase B):** Dedicated independent second-pharmacist re-review workflow (excluding the original deciding `pharmacistId`) for items marked `reapproval_eligible` without reopening directly by admin.
