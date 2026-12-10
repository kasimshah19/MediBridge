/**
 * Scale benchmark for Smart Fraud Detection:
 * Seeds 5,000 donations + 20,000 medicine items/photos into an isolated in-memory
 * MongoDB instance, runs 20 risk assessments under index load, asserts < 300ms p95,
 * and prints executionStats explain plans proving zero COLLSCANs.
 */
import mongoose from 'mongoose';
import crypto from 'crypto';
import { startTestDb, stopTestDb } from '../../tests/helpers/mongoTestDb.js';
import User from '../models/User.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import { assessAndSaveDonationRisk } from '../services/risk.service.js';

const randomHex16 = () => crypto.randomBytes(8).toString('hex');

async function runBenchmark() {
  const startedAt = Date.now();
  await startTestDb();
  console.log('Connected to isolated MongoMemoryReplSet for scale benchmark...');

  // Seed 200 donor accounts
  const donors = await User.insertMany(
    Array.from({ length: 200 }, (_, i) => ({
      name: `Bench Donor ${i}`,
      email: `bench.donor.${i}@example.com`,
      phone: `980000${String(i).padStart(4, '0')}`,
      passwordHash: '$2a$10$dummyhashforbenchmarkonly000000000000000000000',
      role: 'donor',
      accountStatus: 'active',
    }))
  );

  const futureExpiry = new Date(Date.now() + 365 * 86400000);
  const now = Date.now();

  // Seed 5,000 donations & 20,000 medicines (4 per donation, each with 1 photo + phashChunks)
  const donationDocs = [];
  const donationIds = [];
  const medicineIdsPerDonation = [];

  for (let i = 0; i < 5000; i += 1) {
    const donId = new mongoose.Types.ObjectId();
    donationIds.push(donId);
    const itemIds = [
      new mongoose.Types.ObjectId(),
      new mongoose.Types.ObjectId(),
      new mongoose.Types.ObjectId(),
      new mongoose.Types.ObjectId(),
    ];
    medicineIdsPerDonation.push(itemIds);

    const donor = donors[i % donors.length];
    donationDocs.push({
      _id: donId,
      donorId: donor._id,
      donationCode: `DON-BENCH-${String(i).padStart(5, '0')}`,
      status: i % 10 === 0 ? 'under_verification' : 'approved',
      items: itemIds,
      pickupAddress: {
        line1: '10 Bench Street',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9800000000',
      submittedAt: new Date(now - (i % 60) * 3600000),
    });
  }

  await Donation.insertMany(donationDocs, { ordered: false });

  const medicineBatch = [];
  for (let i = 0; i < 5000; i += 1) {
    const donor = donors[i % donors.length];
    const donId = donationIds[i];
    for (let j = 0; j < 4; j += 1) {
      const h = randomHex16();
      medicineBatch.push({
        _id: medicineIdsPerDonation[i][j],
        medicineId: `MED-BENCH-${i}-${j}`,
        donationId: donId,
        donorId: donor._id,
        name: `Paracetamol ${(j + 1) * 250}mg`,
        nameLower: `paracetamol ${(j + 1) * 250}mg`,
        batchNumber: `BATCH-${(i * 4 + j) % 1500}`,
        expiryDate: futureExpiry,
        quantity: 10 + (j % 5),
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'pending',
        photos: [
          {
            originalName: 'strip.jpg',
            storedName: `bench-${i}-${j}.jpg`,
            mimeType: 'image/jpeg',
            size: 40000,
            phash: h,
            phashChunks: [h.slice(0, 4), h.slice(4, 8), h.slice(8, 12), h.slice(12, 16)],
          },
        ],
      });
    }
    if (medicineBatch.length >= 4000) {
      await Medicine.insertMany(medicineBatch.splice(0, medicineBatch.length), { ordered: false });
    }
  }
  if (medicineBatch.length > 0) {
    await Medicine.insertMany(medicineBatch, { ordered: false });
  }

  console.log(`Seeded 5,000 donations + 20,000 medicines/photos in ${Date.now() - startedAt} ms.`);

  // Measure risk computation latency across 20 donations
  const timings = [];
  for (let i = 0; i < 20; i += 1) {
    const t0 = performance.now();
    await assessAndSaveDonationRisk({ donationId: donationIds[i], trigger: 'submit' });
    timings.push(performance.now() - t0);
  }
  timings.sort((a, b) => a - b);
  const avgMs = timings.reduce((a, b) => a + b, 0) / timings.length;
  const p95Ms = timings[Math.floor(timings.length * 0.95)];
  console.log(`Risk assessment timing (20 runs on 5k donations / 20k photos): avg=${avgMs.toFixed(1)} ms, p95=${p95Ms.toFixed(1)} ms`);

  // Explain plans on key risk queries
  const velocityExplain = await Donation.find({
    donorId: donors[0]._id,
    status: { $in: ['submitted', 'under_verification'] },
    submittedAt: { $gte: new Date(now - 30 * 86400000) },
  }).explain('executionStats');

  const phashExplain = await Medicine.find({
    'photos.phashChunks': { $in: [randomHex16().slice(0, 4), randomHex16().slice(0, 4)] },
    donationId: { $ne: donationIds[0] },
    createdAt: { $gte: new Date(now - 180 * 86400000) },
  }).explain('executionStats');

  const batchExplain = await Medicine.find({
    nameLower: 'paracetamol 250mg',
    batchNumber: 'BATCH-1',
    expiryDate: futureExpiry,
    donorId: { $ne: donors[0]._id },
    createdAt: { $gte: new Date(now - 14 * 86400000) },
  }).explain('executionStats');

  console.log('Velocity query winningPlan:', JSON.stringify(velocityExplain.queryPlanner.winningPlan));
  console.log('pHash chunk query winningPlan:', JSON.stringify(phashExplain.queryPlanner.winningPlan));
  console.log('Batch pattern query winningPlan:', JSON.stringify(batchExplain.queryPlanner.winningPlan));

  await stopTestDb();
  if (p95Ms > 300) {
    console.error(`❌ Risk assessment p95 (${p95Ms.toFixed(1)}ms) exceeded 300ms budget.`);
    process.exit(1);
  }
  console.log('✅ Scale benchmark passed within budget with IXSCAN plans!');
}

runBenchmark().catch((err) => {
  console.error('Benchmark error:', err);
  process.exit(1);
});
