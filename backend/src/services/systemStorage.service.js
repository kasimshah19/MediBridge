import mongoose from 'mongoose';

export const ATLAS_M0_LIMIT_BYTES = 512 * 1024 * 1024; // 512 MiB

function safeNum(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : 0;
}

export function resolveStorageTier(usagePercent) {
  if (usagePercent >= 85) return 'critical';
  if (usagePercent >= 65) return 'warning';
  return 'ok';
}

/**
 * Computes MongoDB storage & index breakdown against the Atlas M0 512 MiB quota.
 * Never returns URIs, connection strings, or PII.
 */
export async function getAtlasStorageUsage(db = mongoose.connection?.db) {
  if (!db) {
    throw new Error('Database connection is not ready.');
  }

  const stats = await db.stats(1);
  const dataBytes = safeNum(stats?.dataSize);
  const storageBytes = safeNum(stats?.storageSize);
  const indexBytes = safeNum(stats?.indexSize);
  const totalAllocatedBytes = storageBytes + indexBytes;
  const totalLogicalBytes = dataBytes + indexBytes;
  // Atlas M0 counts storageSize + indexSize toward 512 MB cap; fall back if wiredTiger overhead is tiny in test
  const effectiveUsedBytes = Math.max(totalAllocatedBytes, totalLogicalBytes);
  const rawPct = (effectiveUsedBytes / ATLAS_M0_LIMIT_BYTES) * 100;
  const usagePercent = Math.min(100, Math.max(0, Math.round(rawPct * 100) / 100));
  const remainingBytes = Math.max(0, ATLAS_M0_LIMIT_BYTES - effectiveUsedBytes);

  const colInfos = await db.listCollections({}, { nameOnly: true }).toArray();
  const names = colInfos
    .map((c) => c.name)
    .filter((n) => n && !n.startsWith('system.'));

  const collections = [];
  const ttlIndexes = [];
  let gridfsFilesCount = 0;
  let gridfsChunksCount = 0;
  let gridfsDataBytes = 0;
  let gridfsStorageBytes = 0;

  for (const name of names) {
    let colStats = null;
    try {
      colStats = await db.command({ collStats: name, scale: 1 });
    } catch {
      colStats = null;
    }

    const count = colStats
      ? safeNum(colStats.count)
      : await db.collection(name).countDocuments().catch(() => 0);
    const cData = safeNum(colStats?.size);
    const cStorage = safeNum(colStats?.storageSize);
    const cIndex = safeNum(colStats?.totalIndexSize);
    const cTotal = Math.max(cStorage + cIndex, cData + cIndex);

    if (name === 'medibridge_files.files') {
      gridfsFilesCount = count;
      gridfsDataBytes += cData;
      gridfsStorageBytes += cStorage;
    } else if (name === 'medibridge_files.chunks') {
      gridfsChunksCount = count;
      gridfsDataBytes += cData;
      gridfsStorageBytes += cStorage;
    }

    collections.push({
      name,
      count,
      dataBytes: cData,
      storageBytes: cStorage,
      indexBytes: cIndex,
      totalBytes: cTotal,
    });

    const idxs = await db.collection(name).indexes().catch(() => []);
    for (const idx of idxs) {
      if (typeof idx.expireAfterSeconds === 'number') {
        const keyFields = Object.keys(idx.key || {});
        ttlIndexes.push({
          collection: name,
          indexName: idx.name,
          field: keyFields[0] || '',
          expireAfterSeconds: idx.expireAfterSeconds,
        });
      }
    }
  }

  collections.sort((a, b) => b.totalBytes - a.totalBytes);
  ttlIndexes.sort((a, b) => a.collection.localeCompare(b.collection));

  return {
    quotaBytes: ATLAS_M0_LIMIT_BYTES,
    quotaMb: 512,
    usedBytes: effectiveUsedBytes,
    usedMb: Math.round((effectiveUsedBytes / (1024 * 1024)) * 100) / 100,
    remainingBytes,
    usagePercent,
    tier: resolveStorageTier(usagePercent),
    dataBytes,
    storageBytes,
    indexBytes,
    totalCollections: names.length,
    totalObjects: safeNum(stats?.objects),
    gridfs: {
      bucket: 'medibridge_files',
      filesCount: gridfsFilesCount,
      chunksCount: gridfsChunksCount,
      dataBytes: gridfsDataBytes,
      storageBytes: gridfsStorageBytes,
    },
    topCollections: collections.slice(0, 8),
    ttlIndexes,
    measuredAt: new Date().toISOString(),
  };
}

export default {
  ATLAS_M0_LIMIT_BYTES,
  resolveStorageTier,
  getAtlasStorageUsage,
};
