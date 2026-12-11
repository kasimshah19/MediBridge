import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
dotenv.config();

import Request from '../models/Request.js';
import Transfer from '../models/Transfer.js';
import Medicine from '../models/Medicine.js';
import { normalizeMedicineName } from '../utils/geo.js';

/**
 * Idempotently normalizes medicineNameLower on Request, snapshot.nameNormalized on Transfer items,
 * and nameNormalized on Medicine documents for Demand Forecast grouping.
 */
export const backfillForecastNormalization = async ({ batchSize = 100 } = {}) => {
  const stats = {
    requestsChecked: 0,
    requestsUpdated: 0,
    transfersChecked: 0,
    transferItemsUpdated: 0,
    medicinesChecked: 0,
    medicinesUpdated: 0,
  };

  // 1. Requirements (Request)
  const reqCursor = Request.find({}).select('medicineName medicineNameLower').batchSize(batchSize).cursor();
  for await (const reqDoc of reqCursor) {
    stats.requestsChecked += 1;
    const normalized =
      normalizeMedicineName(reqDoc.medicineName) || String(reqDoc.medicineName || '').toLowerCase().trim();
    if (normalized && reqDoc.medicineNameLower !== normalized) {
      await Request.updateOne({ _id: reqDoc._id }, { $set: { medicineNameLower: normalized } });
      stats.requestsUpdated += 1;
    }
  }

  // 2. Transfers (items.*.snapshot.nameNormalized)
  const trCursor = Transfer.find({}).select('items').batchSize(batchSize).cursor();
  for await (const trDoc of trCursor) {
    stats.transfersChecked += 1;
    let changed = false;
    for (const item of trDoc.items || []) {
      const normalized =
        normalizeMedicineName(item.snapshot?.name) ||
        String(item.snapshot?.name || '').toLowerCase().trim();
      if (normalized && item.snapshot?.nameNormalized !== normalized) {
        item.snapshot.nameNormalized = normalized;
        stats.transferItemsUpdated += 1;
        changed = true;
      }
    }
    if (changed) {
      await trDoc.save();
    }
  }

  // 3. Medicines (nameNormalized)
  const medCursor = Medicine.find({}).select('name nameNormalized').batchSize(batchSize).cursor();
  for await (const medDoc of medCursor) {
    stats.medicinesChecked += 1;
    const normalized =
      normalizeMedicineName(medDoc.name) || String(medDoc.name || '').toLowerCase().trim();
    if (normalized && medDoc.nameNormalized !== normalized) {
      await Medicine.updateOne({ _id: medDoc._id }, { $set: { nameNormalized: normalized } });
      stats.medicinesUpdated += 1;
    }
  }

  return stats;
};

const isDirectExecution = () => {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
};

if (isDirectExecution()) {
  (async () => {
    try {
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) {
        console.error('❌ MONGODB_URI is not defined.');
        process.exit(1);
      }

      await mongoose.connect(mongoUri);
      const result = await backfillForecastNormalization();
      console.log('✅ Backfill forecast normalization complete:', result);
      process.exit(0);
    } catch (err) {
      console.error('❌ Backfill forecast normalization failed:', err?.message || err);
      process.exit(1);
    }
  })();
}

export default { backfillForecastNormalization };
