import path from 'path';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../config/env.js';
import { getAtlasStorageUsage } from '../services/systemStorage.service.js';

function getArgValue(prefix) {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}

export async function generateStorageReport({ uri = null } = {}) {
  const targetUri = uri || env.MONGODB_URI;
  const shouldManageConnection = mongoose.connection.readyState !== 1;
  if (shouldManageConnection) {
    await mongoose.connect(targetUri, { serverSelectionTimeoutMS: 10000 });
  }

  try {
    const report = await getAtlasStorageUsage(mongoose.connection.db, {
      bypassCache: true,
      includeOrphans: true,
    });
    return report;
  } finally {
    if (shouldManageConnection && mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
  }
}

async function runCli() {
  const uri = getArgValue('--uri=');
  const asJson = process.argv.includes('--json');

  const report = await generateStorageReport({ uri });
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log('\n=== MediBridge Atlas M0 Storage Report (Read-Only) ===');
  console.log(
    `Quota Usage : ${report.usedMb} MB / ${report.quotaMb} MB (${report.usagePercent}%) [${report.tier.toUpperCase()}]`
  );
  console.log(
    `Data / Index: ${(report.dataBytes / (1024 * 1024)).toFixed(2)} MB data | ${(report.indexBytes / (1024 * 1024)).toFixed(2)} MB indexes`
  );
  console.log(
    `GridFS Media: ${report.gridfs.filesCount} files (${(report.gridfs.dataBytes / (1024 * 1024)).toFixed(2)} MB)`
  );
  console.log(
    `Growth Rate : ${
      report.growthBytesPerDay !== null
        ? `${(report.growthBytesPerDay / 1024).toFixed(1)} KB/day`
        : 'Not enough snapshots'
    } | Days Left: ${report.estimatedDaysUntilFull ?? 'Not enough data yet (< 7 snapshots)'}`
  );
  console.log(
    `Photo Budget: ${report.photos.donationsCount} donations | ${
      report.photos.avgPhotoBytes ? `${(report.photos.avgPhotoBytes / 1024).toFixed(1)} KB/photo` : 'N/A'
    } | Est. Remaining Donations: ${
      report.photos.estimatedMoreDonations ?? 'Not enough data yet (< 10 donations)'
    }`
  );
  console.log(
    `Orphan Scan : ${report.orphansSummary?.orphanCount ?? 0} unreferenced file(s) (${(
      (report.orphansSummary?.orphanBytes || 0) /
      (1024 * 1024)
    ).toFixed(2)} MB)`
  );

  console.log('\nTop Collections:');
  for (const col of report.topCollections || []) {
    console.log(
      `  - ${col.name.padEnd(28)} count=${String(col.count).padStart(6)} total=${(
        col.totalBytes / 1024
      )
        .toFixed(1)
        .padStart(8)} KB avgObj=${col.avgObjSize} B`
    );
  }

  console.log('\nActive TTL Indexes:');
  for (const idx of report.ttlIndexes || []) {
    const days = Math.round((idx.expireAfterSeconds / 86400) * 10) / 10;
    console.log(`  - ${idx.collection}.${idx.field} (${idx.name}): ${idx.expireAfterSeconds}s (~${days}d)`);
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  runCli()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Storage report failed:', err.message);
      process.exit(1);
    });
}
