import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Donation;
let Medicine;
let Notification;
let Delivery;
let OutboxEvent;
let IdempotencyRecord;
let JobRun;
let AnomalyAlert;
let StorageSnapshot;
let AuditLog;
let HelpStat;
let CustodyEvent;
let Verification;
let storageService;
let systemStorageService;
let scanOrphanFiles;
let generateStorageReport;

async function makeUser(role) {
  const user = await User.create({
    name: `Storage ${role}`,
    email: `storage.${role}.${Math.random().toString(36).slice(2, 7)}@example.com`,
    phone: `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123!', 10),
    role,
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
}

beforeAll(async () => {
  await startTestDb();
  app = (await import('../../src/app.js')).default;
  env = (await import('../../src/config/env.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  Delivery = (await import('../../src/models/Delivery.js')).default;
  OutboxEvent = (await import('../../src/models/OutboxEvent.js')).default;
  IdempotencyRecord = (await import('../../src/models/IdempotencyRecord.js')).default;
  JobRun = (await import('../../src/models/JobRun.js')).default;
  AnomalyAlert = (await import('../../src/models/AnomalyAlert.js')).default;
  StorageSnapshot = (await import('../../src/models/StorageSnapshot.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  HelpStat = (await import('../../src/models/HelpStat.js')).default;
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  storageService = await import('../../src/services/storage.service.js');
  systemStorageService = await import('../../src/services/systemStorage.service.js');
  ({ scanOrphanFiles } = await import('../../src/scripts/cleanupOrphanFiles.js'));
  ({ generateStorageReport } = await import('../../src/scripts/storageReport.mjs'));

  await Promise.all([
    Notification.syncIndexes(),
    Delivery.syncIndexes(),
    OutboxEvent.syncIndexes(),
    IdempotencyRecord.syncIndexes(),
    JobRun.syncIndexes(),
    AnomalyAlert.syncIndexes(),
    StorageSnapshot.syncIndexes(),
    AuditLog.syncIndexes(),
    HelpStat.syncIndexes(),
    CustodyEvent.syncIndexes(),
    Verification.syncIndexes(),
  ]);
});

afterEach(async () => {
  systemStorageService.clearStorageCacheForTest();
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Phase C Step 6: Atlas M0 (512 MB) Storage Awareness & Retention', () => {
  it('blocks unauthenticated (401) and non-admin callers (403)', async () => {
    const unauth = await request(app).get('/api/admin/system/storage');
    expect(unauth.status).toBe(401);

    const { token: donorToken } = await makeUser('donor');
    const donorRes = await request(app)
      .get('/api/admin/system/storage')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(donorRes.status).toBe(403);

    const { token: ngoToken } = await makeUser('ngo');
    const ngoRes = await request(app)
      .get('/api/admin/system/storage')
      .set('Authorization', `Bearer ${ngoToken}`);
    expect(ngoRes.status).toBe(403);
  });

  it('returns 512 MB quota breakdown, GridFS stats, top collections, all required TTL indexes, and ZERO TTL on custody/verifications', async () => {
    const { token: adminToken } = await makeUser('admin');

    const sampleBytes = Buffer.alloc(4096, 0x42);
    const bucket = storageService.getGridFSBucket();
    await new Promise((resolve, reject) => {
      const ws = bucket.openUploadStream('medicines/storage-check.bin', {
        contentType: 'application/octet-stream',
      });
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.end(sampleBytes);
    });

    const res = await request(app)
      .get('/api/admin/system/storage')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const d = res.body.data;

    expect(d.quotaBytes).toBe(512 * 1024 * 1024);
    expect(d.quotaMb).toBe(512);
    expect(d.thresholds).toEqual({ warnPercent: 70, criticalPercent: 85 });
    expect(d.usedBytes).toBeGreaterThan(0);
    expect(d.usagePercent).toBeGreaterThanOrEqual(0);
    expect(d.usagePercent).toBeLessThanOrEqual(100);
    expect(['ok', 'warning', 'critical']).toContain(d.tier);
    expect(d.remainingBytes).toBe(Math.max(0, d.quotaBytes - d.usedBytes));

    expect(d.gridfs.filesCount).toBeGreaterThanOrEqual(1);
    expect(d.gridfs.chunksCount).toBeGreaterThanOrEqual(1);
    expect(d.gridfs.dataBytes).toBeGreaterThanOrEqual(4096);

    expect(Array.isArray(d.topCollections)).toBe(true);
    expect(d.topCollections.length).toBeGreaterThan(0);
    expect(d.topCollections.length).toBeLessThanOrEqual(10);
    expect(typeof d.topCollections[0].avgObjSize).toBe('number');

    const ttlMap = new Map(
      d.ttlIndexes.map((idx) => [`${idx.collection}:${idx.field}`, idx.expireAfterSeconds])
    );
    expect(ttlMap.get('notifications:updatedAt')).toBe(90 * 86400);
    expect(ttlMap.get('deliveries:createdAt')).toBe(14 * 86400);
    expect(ttlMap.get('outbox:completedAt')).toBe(14 * 86400);
    expect(ttlMap.get('idempotencykeys:expiresAt')).toBe(0);
    expect(ttlMap.get('jobruns:createdAt')).toBe(90 * 86400);
    expect(ttlMap.get('anomalyalerts:resolvedAt')).toBe(180 * 86400);
    expect(ttlMap.get('storagesnapshots:createdAt')).toBe(400 * 86400);
    expect(ttlMap.get('auditlogs:createdAt')).toBe(365 * 86400);
    expect(ttlMap.get('helpstats:createdAt')).toBe(400 * 86400);

    // Strictly append-only collections MUST NEVER have TTL indexes
    const ttlCollections = new Set(d.ttlIndexes.map((idx) => idx.collection));
    expect(ttlCollections.has('custodyevents')).toBe(false);
    expect(ttlCollections.has('verifications')).toBe(false);

    // Must never leak MongoDB URIs or secrets
    const serialized = JSON.stringify(d);
    expect(serialized).not.toContain('mongodb://');
    expect(serialized).not.toContain('mongodb+srv://');
  });

  it('caches live storage report for 5 minutes unless bypassCache is set', async () => {
    const first = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db);
    const second = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db);
    expect(second.measuredAt).toBe(first.measuredAt);

    await new Promise((r) => setTimeout(r, 15));
    const bypassed = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db, {
      bypassCache: true,
    });
    expect(bypassed.measuredAt).not.toBe(first.measuredAt);
  });

  it('returns null estimatedDaysUntilFull until >= 7 snapshots exist, then estimates growth accurately', async () => {
    const baseDate = DateTime.now().setZone('Asia/Kolkata').minus({ days: 10 });

    // Seed 3 snapshots (< 7) -> must stay null
    for (let i = 0; i < 3; i += 1) {
      await StorageSnapshot.create({
        date: baseDate.plus({ days: i }).toFormat('yyyy-MM-dd'),
        totalBytes: (10 + i * 2) * 1024 * 1024,
        createdAt: new Date(),
      });
    }
    const underThreshold = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db, {
      bypassCache: true,
    });
    expect(underThreshold.snapshotCount).toBe(3);
    expect(underThreshold.estimatedDaysUntilFull).toBeNull();
    expect(underThreshold.growthStatus).toBe('insufficient_data');

    // Add 4 more daily snapshots (total 7 snapshots, +2 MB/day) -> computes non-null days left
    for (let i = 3; i < 7; i += 1) {
      await StorageSnapshot.create({
        date: baseDate.plus({ days: i }).toFormat('yyyy-MM-dd'),
        totalBytes: (10 + i * 2) * 1024 * 1024,
        createdAt: new Date(),
      });
    }
    const ready = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db, {
      bypassCache: true,
    });
    expect(ready.snapshotCount).toBe(7);
    expect(ready.growthBytesPerDay).toBe(2 * 1024 * 1024);
    expect(ready.estimatedDaysUntilFull).toBeGreaterThan(0);
    expect(ready.growthStatus).toBe('growing');
  });

  it('returns null estimatedMoreDonations until >= 10 donations exist, then estimates remaining capacity from real photo sizes', async () => {
    const { user: donor } = await makeUser('donor');

    const createDonationWithPhoto = async (index, photoSize) => {
      const donation = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-STG-${String(index).padStart(3, '0')}`,
        pickupLocation: { type: 'Point', coordinates: [72.8777, 19.076] },
        pickupAddress: 'Mumbai, Maharashtra',
        city: 'Mumbai',
        status: 'submitted',
      });
      await Medicine.create({
        donationId: donation._id,
        donorId: donor._id,
        medicineCode: `MED-STG-${String(index).padStart(3, '0')}`,
        name: `Paracetamol ${index}`,
        batchNumber: `B-${index}`,
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 20,
        qtyRemaining: 20,
        form: 'tablet',
        packagingCondition: 'sealed',
        status: 'pending',
        photos: [
          {
            originalName: `p-${index}.jpg`,
            storedName: `p-${index}.jpg`,
            mimeType: 'image/jpeg',
            size: photoSize,
          },
        ],
      });
    };

    for (let i = 0; i < 4; i += 1) {
      await createDonationWithPhoto(i, 120 * 1024);
    }

    const fewRes = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db, {
      bypassCache: true,
    });
    expect(fewRes.photos.donationsCount).toBe(4);
    expect(fewRes.photos.avgPhotoBytes).toBe(120 * 1024);
    expect(fewRes.photos.estimatedMoreDonations).toBeNull();

    for (let i = 4; i < 10; i += 1) {
      await createDonationWithPhoto(i, 120 * 1024);
    }

    const readyRes = await systemStorageService.getAtlasStorageUsage(mongoose.connection.db, {
      bypassCache: true,
    });
    expect(readyRes.photos.donationsCount).toBe(10);
    expect(readyRes.photos.estimatedMoreDonations).toBeGreaterThan(100);
  });

  it('resolves 70%/85% thresholds, sends deduplicated weekly admin notifications, and records idempotent daily snapshots', async () => {
    expect(systemStorageService.resolveStorageTier(69.9)).toBe('ok');
    expect(systemStorageService.resolveStorageTier(70)).toBe('warning');
    expect(systemStorageService.resolveStorageTier(84.9)).toBe('warning');
    expect(systemStorageService.resolveStorageTier(85)).toBe('critical');

    await makeUser('admin');
    await makeUser('admin');

    const now = new Date('2026-12-30T10:00:00+05:30');
    const warn1 = await systemStorageService.processStorageThresholdNotifications(
      { tier: 'warning', usagePercent: 74, usedMb: 378.9, quotaMb: 512 },
      { now }
    );
    expect(warn1.notified).toBe(2);

    // Repeating same tier in the same IST week must NOT spam admins
    const warn2 = await systemStorageService.processStorageThresholdNotifications(
      { tier: 'warning', usagePercent: 76, usedMb: 389.1, quotaMb: 512 },
      { now }
    );
    expect(warn2.notified).toBe(0);

    // Crossing critical threshold notifies once per week per admin
    const crit1 = await systemStorageService.processStorageThresholdNotifications(
      { tier: 'critical', usagePercent: 88, usedMb: 450.5, quotaMb: 512 },
      { now }
    );
    expect(crit1.notified).toBe(2);

    const critNotifications = await Notification.find({
      'i18n.key': 'notifications.storageCritical',
    }).lean();
    expect(critNotifications.length).toBe(2);

    // Daily snapshot JobRun is idempotent on repeated calls same day
    const snap1 = await systemStorageService.recordDailyStorageSnapshot({
      now,
      trigger: 'cron',
      dryRun: false,
      db: mongoose.connection.db,
    });
    const snap2 = await systemStorageService.recordDailyStorageSnapshot({
      now,
      trigger: 'cron',
      dryRun: false,
      db: mongoose.connection.db,
    });
    expect(snap1.createdSnapshot).toBe(true);
    expect(snap2.createdSnapshot).toBe(false);
    expect(await StorageSnapshot.countDocuments()).toBe(1);
    expect(await JobRun.countDocuments({ name: 'storage_snapshot', status: 'success' })).toBe(2);
  });

  it('storage:report and storage:orphans dry-run detect orphans without auto-deleting', async () => {
    const bucket = storageService.getGridFSBucket();
    await new Promise((resolve, reject) => {
      const ws = bucket.openUploadStream('medicines/orphan-demo.bin', {
        contentType: 'application/octet-stream',
      });
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.end(Buffer.alloc(2048, 0x33));
    });

    const dryScan = await scanOrphanFiles({ deleteOrphans: false, checkLocal: false });
    expect(dryScan.mode).toBe('dry_run');
    expect(dryScan.orphanCount).toBe(1);
    expect(dryScan.orphanBytes).toBe(2048);
    expect(dryScan.deletedCount).toBe(0);

    // Verify file still exists in GridFS after dry-run
    const filesStillPresent = await bucket.find({ filename: 'medicines/orphan-demo.bin' }).toArray();
    expect(filesStillPresent.length).toBe(1);

    const report = await generateStorageReport();
    expect(report.quotaMb).toBe(512);
    expect(report.orphansSummary.orphanCount).toBeGreaterThanOrEqual(1);
    expect(
      report.orphansSummary.orphans.some((o) => o.key === 'medicines/orphan-demo.bin')
    ).toBe(true);
  });

  it('compresses oversized EXIF-tagged photos to <= 1600px JPEG with EXIF stripped', async () => {
    const sharp = (await import('sharp')).default;
    const raw = await sharp({
      create: {
        width: 2400,
        height: 1800,
        channels: 3,
        background: { r: 40, g: 120, b: 200 },
      },
    })
      .withMetadata({ exif: { IFD0: { Make: 'TestCam', ImageDescription: 'GPS-STRIP-TEST' } } })
      .png()
      .toBuffer();

    const compressed = await storageService.processUploadBuffer(raw, 'image/png');
    const meta = await sharp(compressed.buffer).metadata();
    expect(compressed.mimeType).toBe('image/jpeg');
    expect(compressed.size).toBeLessThan(raw.length);
    expect(meta.width).toBe(1600);
    expect(meta.height).toBe(1200);
    expect(Boolean(meta.exif)).toBe(false);
  });
});
