import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import Organization from '../models/Organization.js';
import Medicine from '../models/Medicine.js';
import { getGridFSBucket } from '../services/storage.service.js';

const UPLOADS_BASE_DIR = path.resolve('uploads', 'org-docs');
const UPLOADS_MEDICINE_BASE_DIR = path.resolve('uploads', 'medicine-photos');

/**
 * Scan local disk and/or GridFS for orphan files not referenced in any DB collection.
 * Strictly read-only dry-run unless `deleteOrphans: true` is explicitly passed.
 */
export async function scanOrphanFiles({
  deleteOrphans = false,
  checkLocal = true,
  checkGridfs = true,
  maxSample = 50,
} = {}) {
  const referencedStoredNames = new Set();

  const orgs = await Organization.find({}).select('documents.storedName').lean();
  for (const org of orgs) {
    for (const doc of org.documents || []) {
      if (doc.storedName) referencedStoredNames.add(doc.storedName);
    }
  }

  const medicines = await Medicine.find({}).select('photos.storedName').lean();
  for (const med of medicines) {
    for (const ph of med.photos || []) {
      if (ph.storedName) referencedStoredNames.add(ph.storedName);
    }
  }

  let orphanCount = 0;
  let orphanBytes = 0;
  let deletedCount = 0;
  const orphans = [];

  if (checkLocal && fs.existsSync(UPLOADS_BASE_DIR)) {
    const orgDirs = await fs.promises.readdir(UPLOADS_BASE_DIR);
    for (const orgId of orgDirs) {
      const orgPath = path.join(UPLOADS_BASE_DIR, orgId);
      const stat = await fs.promises.stat(orgPath);
      if (!stat.isDirectory()) continue;

      const files = await fs.promises.readdir(orgPath);
      for (const file of files) {
        if (!referencedStoredNames.has(file)) {
          const filePath = path.join(orgPath, file);
          const fStat = await fs.promises.stat(filePath);
          orphanCount += 1;
          orphanBytes += fStat.size;
          if (orphans.length < maxSample) {
            orphans.push({ source: 'local_org_doc', key: `${orgId}/${file}`, bytes: fStat.size });
          }
          if (deleteOrphans) {
            await fs.promises.unlink(filePath);
            deletedCount += 1;
          }
        }
      }
    }
  }

  if (checkLocal && fs.existsSync(UPLOADS_MEDICINE_BASE_DIR)) {
    const donationDirs = await fs.promises.readdir(UPLOADS_MEDICINE_BASE_DIR);
    for (const donId of donationDirs) {
      const donPath = path.join(UPLOADS_MEDICINE_BASE_DIR, donId);
      const stat = await fs.promises.stat(donPath);
      if (!stat.isDirectory()) continue;

      const itemDirs = await fs.promises.readdir(donPath);
      for (const itemId of itemDirs) {
        const itemPath = path.join(donPath, itemId);
        const iStat = await fs.promises.stat(itemPath);
        if (!iStat.isDirectory()) continue;

        const files = await fs.promises.readdir(itemPath);
        for (const file of files) {
          if (!referencedStoredNames.has(file)) {
            const filePath = path.join(itemPath, file);
            const fStat = await fs.promises.stat(filePath);
            orphanCount += 1;
            orphanBytes += fStat.size;
            if (orphans.length < maxSample) {
              orphans.push({
                source: 'local_medicine_photo',
                key: `${donId}/${itemId}/${file}`,
                bytes: fStat.size,
              });
            }
            if (deleteOrphans) {
              await fs.promises.unlink(filePath);
              deletedCount += 1;
            }
          }
        }
      }
    }
  }

  if (checkGridfs) {
    try {
      const bucket = getGridFSBucket();
      const gridFiles = await bucket.find({}).toArray();
      for (const gf of gridFiles) {
        if (!referencedStoredNames.has(gf.filename)) {
          const size = Number(gf.length) || 0;
          orphanCount += 1;
          orphanBytes += size;
          if (orphans.length < maxSample) {
            orphans.push({ source: 'gridfs', key: gf.filename, bytes: size });
          }
          if (deleteOrphans) {
            await bucket.delete(gf._id);
            deletedCount += 1;
          }
        }
      }
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('GridFS scan notice:', err.message);
      }
    }
  }

  return {
    mode: deleteOrphans ? 'delete' : 'dry_run',
    referencedCount: referencedStoredNames.size,
    orphanCount,
    orphanBytes,
    deletedCount,
    orphans,
  };
}

/**
 * CLI runner: node src/scripts/cleanupOrphanFiles.js [--delete]
 */
async function cleanupOrphans() {
  const isDelete = process.argv.includes('--delete');
  console.log(`🔍 Scanning for orphan files (mode: ${isDelete ? 'PURGE' : 'DRY-RUN'})...`);

  await connectDB();

  const summary = await scanOrphanFiles({ deleteOrphans: isDelete });

  console.log(`📊 Total active files referenced in MongoDB: ${summary.referencedCount}`);
  for (const item of summary.orphans) {
    console.log(`  [Orphan ${item.source}] ${item.key} (${item.bytes} bytes)`);
  }

  console.log(`\n📋 Orphan Scan Summary:`);
  console.log(`   Found orphans: ${summary.orphanCount}`);
  console.log(`   Wasted storage: ${(summary.orphanBytes / 1024 / 1024).toFixed(2)} MB`);
  if (!isDelete && summary.orphanCount > 0) {
    console.log(`   💡 Run with --delete to permanently remove orphan files.`);
  } else if (isDelete) {
    console.log(`   🧹 Removed ${summary.deletedCount} orphan file(s).`);
  }

  await mongoose.disconnect();
  process.exit(0);
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  cleanupOrphans().catch((err) => {
    console.error('❌ Orphan cleanup failed:', err);
    process.exit(1);
  });
}
