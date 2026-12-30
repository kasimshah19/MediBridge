# MediBridge Multi-Document Write Integrity Audit (Phase C Step 1)

**Scope:** Read-only code audit of all multi-document / multi-collection write paths, transaction capability detection, counter behavior, and post-commit side-effect durability in `backend/src/`.  
**Audit Date:** 2026-12-28  

---

## 1. Summary Findings Table (Pre-Fix State)

| ID | Flow / Component | File & Lines | Verdict | Severity | Summary of Finding |
|---|---|---|---|---|---|
| `INT-01` | Startup Transaction Probe & `withTransaction` Helper | [`db.js:18-65`](../../backend/src/config/db.js#L18-L65), [`withTransaction.js:9-60`](../../backend/src/utils/withTransaction.js#L9-L60) | **RISK** | Medium | `supportsTransactions()` inspects topology description passively, but `db.js` performs no startup `hello`/replica-set probe or one-time capability log (ACID vs compensation mode). `withTransaction` lacks configurable `{ retries }`, explicit `TransientTransactionError` / `UnknownTransactionCommitResult` retry options, `writeConcern: { w: 'majority' }`, and `maxTimeMS`. |
| `INT-02` | Duplicate Inline Transaction Logic | [`verification.service.js:709-737`](../../backend/src/services/verification.service.js#L709-L737), [`940-960`](../../backend/src/services/verification.service.js#L940-L960) | **RISK** | Low | `submitDecision` and `respondToMoreInfo` re-implement inline `mongoose.startSession()` + `supportsTxn` instead of calling shared `withTransaction()`. |
| `INT-03` | Post-Commit Side-Effect Durability (Outbox) | Across controllers/services (`notify`, email, push) | **RISK** | Medium | Critical post-commit notifications (`MATCH_ACCEPTED`, `HANDOVER_RECEIVED`, `ORG_VERIFIED`, `USER_SUSPENDED`, SLA escalations) execute directly post-commit with best-effort calls; a crash right after DB commit loses delivery permanently because no transactional Outbox collection exists. |
| `INT-04` | Organization Review (`reviewOrganization`) | [`admin.controller.js:152-245`](../../backend/src/controllers/admin.controller.js#L152-L245) | **BROKEN** | High | Writes `organization.save()` then `owner.save()` sequentially with **no transaction**. Crash or validation error on `owner.save()` leaves `Organization` verified/rejected while `User.approvalStatus` stays `pending`. |
| `INT-05` | Admin User Suspend/Block (`updateUserStatus`) | [`admin.controller.js:1054-1145`](../../backend/src/controllers/admin.controller.js#L1054-L1145) | **BROKEN** | High | Executes `Donation.updateMany(...)` (releasing pharmacist claims) **before** `targetUser.save()` with **no transaction**. Crash before `targetUser.save()` strips pharmacist review claims while keeping user `active` and `tokenVersion` unchanged. |
| `INT-06` | Create Draft Donation (Parent then Children) | [`donation.controller.js:168-235`](../../backend/src/controllers/donation.controller.js#L168-L235) | **RISK** | Medium | Creates `Medicine` documents in a loop (`Medicine.create(...)`), then calls `donation.save()`, then `AuditLog.create(...)` with **no transaction**. Crash mid-loop leaves orphan `Medicine` rows with no parent `Donation`. |
| `INT-07` | Rating Create & Hide/Moderate (`ratingSummary`) | [`rating.service.js:220-275`](../../backend/src/services/rating.service.js#L220-L275), [`643-688`](../../backend/src/services/rating.service.js#L643-L688) | **RISK** | Medium | Writes `Rating` then runs `recomputeOrganizationRatingSummary()` (`Organization.findByIdAndUpdate`) outside any transaction. Crash between the two leaves `Organization.ratingSummary` out of sync with `Rating` documents. |
| `INT-08` | Expiry Job Stale Transfer Auto-Cancel | [`expiry.service.js:751-810`](../../backend/src/services/expiry.service.js#L751-L810) | **RISK** | Medium | Iterates stale `Transfer` records and updates `CustodyEvent`, `Transfer.save()`, `cancelPickupForTransfer()`, `Claim.save()`, and `Medicine.updateMany()` sequentially with **no per-transfer transaction**. Mid-iteration crash produces partial cancellation (`Transfer`/`Pickup` cancelled while `Claim` remains `accepted` and `Medicine` stays `reserved`). |
| `INT-09` | Handover Scan Release (`releaseHandoverScan`) | [`transfer.service.js:789-830`](../../backend/src/services/transfer.service.js#L789-L830) | **RISK** | Low | Atomically updates `Transfer.handoverToken.state` via `findOneAndUpdate`, then appends `CustodyEvent` in a loop outside a transaction; crash mid-loop creates partial `HANDOVER_QR_RELEASED` custody entries. |
| `INT-10` | Counters (`generateSequentialId`) | [`generateId.js:12-30`](../../backend/src/utils/generateId.js#L12-L30) | **RISK** | Low | Uses atomic `$inc` + `upsert: true`, supports optional `session`, but writes on hot `Counter` keys inside transactions can raise `WriteConflict` (`TransientTransactionError`), requiring clean retry support in `withTransaction`. Uses deprecated Mongoose `{ new: true }`. |
| `INT-11` | `submitDonation` / `cancelDonation` | [`donation.controller.js:1115-1245`](../../backend/src/controllers/donation.controller.js), [`1335-1395`](../../backend/src/controllers/donation.controller.js) | **SAFE** | Info | Core `Medicine`, `Donation`, `Verification`, and `CustodyEvent` updates run inside `withTransaction`. |
| `INT-12` | Pharmacist Decision & More-Info Response | [`verification.service.js:600-740`](../../backend/src/services/verification.service.js#L600-L740), [`940-1015`](../../backend/src/services/verification.service.js#L940-L1015) | **SAFE** | Info | Core `Verification`, `Medicine`, `Donation`, and `CustodyEvent` writes run atomically inside a session transaction (refactor to `withTransaction()` in `INT-02`). |
| `INT-13` | `acceptClaim` & `cancelClaim` | [`claim.service.js:340-640`](../../backend/src/services/claim.service.js), [`764-910`](../../backend/src/services/claim.service.js) | **SAFE** | Info | `Claim`, conflicting `Claim`s, `Medicine`, `Request`, `Donation`, `Transfer`, `Pickup`, and `CustodyEvent` all execute inside `withTransaction`. |
| `INT-14` | `declineClaim`, `withdrawClaim`, `createClaim` | [`claim.service.js:250-335`](../../backend/src/services/claim.service.js#L250-L335), [`653-763`](../../backend/src/services/claim.service.js#L653-L763) | **SAFE** | Info | Single-entity core writes (`Claim`); counter gap on failed `createClaim` is harmless; notifications benefit from Outbox (`INT-03`). |
| `INT-15` | `receiveTransferItems` | [`transfer.service.js:853-1320`](../../backend/src/services/transfer.service.js) | **SAFE** | Info | Ephemeral token lock consumption, `Medicine`, `CustodyEvent`, `InventoryLot`, `InventoryMovement`, `Claim`, `Pickup`, and `Donation` updates execute inside `withTransaction`. |
| `INT-16` | Inventory (`dispenseFromLot`, `writeOffLot`, `reverseInventoryMovement`) | [`inventory.service.js`](../../backend/src/services/inventory.service.js) | **SAFE** | Info | `InventoryLot`, `InventoryMovement`, `DisposalRecord`, and `CustodyEvent` updates execute inside `withTransaction`. |
| `INT-17` | Disposal (`createDonorDisposalRecord`, `createOrgWriteOffDisposalRecord`) | [`disposal.service.js`](../../backend/src/services/disposal.service.js) | **SAFE** | Info | `DisposalRecord`, `Medicine`, and `CustodyEvent` updates execute inside `withTransaction`. |
| `INT-18` | Pickup (`confirmPickupSlot`, `proposePickupSlots`, `declinePickupProposals`, `reschedulePickup`, `reportPickupNoShow`) | [`pickup.service.js:429-890`](../../backend/src/services/pickup.service.js#L429-L890) | **SAFE** | Info | Uses conditional atomic `Pickup.findOneAndUpdate` guards + idempotent `cancelPickupForTransfer(transferId, { session })` propagation. |

---

## 2. Transaction Capability Detection Audit

- **Startup Connection ([`backend/src/config/db.js`](../../backend/src/config/db.js#L18-L65)):** Connects via `mongoose.connect(env.MONGODB_URI, ...)` and logs host & DB name, but never inspects topology `hello` / `isMaster` / `replicaSet` status or performs a safe startup probe. When running against a standalone local `mongod` without replica set, there is no single startup warning indicating compensation mode is active.
- **Shared Transaction Wrapper ([`backend/src/utils/withTransaction.js`](../../backend/src/utils/withTransaction.js#L9-L60)):**
  - `supportsTransactions()` checks `mongoose.connection?.client?.topology?.description?.type` (`ReplicaSetWithPrimary`, `ReplicaSetNoPrimary`, `Sharded`).
  - `withTransaction(fn, { session, conflictMessage })` delegates to `session.withTransaction(...)` with driver defaults: it does **not** expose explicit configurable `{ retries }` handling for `TransientTransactionError` and `UnknownTransactionCommitResult`, nor explicit `{ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxTimeMS }` options, nor a log-once compensation warning when falling back to standalone execution.

---

## 3. Flow-by-Flow Write Order & Crash Analysis

### A. Donations & Verification
1. **`createDraftDonation` ([`donation.controller.js:168-235`](../../backend/src/controllers/donation.controller.js#L168-L235)) — `RISK`**
   - Write order: `new Donation(...)` (in-memory) -> loop `Medicine.create(...)` (`1..N`) -> `donation.save()` -> `AuditLog.create(...)`.
   - Atomicity today: None across items & parent `Donation`.
   - Crash mid-loop / before `donation.save()`: `1..k` orphan `Medicine` documents exist referencing a non-persisted `donationId`.
2. **`submitDonation` (`donation.controller.js:1115-1245`) — `SAFE` (`RISK` on side effects)**
   - Write order: Inside `withTransaction`: `generateDonationCode(session)` -> loop `generateMedicineId(session)` + `med.save({ session })` + `recordEvent(..., { session })` (`SUBMITTED` + `AUTO_SCREENED`) + `Verification.create` (if auto-rejected) -> `txDonation.save({ session })`. Post-commit: `AuditLog`, `assessAndSaveDonationRisk`, `initSlaForDonation`, `notify`.
   - Crash behavior: Core DB state rolls back atomically; post-commit notifications can be lost without an Outbox.
3. **`cancelDonation` (`donation.controller.js:1335-1395`) — `SAFE`**
   - Write order: Inside `withTransaction`: loop `med.save({ session })` + `recordEvent(DONOR_CANCELLED)` -> `txDonation.save({ session })`. Post-commit: `AuditLog`.
4. **`submitDecision` ([`verification.service.js:600-740`](../../backend/src/services/verification.service.js#L600-L740)) & `respondToMoreInfo` (`940-1015`) — `SAFE` (`PARTIAL` helper)**
   - Write order: Inline `session.withTransaction`: conditional lock `Medicine.findOneAndUpdate(..., { session })` -> append-only `Verification.create([payload], { session })` -> `recordEvent(..., { session })` -> recompute & conditional `Donation.findOneAndUpdate(..., { session })`. Post-commit: `recordAuditLog`, `notify`, email.
   - Finding: Uses inline `supportsTxn` / `session.withTransaction` instead of shared `withTransaction()`.

### B. Matching, Claims, Transfers, Handover & Pickups
5. **`createClaim` ([`claim.service.js:256-335`](../../backend/src/services/claim.service.js#L256-L335)) — `SAFE` (`LOW RISK` side effect)**
   - Write order: `generateClaimCode()` -> `Claim.create(...)` -> `notify()` -> `recordAuditLog()`.
6. **`acceptClaim` (`claim.service.js:440-620`) & `cancelClaim` (`764-910`) — `SAFE`**
   - Inside `withTransaction`: conditional `Medicine.updateMany` -> `Claim.updateMany` (superseding conflicts on accept) -> `Request.updateOne` (`fulfilledQuantity`) -> `Donation.updateOne` -> `CustodyEvent` (`MATCH_ACCEPTED` / `MATCH_CANCELLED`) -> `createTransferForClaim` / `cancelTransferForClaim` -> `ensurePickupForTransfer` / `cancelPickupForTransfer`. Post-commit: notifications & audit.
7. **`declineClaim` (`653-715`) & `withdrawClaim` (`721-760`) — `SAFE`**
   - Single `Claim.save()` + post-commit `notify`/`recordAuditLog`.
8. **`receiveTransferItems` (`transfer.service.js:950-1240`) — `SAFE`**
   - Inside `withTransaction`: atomic `Transfer.findOneAndUpdate` consuming `handoverToken` -> per-item `Medicine` update + `CustodyEvent` + `InventoryLot` + `InventoryMovement` -> `Claim` + `Pickup` + `Donation` derived status. Post-commit: `requestHandoverRatings`, notifications, audit.
9. **`generateTransferHandoverToken` ([`229-310`](../../backend/src/services/transfer.service.js#L229-L310)), `lookupHandoverTransfer` (`420-715`), `releaseHandoverScan` ([`737-830`](../../backend/src/services/transfer.service.js#L737-L830)) — `RISK` (release)**
   - Issue & lookup use single-document `Transfer.save()` / `findOneAndUpdate`.
   - `releaseHandoverScan` updates `Transfer.findOneAndUpdate` (`SCANNED -> CANCELLED`), then loops `recordEvent(HANDOVER_QR_RELEASED)` per pending item outside a transaction — partial failure leaves some items with release custody events while `Transfer` stays `CANCELLED`.
10. **`confirmPickupSlot` ([`pickup.service.js:429-535`](../../backend/src/services/pickup.service.js#L429-L535)) — `SAFE`**
    - Atomic conditional `Pickup.findOneAndUpdate` + post-commit `notify` + `recordAuditLog`.

### C. Inventory, Disposal, Ratings, Admin & Background Jobs
11. **Inventory (`dispenseFromLot`, `writeOffLot`, `reverseInventoryMovement`) — `SAFE`**
    - All wrapped in `withTransaction` (`InventoryLot`, `InventoryMovement`, `CustodyEvent`, `DisposalRecord`).
12. **Disposal (`createDonorDisposalRecord`, `createOrgWriteOffDisposalRecord`) — `SAFE`**
    - All wrapped in `withTransaction` (`DisposalRecord`, `Medicine`, `CustodyEvent`).
13. **Ratings (`createRating` [`220-275`](../../backend/src/services/rating.service.js#L220-L275), `updateRating`, `moderateRatingVisibility` [`643-688`](../../backend/src/services/rating.service.js#L643-L688)) — `RISK` (Medium)**
    - Writes `Rating`, then separately aggregates and updates `Organization.ratingSummary` without a transaction. Crash in between causes persistent `Organization.ratingSummary` drift.
14. **Admin Organization Review (`reviewOrganization`, [`admin.controller.js:152-245`](../../backend/src/controllers/admin.controller.js#L152-L245)) — `BROKEN` (High)**
    - Saves `organization.save()`, then `owner.save()`, then `notify()`, `sendOrgVerifiedEmail()`, `recordAuditLog()` with **no transaction**. Partial failure creates inconsistent org/owner approval state.
15. **Admin User Suspend / Block / Reactivate (`updateUserStatus`, [`admin.controller.js:1054-1145`](../../backend/src/controllers/admin.controller.js#L1054-L1145)) — `BROKEN` (High)**
    - Runs `Donation.updateMany` releasing active pharmacist review claims **before** `targetUser.save()` (`accountStatus`, `tokenVersion += 1`) outside any transaction. Failure on `targetUser.save()` drops pharmacist claims while leaving the user active.
16. **Expiry & Hourly Maintenance Jobs ([`expiry.service.js:250-815`](../../backend/src/services/expiry.service.js#L250-L815), [`hourly.service.js`](../../backend/src/services/hourly.service.js#L1-L100)) — `RISK` (Medium)**
    - Protected against concurrent execution via atomic `JobRun` lock; `Medicine` updates use `bulkWrite(..., { ordered: false })` with idempotent status filter.
    - **Bug/Gap:** Auto-cancelling stale 14-day `Transfer`s (`expiry.service.js:751-810`) mutates `CustodyEvent`, `Transfer`, `Pickup`, `Claim`, and `Medicine` sequentially without per-transfer `withTransaction`.
    - Hourly job (`hourly.service.js`) does not yet flush a transactional `OutboxEvent` queue.
17. **Counters (`generateSequentialId`, [`generateId.js:12-30`](../../backend/src/utils/generateId.js#L12-L30)) — `RISK` (Low)**
    - Supports `session` parameter via `Counter.findOneAndUpdate(..., { $inc: { seq: 1 } }, options)`. Used with `session` in `submitDonation`, `acceptClaim`, and `receiveTransferItems`. Needs `returnDocument: 'after'` instead of deprecated `new: true`, and benefits from transaction retry on `WriteConflict`.

---

## 4. Side-Effect Classification Policy

| Category | Examples in MediBridge | Required Execution Boundary |
|---|---|---|
| **Domain State & Hash-Chained Ledger** | `Donation`, `Medicine`, `Verification`, `Claim`, `Request`, `Transfer`, `Pickup`, `InventoryLot`, `InventoryMovement`, `DisposalRecord`, `CustodyEvent`, `Organization` + `User` (`approvalStatus` / `accountStatus` / `tokenVersion`), `Counter` (when paired inside TX) | **MUST execute INSIDE `withTransaction(fn)`** |
| **Security & Integrity Proof Audits** | Critical action proofs tied tightly to state transitions (`ORG_VERIFIED`, `USER_SUSPENDED`/`USER_BLOCKED`, `RATING_HIDDEN`) | **Inside transaction (preferred where cheap) or paired atomically; non-blocking auxiliary audits post-commit** |
| **Durable External / Cross-Boundary Side Effects (Outbox Pattern)** | Critical in-app notifications (`notify`), email dispatches (`sendOrgVerifiedEmail`, `sendAccountStatusChangedEmail`), Web Push triggers that must not silently disappear on crash | **Enqueue `OutboxEvent` INSIDE the transaction -> attempt immediate best-effort flush AFTER commit -> retry pending items in `runHourlyMaintenanceJob` with TTL cleanup** |
| **Ephemeral / Cache / Advisory** | `assessAndSaveDonationRisk`, analytics cache invalidation, `orgStats` refresh | **Post-commit best-effort** |

---

## 5. Step 2 Post-Fix Guarantees (`633def4`)

- **Monotonic Sequential Counters ([`generateId.js`](../../backend/src/utils/generateId.js)):** `generateSequentialId()` increments `Counter` atomically via `$inc` + `upsert: true` outside roll-backable multi-document transaction sessions. Aborted transactions therefore leave benign numbering gaps rather than rolling back and risking code reuse or cross-transaction `Counter` lock contention.
- **Verification Append-Only Safety ([`verification.service.js`](../../backend/src/services/verification.service.js), [`consistencyCheck.js`](../../backend/scripts/consistencyCheck.js)):** Inside ACID transactions, `Medicine`, `Verification`, `CustodyEvent`, and `Donation` commit/roll back atomically; in standalone compensation mode, conditional `Medicine` lock runs first, `Donation` status updates next, and append-only `Verification` is written last (never deleted), backed by idempotent `qa:consistency` (`--repair`).
- **Outbox Delivery & Cleanup ([`OutboxEvent.js`](../../backend/src/models/OutboxEvent.js), [`hourly.service.js`](../../backend/src/services/hourly.service.js)):** `outbox` stores `{ type, template, payload (zero PII), dedupKey (unique), status: pending|processing|done|failed, attempts, nextAttemptAt, completedAt }` with a partial 14-day TTL index after completion, retried idempotently by `runHourlyMaintenanceJob`.

---

## 6. Final Step 7 Verification & Closure Status

Every `BROKEN` and `RISK` item identified in Section 1 (`INT-01` through `INT-10`, plus post-commit outbox durability) is now **CLOSED**:

| Audit ID | Resolution Implemented | Verification Proof | Final Status |
|---|---|---|---|
| `INT-01` | Added startup topology/replica-set probe in `db.js`, `{ retries }` + `TransientTransactionError` / `UnknownTransactionCommitResult` retries + `w: 'majority'` + log-once compensation fallback in `withTransaction.js`. | `phaseC-audit-hardening.int.test.js`, `phaseC-transactions-chaos.int.test.js` | **CLOSED** |
| `INT-02` | Refactored `submitDecision` and `respondToMoreInfo` in `verification.service.js` to shared `withTransaction()`. | `verification-append-only.int.test.js`, failure-injection rollback tests | **CLOSED** |
| `INT-03` | Added transactional `OutboxEvent` (`outbox`) enqueueing inside `withTransaction()`, post-commit best-effort flush, hourly `JobRun`-locked retries, and 14-day partial TTL on `done`. | `phaseC-audit-hardening.int.test.js`, `qa:consistency` (`ORPHAN_OUTBOX_EVENT`) | **CLOSED** |
| `INT-04` | Wrapped `reviewOrganization` (`Organization` + `User`) and outbox enqueue inside `withTransaction()`. | `phaseC-failure-injection-and-races.int.test.js`, `auth-org-users.int.test.js` | **CLOSED** |
| `INT-05` | Wrapped `updateUserStatus` (`User` + `Donation` claim release + outbox enqueue) inside `withTransaction()`. | `phaseC-failure-injection-and-races.int.test.js` | **CLOSED** |
| `INT-06` | Wrapped `createDraftDonation` (`Donation` + child `Medicine` rows) inside `withTransaction()`. | `phaseC-transactions-chaos.int.test.js` | **CLOSED** |
| `INT-07` | Wrapped `Rating` create/update/hide + `Organization.ratingSummary` recompute inside `withTransaction()`. | `phaseC-failure-injection-and-races.int.test.js` | **CLOSED** |
| `INT-08` | Wrapped per-transfer stale 14-day cancellation (`Transfer` + `Pickup` + `Claim` + `Medicine` + `CustodyEvent` + `OutboxEvent`) inside per-transfer `withTransaction()`. | `phaseC-audit-hardening.int.test.js`, `donations-verification-expiry.int.test.js` | **CLOSED** |
| `INT-09` | Wrapped `releaseHandoverScan` (`Transfer` update + `CustodyEvent` entries + `OutboxEvent`) inside `withTransaction()`. | `handover-realtime-states.int.test.js` | **CLOSED** |
| `INT-10` | Kept `generateSequentialId()` atomic via `$inc` + `upsert` with `returnDocument: 'after'` outside rollbackable sessions (benign gap on abort; zero code reuse). | `phaseC-transactions-chaos.int.test.js` | **CLOSED** |

- **Extended `qa:consistency` Invariants (`backend/scripts/consistencyCheck.js`):** Explicitly verifies `RESERVED_WITHOUT_ACTIVE_CLAIM_OR_TRANSFER`, `ACCEPTED_CLAIM_WITHOUT_TRANSFER`, `RECEIVED_TRANSFER_LINE_WITHOUT_INVENTORY_LOT`, `VERIFICATION_WITHOUT_MEDICINE` / `VERIFICATION_DECISION_MISMATCH` / `ORPHAN_VERIFIED_MEDICINE`, `DONATION_STATUS_MISMATCH`, `ORPHAN_OUTBOX_EVENT` (> 24h), `STUCK_IDEMPOTENCY_KEY` (`in_progress` > 10m), `BROKEN_CUSTODY_CHAIN`, and `ORPHAN_STORAGE_FILE` — confirmed clean (`ok: true`, `0` anomalies) immediately following failure-injection and 20×20 race suites.
