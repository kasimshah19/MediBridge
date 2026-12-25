import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_sla_int_98765432101234';
process.env.QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'test_qr_secret_sla_int_9876543210';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Donation from '../src/models/Donation.js';
import Medicine from '../src/models/Medicine.js';
import Notification from '../src/models/Notification.js';
import AuditLog from '../src/models/AuditLog.js';
import env from '../src/config/env.js';
import {
  ROLES,
  APPROVAL_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
} from '../src/config/constants.js';

let replSet;
let pharmacist;
let donor;
let admin;
let pharmToken;
let donorToken;
let adminToken;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_sla_test' },
  });
  await mongoose.connect(replSet.getUri('medibridge_sla_test'));
  await Promise.all([Donation.syncIndexes(), Medicine.syncIndexes()]);

  const hash = await bcrypt.hash('TestPass@123', 6);
  pharmacist = await User.create({
    name: 'Dr. SLA Pharmacist',
    firstName: 'SLA',
    email: 'sla.pharm@test.com',
    phone: '9876543210',
    passwordHash: hash,
    role: ROLES.PHARMACIST,
    approvalStatus: APPROVAL_STATUS.APPROVED,
    pharmacistProfile: {
      licenseNumber: 'MH-SLA-001',
      pharmacyName: 'Care Pharmacy',
    },
  });

  donor = await User.create({
    name: 'SLA Donor',
    firstName: 'SlaDonor',
    email: 'sla.donor@test.com',
    phone: '9876500000',
    passwordHash: hash,
    role: ROLES.DONOR,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  admin = await User.create({
    name: 'SLA Admin',
    firstName: 'SlaAdmin',
    email: 'sla.admin@test.com',
    phone: '9876500009',
    passwordHash: hash,
    role: ROLES.ADMIN,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  pharmToken = jwt.sign({ id: pharmacist._id, role: ROLES.PHARMACIST }, env.JWT_SECRET, { expiresIn: '1h' });
  donorToken = jwt.sign({ id: donor._id, role: ROLES.DONOR }, env.JWT_SECRET, { expiresIn: '1h' });
  adminToken = jwt.sign({ id: admin._id, role: ROLES.ADMIN }, env.JWT_SECRET, { expiresIn: '1h' });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
    Notification.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);
});

describe('Verification SLA Integration Tests', () => {
  test('Pause on MORE_INFO_REQUESTED and resume on donor response + queue sla_first sort & overdue filter', async () => {
    const now = new Date();
    const hourMs = 3600000;

    // Create 12 active donations where the most overdue is intentionally created last
    const createdIds = [];
    for (let i = 0; i < 12; i++) {
      const hoursAgo = i === 11 ? 36 : 5;
      const submittedAt = new Date(now.getTime() - hoursAgo * hourMs);
      const slaDeadline = new Date(submittedAt.getTime() + 24 * hourMs);
      const don = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-SLA-${String(i).padStart(2, '0')}`,
        status: DONATION_STATUS.UNDER_VERIFICATION,
        submittedAt,
        slaDeadline,
        pickupAddress: { line1: '42 Private Lane', city: 'Pune' },
      });
      const med = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        medicineId: `MED-SLA-${i}`,
        name: `TestMed ${i}`,
        batchNumber: `B${i}00`,
        expiryDate: new Date(now.getTime() + 200 * 86400000),
        quantity: 2,
        photos: [{ originalName: 'strip.jpg', storedName: 'strip.jpg', mimeType: 'image/jpeg', size: 1024 }],
        status: MEDICINE_STATUS.PENDING,
      });
      don.items = [med._id];
      await don.save();
      createdIds.push({ don, med });
    }

    // 1. Global sla_first puts overdue DON-SLA-11 first on page 1 (limit=5)
    const qRes = await request(app)
      .get('/api/verification/queue?sort=sla_first&page=1&limit=5')
      .set('Authorization', `Bearer ${pharmToken}`);

    expect(qRes.status).toBe(200);
    expect(qRes.body.data.counts.overdue).toBe(1);
    expect(qRes.body.data.queue[0].donationCode).toBe('DON-SLA-11');
    expect(qRes.body.data.queue[0].sla.state).toBe('overdue');
    expect(qRes.body.data.queue[0].sla.overdueByHours).toBeGreaterThanOrEqual(11.9);
    // Privacy: no email, phone, or line1 leaked
    expect(qRes.body.data.queue[0].donor.email).toBeUndefined();
    expect(qRes.body.data.queue[0].donor.phone).toBeUndefined();

    // 2. Overdue filter returns only overdue donation
    const overdueOnly = await request(app)
      .get('/api/verification/queue?sla=overdue&tab=all')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(overdueOnly.status).toBe(200);
    expect(overdueOnly.body.data.pagination.total).toBe(1);
    expect(overdueOnly.body.data.queue[0].donationCode).toBe('DON-SLA-11');

    // 3. Overdue never changes status automatically
    const targetDon = createdIds[11].don;
    const targetMed = createdIds[11].med;
    const untouched = await Donation.findById(targetDon._id);
    expect(untouched.status).toBe(DONATION_STATUS.UNDER_VERIFICATION);

    // 4. Pharmacist claims and requests more info -> SLA pauses
    await request(app)
      .post(`/api/verification/donations/${targetDon._id}/claim`)
      .set('Authorization', `Bearer ${pharmToken}`);

    const miRes = await request(app)
      .post(`/api/verification/items/${targetMed._id}/decision`)
      .set('Authorization', `Bearer ${pharmToken}`)
      .send({
        decision: 'more_info_requested',
        requestedTypes: ['clearer_batch_photo'],
        question: 'Please share a sharper batch number photo.',
      });
    expect(miRes.status).toBe(200);
    expect(miRes.body.data.donationStatus).toBe(DONATION_STATUS.MORE_INFO_REQUIRED);

    const detailPaused = await request(app)
      .get(`/api/verification/donations/${targetDon._id}`)
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(detailPaused.status).toBe(200);
    expect(detailPaused.body.data.sla.state).toBe('paused');
    expect(detailPaused.body.data.sla.paused).toBe(true);

    // 5. Donor responds -> SLA resumes and extends deadline
    const respRes = await request(app)
      .post(`/api/donations/${targetDon._id}/items/${targetMed._id}/respond`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ message: 'Uploaded a much clearer photo of the batch strip.' });
    expect(respRes.status).toBe(200);

    const detailResumed = await request(app)
      .get(`/api/verification/donations/${targetDon._id}`)
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(detailResumed.status).toBe(200);
    expect(detailResumed.body.data.status).toBe(DONATION_STATUS.UNDER_VERIFICATION);
    expect(detailResumed.body.data.sla.paused).toBe(false);
    expect(detailResumed.body.data.sla.deadlineAt).not.toBeNull();
    expect(detailResumed.body.data.items[0].sla.state).toBe('overdue');

    // 6. Pharmacist summary returns null withinSlaPctLast30Days below sample=5 and exposes overdueCount/dueSoonCount
    const sumRes = await request(app)
      .get('/api/verification/summary')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.slaComplianceSampleSize).toBe(0);
    expect(sumRes.body.data.withinSlaPctLast30Days).toBeNull();
    expect(sumRes.body.data.slaComplianceLast30Days).toBeNull();
    expect(sumRes.body.data.overdueInQueue).toBe(1);
    expect(sumRes.body.data.overdueCount).toBe(1);
    expect(sumRes.body.data.dueSoonCount).toBe(0);

    // 7. Boolean query params overdue=true and due_soon=true filter queue cleanly
    const overdueFlagRes = await request(app)
      .get('/api/verification/queue?overdue=true&tab=all')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(overdueFlagRes.status).toBe(200);
    expect(overdueFlagRes.body.data.pagination.total).toBe(1);
    expect(overdueFlagRes.body.data.queue[0].donationCode).toBe('DON-SLA-11');

    const dueSoonFlagRes = await request(app)
      .get('/api/verification/queue?due_soon=true&tab=all')
      .set('Authorization', `Bearer ${pharmToken}`);
    expect(dueSoonFlagRes.status).toBe(200);
    expect(dueSoonFlagRes.body.data.pagination.total).toBe(0);
  });

  test('Public config exposes verificationSla targetHours and dueSoonHours, and admin is blocked (403) from clinical verification decisions', async () => {
    const res = await request(app).get('/api/public/config');
    expect(res.status).toBe(200);
    expect(res.body.data.verificationSla).toEqual({
      targetHours: expect.any(Number),
      dueSoonHours: expect.any(Number),
    });

    const fakeMedId = new mongoose.Types.ObjectId();
    const adminDecideRes = await request(app)
      .post(`/api/verification/items/${fakeMedId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved' });
    expect(adminDecideRes.status).toBe(403);
  });

  test('Force-release validates ObjectId, notifies displaced pharmacist, and admin oldestWaitingHours excludes paused SLA time', async () => {
    const now = new Date();
    const submittedAt = new Date(now.getTime() - 40 * 3600000);
    const pausedMs = 30 * 3600000;
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-PAUSE-ADMIN-1',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt,
      slaPausedMs: pausedMs,
      slaDeadline: new Date(submittedAt.getTime() + (24 + 30) * 3600000),
      review: {
        claimedBy: pharmacist._id,
        claimedAt: now,
        claimExpiresAt: new Date(now.getTime() + 3600000),
      },
    });

    const badIdRes = await request(app)
      .post('/api/admin/verification/donations/not-an-object-id/force-release')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(badIdRes.status).toBe(400);

    const releaseRes = await request(app)
      .post(`/api/admin/verification/donations/${don._id}/force-release`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Pharmacist unavailable during peak shift' });
    expect(releaseRes.status).toBe(200);

    const pharmNotif = await Notification.findOne({
      userId: pharmacist._id,
      'i18n.key': 'notifications.pharmacistClaimForceReleased',
    });
    expect(pharmNotif).toBeTruthy();

    const adminSum = await request(app)
      .get('/api/admin/verification/summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminSum.status).toBe(200);
    // 40h elapsed minus 30h paused = ~10h active wait (must NOT be 40h)
    expect(adminSum.body.data.oldestWaitingHours).toBeLessThanOrEqual(11);
    expect(adminSum.body.data.oldestWaitingHours).toBeGreaterThanOrEqual(9);
  });
});
