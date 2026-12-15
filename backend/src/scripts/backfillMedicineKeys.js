import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import connectDB from '../config/db.js';
import Medicine from '../models/Medicine.js';
import Request from '../models/Request.js';
import { getMergedAliasMap, computeKeysForItem } from '../services/nameAlias.service.js';

dotenv.config();

/**
 * Idempotently populates `medicineKey` and `genericKey` on existing Medicine and Request documents.
 * Uses only curated + admin-approved alias mappings; preserves normalized raw keys when unmapped.
 */
export async function runMedicineKeyBackfill({ connect = false } = {}) {
  if (connect) {
    await connectDB();
  }

  const aliasMap = await getMergedAliasMap({ forceReload: true });

  let medicinesUpdated = 0;
  let medicinesSkipped = 0;
  const medCursor = Medicine.find({}).select('_id name genericName medicineKey genericKey').lean().cursor({ batchSize: 200 });
  const medOps = [];

  for await (const doc of medCursor) {
    const keys = computeKeysForItem({ name: doc.name, genericName: doc.genericName }, aliasMap);
    if (doc.medicineKey === keys.medicineKey && (doc.genericKey || null) === (keys.genericKey || null)) {
      medicinesSkipped++;
      continue;
    }
    medOps.push({
      updateOne: {
        filter: { _id: doc._id },
        update: { $set: { medicineKey: keys.medicineKey, genericKey: keys.genericKey } },
      },
    });
    if (medOps.length >= 200) {
      const res = await Medicine.bulkWrite(medOps.splice(0, medOps.length));
      medicinesUpdated += res.modifiedCount || 0;
    }
  }
  if (medOps.length > 0) {
    const res = await Medicine.bulkWrite(medOps);
    medicinesUpdated += res.modifiedCount || 0;
  }

  let requestsUpdated = 0;
  let requestsSkipped = 0;
  const reqCursor = Request.find({}).select('_id medicineName genericName medicineKey genericKey').lean().cursor({ batchSize: 200 });
  const reqOps = [];

  for await (const doc of reqCursor) {
    const keys = computeKeysForItem({ name: doc.medicineName, genericName: doc.genericName }, aliasMap);
    if (doc.medicineKey === keys.medicineKey && (doc.genericKey || null) === (keys.genericKey || null)) {
      requestsSkipped++;
      continue;
    }
    reqOps.push({
      updateOne: {
        filter: { _id: doc._id },
        update: { $set: { medicineKey: keys.medicineKey, genericKey: keys.genericKey } },
      },
    });
    if (reqOps.length >= 200) {
      const res = await Request.bulkWrite(reqOps.splice(0, reqOps.length));
      requestsUpdated += res.modifiedCount || 0;
    }
  }
  if (reqOps.length > 0) {
    const res = await Request.bulkWrite(reqOps);
    requestsUpdated += res.modifiedCount || 0;
  }

  return {
    medicinesUpdated,
    medicinesSkipped,
    requestsUpdated,
    requestsSkipped,
  };
}

const isCli = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isCli) {
  runMedicineKeyBackfill({ connect: true })
    .then(async (summary) => {
      console.log('Medicine key backfill completed:', summary);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Medicine key backfill failed:', err);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}

export default runMedicineKeyBackfill;
