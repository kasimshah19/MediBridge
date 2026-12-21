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
import { DONATION_STATUS, MEDICINE_STATUS, ROLES, APPROVAL_STATUS } from '../src/config/constants.js';
import env from '../src/config/env.js';

let replSet;
let donor;
let pharmacist;
let pharmToken;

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
  pharmToken = jwt.sign({ id: pharmacist._id }, env.JWT_SECRET, { expiresIn: '1h' });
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
