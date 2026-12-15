import mongoose from 'mongoose';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import donationRoutes from '../src/routes/donation.routes.js';
import { duplicateCheckLimiter } from '../src/config/rateLimits.js';
import {
  normalizeBatchNumber,
  batchEditDistance,
  classifyDuplicatePair,
} from '../src/services/duplicateWarning.service.js';
import env from '../src/config/env.js';

describe('AI Assist Pack Part 2: Early Duplicate & Near-Duplicate Warnings (Donor)', () => {
  let app;
  let User;
  let Donation;
  let Medicine;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part2_445566';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({ role = 'donor', email }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name: 'Test User',
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus: 'not_required',
      city: 'Pune',
      phone: '9876543210',
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, cookies: [`mb_token=${token}`] };
  }

  it('classifies exact, likely (batch distance <= 1 / curated generic), and similar levels accurately', () => {
    expect(normalizeBatchNumber(' b-2409 87 ')).toBe('B240987');
    expect(batchEditDistance('B240987', 'B240988')).toBe(1);

    const candidate = {
      name: 'Paracetamol 500mg Tablet',
      medicineKey: 'paracetamol',
      genericKey: 'paracetamol',
      batchNumber: 'B-2409 87',
      expiryDate: new Date('2027-06-30T00:00:00Z'),
    };
    const aliasMap = new Map([
      [
        'dolo',
        {
          aliasKey: 'dolo',
          canonicalKey: 'dolo',
          genericKey: 'paracetamol',
          displayName: 'Paracetamol (Dolo)',
          source: 'curated_file',
          status: 'active',
        },
      ],
      [
        'dolo 650',
        {
          aliasKey: 'dolo 650',
          canonicalKey: 'dolo',
          genericKey: 'paracetamol',
          displayName: 'Paracetamol (Dolo)',
          source: 'curated_file',
          status: 'active',
        },
      ],
    ]);

    expect(
      classifyDuplicatePair(
        { name: 'Paracetamol 650mg', batchNumber: 'b240987', expiry: '2027-06-30' },
        candidate,
        aliasMap
      )?.level
    ).toBe('exact');

    expect(
      classifyDuplicatePair(
        { name: 'Paracetamol 500mg', batchNumber: 'B240988', expiry: '2027-06-30' },
        candidate,
        aliasMap
      )?.level
    ).toBe('likely');

    expect(
      classifyDuplicatePair(
        { name: 'Dolo 650', batchNumber: 'B240988', expiry: '2027-06-30' },
        candidate,
        aliasMap
      )?.level
    ).toBe('similar');
  });

  it('enforces donor-only RBAC, rate limiter, ignores other donors & cancelled/old items, excludes current draft, and blocks when flag is off', async () => {
    const { user: donorA, cookies: donorACookies } = await createSignedInUser({
      role: 'donor',
      email: 'donor-a-p2@example.com',
    });
    const { user: donorB, cookies: donorBCookies } = await createSignedInUser({
      role: 'donor',
      email: 'donor-b-p2@example.com',
    });
    const { cookies: ngoCookies } = await createSignedInUser({
      role: 'ngo',
      email: 'ngo-p2@example.com',
    });

    // Rate limiter mounted on route
    const dupLayer = donationRoutes.stack.find((l) => l.route?.path === '/duplicate-check');
    expect(dupLayer?.route?.stack?.some((s) => s.handle === duplicateCheckLimiter)).toBe(true);

    // NGO gets 403
    const ngoRes = await request(app)
      .post('/api/donations/duplicate-check')
      .set('Cookie', ngoCookies)
      .send({ items: [{ name: 'Paracetamol', batchNumber: 'B100', expiry: '2027-06-30' }] });
    expect(ngoRes.status).toBe(403);

    // Donor A historical approved donation
    const donA = await Donation.create({
      donorId: donorA._id,
      donationCode: 'DON-2026-000501',
      status: 'under_verification',
      pickupAddress: { line1: 'Line 1', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });
    await Medicine.create({
      donationId: donA._id,
      donorId: donorA._id,
      name: 'Paracetamol 500mg Tablet',
      batchNumber: 'B240987',
      expiryDate: new Date('2027-06-30T00:00:00Z'),
      quantity: 3,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
    });

    // Donor A cancelled donation MUST be ignored
    const cancelledDonA = await Donation.create({
      donorId: donorA._id,
      donationCode: 'DON-2026-000502',
      status: 'cancelled',
      pickupAddress: { line1: 'Line 1', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });
    await Medicine.create({
      donationId: cancelledDonA._id,
      donorId: donorA._id,
      name: 'Azithromycin 500mg',
      batchNumber: 'AZ9901',
      expiryDate: new Date('2027-09-30T00:00:00Z'),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
    });

    // Donor A old > 12 months donation MUST be ignored
    const oldDate = new Date(Date.now() - 400 * 86400 * 1000);
    const oldDonA = await Donation.create({
      donorId: donorA._id,
      donationCode: 'DON-2025-000010',
      status: 'completed',
      createdAt: oldDate,
      pickupAddress: { line1: 'Line 1', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });
    await Donation.collection.updateOne({ _id: oldDonA._id }, { $set: { createdAt: oldDate } });
    const oldMed = await Medicine.create({
      donationId: oldDonA._id,
      donorId: donorA._id,
      name: 'Metformin 500mg',
      batchNumber: 'MET2025',
      expiryDate: new Date('2027-10-31T00:00:00Z'),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'transferred',
    });
    await Medicine.collection.updateOne({ _id: oldMed._id }, { $set: { createdAt: oldDate } });

    // Donor A check finds DON-2026-000501 (exact), ignores cancelled & >12m items
    const checkARes = await request(app)
      .post('/api/donations/duplicate-check')
      .set('Cookie', donorACookies)
      .send({
        items: [
          { name: 'Paracetamol Tablet', batchNumber: 'b-240987', expiry: '2027-06-30' },
          { name: 'Azithromycin 500mg', batchNumber: 'AZ9901', expiry: '2027-09-30' },
          { name: 'Metformin 500mg', batchNumber: 'MET2025', expiry: '2027-10-31' },
        ],
      });
    expect(checkARes.status).toBe(200);
    expect(checkARes.body.data.hasDuplicates).toBe(true);
    expect(checkARes.body.data.matches[0].level).toBe('exact');
    expect(checkARes.body.data.matches[0].matchedDonationCode).toBe('DON-2026-000501');
    expect(checkARes.body.data.matches[0].matchedStatus).toBe('under_verification');
    expect(checkARes.body.data.matches[1].level).toBeNull();
    expect(checkARes.body.data.matches[2].level).toBeNull();

    // Excluding own donation returns no match
    const excludedRes = await request(app)
      .post('/api/donations/duplicate-check')
      .set('Cookie', donorACookies)
      .send({
        excludeDonationId: String(donA._id),
        items: [{ name: 'Paracetamol Tablet', batchNumber: 'B240987', expiry: '2027-06-30' }],
      });
    expect(excludedRes.status).toBe(200);
    expect(excludedRes.body.data.hasDuplicates).toBe(false);

    // Donor B MUST NEVER see Donor A's item
    const donorBRes = await request(app)
      .post('/api/donations/duplicate-check')
      .set('Cookie', donorBCookies)
      .send({
        items: [{ name: 'Paracetamol 500mg', batchNumber: 'B240987', expiry: '2027-06-30' }],
      });
    expect(donorBRes.status).toBe(200);
    expect(donorBRes.body.data.hasDuplicates).toBe(false);

    // Feature flag OFF -> 404
    const prev = env.FEATURE_DUP_WARNING;
    env.FEATURE_DUP_WARNING = false;
    try {
      const offRes = await request(app)
        .post('/api/donations/duplicate-check')
        .set('Cookie', donorACookies)
        .send({ items: [{ name: 'Paracetamol', batchNumber: 'B240987', expiry: '2027-06-30' }] });
      expect(offRes.status).toBe(404);
    } finally {
      env.FEATURE_DUP_WARNING = prev;
    }
  });

  it('scales cleanly across 2,000 historical items and preserves hard submit DUPLICATE_ITEM authority', async () => {
    const { user: donor, cookies } = await createSignedInUser({
      role: 'donor',
      email: 'donor-perf-p2@example.com',
    });

    const bulkDonation = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-009999',
      status: 'approved',
      pickupAddress: { line1: 'Main Rd', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });

    const now = new Date();
    const bulkMeds = Array.from({ length: 2000 }, (_, i) => ({
      donationId: bulkDonation._id,
      donorId: donor._id,
      name: `SampleMed${i} 500mg`,
      nameLower: `samplemed${i} 500mg`,
      nameNormalized: `samplemed${i}`,
      medicineKey: `samplemed${i}`,
      batchNumber: `BLK${String(i).padStart(5, '0')}`,
      expiryDate: new Date(2027, i % 12, 28),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      createdAt: now,
      updatedAt: now,
    }));
    await Medicine.collection.insertMany(bulkMeds);

    const started = Date.now();
    const res = await request(app)
      .post('/api/donations/duplicate-check')
      .set('Cookie', cookies)
      .send({
        items: [
          { name: 'SampleMed1999 Tablet', batchNumber: 'BLK01999', expiry: new Date(2027, 1999 % 12, 28).toISOString().slice(0, 10) },
          { name: 'BrandNewDrug 500mg', batchNumber: 'UNIQUE99', expiry: '2028-03-31' },
        ],
      });
    const elapsedMs = Date.now() - started;

    expect(res.status).toBe(200);
    expect(res.body.data.matches[0].level).toBe('exact');
    expect(res.body.data.matches[1].level).toBeNull();
    expect(elapsedMs).toBeLessThan(1500);

    // Verify existing hard DUPLICATE_ITEM submit rejection rule still operates unchanged
    const dupDraft = await Donation.create({
      donorId: donor._id,
      status: 'draft',
      pickupAddress: { line1: 'Main Rd', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: dupDraft._id,
      donorId: donor._id,
      name: 'SampleMed1999 500mg',
      batchNumber: 'BLK01999',
      expiryDate: new Date(2027, 1999 % 12, 28),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
      photos: [{ originalName: 'p.jpg', storedName: 's.jpg', mimeType: 'image/jpeg', size: 1000 }],
    });
    dupDraft.items = [med._id];
    await dupDraft.save();

    const submitRes = await request(app)
      .post(`/api/donations/${dupDraft._id}/submit`)
      .set('Cookie', cookies)
      .send({
        declarations: {
          sealedAndUnused: true,
          storedProperly: true,
          notControlled: true,
          genuineInfo: true,
        },
      });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.status).toBe('screening_rejected');
    expect(submitRes.body.data.items[0].screening.reasons.some((r) => r.code === 'DUPLICATE_ITEM')).toBe(true);
  });
});
