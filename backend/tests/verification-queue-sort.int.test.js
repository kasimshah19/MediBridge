import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_queue_sort_987654321012';
process.env.QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'test_qr_secret_queue_sort_987654321';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Donation from '../src/models/Donation.js';
import Medicine from '../src/models/Medicine.js';
import { DONATION_STATUS, MEDICINE_STATUS, ROLES, APPROVAL_STATUS } from '../src/config/constants.js';
import env from '../src/config/env.js';

let replSet;
let donor;
let pharmacist;
let pharmToken;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_queue_sort_test' },
  });
  await mongoose.connect(replSet.getUri('medibridge_queue_sort_test'));
  await Promise.all([Donation.syncIndexes(), Medicine.syncIndexes(), User.syncIndexes()]);

  const hash = await bcrypt.hash('TestPass@123', 6);
  donor = await User.create({
    name: 'Queue Donor',
    email: 'queue.donor@example.com',
    phone: '9000000101',
    passwordHash: hash,
    role: ROLES.DONOR,
    accountStatus: 'active',
    city: 'Dhule',
  });
  pharmacist = await User.create({
    name: 'Queue Pharmacist',
    email: 'queue.pharm@example.com',
    phone: '9000000102',
    passwordHash: hash,
    role: ROLES.PHARMACIST,
    accountStatus: 'active',
    approvalStatus: APPROVAL_STATUS.APPROVED,
    licenseNumber: 'MH-PH-QS01',
    pharmacyName: 'Queue Care',
  });
  pharmToken = jwt.sign({ id: pharmacist._id }, env.JWT_SECRET, { expiresIn: '1h' });
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([Donation.deleteMany({}), Medicine.deleteMany({})]);
});

describe('Global Verification Queue Aggregation Sorting & Filtering (25 donations, limit=10)', () => {
  test('expiry_soonest ranks globally across all 25 donations so most urgent on last submitted appears on page 1', async () => {
    const baseTime = new Date('2026-01-01T10:00:00.000Z').getTime();
    // Create 25 donations where submission #25 (newest submittedAt) has the SOONEST expiry!
    // Under old post-pagination sorting, #1..#10 would appear on page 1 and #25 was stuck on page 3.
    for (let i = 0; i < 25; i++) {
      const submittedAt = new Date(baseTime + i * 3600000); // i=0 oldest .. i=24 newest
      const daysUntilExpiry = 500 - i * 16; // i=24 has 116 days (most urgent), i=0 has 500 days
      const expiryDate = new Date(Date.now() + daysUntilExpiry * 86400000);

      const don = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-GS-${String(i + 1).padStart(2, '0')}`,
        status: DONATION_STATUS.UNDER_VERIFICATION,
        submittedAt,
        pickupAddress: { city: 'Dhule', state: 'Maharashtra' },
      });
      const med = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        name: `Med-${i + 1}`,
        batchNumber: `B-${i + 1}`,
        expiryDate,
        quantity: 2,
        status: MEDICINE_STATUS.PENDING,
      });
      don.items = [med._id];
      await don.save();
    }

    const page1 = await request(app)
      .get('/api/verification/queue?sort=expiry_soonest&page=1&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);

    expect(page1.status).toBe(200);
    expect(page1.body.data.pagination.total).toBe(25);
    expect(page1.body.data.pagination.totalPages).toBe(3);
    expect(page1.body.data.queue).toHaveLength(10);

    // Globally most urgent (DON-GS-25 .. DON-GS-16) must appear strictly on page 1 in ascending daysLeft order
    expect(page1.body.data.queue[0].donationCode).toBe('DON-GS-25');
    expect(page1.body.data.queue[9].donationCode).toBe('DON-GS-16');

    const page2 = await request(app)
      .get('/api/verification/queue?sort=expiry_soonest&page=2&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(page2.status).toBe(200);
    expect(page2.body.data.queue).toHaveLength(10);
    expect(page2.body.data.queue[0].donationCode).toBe('DON-GS-15');
    expect(page2.body.data.queue[9].donationCode).toBe('DON-GS-06');

    const page3 = await request(app)
      .get('/api/verification/queue?sort=expiry_soonest&page=3&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(page3.status).toBe(200);
    expect(page3.body.data.queue).toHaveLength(5);
    expect(page3.body.data.queue[0].donationCode).toBe('DON-GS-05');
    expect(page3.body.data.queue[4].donationCode).toBe('DON-GS-01');
  });

  test('priority filter runs globally before pagination so counts and page sizes match', async () => {
    const baseTime = new Date('2026-01-01T10:00:00.000Z').getTime();
    for (let i = 0; i < 25; i++) {
      // First 18 items normal (>250d), last 7 items high (60d)
      const daysUntilExpiry = i < 18 ? 300 + i : 60 + (i - 18);
      const don = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-PR-${String(i + 1).padStart(2, '0')}`,
        status: DONATION_STATUS.UNDER_VERIFICATION,
        submittedAt: new Date(baseTime + i * 3600000),
      });
      const med = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        name: `Med-${i + 1}`,
        batchNumber: `P-${i + 1}`,
        expiryDate: new Date(Date.now() + daysUntilExpiry * 86400000),
        quantity: 1,
        status: MEDICINE_STATUS.PENDING,
      });
      don.items = [med._id];
      await don.save();
    }

    const res = await request(app)
      .get('/api/verification/queue?priority=high&sort=oldest&page=1&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.total).toBe(7);
    expect(res.body.data.queue).toHaveLength(7);
    expect(res.body.data.queue.every((c) => c.mostUrgentItem.effectivePriority === 'high')).toBe(true);
  });

  test('risk_first, oldest, newest order globally across pages and aggregation match stage uses compound index (IXSCAN)', async () => {
    const baseTime = new Date('2026-01-01T10:00:00.000Z').getTime();
    for (let i = 0; i < 25; i++) {
      const don = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-RK-${String(i + 1).padStart(2, '0')}`,
        status: DONATION_STATUS.UNDER_VERIFICATION,
        submittedAt: new Date(baseTime + i * 3600000),
        riskAssessment: { score: i === 24 ? 95 : i, level: i === 24 ? 'high' : 'low' },
      });
      const med = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        name: `RiskMed-${i + 1}`,
        batchNumber: `R-${i + 1}`,
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 1,
        status: MEDICINE_STATUS.PENDING,
      });
      don.items = [med._id];
      await don.save();
    }

    const riskPage1 = await request(app)
      .get('/api/verification/queue?sort=risk_first&page=1&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(riskPage1.status).toBe(200);
    expect(riskPage1.body.data.queue[0].donationCode).toBe('DON-RK-25');

    const oldestPage1 = await request(app)
      .get('/api/verification/queue?sort=oldest&page=1&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(oldestPage1.body.data.queue[0].donationCode).toBe('DON-RK-01');

    const newestPage1 = await request(app)
      .get('/api/verification/queue?sort=newest&page=1&limit=10')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(newestPage1.body.data.queue[0].donationCode).toBe('DON-RK-25');

    const explainPlan = await Donation.collection
      .aggregate([{ $match: { status: DONATION_STATUS.UNDER_VERIFICATION } }])
      .explain('executionStats');
    const serializedPlan = JSON.stringify(explainPlan);
    expect(serializedPlan).toContain('IXSCAN');
  });
});
