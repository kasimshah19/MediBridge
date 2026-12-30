import fs from 'fs';
import os from 'os';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../scripts/consistencyCheck.js';
import { createLimiter } from '../src/config/rateLimits.js';
import { getGridFSBucket } from '../src/services/storage.service.js';
import {
  ROLES,
  ACCOUNT_STATUS,
  APPROVAL_STATUS,
  ORG_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  TRANSFER_STATUS,
  TRANSFER_ITEM_STATUS,
  VERIFICATION_DECISION,
} from '../src/config/constants.js';

describe('Section B Regression: Auth Logout/Replay, Rate-Limit Retry-After, Admin Gate, Hint Zero-Mutation & Extended Consistency', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let RequestModel;
  let Claim;
  let Transfer;
  let Verification;
  let RevokedToken;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'sectionB_test_jwt_secret_must_be_at_least_32_chars!!';
    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: RequestModel } = await import('../src/models/Request.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: Verification } = await import('../src/models/Verification.js'));
    ({ default: RevokedToken } = await import('../src/models/RevokedToken.js'));
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function seedActors() {
    const passHash = await bcrypt.hash('Password123!', 4);
    const admin = await User.create({
      name: 'SecB Admin',
      email: 'secb.admin@medibridge.local',
      phone: '9999911111',
      passwordHash: passHash,
      role: ROLES.ADMIN,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
    });
    const donor = await User.create({
      name: 'SecB Donor',
      email: 'secb.donor@example.com',
      phone: '9876511111',
      passwordHash: passHash,
      role: ROLES.DONOR,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.NOT_REQUIRED,
    });
    const pharmacist = await User.create({
      name: 'SecB Pharm',
      email: 'secb.pharm@example.com',
      phone: '9876522222',
      passwordHash: passHash,
      role: ROLES.PHARMACIST,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
      pharmacistProfile: { licenseNumber: 'MH-SECB-1', licenseState: 'MH', yearsExperience: 3 },
    });
    const ngoUser = await User.create({
      name: 'SecB NGO',
      email: 'secb.ngo@example.com',
      phone: '9876533333',
      passwordHash: passHash,
      role: ROLES.NGO,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
    });
    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'SecB Hope Org',
      type: 'ngo',
      registrationNumber: 'NGO-SECB-01',
      contactPerson: 'NGO Lead',
      email: 'ngo@secb.org',
      phone: '9822011111',
      address: 'FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });
    ngoUser.organizationId = org._id;
    await ngoUser.save();

    return { admin, donor, pharmacist, ngoUser, org };
  }

  test('logout handles missing/invalid/expired tokens, clears cookie with matching attributes, revokes only logged-out jti, and keeps other devices active', async () => {
    await seedActors();

    // Multi-device login (two distinct JWTs with unique jti)
    const login1 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'secb.donor@example.com', password: 'Password123!' });
    const login2 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'secb.donor@example.com', password: 'Password123!', rememberMe: true });

    expect(login1.status).toBe(200);
    expect(login2.status).toBe(200);
    const token1 = login1.body.data.token;
    const token2 = login2.body.data.token;
    expect(token1).not.toBe(token2);

    // Logout without token succeeds idempotently and clears cookie with matching attributes
    const noTokOut = await request(app).post('/api/auth/logout');
    expect(noTokOut.status).toBe(200);
    const setCookieNoTok = (noTokOut.headers['set-cookie'] || []).join('; ');
    expect(setCookieNoTok).toContain('mb_token=');
    expect(setCookieNoTok).toContain('HttpOnly');
    expect(setCookieNoTok).toContain('SameSite=Lax');

    // Logout with expired or invalid token succeeds gracefully
    const expiredTok = jwt.sign({ id: '507f1f77bcf86cd799439011', jti: 'exp-jti' }, process.env.JWT_SECRET, {
      expiresIn: -10,
    });
    expect(
      (await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${expiredTok}`)).status
    ).toBe(200);
    expect(
      (await request(app).post('/api/auth/logout').set('Authorization', 'Bearer malformed.jwt.token')).status
    ).toBe(200);

    // Logout device 1 -> revokes token1 only
    const out1 = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token1}`);
    expect(out1.status).toBe(200);

    const decoded1 = jwt.verify(token1, process.env.JWT_SECRET);
    const revokedRecord = await RevokedToken.findOne({ jti: decoded1.jti }).lean();
    expect(revokedRecord).toBeTruthy();

    // Replaying revoked token1 is blocked with 401
    const replay = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(replay.status).toBe(401);

    // Device 2 remains unaffected and authenticated
    const device2Me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token2}`);
    expect(device2Me.status).toBe(200);
    expect(device2Me.body.data.user.email).toBe('secb.donor@example.com');
  });

  test('rate limiters emit 429 with standard Retry-After header and RATE_LIMIT_EXCEEDED contract', async () => {
    const miniApp = express();
    const limiter = createLimiter({
      windowMs: 60 * 1000,
      max: 2,
      skip: () => false,
      customMessage: 'Burst limit hit',
    });
    miniApp.get('/probe', limiter, (_req, res) => res.json({ ok: true }));

    expect((await request(miniApp).get('/probe')).status).toBe(200);
    expect((await request(miniApp).get('/probe')).status).toBe(200);

    const limited = await request(miniApp).get('/probe');
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after'] || limited.headers['ratelimit-reset']).toBeDefined();
    expect(limited.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  test('admin is blocked (403) from pharmacist verification queue/claim/decision/release endpoints', async () => {
    const { admin, donor } = await seedActors();
    const adminToken = jwt.sign(
      { id: admin._id, role: admin.role, tv: admin.tokenVersion, jti: 'adm-verif-1' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const don = await Donation.create({
      donationCode: 'DON-ADM-GATE',
      donorId: donor._id,
      status: DONATION_STATUS.UNDER_VERIFICATION,
      city: 'Pune',
      pickupAddress: { city: 'Pune', state: 'MH', pincode: '411004' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    });
    const med = await Medicine.create({
      medicineId: 'MED-ADM-GATE',
      donationId: don._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      batchNumber: 'AG1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 10,
      status: MEDICINE_STATUS.PENDING,
    });

    const getQ = await request(app)
      .get('/api/verification/queue')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getQ.status).toBe(403);

    const postClaim = await request(app)
      .post(`/api/verification/donations/${don._id}/claim`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(postClaim.status).toBe(403);

    const postDecide = await request(app)
      .post(`/api/verification/items/${med._id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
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
    expect(postDecide.status).toBe(403);

    const postRel = await request(app)
      .post(`/api/verification/donations/${don._id}/release`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(postRel.status).toBe(403);
  });

  test('hint/assist endpoints never mutate document counts or updatedAt of core collections', async () => {
    const { admin, donor, ngoUser } = await seedActors();
    const donorTok = jwt.sign(
      { id: donor._id, role: donor.role, tv: donor.tokenVersion, jti: 'hint-donor' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const ngoTok = jwt.sign(
      { id: ngoUser._id, role: ngoUser.role, tv: ngoUser.tokenVersion, jti: 'hint-ngo' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const adminTok = jwt.sign(
      { id: admin._id, role: admin.role, tv: admin.tokenVersion, jti: 'hint-admin' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const don = await Donation.create({
      donationCode: 'DON-HINT-1',
      donorId: donor._id,
      status: DONATION_STATUS.APPROVED,
      city: 'Pune',
      pickupAddress: { city: 'Pune', state: 'Maharashtra', pincode: '411004' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      riskAssessment: {
        score: 35,
        level: 'medium',
        signals: [{ code: 'DUPLICATE_PHOTO', points: 35, message: 'Similar photo', evidence: {} }],
      },
    });
    const med = await Medicine.create({
      medicineId: 'MED-HINT-1',
      donationId: don._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      genericName: 'Paracetamol',
      batchNumber: 'HN1',
      expiryDate: new Date(Date.now() + 25 * 86400000),
      quantity: 10,
      status: MEDICINE_STATUS.APPROVED,
    });
    don.items = [med._id];
    await don.save();

    const snapBefore = async () => ({
      counts: {
        donations: await Donation.countDocuments(),
        medicines: await Medicine.countDocuments(),
        requests: await RequestModel.countDocuments(),
        claims: await Claim.countDocuments(),
        transfers: await Transfer.countDocuments(),
        orgs: await Organization.countDocuments(),
        users: await User.countDocuments(),
      },
      donUpdatedAt: (await Donation.findById(don._id).lean()).updatedAt.toISOString(),
      medUpdatedAt: (await Medicine.findById(med._id).lean()).updatedAt.toISOString(),
    });

    const before = await snapBefore();

    await request(app)
      .post('/api/donations/duplicate-check')
      .set('Authorization', `Bearer ${donorTok}`)
      .send({ items: [{ name: 'Paracetamol 500mg', batchNumber: 'HN1', expiry: '2027-12' }] })
      .expect(200);

    await request(app)
      .get('/api/medicines/suggest?q=Par')
      .set('Authorization', `Bearer ${donorTok}`)
      .expect(200);

    await request(app)
      .get('/api/medicines/category-suggest?name=Paracetamol')
      .set('Authorization', `Bearer ${donorTok}`)
      .expect(200);

    await request(app)
      .get('/api/requirements/suggest?q=Par')
      .set('Authorization', `Bearer ${ngoTok}`)
      .expect(200);

    await request(app)
      .get(`/api/routing/suggestions/${don._id}`)
      .set('Authorization', `Bearer ${donorTok}`)
      .expect(200);

    await request(app)
      .get('/api/admin/routing/worklist')
      .set('Authorization', `Bearer ${adminTok}`)
      .expect(200);

    await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${donorTok}`)
      .send({ text: 'How do I donate medicines?', context: { language: 'en' } })
      .expect(200);

    await request(app)
      .get('/api/forecast/ngo/summary')
      .set('Authorization', `Bearer ${ngoTok}`)
      .expect(200);

    await request(app)
      .get(`/api/admin/risk/donations/${don._id}/similar-photos`)
      .set('Authorization', `Bearer ${adminTok}`)
      .expect(200);

    const after = await snapBefore();
    expect(after).toEqual(before);
  });

  test('extended runConsistencyCheck passes on valid graph and catches every new anomaly rule', async () => {
    const { donor, pharmacist, ngoUser, org } = await seedActors();
    const tmpUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-cons-'));
    try {
      const orgDir = path.join(tmpUploads, 'org-docs', String(org._id));
      fs.mkdirSync(orgDir, { recursive: true });
      fs.writeFileSync(path.join(orgDir, 'valid-doc.pdf'), 'ok');
      org.documents.push({
        type: 'registration_certificate',
        originalName: 'reg.pdf',
        storedName: 'valid-doc.pdf',
        mimeType: 'application/pdf',
        size: 2,
      });
      await org.save();

      const don = await Donation.create({
        donationCode: 'DON-CONS-1',
        donorId: donor._id,
        status: DONATION_STATUS.APPROVED,
        city: 'Pune',
        pickupAddress: { city: 'Pune', state: 'Maharashtra', pincode: '411004' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      });
      const med = await Medicine.create({
        medicineId: 'MED-CONS-1',
        donationId: don._id,
        donorId: donor._id,
        name: 'Metformin',
        batchNumber: 'C1',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 10,
        status: MEDICINE_STATUS.APPROVED,
      });
      don.items = [med._id];
      await don.save();

      await Verification.create({
        donationId: don._id,
        medicineId: med._id,
        pharmacistId: pharmacist._id,
        decision: VERIFICATION_DECISION.APPROVED,
        snapshot: {
          name: 'Metformin',
          batchNumber: 'C1',
          expiryDate: med.expiryDate,
          quantity: 10,
          packagingCondition: 'sealed',
        },
        checklist: {
          packagingIntact: true,
          batchReadable: true,
          expiryValid: true,
          storageReliable: true,
          authenticityEstablished: true,
          policyEligible: true,
        },
      });

      const cleanReport = await runConsistencyCheck({
        checkLocalUploads: true,
        uploadsBaseDir: tmpUploads,
      });
      expect(cleanReport.ok).toBe(true);
      expect(cleanReport.anomalies).toEqual([]);

      // 1. Orphan local file + GridFS file -> ORPHAN_STORAGE_FILE
      fs.writeFileSync(path.join(orgDir, 'orphan-local.pdf'), 'orphan');
      const bucket = getGridFSBucket();
      await new Promise((resolve, reject) => {
        const up = bucket.openUploadStream('orphan-grid.webp');
        up.end(Buffer.from('grid-orphan'));
        up.on('finish', resolve);
        up.on('error', reject);
      });

      // 2. Claim accepted without transfer -> ACCEPTED_CLAIM_WITHOUT_TRANSFER & Donation mismatch -> DONATION_STATUS_MISMATCH
      await Medicine.updateOne({ _id: med._id }, { $set: { status: MEDICINE_STATUS.RESERVED } });
      await Claim.create({
        claimCode: 'CLM-CONS-BAD',
        donationId: don._id,
        donorId: donor._id,
        organizationId: org._id,
        initiatedBy: CLAIM_INITIATOR.NGO,
        initiatedByUserId: ngoUser._id,
        distanceKm: 2,
        expiresAt: new Date(Date.now() + 86400000),
        status: CLAIM_STATUS.ACCEPTED,
        medicineIds: [med._id],
      });

      // 3. Transferred medicine without received transfer line -> TRANSFERRED_WITHOUT_RECEIVED_LINE + VERIFICATION_DECISION_MISMATCH
      const med2 = await Medicine.create({
        medicineId: 'MED-CONS-2',
        donationId: don._id,
        donorId: donor._id,
        name: 'Amlodipine',
        batchNumber: 'C2',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 5,
        status: MEDICINE_STATUS.TRANSFERRED,
      });
      await Verification.create({
        donationId: don._id,
        medicineId: med2._id,
        pharmacistId: pharmacist._id,
        decision: VERIFICATION_DECISION.REJECTED,
        reasonCode: 'PACKAGING_COMPROMISED',
        reason: 'Damaged seal found',
        snapshot: {
          name: 'Amlodipine',
          batchNumber: 'C2',
          expiryDate: med2.expiryDate,
          quantity: 5,
          packagingCondition: 'damaged',
        },
      });

      // 4. Received transfer line without InventoryLot, orphan OutboxEvent > 1d, stuck IdempotencyRecord > 10m
      const { default: OutboxEvent } = await import('../src/models/OutboxEvent.js');
      const { default: IdempotencyRecord } = await import('../src/models/IdempotencyRecord.js');
      await Transfer.create({
        transferCode: 'TRF-CONS-NOLOT',
        claimId: new mongoose.Types.ObjectId(),
        donationId: don._id,
        donorId: donor._id,
        organizationId: org._id,
        status: TRANSFER_STATUS.COMPLETED,
        items: [
          {
            medicineId: new mongoose.Types.ObjectId(),
            medicineCode: 'MED-CONS-NOLOT',
            status: TRANSFER_ITEM_STATUS.RECEIVED,
            snapshot: {
              name: 'Atorvastatin',
              batchNumber: 'C3',
              expiryDate: med2.expiryDate,
              quantity: 5,
              unit: 'strip',
            },
          },
        ],
      });
      await OutboxEvent.collection.insertOne({
        type: 'notify',
        dedupKey: 'orphan-outbox-test',
        payload: { ref: 'test' },
        status: 'pending',
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        updatedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });
      await IdempotencyRecord.collection.insertOne({
        key: 'stuck-idempotency-key-12345',
        userId: donor._id,
        method: 'POST',
        route: '/api/claims',
        requestHash: 'abc123',
        status: 'in_progress',
        expiresAt: new Date(Date.now() + 3600000),
        createdAt: new Date(Date.now() - 15 * 60 * 1000),
        updatedAt: new Date(Date.now() - 15 * 60 * 1000),
      });

      const badReport = await runConsistencyCheck({
        checkLocalUploads: true,
        uploadsBaseDir: tmpUploads,
      });
      expect(badReport.ok).toBe(false);
      const rules = new Set(badReport.anomalies.map((a) => a.rule));
      expect(rules.has('ORPHAN_STORAGE_FILE')).toBe(true);
      expect(rules.has('ACCEPTED_CLAIM_WITHOUT_TRANSFER')).toBe(true);
      expect(rules.has('DONATION_STATUS_MISMATCH')).toBe(true);
      expect(rules.has('TRANSFERRED_WITHOUT_RECEIVED_LINE')).toBe(true);
      expect(rules.has('VERIFICATION_DECISION_MISMATCH')).toBe(true);
      expect(rules.has('RECEIVED_TRANSFER_LINE_WITHOUT_INVENTORY_LOT')).toBe(true);
      expect(rules.has('ORPHAN_OUTBOX_EVENT')).toBe(true);
      expect(rules.has('STUCK_IDEMPOTENCY_KEY')).toBe(true);
    } finally {
      fs.rmSync(tmpUploads, { recursive: true, force: true });
    }
  });
});
