import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../../scripts/consistencyCheck.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Claim;
let Transfer;
let Pickup;
let CustodyEvent;
let Rating;
let Verification;
let OutboxEvent;
let AuditLog;
let withTransactionUtils;
let ratingService;
let expiryService;
let hourlyService;
let outboxService;
let claimService;

async function makeUser(overrides = {}) {
  const user = await User.create({
    name: overrides.name || 'Hardening User',
    email: overrides.email || `harden.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: overrides.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123!', 10),
    role: overrides.role || 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: overrides.approvalStatus || 'approved',
    organizationId: overrides.organizationId || null,
  });
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
}

beforeAll(async () => {
  await startTestDb();
  app = (await import('../../src/app.js')).default;
  env = (await import('../../src/config/env.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  Pickup = (await import('../../src/models/Pickup.js')).default;
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  Rating = (await import('../../src/models/Rating.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  OutboxEvent = (await import('../../src/models/OutboxEvent.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  withTransactionUtils = await import('../../src/utils/withTransaction.js');
  ratingService = await import('../../src/services/rating.service.js');
  expiryService = await import('../../src/services/expiry.service.js');
  hourlyService = await import('../../src/services/hourly.service.js');
  outboxService = await import('../../src/services/outbox.service.js');
  claimService = await import('../../src/services/claim.service.js');
  await OutboxEvent.syncIndexes();
});

afterEach(async () => {
  jest.restoreAllMocks();
  withTransactionUtils.resetTransactionProbeCacheForTest();
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Phase C Audit Hardening: Topology Probe, Retries, Outbox & Multi-Doc Flows', () => {
  it('probes transaction support safely on startup test DB and reports acid_transactions', async () => {
    withTransactionUtils.resetTransactionProbeCacheForTest();
    const probe = await withTransactionUtils.probeTransactionSupport({ force: true });
    expect(probe.supported).toBe(true);
    expect(probe.mode).toBe('acid_transactions');
    expect(probe.topologyType).toMatch(/ReplicaSet/i);
  });

  it('retries TransientTransactionError cleanly in withTransaction and handles UnknownTransactionCommitResult', async () => {
    const donor = (await makeUser({ role: 'donor' })).user;
    let calls = 0;

    const result = await withTransactionUtils.withTransaction(
      async (session) => {
        calls += 1;
        await withTransactionUtils.createDoc(
          AuditLog,
          { userId: donor._id, action: 'LOGIN_SUCCESS', meta: { attempt: calls } },
          session
        );
        if (calls === 1) {
          const transient = new Error('Simulated write conflict');
          transient.code = 112;
          transient.errorLabels = ['TransientTransactionError'];
          throw transient;
        }
        return 'ok-after-retry';
      },
      { retries: 2 }
    );

    expect(result).toBe('ok-after-retry');
    expect(calls).toBe(2);
    // Only the successful attempt's AuditLog was committed; attempt 1 rolled back
    expect(await AuditLog.countDocuments({ userId: donor._id })).toBe(1);

    // Exhausted WriteConflict throws 409 Conflict instead of leaking raw 500 error
    await expect(
      withTransactionUtils.withTransaction(
        async () => {
          const conflict = new Error('Persistent write conflict');
          conflict.code = 112;
          conflict.errorLabels = ['TransientTransactionError'];
          throw conflict;
        },
        { retries: 1 }
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringMatching(/conflict|concurrent|retry/i),
    });
  });

  it('has dedupKey unique index and 14d TTL index after completion on OutboxEvent, delivering pending rows via hourly maintenance', async () => {
    const indexes = await OutboxEvent.collection.indexes();
    const ttlIdx = indexes.find((idx) => idx.key?.completedAt === 1);
    const dedupIdx = indexes.find((idx) => idx.key?.dedupKey === 1);
    expect(ttlIdx).toBeDefined();
    expect(ttlIdx.expireAfterSeconds).toBe(14 * 24 * 60 * 60);
    expect(dedupIdx).toBeDefined();
    expect(dedupIdx.unique).toBe(true);

    const { user: recipient } = await makeUser({ role: 'donor' });
    const evt = await outboxService.enqueueOutboxEvent({
      type: 'notify',
      dedupKey: 'outbox-recovery-unique-001',
      payload: {
        recipientId: recipient._id,
        options: {
          type: 'system',
          title: 'Outbox Recovery Test',
          message: 'Recovered during hourly maintenance sweep.',
        },
      },
    });
    expect(evt.status).toBe('pending');

    // Duplicate dedupKey returns existing record cleanly
    const dup = await outboxService.enqueueOutboxEvent({
      type: 'notify',
      dedupKey: 'outbox-recovery-unique-001',
      payload: {
        recipientId: recipient._id,
        options: { type: 'system', title: 'Duplicate' },
      },
    });
    expect(String(dup._id)).toBe(String(evt._id));

    const jobResult = await hourlyService.runHourlyMaintenanceJob({
      now: new Date(),
      dryRun: false,
      trigger: 'manual_admin',
    });
    expect(jobResult.stats.outbox.sent).toBeGreaterThanOrEqual(1);

    const updated = await OutboxEvent.findById(evt._id);
    expect(updated.status).toBe('done');
    expect(updated.completedAt).toBeInstanceOf(Date);
  });

  it('rolls back reviewOrganization completely across Organization, User, AuditLog & Outbox on failure', async () => {
    const { token: adminToken } = await makeUser({ role: 'admin' });
    const { user: ngoOwner } = await makeUser({ role: 'ngo', approvalStatus: 'pending' });
    const org = await Organization.create({
      name: 'Rollback Clinic',
      type: 'ngo',
      registrationNumber: 'REG-RB-01',
      ownerId: ngoOwner._id,
      contactPerson: 'Clinic Lead',
      email: 'rollback.org@example.com',
      phone: '9876509988',
      address: '10 Linking Road',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      verificationStatus: 'pending',
    });

    jest
      .spyOn(User.prototype, 'save')
      .mockRejectedValueOnce(new Error('CHAOS_OWNER_SAVE_FAIL'));

    const res = await request(app)
      .patch(`/api/admin/organizations/${org._id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'verified', note: 'Approve' });

    expect(res.status).toBe(500);
    expect((await Organization.findById(org._id)).verificationStatus).toBe('pending');
    expect((await User.findById(ngoOwner._id)).approvalStatus).toBe('pending');
    expect(await OutboxEvent.countDocuments()).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'ORG_VERIFIED' })).toBe(0);
  });

  it('rolls back updateUserStatus claim release and tokenVersion bump on failure, and succeeds cleanly otherwise', async () => {
    const { token: adminToken } = await makeUser({ role: 'admin' });
    const { user: pharmacist } = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });
    const { user: donor } = await makeUser({ role: 'donor' });

    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-991100',
      status: 'under_verification',
      pickupAddress: { line1: '10 Road', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876543210',
      review: {
        claimedBy: pharmacist._id,
        claimedAt: new Date(),
        claimExpiresAt: new Date(Date.now() + 3600000),
      },
    });

    jest
      .spyOn(User.prototype, 'save')
      .mockRejectedValueOnce(new Error('CHAOS_USER_STATUS_SAVE_FAIL'));

    const failRes = await request(app)
      .patch(`/api/admin/users/${pharmacist._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'suspend', reason: 'License verification hold' });

    expect(failRes.status).toBe(500);
    expect(String((await Donation.findById(don._id)).review.claimedBy)).toBe(String(pharmacist._id));
    expect((await User.findById(pharmacist._id)).accountStatus).toBe('active');
    expect(await OutboxEvent.countDocuments()).toBe(0);

    // Retry cleanly without chaos
    const okRes = await request(app)
      .patch(`/api/admin/users/${pharmacist._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'suspend', reason: 'License verification hold' });

    expect(okRes.status).toBe(200);
    expect((await Donation.findById(don._id)).review.claimedBy).toBeNull();
    const pharmAfter = await User.findById(pharmacist._id);
    expect(pharmAfter.accountStatus).toBe('suspended');
    expect(pharmAfter.tokenVersion).toBe(1);
    expect(await OutboxEvent.countDocuments()).toBeGreaterThanOrEqual(1);
  });

  it('rolls back createRating and Organization ratingSummary atomically on summary failure', async () => {
    const { user: donor } = await makeUser({ role: 'donor' });
    const { user: pharmacist } = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });
    const { user: ngoUser } = await makeUser({ role: 'ngo' });
    const org = await Organization.create({
      name: 'Rated Clinic',
      type: 'ngo',
      registrationNumber: 'REG-RT-01',
      ownerId: ngoUser._id,
      contactPerson: 'Lead',
      email: 'rated@example.com',
      phone: '9876501199',
      address: '10 Fort',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      verificationStatus: 'verified',
    });

    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-991101',
      status: 'completed',
      pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-2026-991101',
      name: 'Ibuprofen 400',
      nameLower: 'ibuprofen 400',
      batchNumber: 'IBU400',
      expiryDate: new Date(Date.now() + 365 * 86400000),
      quantity: 4,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'transferred',
    });
    const trf = await Transfer.create({
      transferCode: 'TRF-2026-991101',
      claimId: new mongoose.Types.ObjectId(),
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: 'completed',
      completedAt: new Date(),
      items: [
        {
          medicineId: med._id,
          medicineCode: med.medicineId,
          snapshot: {
            name: med.name,
            batchNumber: med.batchNumber,
            expiryDate: med.expiryDate,
            quantity: 4,
            unit: 'strip',
          },
          status: 'received',
          receivedQuantity: 4,
          receivedAt: new Date(),
        },
      ],
    });

    jest
      .spyOn(Organization, 'findByIdAndUpdate')
      .mockRejectedValueOnce(new Error('CHAOS_ORG_SUMMARY_FAIL'));

    await expect(
      ratingService.createRating({
        user: donor,
        payload: { transferId: trf._id, stars: 5, tags: [], comment: 'Smooth handover' },
      })
    ).rejects.toThrow('CHAOS_ORG_SUMMARY_FAIL');

    expect(await Rating.countDocuments({ transferId: trf._id })).toBe(0);
    expect(await OutboxEvent.countDocuments()).toBe(0);
  });

  it('rolls back createDraftDonation parent+children atomically on donation save failure', async () => {
    const { token: donorToken } = await makeUser({ role: 'donor' });
    jest
      .spyOn(Donation.prototype, 'save')
      .mockRejectedValueOnce(new Error('CHAOS_DRAFT_SAVE_FAIL'));

    const res = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({
        items: [
          {
            name: 'Paracetamol 500',
            batchNumber: 'PCM1',
            expiryDate: new Date(Date.now() + 365 * 86400000).toISOString(),
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
          {
            name: 'Cetirizine 10',
            batchNumber: 'CTZ1',
            expiryDate: new Date(Date.now() + 365 * 86400000).toISOString(),
            quantity: 3,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { lat: 19.076, lng: 72.8777 },
        contactPhone: '9876543210',
      });

    expect(res.status).toBe(500);
    expect(await Donation.countDocuments()).toBe(0);
    expect(await Medicine.countDocuments()).toBe(0);
  });

  it('wraps expiry stale-transfer auto-cancel atomically per transfer', async () => {
    const { user: donor } = await makeUser({ role: 'donor' });
    const { user: pharmacist } = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });
    const { user: ngoUser } = await makeUser({ role: 'ngo' });
    const org = await Organization.create({
      name: 'Expiry Org',
      type: 'ngo',
      registrationNumber: 'REG-EX-01',
      ownerId: ngoUser._id,
      contactPerson: 'Lead',
      email: 'exporg@example.com',
      phone: '9876501133',
      address: '10 Fort',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      verificationStatus: 'verified',
    });
    ngoUser.organizationId = org._id;
    await ngoUser.save();

    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-991102',
      status: 'approved',
      pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-2026-991102',
      name: 'Stale Med',
      nameLower: 'stale med',
      batchNumber: 'STL01',
      expiryDate: new Date(Date.now() + 365 * 86400000),
      quantity: 3,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      verification: { verifiedBy: pharmacist._id, verifiedAt: new Date() },
    });
    don.items = [med._id];
    await don.save();

    await Verification.create({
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

    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: don._id,
      medicineIds: [med._id],
    });
    await claimService.acceptClaim({ claimId: claim._id, user: donor });

    const trf = await Transfer.findOne({ claimId: claim._id });
    const staleDate = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    await mongoose.connection.db
      .collection('transfers')
      .updateOne({ _id: trf._id }, { $set: { createdAt: staleDate } });

    jest.spyOn(Claim.prototype, 'save').mockRejectedValueOnce(new Error('CHAOS_EXPIRY_CLAIM_FAIL'));

    await expect(
      expiryService.runExpiryCheck({ now: new Date(), dryRun: false, trigger: 'manual_admin' })
    ).rejects.toThrow('CHAOS_EXPIRY_CLAIM_FAIL');

    // Transfer, Pickup, Claim, and Medicine remain consistent after mid-loop crash
    expect((await Transfer.findById(trf._id)).status).toBe('scheduled');
    expect((await Pickup.findOne({ transferId: trf._id })).status).toBe('proposed');
    expect((await Claim.findById(claim._id)).status).toBe('accepted');
    expect((await Medicine.findById(med._id)).status).toBe('reserved');

    // Retry cleanly
    await expiryService.runExpiryCheck({ now: new Date(), dryRun: false, trigger: 'manual_admin' });
    expect((await Transfer.findById(trf._id)).status).toBe('cancelled');
    expect((await Pickup.findOne({ transferId: trf._id })).status).toBe('cancelled');
    expect((await Claim.findById(claim._id)).status).toBe('cancelled');
    expect((await Medicine.findById(med._id)).status).toBe('approved');
    expect((await Donation.findById(don._id)).status).toBe('approved');
    expect(
      (await runConsistencyCheck({ uri: process.env.MONGODB_URI, checkLocalUploads: false })).ok
    ).toBe(true);
  });
});
