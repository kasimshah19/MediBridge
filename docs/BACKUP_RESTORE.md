# MediBridge Encrypted Scheduled Backups & Disaster Recovery Guide

MongoDB Atlas **M0 (Free Tier)** does not include automated cloud snapshots or point-in-time recovery. MediBridge therefore implements **automated weekly encrypted dumps via GitHub Actions**, **local test-safe backup/restore CLI scripts**, and a **mandatory restore-verification drill** (`custody:verify`, `qa:consistency`, manifest counts, and API boot checks).

---

## 1. Automated Weekly Schedule & Workflow (`.github/workflows/backup.yml`)

| Setting | Value | Notes |
| :--- | :--- | :--- |
| **Workflow** | `.github/workflows/backup.yml` | Runs on `ubuntu-latest` with MongoDB Database Tools (`mongodump` / `mongorestore`) & `gnupg` |
| **Schedule** | `cron: '40 20 * * 0'` | Weekly every **Sunday 20:40 UTC** (**Monday 02:10 IST**) |
| **Manual Trigger** | `workflow_dispatch` | Select `mode`: `full` (default, includes GridFS) or `critical_only` (11 core collections, excludes GridFS), plus `max_size_mb` (default `400`) |
| **Artifact Retention** | `30` days | GitHub Actions artifact expires automatically after 30 days |
| **Size Guard** | Default `400 MB` | Fails loudly with guidance to switch to `--mode=critical_only` or prune media before exceeding runner/artifact limits |
| **Privacy Guard** | Enforced before dump | Checks `github.event.repository.private` AND queries GitHub REST API; **refuses to run if the repository is public** |

### Required GitHub Repository Secrets
- `MONGODB_URI_BACKUP`: Dedicated **read-only** MongoDB Atlas database user (`read` role scoped strictly to the `medibridge` database). Documented in [DEPLOY.md](../DEPLOY.md).
- `BACKUP_PASSPHRASE`: High-entropy passphrase (`>= 24` chars). Stored in your team **password manager** — **never committed to git, `.env` examples, or logs**. Masked with `::add-mask::` in CI logs.

> **Secondary Legacy Drill Workflow:** `.github/workflows/backup-encrypted.yml` also remains available for CI restore-drill verification on ephemeral `mongo:7.0` service containers.

---

## 2. Backup Scope: What Is Covered vs. What Is Not

### Covered
- **`full` mode (default weekly run):**
  - All non-system MongoDB collections (`users`, `organizations`, `donations`, `medicines`, `verifications`, `claims`, `transfers`, `custodyevents`, `inventorylots`, `inventorymovements`, `auditlogs`, `pickups`, `ratings`, `abusereports`, `disposalpoints`, `disposalrecords`, `notifications`, `deliveries`, `outbox`, `idempotencykeys`, `counters`, etc.), indexes, and **GridFS media buckets** (`medibridge_files.files`, `medibridge_files.chunks`).
- **`critical_only` mode (manual / large-media fallback job):**
  - Backs up only the **11 core transactional collections**: `users`, `organizations`, `donations`, `medicines`, `verifications`, `claims`, `transfers`, `custodyevents`, `inventorylots`, `inventorymovements`, `auditlogs` (excludes GridFS binary chunks to stay comfortably inside GitHub runner/artifact limits).
- **Unencrypted PII-Free Manifest (`*.manifest.json`):**
  - Written alongside the encrypted archive and posted to `$GITHUB_STEP_SUMMARY` with timestamp, database name, tool version, cipher, per-collection document counts, archive byte size, encrypted byte size, and SHA-256 of the encrypted artifact. Zero URIs, passphrases, or user PII appear in manifests or logs.

### NOT Covered
- **Up to 7-day RPO (Recovery Point Objective):** Changes made after Sunday 20:40 UTC and before a catastrophic cluster failure can be lost between weekly Atlas M0 backups.
- **Secrets & Environment Config:** `MONGODB_URI`, `JWT_SECRET`, `QR_SIGNING_SECRET`, `CRON_SECRET`, `VAPID_*`, `SMTP_*`, `BACKUP_PASSPHRASE`, and Sentry DSN live in Render/Vercel/GitHub Secrets and password managers — **never inside database dumps**.
- **Uploaded Photos in `critical_only` Mode:** When running `mode=critical_only`, medicine/organization binaries stored in GridFS are omitted; photo references stay intact in collection metadata, while image bytes require the most recent `full` backup.

---

## 3. Privacy, Encryption & Key Management Rules

1. **Client-Side Encryption Before Leaving Runner / Disk:**
   - CI archives are dumped via `mongodump --archive --gzip` and encrypted symmetrically via `gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256` before artifact upload.
   - Local developer Node fallback (`native-aes256gcm`) uses `gzip` + `scrypt` (`N=16384, r=8, p=1`) + `AES-256-GCM` with tamper-evident auth tags and payload SHA-256 verification.
2. **PII Privacy Warning:** Backups contain personal data (donor/pharmacist/NGO names, emails, phone numbers, pickup addresses, coordinates).
   - **Never** run backups on a public repository.
   - **Never** upload decrypted backups to shared cloud drives or chat channels.
   - **Delete** any locally downloaded or decrypted archive immediately after completing a restore or quarterly drill, and confirm expired GitHub artifacts are purged after 30 days.
3. **Who Holds the Passphrase:** Maintain `BACKUP_PASSPHRASE` in at least two authorized administrators' password managers (never in git history or plaintext notes). Rotating `BACKUP_PASSPHRASE` requires updating the GitHub Repository Secret while recording the old passphrase temporarily until older 30-day artifacts age out.

---

## 4. Developer CLI Commands

Run from `backend/` (or via `npm --prefix backend run ...`):

```bash
# 1) Create a local encrypted backup of a TEST database (refuses non-test DBs by default)
BACKUP_PASSPHRASE="<strong-passphrase>" \
  npm --prefix backend run backup:local -- --uri="mongodb://127.0.0.1:27017/medibridge_test" --mode=full

# Override only when intentionally pulling a local emergency production dump (prints loud warning)
BACKUP_PASSPHRASE="<strong-passphrase>" \
  npm --prefix backend run backup:local -- --uri="$PROD_URI" --i-know-this-is-production

# 2) Run a verified restore drill against a dedicated TEST / restore-test database
#    Refuses any DB name not containing "test" or "restore-test", and refuses matching source/production URIs.
BACKUP_PASSPHRASE="<strong-passphrase>" \
  npm --prefix backend run backup:restore-drill -- \
    --in="backups/medibridge-full-....mbkp.enc" \
    --uri="mongodb://127.0.0.1:27017/medibridge_restore-test"
```

---

## 5. Disaster Recovery Procedure (Production Restore Runbook)

Use these exact steps if the production MongoDB Atlas cluster is lost or corrupted:

1. **Provision a New Atlas Cluster:**
   - Create a fresh MongoDB Atlas cluster (e.g., `ap-south-1` Mumbai), configure IP access, and create the application `readWrite` user on `medibridge` (and a separate `read` user for `MONGODB_URI_BACKUP`).
2. **Download & Verify the Latest Encrypted Backup Artifact:**
   - From GitHub Actions -> **MediBridge Encrypted Scheduled Backups**, download the latest clean `medibridge-backup-full-*` artifact onto a trusted, encrypted workstation.
   - Verify integrity before decrypting:
     ```bash
     sha256sum medibridge-full.archive.gz.gpg
     # Compare exact hash against medibridge-full.manifest.json -> "sha256"
     ```
3. **Decrypt & Restore via `mongorestore`:**
   ```bash
   export BACKUP_PASSPHRASE="<passphrase-from-password-manager>"
   printf '%s\n' "$BACKUP_PASSPHRASE" | gpg \
     --batch --yes --pinentry-mode loopback --passphrase-fd 0 \
     --decrypt --output medibridge-full.archive.gz medibridge-full.archive.gz.gpg

   mongorestore \
     --uri="mongodb+srv://<new-admin>:<password>@<new-cluster>.mongodb.net/medibridge" \
     --gzip \
     --archive=medibridge-full.archive.gz \
     --nsFrom="medibridge.*" \
     --nsTo="medibridge.*" \
     --drop
   ```
4. **Cut Over Application Traffic:**
   - Update `MONGODB_URI` (and `MONGODB_URI_BACKUP` if using a new cluster) in **Render -> Environment**.
   - Trigger a restart/redeploy on Render and confirm `GET /api/health/ready` returns `200`.
5. **Run Post-Restore Integrity Audits:**
   ```bash
   MONGODB_URI="<new-prod-uri>" npm --prefix backend run qa:consistency
   MONGODB_URI="<new-prod-uri>" npm --prefix backend run custody:verify
   ```
6. **Clean Up Local Workstation Artifacts:**
   ```bash
   shred -u medibridge-full.archive.gz medibridge-full.archive.gz.gpg 2>/dev/null || rm -f medibridge-full.archive.gz*
   ```

---

## 6. Proven Local Restore Drill Evidence (E2E Seeded Test DB)

Executed locally against an isolated `MongoMemoryReplSet` seeded via `e2e/setup/seedE2E.js` plus a verified donation, medicine item, GridFS file chunk, `Verification` record, and cryptographic `CustodyEvent` hash chain (`medibridge_e2e_test` -> encrypted archive -> fresh `medibridge_restore-test` database):

| Metric | Measured Result |
| :--- | :--- |
| **Source Database** | `medibridge_e2e_test` (`8` collections, `8` documents including GridFS + `verifications` + `custodyevents`) |
| **Target Restore Database** | `medibridge_restore-test` |
| **Archive / Encrypted Size** | `2,875 B` compressed EJSON / `2,927 B` encrypted (`AES-256-GCM`, SHA-256 verified) |
| **Backup Export + Encrypt Duration** | `256 ms` |
| **Decrypt + Restore Duration** | `5,152 ms` (`8/8` documents restored cleanly) |
| **Manifest Count Verification** | `44 ms` (`manifestVerified: true`) |
| **Custody Hash Chain Check (`custody:verify`)** | `20 ms` (`custodyChainsChecked: 1`, `brokenChains: 0`) |
| **Consistency Check (`qa:consistency`)** | `84 ms` (`consistencyOk: true`, `0` anomalies) |
| **Express Boot + Read-Only API Checks** | `2,393 ms` (`/api/health` 200, `/api/health/ready` 200, `/api/public/config` 200, `/api/public/impact` 200, `/api/public/stats` 200, `/api/public/verify/MED-2026-990006` 200) |
| **Total Restore Drill Runtime** | `10,202 ms` |

---

## 7. Quarterly Restore-Drill Calendar Reminder

**Every quarter (Jan 15, Apr 15, Jul 15, Oct 15):**
1. Download the newest `medibridge-backup-full-*` artifact from a private repo run.
2. Run `npm --prefix backend run backup:restore-drill` targeting a throwaway `*_restore-test` cluster/container.
3. Confirm `manifestVerified: true`, `brokenChains: 0`, `consistencyOk: true`, and `200` on all read-only endpoints.
4. Record the date, duration, and operator in your internal maintenance log, and delete the temporary archive afterward.
