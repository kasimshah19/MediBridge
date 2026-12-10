import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
dotenv.config();

import Medicine from '../models/Medicine.js';
import storageService from '../services/storage.service.js';
import { computeDHashFromBuffer } from '../utils/phash.js';

const streamToBuffer = (stream) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });

/**
 * Idempotently compute dHash + 4 chunks for existing medicine photos missing a phash.
 * Uses cursor pagination so large collections never exceed memory limits.
 */
export const backfillMissingPhashes = async ({ batchSize = 50 } = {}) => {
  const stats = {
    processedMedicines: 0,
    updatedPhotos: 0,
    skippedPhotos: 0,
    missingFiles: 0,
  };

  const cursor = Medicine.find({
    photos: {
      $elemMatch: {
        $or: [{ phash: null }, { phash: { $exists: false } }],
      },
    },
  })
    .select('+photos.storedName +photos.phash +photos.phashChunks')
    .batchSize(batchSize)
    .cursor();

  for await (const medicine of cursor) {
    stats.processedMedicines += 1;
    let changed = false;

    for (const photo of medicine.photos || []) {
      if (photo.phash) {
        stats.skippedPhotos += 1;
        continue;
      }

      try {
        const exists = await storageService.medicinePhotoExists(
          medicine.donationId,
          medicine._id,
          photo.storedName
        );
        if (!exists) {
          stats.missingFiles += 1;
          continue;
        }

        const stream = storageService.readMedicinePhotoStream(
          medicine.donationId,
          medicine._id,
          photo.storedName
        );
        const buffer = await streamToBuffer(stream);
        const { phash, phashChunks } = await computeDHashFromBuffer(buffer);
        if (phash) {
          photo.phash = phash;
          photo.phashChunks = phashChunks;
          stats.updatedPhotos += 1;
          changed = true;
        } else {
          stats.skippedPhotos += 1;
        }
      } catch {
        stats.missingFiles += 1;
      }
    }

    if (changed) {
      await medicine.save();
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
      const result = await backfillMissingPhashes();
      console.log('✅ Backfill dHash complete:', result);
      process.exit(0);
    } catch (err) {
      console.error('❌ Backfill dHash failed:', err?.message || err);
      process.exit(1);
    }
  })();
}

export default { backfillMissingPhashes };
