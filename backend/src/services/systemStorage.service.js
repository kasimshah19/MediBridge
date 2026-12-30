import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import env from '../config/env.js';
import {
  ROLES,
  ACCOUNT_STATUS,
  NOTIFICATION_TYPES,
} from '../config/constants.js';
import StorageSnapshot from '../models/StorageSnapshot.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import JobRun from '../models/JobRun.js';
import OutboxEvent from '../models/OutboxEvent.js';
import User from '../models/User.js';
import { notify } from './notification.service.js';
import { scanOrphanFiles } from '../scripts/cleanupOrphanFiles.js';

export const ATLAS_M0_LIMIT_BYTES = 512 * 1024 * 1024;
const STORAGE_CACHE_TTL_MS = 5 * 60 * 1000;
const MIN_SNAPSHOTS_FOR_DAYS_ESTIMATE = 7;
const MIN_DONATIONS_FOR_PHOTO_BUDGET = 10;

const storageCache = new Map();

export function getStoragePlanLimitMb() {
  return Number(env.STORAGE_PLAN_LIMIT_MB) > 0 ? Number(env.STORAGE_PLAN_LIMIT_MB) : 512;
}

export function getStoragePlanLimitBytes() {
  return Math.round(getStoragePlanLimitMb() * 1024 * 1024);
}

export function resolveStorageTier(
  usagePercent,
  warnPercent = env.STORAGE_WARN_PERCENT ?? 70,
  criticalPercent = env.STORAGE_CRITICAL_PERCENT ?? 85
) {
  if (usagePercent >= criticalPercent) return 'critical';
  if (usagePercent >= warnPercent) return 'warning';
  return 'ok';
}

export function clearStorageCacheForTest() {
  storageCache.clear();
}

function roundTo2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function getIstDateKey(now = new Date()) {
  const dt = DateTime.fromJSDate(now instanceof Date ? now : new Date(now)).setZone('Asia/Kolkata');
  return dt.toFormat('yyyy-MM-dd');
}

function getIstWeekKey(now = new Date()) {
  const dt = DateTime.fromJSDate(now instanceof Date ? now : new Date(now)).setZone('Asia/Kolkata');
  return `${dt.weekYear}-W${String(dt.weekNumber).padStart(2, '0')}`;
}

function computeGrowthEstimate(snapshotsDesc, remainingBytes) {
  const ordered = [...(snapshotsDesc || [])].reverse();
  const snapshotCount = ordered.length;

  if (snapshotCount < 2) {
    return {
      snapshotCount,
      growthBytesPerDay: null,
      estimatedDaysUntilFull: null,
      growthStatus: 'insufficient_data',
    };
  }

  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const firstMs = DateTime.fromISO(first.date, { zone: 'Asia/Kolkata' }).toMillis();
  const lastMs = DateTime.fromISO(last.date, { zone: 'Asia/Kolkata' }).toMillis();
  const spanDays = Number.isFinite(firstMs) && Number.isFinite(lastMs)
    ? Math.max(1, Math.round((lastMs - firstMs) / (24 * 60 * 60 * 1000)))
    : Math.max(1, snapshotCount - 1);

  const deltaBytes = (Number(last.totalBytes) || 0) - (Number(first.totalBytes) || 0);
  const growthBytesPerDay = Math.max(0, Math.round(deltaBytes / spanDays));

  if (snapshotCount < MIN_SNAPSHOTS_FOR_DAYS_ESTIMATE) {
    return {
      snapshotCount,
      growthBytesPerDay,
      estimatedDaysUntilFull: null,
      growthStatus: 'insufficient_data',
    };
  }

  if (growthBytesPerDay <= 0) {
    return {
      snapshotCount,
      growthBytesPerDay: 0,
      estimatedDaysUntilFull: null,
      growthStatus: 'flat',
    };
  }

  return {
    snapshotCount,
    growthBytesPerDay,
    estimatedDaysUntilFull: Math.max(0, Math.round(remainingBytes / growthBytesPerDay)),
    growthStatus: 'growing',
  };
}

async function computePhotoDonationBudget(collections, gridfsDataBytes, gridfsFilesCount, remainingBytes) {
  const [donationsCount, medicinePhotoAgg] = await Promise.all([
    Donation.countDocuments().catch(() => 0),
    Medicine.aggregate([
      { $unwind: '$photos' },
      {
        $group: {
          _id: null,
          photosCount: { $sum: 1 },
          totalPhotoBytes: { $sum: { $ifNull: ['$photos.size', 0] } },
        },
      },
    ]).catch(() => []),
  ]);

  const aggRow = medicinePhotoAgg[0] || { photosCount: 0, totalPhotoBytes: 0 };
  let photosCount = Number(aggRow.photosCount) || 0;
  let totalPhotoBytes = Number(aggRow.totalPhotoBytes) || 0;

  if (totalPhotoBytes === 0 && gridfsDataBytes > 0) {
    totalPhotoBytes = gridfsDataBytes;
    photosCount = Math.max(photosCount, gridfsFilesCount);
  }

  const donationCol = collections.find((c) => c.name === 'donations');
  const medicineCol = collections.find((c) => c.name === 'medicines');
  const custodyCol = collections.find((c) => c.name === 'custodyevents');
  const coreRecordBytes =
    (Number(donationCol?.dataBytes) || 0) +
    (Number(medicineCol?.dataBytes) || 0) +
    (Number(custodyCol?.dataBytes) || 0);

  const avgPhotoBytes = photosCount > 0 ? Math.round(totalPhotoBytes / photosCount) : null;
  const avgPhotosPerDonation =
    donationsCount > 0 ? roundTo2(photosCount / donationsCount) : null;
  const avgDonationBytes =
    donationsCount > 0
      ? Math.round((totalPhotoBytes + coreRecordBytes) / donationsCount)
      : null;

  const hasEnoughDonations = donationsCount >= MIN_DONATIONS_FOR_PHOTO_BUDGET;
  const estimatedMoreDonations =
    hasEnoughDonations && avgDonationBytes && avgDonationBytes > 0
      ? Math.max(0, Math.floor(remainingBytes / avgDonationBytes))
      : null;

  return {
    donationsCount,
    photosCount,
    totalPhotoBytes,
    avgPhotoBytes,
    avgPhotosPerDonation,
    avgDonationBytes,
    minDonationsRequired: MIN_DONATIONS_FOR_PHOTO_BUDGET,
    estimatedMoreDonations,
  };
}

/**
 * Queries live database stats, per-collection collStats, GridFS sizes, TTL index inventory,
 * historical storage snapshots, growth estimates, and photo donation capacity.
 * Cached for 5 minutes unless `bypassCache: true`.
 * Never exposes connection strings, credentials, or PII.
 */
export async function getAtlasStorageUsage(dbArg = null, options = {}) {
  const { bypassCache = false, includeOrphans = false } = options || {};
  const db = dbArg || mongoose.connection?.db;
  if (!db) {
    throw new Error('Database connection is not ready');
  }

  const cacheKey = `${db.databaseName || 'default'}:${includeOrphans ? 'withOrphans' : 'base'}`;
  const cached = storageCache.get(cacheKey);
  if (!bypassCache && cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const dbStats = await db.stats();
  const collectionInfos = await db.listCollections().toArray();

  const collections = [];
  const ttlIndexes = [];

  for (const info of collectionInfos) {
    const name = info?.name;
    if (!name || name.startsWith('system.')) continue;

    let count = 0;
    let dataBytes = 0;
    let storageBytes = 0;
    let indexBytes = 0;
    let avgObjSize = 0;

    try {
      const stats = await db.command({ collStats: name });
      count = Number(stats.count) || 0;
      dataBytes = Number(stats.size) || 0;
      storageBytes = Number(stats.storageSize) || 0;
      indexBytes = Number(stats.totalIndexSize) || 0;
      avgObjSize = Number(stats.avgObjSize) || (count > 0 ? Math.round(dataBytes / count) : 0);
    } catch {
      // View or restricted collection
    }

    collections.push({
      name,
      count,
      dataBytes,
      storageBytes,
      indexBytes,
      totalBytes: storageBytes + indexBytes,
      avgObjSize,
    });

    try {
      const indexes = await db.collection(name).listIndexes().toArray();
      for (const idx of indexes) {
        if (Object.prototype.hasOwnProperty.call(idx, 'expireAfterSeconds')) {
          const keys = Object.keys(idx.key || {});
          ttlIndexes.push({
            collection: name,
            name: idx.name,
            field: keys[0] || 'unknown',
            expireAfterSeconds: idx.expireAfterSeconds,
          });
        }
      }
    } catch {
      // Ignore index read failures on views
    }
  }

  collections.sort((a, b) => b.totalBytes - a.totalBytes);

  // GridFS file & chunk totals (medibridge_files bucket)
  let gridfsFilesCount = 0;
  let gridfsChunksCount = 0;
  let gridfsDataBytes = 0;
  let gridfsStorageBytes = 0;

  try {
    const filesStats = collections.find((c) => c.name === 'medibridge_files.files');
    const chunksStats = collections.find((c) => c.name === 'medibridge_files.chunks');
    gridfsFilesCount = filesStats?.count || 0;
    gridfsChunksCount = chunksStats?.count || 0;
    gridfsStorageBytes = (filesStats?.storageBytes || 0) + (chunksStats?.storageBytes || 0);

    const filesSum = await db
      .collection('medibridge_files.files')
      .aggregate([{ $group: { _id: null, totalLength: { $sum: '$length' } } }])
      .toArray();
    gridfsDataBytes = Number(filesSum[0]?.totalLength) || chunksStats?.dataBytes || 0;
  } catch {
    // GridFS bucket may not exist yet in fresh environments
  }

  const quotaMb = getStoragePlanLimitMb();
  const quotaBytes = getStoragePlanLimitBytes();
  const warnPercent = Number(env.STORAGE_WARN_PERCENT ?? 70);
  const criticalPercent = Number(env.STORAGE_CRITICAL_PERCENT ?? 85);

  const dataSizeBytes = Number(dbStats.dataSize) || 0;
  const storageSizeBytes = Number(dbStats.storageSize) || 0;
  const indexSizeBytes = Number(dbStats.indexSize) || 0;
  // Atlas M0 512 MB limit counts allocated data + index storage; fallback cleanly for mock/in-memory DBs
  const usedBytes = Math.max(dataSizeBytes + indexSizeBytes, storageSizeBytes + indexSizeBytes);
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);
  const usagePercent = roundTo2((usedBytes / quotaBytes) * 100);
  const tier = resolveStorageTier(usagePercent, warnPercent, criticalPercent);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [
    historyDesc,
    lastSnapshotJob,
    failedJobsLast7d,
    latestFailedJob,
    failedOutboxCount,
    latestFailedOutbox,
  ] = await Promise.all([
    StorageSnapshot.find({}).sort({ date: -1 }).limit(30).lean().catch(() => []),
    JobRun.findOne({ name: 'storage_snapshot' })
      .sort({ startedAt: -1 })
      .select('startedAt finishedAt durationMs status trigger error')
      .lean()
      .catch(() => null),
    JobRun.countDocuments({ status: 'failed', startedAt: { $gte: sevenDaysAgo } }).catch(() => 0),
    JobRun.findOne({ status: 'failed' })
      .sort({ startedAt: -1 })
      .select('name startedAt error trigger')
      .lean()
      .catch(() => null),
    OutboxEvent.countDocuments({ status: 'failed' }).catch(() => 0),
    OutboxEvent.findOne({ status: 'failed' })
      .sort({ updatedAt: -1 })
      .select('type attempts lastError updatedAt')
      .lean()
      .catch(() => null),
  ]);

  const growth = computeGrowthEstimate(historyDesc, remainingBytes);
  const photos = await computePhotoDonationBudget(
    collections,
    gridfsDataBytes,
    gridfsFilesCount,
    remainingBytes
  );

  const history = [...historyDesc].reverse().map((snap) => ({
    date: snap.date,
    totalBytes: snap.totalBytes,
    usedMb: roundTo2((Number(snap.totalBytes) || 0) / (1024 * 1024)),
    gridfsBytes: snap.gridfsBytes || 0,
    indexBytes: snap.indexBytes || 0,
  }));

  const remedies =
    tier === 'critical'
      ? [
          'purge_read_notifications',
          'expire_old_deliveries',
          'compress_photos',
          'archive_audit_logs',
        ]
      : [];

  let orphansSummary = null;
  if (includeOrphans) {
    orphansSummary = await scanOrphanFiles({ deleteOrphans: false });
  }

  const result = {
    quotaBytes,
    quotaMb,
    thresholds: {
      warnPercent,
      criticalPercent,
    },
    usedBytes,
    usedMb: roundTo2(usedBytes / (1024 * 1024)),
    remainingBytes,
    usagePercent,
    tier,
    dataBytes: dataSizeBytes,
    storageBytes: storageSizeBytes,
    indexBytes: indexSizeBytes,
    collectionsCount: collections.length,
    gridfs: {
      filesCount: gridfsFilesCount,
      chunksCount: gridfsChunksCount,
      dataBytes: gridfsDataBytes,
      storageBytes: gridfsStorageBytes,
    },
    topCollections: collections.slice(0, 10),
    ttlIndexes: ttlIndexes.sort((a, b) => a.collection.localeCompare(b.collection)),
    history,
    snapshotCount: growth.snapshotCount,
    growthBytesPerDay: growth.growthBytesPerDay,
    estimatedDaysUntilFull: growth.estimatedDaysUntilFull,
    growthStatus: growth.growthStatus,
    minSnapshotsRequired: MIN_SNAPSHOTS_FOR_DAYS_ESTIMATE,
    photos,
    remedies,
    lastSnapshotJob,
    failuresSummary: {
      failedJobsLast7d,
      latestFailedJob,
      failedOutboxCount,
      latestFailedOutbox,
    },
    orphansSummary,
    measuredAt: new Date().toISOString(),
  };

  storageCache.set(cacheKey, {
    expiresAt: Date.now() + STORAGE_CACHE_TTL_MS,
    value: result,
  });

  return result;
}

/**
 * Checks current Atlas M0 usage against warn (70%) and critical (85%) thresholds
 * and creates AT MOST ONE grouped notification per threshold level per week per admin.
 */
export async function processStorageThresholdNotifications(
  storageUsage,
  { now = new Date(), dryRun = false } = {}
) {
  const tier = storageUsage?.tier || 'ok';
  if (tier !== 'warning' && tier !== 'critical') {
    return { notified: 0, tier };
  }

  const weekKey = getIstWeekKey(now);
  const isCritical = tier === 'critical';
  const i18nKey = isCritical
    ? 'notifications.storageCritical'
    : 'notifications.storageWarning';
  const dedupKey = `${isCritical ? 'storage_critical' : 'storage_warn'}:${weekKey}`;

  if (dryRun) {
    return { notified: 0, wouldNotify: true, tier, dedupKey };
  }

  const admins = await User.find({
    role: ROLES.ADMIN,
    accountStatus: ACCOUNT_STATUS.ACTIVE,
  })
    .select('_id')
    .lean();

  let notified = 0;
  for (const admin of admins) {
    const res = await notify(admin._id, {
      type: isCritical ? NOTIFICATION_TYPES.ALERT : NOTIFICATION_TYPES.SYSTEM,
      i18nKey,
      params: {
        percent: storageUsage.usagePercent,
        usedMb: storageUsage.usedMb,
        quotaMb: storageUsage.quotaMb,
      },
      link: '/admin/dashboard',
      dedupKey,
      push: isCritical,
    });
    if (res && !res.skipped) {
      notified += 1;
    }
  }

  return { notified, tier, dedupKey };
}

/**
 * Records a daily Atlas M0 storage snapshot into `storagesnapshots` (400-day TTL)
 * and evaluates weekly threshold notifications under a JobRun record.
 * Idempotent for the current IST calendar day.
 */
export async function recordDailyStorageSnapshot({
  now = new Date(),
  dryRun = false,
  trigger = 'cron',
  triggeredBy = null,
  recordJobRun = true,
  db = null,
} = {}) {
  const targetDb = db || mongoose.connection?.db;
  if (!targetDb) {
    return { skipped: true, reason: 'Database connection is not ready' };
  }

  const dateKey = getIstDateKey(now);
  const startedAt = new Date();
  let jobRun = null;

  if (recordJobRun) {
    try {
      jobRun = await JobRun.create({
        name: 'storage_snapshot',
        trigger,
        triggeredBy,
        dryRun: Boolean(dryRun),
        asOf: now,
        status: 'running',
        startedAt,
      });
    } catch (err) {
      if (err?.code === 11000) {
        return { skipped: true, reason: 'Storage snapshot job is already running.' };
      }
      throw err;
    }
  }

  try {
    clearStorageCacheForTest();
    const usage = await getAtlasStorageUsage(targetDb, { bypassCache: true });

    let createdSnapshot = false;
    if (!dryRun) {
      const existing = await StorageSnapshot.findOne({ date: dateKey }).select('_id').lean();
      if (!existing) {
        await StorageSnapshot.create({
          date: dateKey,
          totalBytes: usage.usedBytes,
          dataBytes: usage.dataBytes,
          storageBytes: usage.storageBytes,
          indexBytes: usage.indexBytes,
          gridfsBytes: usage.gridfs?.dataBytes || 0,
          perCollection: (usage.topCollections || []).slice(0, 15).map((c) => ({
            name: c.name,
            count: c.count,
            dataBytes: c.dataBytes,
            storageBytes: c.storageBytes,
            indexBytes: c.indexBytes,
            totalBytes: c.totalBytes,
            avgObjSize: c.avgObjSize,
          })),
          createdAt: now instanceof Date ? now : new Date(now),
        });
        createdSnapshot = true;
      } else {
        await StorageSnapshot.updateOne(
          { _id: existing._id },
          {
            $set: {
              totalBytes: usage.usedBytes,
              dataBytes: usage.dataBytes,
              storageBytes: usage.storageBytes,
              indexBytes: usage.indexBytes,
              gridfsBytes: usage.gridfs?.dataBytes || 0,
              perCollection: (usage.topCollections || []).slice(0, 15).map((c) => ({
                name: c.name,
                count: c.count,
                dataBytes: c.dataBytes,
                storageBytes: c.storageBytes,
                indexBytes: c.indexBytes,
                totalBytes: c.totalBytes,
                avgObjSize: c.avgObjSize,
              })),
            },
          }
        );
      }
    }

    const alertStats = await processStorageThresholdNotifications(usage, {
      now,
      dryRun: Boolean(dryRun),
    });

    clearStorageCacheForTest();

    if (jobRun) {
      jobRun.status = 'success';
      jobRun.finishedAt = new Date();
      jobRun.durationMs = Date.now() - startedAt.getTime();
      jobRun.stats = {
        scanned: usage.collectionsCount || 0,
        notificationsCreated: alertStats.notified || 0,
      };
      await jobRun.save();
    }

    return {
      success: true,
      dryRun: Boolean(dryRun),
      date: dateKey,
      createdSnapshot,
      usagePercent: usage.usagePercent,
      tier: usage.tier,
      notificationsCreated: alertStats.notified || 0,
      jobRunId: jobRun?._id ? String(jobRun._id) : null,
    };
  } catch (err) {
    if (jobRun) {
      jobRun.status = 'failed';
      jobRun.finishedAt = new Date();
      jobRun.durationMs = Date.now() - startedAt.getTime();
      jobRun.error = err.message || 'Storage snapshot failed';
      await jobRun.save().catch(() => {});
    }
    throw err;
  }
}

export default {
  ATLAS_M0_LIMIT_BYTES,
  getStoragePlanLimitMb,
  getStoragePlanLimitBytes,
  resolveStorageTier,
  clearStorageCacheForTest,
  getAtlasStorageUsage,
  processStorageThresholdNotifications,
  recordDailyStorageSnapshot,
};
