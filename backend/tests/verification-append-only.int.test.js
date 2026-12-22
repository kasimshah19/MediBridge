import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_append_only_987654321012';
process.env.QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'test_qr_secret_append_only_987654321';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Donation from '../src/models/Donation.js';
import Medicine from '../src/models/Medicine.js';
import Verification from '../src/models/Verification.js';
import AuditLog from '../src/models/AuditLog.js';
import { runConsistencyCheck } from '../scripts/consistencyCheck.js';
import { DONATION_STATUS, MEDICINE_STATUS, ROLES, APPROVAL_STATUS, AUDIT_ACTIONS } from '../src/config/constants.js';
import env from '../src/config/env.js';

let replSet;
let donor;
let pharmacist;
let admin;
let pharmToken;
let adminToken;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_append_only_test' },
  });
  await mongoose.connect(replSet.getUri('medibridge_append_only_test'));
  await Promise.all([Donation.syncIndexes(), Medicine.syncIndexes(), Verification.syncIndexes()]);

  const hash = await bcrypt.hash('TestPass@123', 6);
  donor = await User.create({
    name: 'Append Donor',
    email: 'append.donor@example.com',
    phone: '9000000201',
    passwordHash: hash,
    role: ROLES.DONOR,
    accountStatus: 'active',
    city: 'Dhule',
  });
  pharmacist = await User.create({
    name: 'Append Pharmacist',
    email: 'append.pharm@example.com',
    phone: '9000000202',
    passwordHash: hash,
    role: ROLES.PHARMACIST,
    accountStatus: 'active',
    approvalStatus: APPROVAL_STATUS.APPROVED,
    licenseNumber: 'MH-PH-AO01',
    pharmacyName: 'Append Care',
  });
  admin = await User.create({
    name: 'Append Admin',
    email: 'append.admin@example.com',
    phone: '9000000203',
    passwordHash: hash,
    role: ROLES.ADMIN,
    accountStatus: 'active',
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });
  pharmToken = jwt.sign({ id: pharmacist._id }, env.JWT_SECRET, { expiresIn: '1h' });
  adminToken = jwt.sign({ id: admin._id }, env.JWT_SECRET, { expiresIn: '1h' });
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
    Verification.collection.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);
});

describe('Append-Only Verification Safety & Concurrent Decisions', () => {
  test('Verification model blocks updateOne and findByIdAndDelete', async () => {
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-IMM-01',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt: new Date(),
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      batchNumber: 'IMM1',
      expiryDate: new Date(Date.now() + 300 * 86400000),
      quantity: 2,
      status: MEDICINE_STATUS.PENDING,
    });
    const v = await Verification.create({
      medicineId: med._id,
      donationId: don._id,
      pharmacistId: pharmacist._id,
      decision: 'approved',
      checklist: {
        packagingIntact: true,
        batchReadable: true,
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
        packagingCondition: 'sealed',
      },
      round: 1,
    });

    await expect(Verification.findByIdAndDelete(v._id)).rejects.toThrow(/append-only/i);
    await expect(Verification.updateOne({ _id: v._id }, { $set: { reason: 'tamper' } })).rejects.toThrow(/append-only/i);
    await expect(Verification.findByIdAndUpdate(v._id, { $set: { reason: 'tamper' } })).rejects.toThrow(/append-only/i);
    await expect(Verification.replaceOne({ _id: v._id }, { reason: 'tamper' })).rejects.toThrow(/append-only/i);

    v.reason = 'tamper-save';
    await expect(v.save()).rejects.toThrow(/append-only/i);
  });

  test('Conflict of interest: pharmacist cannot claim or decide their own donation', async () => {
    const ownDon = await Donation.create({
      donorId: pharmacist._id,
      donationCode: 'DON-COI-01',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt: new Date(),
      review: {
        claimedBy: pharmacist._id,
        claimedAt: new Date(),
        claimExpiresAt: new Date(Date.now() + 3600000),
      },
    });
    const ownMed = await Medicine.create({
      donationId: ownDon._id,
      donorId: pharmacist._id,
      medicineId: 'MED-COI-0001',
      name: 'Cetirizine 10mg',
      batchNumber: 'COI1',
      expiryDate: new Date(Date.now() + 365 * 86400000),
      quantity: 2,
      status: MEDICINE_STATUS.PENDING,
    });

    const claimRes = await request(app)
      .post(`/api/verification/donations/${ownDon._id}/claim`)
      .set('Authorization', `Bearer ${pharmToken}`)
      .send();
    expect(claimRes.status).toBe(403);
    expect(claimRes.body.message).toMatch(/conflict of interest/i);

    const decideRes = await request(app)
      .post(`/api/verification/items/${ownMed._id}/decision`)
      .set('Authorization', `Bearer ${pharmToken}`)
      .send({
        decision: 'approved',
        checklist: {
          packagingIntact: true,
          batchReadable: true,
          expiryValid: true,
          storageReliable: true,
          authenticityEstablished: true,
          policyEligible: true,
        },
      });
    expect(decideRes.status).toBe(403);
    expect(decideRes.body.message).toMatch(/conflict of interest/i);
  });

  test('Blocking or suspending a pharmacist releases review.claimedBy without altering status and writes audit log', async () => {
    const hash = await bcrypt.hash('TestPass@123', 6);
    const tempPharm = await User.create({
      name: 'Temp Pharm',
      email: 'temp.pharm@example.com',
      phone: '9000000299',
      passwordHash: hash,
      role: ROLES.PHARMACIST,
      accountStatus: 'active',
      approvalStatus: APPROVAL_STATUS.APPROVED,
      licenseNumber: 'MH-PH-TMP1',
      pharmacyName: 'Temp Care',
    });

    const donBlocked = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-BLK-01',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt: new Date(),
      review: {
        claimedBy: tempPharm._id,
        claimedAt: new Date(),
        claimExpiresAt: new Date(Date.now() + 3600000),
      },
    });

    const suspRes = await request(app)
      .patch(`/api/admin/users/${tempPharm._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'suspend', reason: 'License verification pending audit' });
    expect(suspRes.status).toBe(200);

    const afterSusp = await Donation.findById(donBlocked._id);
    expect(afterSusp.status).toBe(DONATION_STATUS.UNDER_VERIFICATION);
    expect(afterSusp.review.claimedBy).toBeNull();

    const releaseAudit = await AuditLog.findOne({ action: AUDIT_ACTIONS.VERIFICATION_ADMIN_FORCE_RELEASE });
    expect(releaseAudit).toBeTruthy();

    await User.deleteOne({ _id: tempPharm._id });
  });

  test('Consistency check flags ORPHAN_VERIFIED_MEDICINE when a pharmacist-decided item lacks Verification record', async () => {
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-ORPH-01',
      status: DONATION_STATUS.APPROVED,
      submittedAt: new Date(),
    });
    await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-ORPH-0001',
      name: 'Ibuprofen 400mg',
      batchNumber: 'ORPH1',
      expiryDate: new Date(Date.now() + 300 * 86400000),
      quantity: 2,
      status: MEDICINE_STATUS.APPROVED,
    });

    const report = await runConsistencyCheck({ uri: replSet.getUri('medibridge_append_only_test') });
    expect(report.ok).toBe(false);
    expect(report.anomalies.some((a) => a.rule === 'ORPHAN_VERIFIED_MEDICINE')).toBe(true);
  });

  test('Parallel concurrent decisions yield strictly 1 success, 409 conflicts, and 1 append-only Verification record', async () => {
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-CONC-01',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt: new Date(),
      review: {
        claimedBy: pharmacist._id,
        claimedAt: new Date(),
        claimExpiresAt: new Date(Date.now() + 3600000),
      },
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-CONC-0001',
      name: 'Metformin 500mg',
      batchNumber: 'CONC1',
      expiryDate: new Date(Date.now() + 365 * 86400000),
      quantity: 3,
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      photos: [{ originalName: 'strip.jpg', storedName: 'strip.jpg', mimeType: 'image/jpeg', size: 1024 }],
      status: MEDICINE_STATUS.PENDING,
      version: 0,
    });
    don.items = [med._id];
    await don.save();

    const payload = {
      decision: 'approved',
      checklist: {
        packagingIntact: true,
        batchReadable: true,
        expiryValid: true,
        storageReliable: true,
        authenticityEstablished: true,
        policyEligible: true,
      },
    };

    const responses = await Promise.all([
      request(app).post(`/api/verification/items/${med._id}/decision`).set('Authorization', `Bearer ${pharmToken}`).send(payload),
      request(app).post(`/api/verification/items/${med._id}/decision`).set('Authorization', `Bearer ${pharmToken}`).send(payload),
      request(app).post(`/api/verification/items/${med._id}/decision`).set('Authorization', `Bearer ${pharmToken}`).send(payload),
    ]);

    const okCount = responses.filter((r) => r.status === 200).length;
    const conflictCount = responses.filter((r) => r.status === 409).length;
    expect(okCount).toBe(1);
    expect(conflictCount).toBe(2);

    const verifRows = await Verification.find({ medicineId: med._id });
    expect(verifRows).toHaveLength(1);
  });
});
