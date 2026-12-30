# MediBridge Data Retention & Atlas M0 Storage Policy

MediBridge is designed to stay comfortably within the **MongoDB Atlas M0 free tier (512 MB)** while strictly preserving regulatory traceability, append-only verification/custody integrity, and user privacy.

---

## 1. Non-Expiring Regulatory & Audit Collections (Zero TTL)

The following append-only collections enforce schema-level immutability guards and **NEVER have TTL indexes** or automatic deletion:

| Collection | Model | Reason Retained Permanently |
|---|---|---|
| `custodyevents` | `CustodyEvent` | Cryptographic SHA-256 chain of custody (`seq`, `prevHash`, `hash`). Deleting any row breaks hash-chain verification. |
| `verifications` | `Verification` | Append-only licensed pharmacist screening decisions and item snapshots at verification time. |

Business/operational ledgers (`donations`, `medicines`, `claims`, `transfers`, `pickups`, `inventorylots`, `inventorymovements`, `disposalrecords`, `ratings`, `abusereports`, `verificationappeals`, `users`, `organizations`) also have **no automatic TTL deletion** so historical public impact, safety investigations, and receipts remain intact.

---

## 2. Complete Collection Catalog, Growth Profile & Retention

| Collection | Growth Profile | TTL Index Name & Field | Default Retention | Env Variable |
|---|---|---|---|---|
| `notifications` | Linear with user actions | `notifications_read_ttl` on `updatedAt` (**partial: `isRead: true`**) | 90 days (read only; unread kept) | `NOTIFICATION_RETENTION_DAYS` |
| `deliveries` | Linear with Web Push / email sends | TTL on `createdAt` | 14 days | Built-in (`14d`) |
| `outbox` | Linear with post-commit side effects | Partial TTL on `completedAt` (`status: 'done'`) | 14 days (failed rows kept for triage) | Built-in (`14d`) |
| `idempotencykeys` | Linear with mutation API calls | TTL `0s` on `expiresAt` | 24 hours | Built-in (`24h`) |
| `revokedtokens` | Linear with logouts / password resets | TTL `0s` on `expireAt` | Until original JWT expiry (`24h`–`30d`) | JWT lifetime |
| `dailyemailquotas` | 1 doc / IST day | TTL on `createdAt` | 14 days | Built-in (`14d`) |
| `jobruns` | ~25–30 docs / day (hourly + daily jobs) | `jobruns_ttl` on `createdAt` | 90 days | `JOBRUN_RETENTION_DAYS` |
| `auditlogs` | Linear with logins & admin/job actions | `auditlogs_ttl` on `createdAt` | 365 days | `AUDIT_LOG_RETENTION_DAYS` |
| `anomalyalerts` | Bounded by anomaly triggers | Resolved alerts TTL on `resolvedAt` | 180 days | `RESOLVED_TTL_SECONDS` (`180 * 86400`) |
| `storagesnapshots` | 1 doc / IST day | `storagesnapshots_ttl_400d` on `createdAt` | 400 days | Built-in (`400d`) |
| `helpstats` | Counts-only per intent × role × day | `helpstats_ttl` on `createdAt` | 400 days | `HELPSTAT_RETENTION_DAYS` |
| `orgstats` | Bounded by O(verified NGOs) | None | Rolling 180-day stats overwritten | — |
| `counters` | O(entities + IST days) | None | Tiny counters; required for monotonic codes | — |
| `disposalpoints` | Bounded geographic reference catalog | None | Retained | — |
| `namealiases` | Static medicine synonym map | None | Retained | — |
| `pushsubscriptions` | Bounded by active browser devices | Pruned automatically on HTTP 404/410 | Active subscriptions only | — |
| `donations`, `medicines`, `claims`, `transfers`, `pickups`, `inventorylots`, `inventorymovements`, `disposalrecords`, `ratings`, `abusereports`, `verificationappeals`, `users`, `organizations` | Primary domain data | None (permanent / manual governance) | Retained | — |
| `custodyevents`, `verifications` | Append-only compliance ledger | **Forbidden** | **Permanent (zero TTL)** | — |
| `medibridge_files.files` & `.chunks` | Binary media (GridFS) | None (orphans audited by `storage:orphans`) | Tied to referenced docs | — |

---

## 3. Image Compression & Donation Photo Storage Budget

Every uploaded medicine image and organization image passes through `processUploadBuffer()` in `backend/src/services/storage.service.js`:

1. **Auto-orientation + EXIF/GPS Stripping:** `sharp(buffer).rotate()` strips GPS coordinates and camera EXIF headers for privacy and byte savings.
2. **Resolution Cap:** `resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })` prevents 10+ MB smartphone photos from entering GridFS.
3. **JPEG Re-encoding:** `jpeg({ quality: 80, progressive: true })` converts uploads to progressive JPEG. Measured on a synthetic `2400×1800` EXIF-tagged PNG (`61,291 B`): `processUploadBuffer()` produced a `1600×1200` JPEG of `11,760 B` with `exif` stripped (`hasExif: false`), while typical real smartphone photos (~3–6 MB raw) compress to **80–180 KB**.
4. **Upload Guardrails (`env.js` & `donation.controller.js`):**
   - `MAX_ITEMS_PER_DONATION=10`
   - `MAX_PHOTOS_PER_MEDICINE=4`
   - Enforced server-side cap of `MAX_ITEMS_PER_DONATION × MAX_PHOTOS_PER_MEDICINE` (`40`) total photos per donation.
   - Typical real-world donation (1–3 items, 2 photos/item) uses roughly **0.25–0.8 MB** in GridFS + ~3–5 KB in structured JSON documents.
   - At ~500 KB per donation, a **512 MB** Atlas M0 cluster (~450 MB usable after operational indexes & metadata) accommodates roughly **800–1,000+ photo-backed donations**.

The live estimate returned by `GET /api/admin/system/storage` (`photos.estimatedMoreDonations`) uses actual measured photo + document sizes from the live database, and returns `null` (`"Not enough data yet"`) until at least **10 donations** exist so estimates are never fabricated.

---

## 4. Storage Thresholds, Snapshots & Operational Scripts

- **Quota Configuration:** `STORAGE_PLAN_LIMIT_MB=512`, `STORAGE_WARN_PERCENT=70`, `STORAGE_CRITICAL_PERCENT=85`.
- **Daily Snapshot Job:** Runs alongside daily expiry maintenance (`JobRun` name `storage_snapshot`), stores 1 daily summary in `storagesnapshots`, and sends **at most one grouped notification per threshold tier per IST week per admin** (`storage_warn:<YYYY-Www>` or `storage_critical:<YYYY-Www>`).
- **Days-Until-Full Estimate:** `estimatedDaysUntilFull` strictly returns `null` until at least **7 daily snapshots** exist.
- **Nothing is auto-deleted** outside the explicit TTL indexes listed in Section 2. When storage reaches `critical` (>= 85%), the Admin Dashboard surfaces non-destructive cleanup recommendations:
  1. Purge older read notifications (`NOTIFICATION_RETENTION_DAYS`)
  2. Review expired/old notification deliveries (`deliveries`)
  3. Audit photo compression & unreferenced uploads (`npm run storage:orphans`)
  4. Review / archive older `auditlogs` (`AUDIT_LOG_RETENTION_DAYS`, using `.github/workflows/backup-encrypted.yml` before tightening retention)

### CLI Utilities

```bash
# Read-only Atlas M0 utilization, TTL inventory, photo budget & dry-run orphan scan
npm run storage:report

# Read-only orphan scan (only deletes when --delete is explicitly passed)
npm run storage:orphans
```
