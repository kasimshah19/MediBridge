import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_appeal_int_987654321012';
process.env.QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'test_qr_secret_appeal_int_987654321';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Donation from '../src/models/Donation.js';
import Medicine from '../src/models/Medicine.js';
import Verification from '../src/models/Verification.js';
import VerificationAppeal from '../src/models/VerificationAppeal.js';
import env from '../src/config/env.js';
import {
  ROLES,
  APPROVAL_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  REJECTION_REASON_CODES,
  REJECTION_SOURCES,
  APPEAL_STATUSES,
  SCREENING_CODES,
  STORAGE_CONDITION,
  VERIFICATION_DECISION,
} from '../src/config/constants.js';

let replSet;
let admin;
let pharmacist;
let donor;
let otherDonor;
let adminToken;
let pharmToken;
let donorToken;
let otherDonorToken;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_appeal_test' },
  });
  await mongoose.connect(replSet.getUri('medibridge_appeal_test'));
  await Promise.all([
    Donation.syncIndexes(),
    Medicine.syncIndexes(),
    Verification.syncIndexes(),
    VerificationAppeal.syncIndexes(),
  ]);

  const hash = await bcrypt.hash('TestPass@123', 6);
  admin = await User.create({
    name: 'Appeal Admin',
    firstName: 'Admin',
    email: 'admin.appeal@test.com',
    phone: '9876543301',
    passwordHash: hash,
    role: ROLES.ADMIN,
    approvalStatus: APPROVAL_STATUS.APPROVED,
    accountStatus: 'active',
  });

  pharmacist = await User.create({
    name: 'Appeal Pharm',
    firstName: 'Pharm',
    email: 'pharm.appeal@test.com',
    phone: '9876543302',
    passwordHash: hash,
    role: ROLES.PHARMACIST,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  donor = await User.create({
    name: 'Appeal Donor',
    firstName: 'DonorOne',
    email: 'donor.appeal@test.com',
    phone: '9876543303',
    passwordHash: hash,
    role: ROLES.DONOR,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  otherDonor = await User.create({
    name: 'Other Donor',
    firstName: 'Other',
    email: 'other.appeal@test.com',
    phone: '9876543304',
    passwordHash: hash,
    role: ROLES.DONOR,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  adminToken = jwt.sign({ id: admin._id, role: ROLES.ADMIN }, env.JWT_SECRET, { expiresIn: '1h' });
  pharmToken = jwt.sign({ id: pharmacist._id, role: ROLES.PHARMACIST }, env.JWT_SECRET, { expiresIn: '1h' });
  donorToken = jwt.sign({ id: donor._id, role: ROLES.DONOR }, env.JWT_SECRET, { expiresIn: '1h' });
  otherDonorToken = jwt.sign({ id: otherDonor._id, role: ROLES.DONOR }, env.JWT_SECRET, { expiresIn: '1h' });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
    Verification.collection.deleteMany({}),
    VerificationAppeal.collection.deleteMany({}),
  ]);
});

describe('Verification Appeal Governance Tests', () => {
  const createRejectedFixture = async ({
    rejectionSource = REJECTION_SOURCES.PHARMACIST,
    reasonCode = REJECTION_REASON_CODES.BATCH_UNVERIFIABLE,
    packagingCondition = 'sealed',
    storageCondition = STORAGE_CONDITION.ROOM_TEMPERATURE,
    daysUntilExpiry = 200,
    decidedDaysAgo = 2,
    screeningReasons = [],
  } = {}) => {
    const now = new Date();
    const decidedAt = new Date(now.getTime() - decidedDaysAgo * 86400000);
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: `DON-APP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      status: DONATION_STATUS.REJECTED,
      submittedAt: new Date(now.getTime() - 5 * 86400000),
      pickupAddress: { line1: 'Private Secret Addr', city: 'Nagpur' },
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: `MED-APP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      name: 'Cetirizine 10mg',
      batchNumber: 'CET123',
      expiryDate: new Date(now.getTime() + daysUntilExpiry * 86400000),
      quantity: 2,
      packagingCondition,
      storageCondition,
      status: MEDICINE_STATUS.REJECTED,
      rejectionSource,
      screening: { status: rejectionSource === REJECTION_SOURCES.AUTO_SCREENING ? 'rejected' : 'passed', reasons: screeningReasons },
    });
    const v = await Verification.create({
      medicineId: med._id,
      donationId: don._id,
      pharmacistId: pharmacist._id,
      decision: VERIFICATION_DECISION.REJECTED,
      reasonCode,
      reason: 'Clinical verification rejection note.',
      checklist: {
        packagingIntact: true,
        batchReadable: false,
        expiryValid: true,
        storageReliable: true,
        authenticityEstablished: true,
        policyEligible: true,
      },
      snapshot: {
        name: med.name,
        batchNumber: med.batchNumber,
        expiryDate: med.expiryDate,
        quantity: med.quantity,
        packagingCondition: med.packagingCondition,
      },
      verifiedAt: decidedAt,
      round: 1,
    });
    med.verificationState = { latestVerificationId: v._id, lastDecisionAt: decidedAt, round: 1 };
    await med.save();
    don.items = [med._id];
    await don.save();
    return { don, med, v };
  };

  test('Donor submits eligible appeal once, admin marks reapproval_eligible, medicine remains rejected & never approved', async () => {
    const { don, med } = await createRejectedFixture();
    const validReason = 'The batch number is actually printed clearly on the reverse foil photo I uploaded.';

    // 1. Authorization matrix: other donor 403, pharmacist 403
    const otherRes = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${otherDonorToken}`)
      .send({ reason: validReason });
    expect(otherRes.status).toBe(403);

    const pharmRes = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${pharmToken}`)
      .send({ reason: validReason });
    expect(pharmRes.status).toBe(403);

    // 2. Owner donor submits appeal -> 201
    const submitRes = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason: validReason });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.status).toBe(APPEAL_STATUSES.REQUESTED);
    const appealId = submitRes.body.data._id;

    // 3. Duplicate appeal for same item -> 409
    const dupRes = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason: validReason });
    expect(dupRes.status).toBe(409);

    // 4. Donor & admin GET verification appeal views (no PII leak on admin list)
    const adminList = await request(app)
      .get('/api/admin/verification/appeals')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.appeals).toHaveLength(1);
    expect(JSON.stringify(adminList.body.data.appeals)).not.toContain('donor.appeal@test.com');
    expect(JSON.stringify(adminList.body.data.appeals)).not.toContain('9876543303');

    // 5. Admin CANNOT set outcome to 'approved' -> 422/400 validation failure
    const illegalApprove = await request(app)
      .patch(`/api/admin/verification/appeals/${appealId}/eligibility`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'approved', note: 'Attempt to approve directly' });
    expect(illegalApprove.status).toBeGreaterThanOrEqual(400);

    // 6. Admin marks strictly reapproval_eligible -> 200, medicine stays rejected!
    const eligRes = await request(app)
      .patch(`/api/admin/verification/appeals/${appealId}/eligibility`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        outcome: APPEAL_STATUSES.REAPPROVAL_ELIGIBLE,
        note: 'Donor is eligible to resubmit with a clear reverse-foil batch photo.',
      });
    expect(eligRes.status).toBe(200);
    expect(eligRes.body.data.status).toBe(APPEAL_STATUSES.REAPPROVAL_ELIGIBLE);
    expect(eligRes.body.data.history).toHaveLength(2);

    const reloadedMed = await Medicine.findById(med._id);
    const reloadedDon = await Donation.findById(don._id);
    expect(reloadedMed.status).toBe(MEDICINE_STATUS.REJECTED);
    expect(reloadedDon.status).toBe(DONATION_STATUS.REJECTED);
  });

  test('Blocks hard exclusions, auto-screening rejections, and expired 14-day windows', async () => {
    const reason = 'Please reconsider my medicine rejection under eligibility review rules.';

    const autoRejected = await createRejectedFixture({ rejectionSource: REJECTION_SOURCES.AUTO_SCREENING });
    const r1 = await request(app)
      .post(`/api/donations/${autoRejected.don._id}/items/${autoRejected.med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason });
    expect(r1.status).toBe(409);

    const shortExpiry = await createRejectedFixture({ daysUntilExpiry: 40 });
    const r2 = await request(app)
      .post(`/api/donations/${shortExpiry.don._id}/items/${shortExpiry.med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason });
    expect(r2.status).toBe(409);

    const tampered = await createRejectedFixture({
      reasonCode: REJECTION_REASON_CODES.SUSPECTED_COUNTERFEIT_OR_TAMPERED,
    });
    const r3 = await request(app)
      .post(`/api/donations/${tampered.don._id}/items/${tampered.med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason });
    expect(r3.status).toBe(409);

    const unsealed = await createRejectedFixture({ packagingCondition: 'opened' });
    const r4 = await request(app)
      .post(`/api/donations/${unsealed.don._id}/items/${unsealed.med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason });
    expect(r4.status).toBe(409);

    const tooOld = await createRejectedFixture({ decidedDaysAgo: 20 });
    const r5 = await request(app)
      .post(`/api/donations/${tooOld.don._id}/items/${tooOld.med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason });
    expect(r5.status).toBe(409);

    const coldChain = await createRejectedFixture({
      storageCondition: STORAGE_CONDITION.REFRIGERATED,
      screeningReasons: [{ code: SCREENING_CODES.COLD_CHAIN_NOT_ACCEPTED, message: 'Cold-chain' }],
    });
    const r6 = await request(app)
      .post(`/api/donations/${coldChain.don._id}/items/${coldChain.med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason });
    expect(r6.status).toBe(409);
  });

  test('Rejects PII (phone/email) with 422, rejects >500 chars with 400, and supports under_review -> closed_ineligible without status change', async () => {
    const { don, med } = await createRejectedFixture();

    const piiRes = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason: 'Please call me back on 9876543210 regarding this rejected medicine item.' });
    expect(piiRes.status).toBe(422);

    const longRes = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason: 'x'.repeat(501) });
    expect(longRes.status).toBe(400);

    const okSubmit = await request(app)
      .post(`/api/donations/${don._id}/items/${med._id}/appeal`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reasonText: 'Submitted additional clarity on the manufacturer foil batch stamp.' });
    expect(okSubmit.status).toBe(201);
    const appealId = okSubmit.body.data._id;

    const underReviewRes = await request(app)
      .patch(`/api/admin/verification/appeals/${appealId}/eligibility`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        outcome: APPEAL_STATUSES.UNDER_REVIEW,
        note: 'Inspecting submitted appeal details against policy.',
      });
    expect(underReviewRes.status).toBe(200);
    expect(underReviewRes.body.data.status).toBe(APPEAL_STATUSES.UNDER_REVIEW);

    const closedRes = await request(app)
      .patch(`/api/admin/verification/appeals/${appealId}/eligibility`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        outcome: APPEAL_STATUSES.CLOSED_INELIGIBLE,
        note: 'Packaging evidence did not meet shelf-life legibility policy.',
      });
    expect(closedRes.status).toBe(200);
    expect(closedRes.body.data.status).toBe(APPEAL_STATUSES.CLOSED_INELIGIBLE);
    expect(closedRes.body.data.history).toHaveLength(3);

    const reloadedMed = await Medicine.findById(med._id);
    expect(reloadedMed.status).toBe(MEDICINE_STATUS.REJECTED);
  });
});
