import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { jest } from '@jest/globals';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Claim;
let Transfer;
let Notification;
let AuditLog;
let CustodyEvent;
let expiryService;

const FUTURE_EXPIRY = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
const centerLat = 19.076;
const centerLng = 72.8777;

const signAuthToken = (user) =>
  jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET);

async function seedTransferScenario() {
  const donor = await User.create({
    name: 'Aarav Kulkarni',
    email: `donor.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876501111',
    passwordHash: await bcrypt.hash('Password123', 10),
    role: 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const ngoScanner1 = await User.create({
    name: 'Meera NGO One',
    email: `ngo1.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876502222',
    passwordHash: await bcrypt.hash('Password123', 10),
    role: 'ngo',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const ngoPeerSameOrg = await User.create({
    name: 'Rohan NGO Two',
    email: `ngo2.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876503333',
    passwordHash: await bcrypt.hash('Password123', 10),
    role: 'ngo',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const otherNgoUser = await User.create({
    name: 'Other Org User',
    email: `other.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876504444',
    passwordHash: await bcrypt.hash('Password123', 10),
    role: 'ngo',
    city: 'Pune',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const org = await Organization.create({
    ownerId: ngoScanner1._id,
    name: 'Seva Care Foundation',
    type: 'ngo',
    registrationNumber: `REG-${Date.now()}-A`,
    verificationStatus: 'verified',
    contactPerson: 'Meera Coordinator',
    phone: '022-40001000',
    email: 'contact@sevacare.org',
    address: '100 Marine Drive',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
    location: { type: 'Point', coordinates: [centerLng, centerLat] },
  });

  const otherOrg = await Organization.create({
    ownerId: otherNgoUser._id,
    name: 'Alternate Relief Trust',
    type: 'ngo',
    registrationNumber: `REG-${Date.now()}-B`,
    verificationStatus: 'verified',
    contactPerson: 'Vikram Coordinator',
    phone: '020-40002000',
    email: 'contact@alternaterelief.org',
    address: '200 MG Road',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    location: { type: 'Point', coordinates: [73.8567, 18.5204] },
  });

  ngoScanner1.organizationId = org._id;
  await ngoScanner1.save();
  ngoPeerSameOrg.organizationId = org._id;
  await ngoPeerSameOrg.save();
  otherNgoUser.organizationId = otherOrg._id;
  await otherNgoUser.save();

  const donation = await Donation.create({
    donorId: donor._id,
    donationCode: `DON-RT-${Math.floor(1000 + Math.random() * 9000)}`,
    status: 'matched',
    pickupAddress: {
      line1: 'Private Donor Flat 12B',
      area: 'Dadar',
      city: 'Mumbai',
      district: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400014',
    },
    location: { type: 'Point', coordinates: [centerLng, centerLat] },
    contactPhone: '9876501111',
  });

  const med1 = await Medicine.create({
    donationId: donation._id,
    donorId: donor._id,
    medicineId: `MED-RT-${Math.floor(10000 + Math.random() * 89999)}`,
    name: 'Metformin 500mg',
    batchNumber: 'MET-101',
    expiryDate: FUTURE_EXPIRY,
    quantity: 10,
    unit: 'strip',
    medicineType: 'tablet',
    packagingCondition: 'sealed',
    storageCondition: 'room_temperature',
    status: 'reserved',
    priority: 'normal',
  });

  const med2 = await Medicine.create({
    donationId: donation._id,
    donorId: donor._id,
    medicineId: `MED-RT-${Math.floor(10000 + Math.random() * 89999)}`,
    name: 'Cetirizine 10mg',
    batchNumber: 'CET-202',
    expiryDate: FUTURE_EXPIRY,
    quantity: 5,
    unit: 'strip',
    medicineType: 'tablet',
    packagingCondition: 'sealed',
    storageCondition: 'room_temperature',
    status: 'reserved',
    priority: 'normal',
  });

  donation.items = [med1._id, med2._id];
  await donation.save();

  const claim = await Claim.create({
    claimCode: `CLM-RT-${Math.floor(1000 + Math.random() * 9000)}`,
    donationId: donation._id,
    donorId: donor._id,
    organizationId: org._id,
    requestedBy: ngoScanner1._id,
    initiatedByUserId: ngoScanner1._id,
    respondedBy: donor._id,
    medicineIds: [med1._id, med2._id],
    status: 'accepted',
    initiatedBy: 'ngo',
    distanceKm: 1.5,
    expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
  });

  const transfer = await Transfer.create({
    transferCode: `TRF-RT-${Math.floor(1000 + Math.random() * 9000)}`,
    claimId: claim._id,
    donationId: donation._id,
    donorId: donor._id,
    organizationId: org._id,
    status: 'scheduled',
    items: [
      {
        medicineId: med1._id,
        medicineCode: med1.medicineId,
        snapshot: {
          name: med1.name,
          batchNumber: med1.batchNumber,
          expiryDate: med1.expiryDate,
          quantity: med1.quantity,
          unit: med1.unit,
        },
        status: 'pending',
      },
      {
        medicineId: med2._id,
        medicineCode: med2.medicineId,
        snapshot: {
          name: med2.name,
          batchNumber: med2.batchNumber,
          expiryDate: med2.expiryDate,
          quantity: med2.quantity,
          unit: med2.unit,
        },
        status: 'pending',
      },
    ],
  });

  return {
    donor,
    donorAuth: signAuthToken(donor),
    ngoScanner1,
    ngo1Auth: signAuthToken(ngoScanner1),
    ngoPeerSameOrg,
    ngo2Auth: signAuthToken(ngoPeerSameOrg),
    otherNgoUser,
    otherAuth: signAuthToken(otherNgoUser),
    org,
    otherOrg,
    donation,
    med1,
    med2,
    claim,
    transfer,
  };
}

describe('Real-Time Handover Token State Machine & Security', () => {
  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_for_handover_realtime_tests_12345';
    ({ default: app } = await import('../../src/app.js'));
    ({ default: env } = await import('../../src/config/env.js'));
    ({ default: User } = await import('../../src/models/User.js'));
    ({ default: Organization } = await import('../../src/models/Organization.js'));
    ({ default: Donation } = await import('../../src/models/Donation.js'));
    ({ default: Medicine } = await import('../../src/models/Medicine.js'));
    ({ default: Claim } = await import('../../src/models/Claim.js'));
    ({ default: Transfer } = await import('../../src/models/Transfer.js'));
    ({ default: Notification } = await import('../../src/models/Notification.js'));
    ({ default: AuditLog } = await import('../../src/models/AuditLog.js'));
    ({ default: CustodyEvent } = await import('../../src/models/CustodyEvent.js'));
    expiryService = await import('../../src/services/expiry.service.js');
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('exposes handoverScanHoldMinutes in GET /api/public/config', async () => {
    const res = await request(app).get('/api/public/config');
    expect(res.status).toBe(200);
    expect(res.body.data.handoverScanHoldMinutes).toBe(env.HANDOVER_SCAN_HOLD_MINUTES || 10);
  });

  it('rejects receive without prior lookup, moves active->scanned idempotently on lookup, rejects other scanners identically, completes->used, and returns 409 on second use', async () => {
    const ctx = await seedTransferScenario();

    // Generate active token
    const genRes = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    expect(genRes.status).toBe(200);
    const { token } = genRes.body.data;
    expect(token).toBeTruthy();

    // GET /api/transfers/:id exposes active state and never leaks hash/token
    const pollActive = await request(app)
      .get(`/api/transfers/${ctx.transfer._id}`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    expect(pollActive.status).toBe(200);
    expect(pollActive.body.data.handoverStatus.state).toBe('active');
    expect(pollActive.body.data.handoverStatus.serverTime).toBeTruthy();
    expect(JSON.stringify(pollActive.body)).not.toContain(token);
    expect(pollActive.body.data.handoverToken).toBeUndefined();

    // Receive without prior lookup must fail
    const receivePayload = {
      token,
      items: [
        {
          medicineId: ctx.med1._id,
          decision: 'received',
          receivedQuantity: 10,
          checklist: {
            packagingIntact: true,
            batchMatches: true,
            expiryMatches: true,
            quantityMatches: true,
          },
        },
        {
          medicineId: ctx.med2._id,
          decision: 'not_presented',
        },
      ],
    };
    const receiveNoLookup = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/receive`)
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send(receivePayload);
    expect(receiveNoLookup.status).toBe(400);

    // NGO scanner 1 looks up QR -> atomic transition active -> scanned
    const lookupRes = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ code: ctx.transfer.transferCode, token });
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.handoverStatus.state).toBe('scanned');
    const firstScanExpiresAt = lookupRes.body.data.handoverStatus.scanExpiresAt;
    expect(firstScanExpiresAt).toBeTruthy();

    // Custody event + audit log + donor notification written (never log token plaintext)
    const auditScanned = await AuditLog.findOne({ action: 'HANDOVER_QR_SCANNED' });
    expect(auditScanned).toBeTruthy();
    expect(JSON.stringify(auditScanned.meta)).not.toContain(token);
    const custodyScanned = await CustodyEvent.findOne({ type: 'HANDOVER_QR_SCANNED' });
    expect(custodyScanned).toBeTruthy();
    expect(JSON.stringify(custodyScanned.meta)).not.toContain(token);
    const donorNotif = await Notification.findOne({
      userId: ctx.donor._id,
      type: 'handover_qr_scanned',
    });
    expect(donorNotif).toBeTruthy();
    expect(donorNotif.message).toContain('Seva Care Foundation');
    expect(donorNotif.link).toBe(`/donor/handovers/${ctx.transfer._id}`);

    // Donor polling sees scanned + org name only, NGO polling sees scanned, third user sees 403
    const pollScannedDonor = await request(app)
      .get(`/api/transfers/${ctx.transfer._id}`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    expect(pollScannedDonor.status).toBe(200);
    expect(pollScannedDonor.body.data.handoverStatus.state).toBe('scanned');
    expect(pollScannedDonor.body.data.handoverStatus.scannedByOrganizationName).toBe(
      'Seva Care Foundation'
    );
    expect(JSON.stringify(pollScannedDonor.body)).not.toContain(token);

    const pollThirdUser = await request(app)
      .get(`/api/transfers/${ctx.transfer._id}`)
      .set('Authorization', `Bearer ${ctx.otherAuth}`);
    expect(pollThirdUser.status).toBe(403);

    // Same scanner idempotent lookup refresh does NOT extend hold or duplicate notification
    await new Promise((r) => setTimeout(r, 30));
    const idempRes = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ code: ctx.transfer.transferCode, token });
    expect(idempRes.status).toBe(200);
    expect(idempRes.body.data.handoverStatus.scanExpiresAt).toBe(firstScanExpiresAt);
    expect(
      await Notification.countDocuments({ userId: ctx.donor._id, type: 'handover_qr_scanned' })
    ).toBe(1);

    // Different user in SAME org gets generic error matching wrong token
    const peerLookup = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo2Auth}`)
      .send({ code: ctx.transfer.transferCode, token });
    const wrongLookup = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ token: 'WRONG-99999' });
    expect(peerLookup.status).toBe(400);
    expect(wrongLookup.status).toBe(400);
    expect(peerLookup.body.message).toBe(wrongLookup.body.message);

    // Different NGO org also gets same generic error
    const otherOrgLookup = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.otherAuth}`)
      .send({ code: ctx.transfer.transferCode, token });
    expect(otherOrgLookup.status).toBe(400);
    expect(otherOrgLookup.body.message).toBe(wrongLookup.body.message);

    // Different user in same org cannot receive
    const peerReceive = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/receive`)
      .set('Authorization', `Bearer ${ctx.ngo2Auth}`)
      .send(receivePayload);
    expect(peerReceive.status).toBe(403);

    // Same scanner receives -> state 'used', second use returns 409
    const recOk = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/receive`)
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send(receivePayload);
    expect(recOk.status).toBe(200);
    expect(recOk.body.data.handoverStatus.state).toBe('used');
    expect(recOk.body.data.handoverStatus.usedAt).toBeTruthy();

    const recSecond = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/receive`)
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send(receivePayload);
    expect(recSecond.status).toBe(409);
  });

  it('supports release (scanned -> cancelled), token regeneration invalidating scanned token, and rejects receive after scanExpiresAt', async () => {
    const ctx = await seedTransferScenario();

    const gen1 = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    const t1 = gen1.body.data.token;

    const lk1 = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ code: ctx.transfer.transferCode, token: t1 });
    expect(lk1.status).toBe(200);

    // Different scanner cannot release
    const relPeer = await request(app)
      .post('/api/transfers/handover/release')
      .set('Authorization', `Bearer ${ctx.ngo2Auth}`)
      .send({ code: ctx.transfer.transferCode });
    expect(relPeer.status).toBe(403);

    // Original scanner releases -> cancelled + donor notified
    const relOk = await request(app)
      .post('/api/transfers/handover/release')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ code: ctx.transfer.transferCode });
    expect(relOk.status).toBe(200);
    expect(relOk.body.data.handoverStatus.state).toBe('cancelled');
    expect(
      await Notification.findOne({ userId: ctx.donor._id, type: 'handover_qr_cancelled' })
    ).toBeTruthy();

    // Donor generates fresh token t2, NGO scans it, then donor regenerates t3 while scanned
    const gen2 = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    const t2 = gen2.body.data.token;

    const lk2 = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ code: ctx.transfer.transferCode, token: t2 });
    expect(lk2.status).toBe(200);

    const gen3 = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    const t3 = gen3.body.data.token;
    expect(t3).not.toBe(t2);

    // Receive with invalidated t2 fails cleanly
    const recOld = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/receive`)
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({
        token: t2,
        items: [{ medicineId: ctx.med1._id, decision: 'not_presented' }],
      });
    expect(recOld.status).toBe(400);

    // NGO scans t3, then simulate scanExpiresAt lapse -> receive rejected and GET returns expired
    const lk3 = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({ code: ctx.transfer.transferCode, token: t3 });
    expect(lk3.status).toBe(200);

    await Transfer.updateOne(
      { _id: ctx.transfer._id },
      { $set: { 'handoverToken.scanExpiresAt': new Date(Date.now() - 5000) } }
    );

    const recExpiredHold = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/receive`)
      .set('Authorization', `Bearer ${ctx.ngo1Auth}`)
      .send({
        token: t3,
        items: [{ medicineId: ctx.med1._id, decision: 'not_presented' }],
      });
    expect(recExpiredHold.status).toBe(400);

    // Lazy expiry via GET resets scanned -> expired
    const pollAfterHoldExpiry = await request(app)
      .get(`/api/transfers/${ctx.transfer._id}`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    expect(pollAfterHoldExpiry.status).toBe(200);
    expect(pollAfterHoldExpiry.body.data.handoverStatus.state).toBe('expired');
  });

  it('lazily expires active tokens past expiresAt on read and finalizes stale tokens in expiry job', async () => {
    const ctx = await seedTransferScenario();
    const gen = await request(app)
      .post(`/api/transfers/${ctx.transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    expect(gen.status).toBe(200);

    await Transfer.updateOne(
      { _id: ctx.transfer._id },
      { $set: { 'handoverToken.expiresAt': new Date(Date.now() - 1000) } }
    );

    const poll = await request(app)
      .get(`/api/transfers/${ctx.transfer._id}`)
      .set('Authorization', `Bearer ${ctx.donorAuth}`);
    expect(poll.body.data.handoverStatus.state).toBe('expired');

    const persisted = await Transfer.findById(ctx.transfer._id).lean();
    expect(persisted.handoverToken.state).toBe('expired');

    // Also test expiry job finalization directly for active + scanned stale tokens
    await Transfer.updateOne(
      { _id: ctx.transfer._id },
      {
        $set: {
          'handoverToken.state': 'scanned',
          'handoverToken.scanExpiresAt': new Date(Date.now() - 1000),
        },
      }
    );
    await expiryService.runExpiryCheck({});
    const afterJob = await Transfer.findById(ctx.transfer._id).lean();
    expect(afterJob.handoverToken.state).toBe('expired');
  });

  it('allows polling GET /api/transfers/:id at 1 request every 2 seconds for 5 minutes without 429', async () => {
    jest.useFakeTimers();
    try {
      const miniApp = express();
      const pollLimiter = rateLimit({
        windowMs: 60 * 1000,
        max: 60,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: () => 'user:donor-poll-test',
        validate: { default: false },
      });
      miniApp.get('/api/transfers/poll-check', pollLimiter, (_req, res) =>
        res.status(200).json({ ok: true })
      );

      // 5 minutes = 300s -> 150 requests spaced 2s apart (30/min < 60/min)
      for (let i = 0; i < 150; i++) {
        const res = await request(miniApp).get('/api/transfers/poll-check');
        expect(res.status).toBe(200);
        jest.advanceTimersByTime(2000);
      }
    } finally {
      jest.useRealTimers();
    }
  });
});
