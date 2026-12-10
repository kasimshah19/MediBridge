import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { jest } from '@jest/globals';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let User;
let Donation;
let Medicine;
let Verification;
let Organization;
let AuditLog;
let Notification;
let riskService;
let backfillMissingPhashes;

const makeToken = (user) =>
  jwt.sign(
    { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
    process.env.JWT_SECRET
  );

const SENSITIVE_KEYS = new Set([
  'riskAssessment',
  'riskReview',
  'riskReviewHistory',
  'phash',
  'phashChunks',
]);

function assertNoSensitiveKeysDeep(obj, pathPrefix = 'root') {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoSensitiveKeysDeep(item, `${pathPrefix}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) {
      throw new Error(`Leaked sensitive field "${k}" at ${pathPrefix}.${k}`);
    }
    assertNoSensitiveKeysDeep(v, `${pathPrefix}.${k}`);
  }
}

async function createStripJpeg(seed = 1, brightness = 0) {
  const width = 160;
  const height = 120;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const box = x > 20 && x < 140 && y > 20 && y < 100;
      const base = box
        ? 120 + Math.sin(x / (9 + seed)) * 55 + Math.cos(y / (7 + seed)) * 35
        : 220 - (x / width) * 25;
      const val = Math.max(0, Math.min(255, Math.round(base + brightness)));
      const idx = (y * width + x) * 3;
      raw[idx] = val;
      raw[idx + 1] = val;
      raw[idx + 2] = val;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 82 })
    .toBuffer();
}

async function seedActors() {
  const hash = await bcrypt.hash('Password123!', 10);
  const [donorA, donorB, donorC, pharmacist, admin, ngoUser] = await Promise.all([
    User.create({
      name: 'Donor Alpha',
      email: 'risk.alpha@example.com',
      phone: '9876543201',
      passwordHash: hash,
      role: 'donor',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Donor Beta',
      email: 'risk.beta@example.com',
      phone: '9876543202',
      passwordHash: hash,
      role: 'donor',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Donor Gamma',
      email: 'risk.gamma@example.com',
      phone: '9876543203',
      passwordHash: hash,
      role: 'donor',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Pharmacist One',
      email: 'risk.pharm@example.com',
      phone: '9876543204',
      passwordHash: hash,
      role: 'pharmacist',
      approvalStatus: 'approved',
      licenseNumber: 'MH-PHARM-9901',
      pharmacyName: 'CareRx',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Admin Risk',
      email: 'risk.admin@example.com',
      phone: '9876543205',
      passwordHash: hash,
      role: 'admin',
      accountStatus: 'active',
    }),
    User.create({
      name: 'NGO Rep',
      email: 'risk.ngo@example.com',
      phone: '9876543206',
      passwordHash: hash,
      role: 'ngo',
      approvalStatus: 'approved',
      accountStatus: 'active',
    }),
  ]);

  const org = await Organization.create({
    ownerId: ngoUser._id,
    name: 'Hope Clinic Foundation',
    type: 'ngo',
    registrationNumber: 'NGO-RISK-1001',
    contactPerson: 'NGO Rep',
    email: 'org.risk@example.com',
    phone: '9876543206',
    address: '10 Main Road',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    verificationStatus: 'verified',
  });

  await User.updateOne({ _id: ngoUser._id }, { $set: { organizationId: org._id } });

  return {
    donorA,
    donorB,
    donorC,
    pharmacist,
    admin,
    ngoUser,
    org,
    tokenA: makeToken(donorA),
    tokenB: makeToken(donorB),
    tokenC: makeToken(donorC),
    tokenPharm: makeToken(pharmacist),
    tokenAdmin: makeToken(admin),
    tokenNgo: makeToken(ngoUser),
  };
}

let reqIpCounter = 10;
const nextIp = () => {
  reqIpCounter += 1;
  return `198.51.100.${(reqIpCounter % 200) + 1}`;
};

async function createAndSubmitDonation(token, { name = 'Paracetamol', batch = 'B1001', quantity = 10, imageBuffer, daysAhead = 365 } = {}) {
  const futureExpiry = new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);
  const ip = nextIp();

  const createRes = await request(app)
    .post('/api/donations')
    .set('X-Forwarded-For', ip)
    .set('Cookie', [`mb_token=${token}`])
    .send({
      items: [
        {
          name,
          genericName: name,
          batchNumber: batch,
          expiryDate: futureExpiry,
          quantity,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
        },
      ],
      pickupAddress: {
        line1: '12 Station Road',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      location: { lat: 18.5204, lng: 73.8567 },
      contactPhone: '9876543201',
    })
    .expect(201);

  const donationId = createRes.body.data._id;
  const itemId = createRes.body.data.items[0]._id;

  if (imageBuffer) {
    await request(app)
      .post(`/api/donations/${donationId}/items/${itemId}/photos`)
      .set('X-Forwarded-For', ip)
      .set('Cookie', [`mb_token=${token}`])
      .attach('photo', imageBuffer, 'strip.jpg')
      .expect(201);
  }

  const submitRes = await request(app)
    .post(`/api/donations/${donationId}/submit`)
    .set('X-Forwarded-For', ip)
    .set('Cookie', [`mb_token=${token}`])
    .send({
      declarations: {
        sealedAndUnused: true,
        storedProperly: true,
        notControlled: true,
        genuineInfo: true,
      },
    })
    .expect(200);

  return { donationId, itemId, submitBody: submitRes.body };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_for_risk_detection_suite_32chars';
  process.env.QR_SIGNING_SECRET = 'test_qr_secret_for_risk_detection_suite_32chars';

  await startTestDb();

  app = (await import('../../src/app.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  riskService = (await import('../../src/services/risk.service.js')).default;
  backfillMissingPhashes = (await import('../../src/scripts/backfillPhash.js')).backfillMissingPhashes;
}, 90000);

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

describe('Smart Fraud Detection Integration, Privacy, & Scale Safety', () => {
  test('low-risk donation succeeds untouched, creates no risk notifications, and exposes nothing publicly or to donor', async () => {
    const actors = await seedActors();
    const img = await createStripJpeg(7);

    const { donationId, submitBody } = await createAndSubmitDonation(actors.tokenA, {
      name: 'Cetirizine 10mg',
      batch: 'CET-991',
      quantity: 8,
      imageBuffer: img,
    });

    assertNoSensitiveKeysDeep(submitBody, 'submit');
    expect(submitBody.data.status).toBe('under_verification');

    const stored = await Donation.findById(donationId)
      .select('+riskAssessment +riskReview +riskReviewHistory')
      .lean();
    expect(stored.riskAssessment.level).toBe('low');
    expect(stored.riskAssessment.score).toBeLessThan(30);

    const highNotifs = await Notification.countDocuments({ type: 'risk_high' });
    expect(highNotifs).toBe(0);

    const pubConfig = await request(app).get('/api/public/config').expect(200);
    expect(JSON.stringify(pubConfig.body)).not.toMatch(/risk/i);

    const myRes = await request(app)
      .get('/api/donations/my')
      .set('Cookie', [`mb_token=${actors.tokenA}`])
      .expect(200);
    assertNoSensitiveKeysDeep(myRes.body, 'myDonations');

    const detailRes = await request(app)
      .get(`/api/donations/${donationId}`)
      .set('Cookie', [`mb_token=${actors.tokenA}`])
      .expect(200);
    assertNoSensitiveKeysDeep(detailRes.body, 'donorDetail');
  });

  test('cross-account photo reuse + high velocity + unusual quantity triggers HIGH risk, single admin notification, neutral pharmacist view, and never blocks submit', async () => {
    const actors = await seedActors();
    const sharedPhoto = await createStripJpeg(11, 0);
    const slightlyBrighterCopy = await createStripJpeg(11, 10);

    // Donor A uploads the photo first
    await createAndSubmitDonation(actors.tokenA, {
      name: 'Amoxicillin',
      batch: 'AMX-101',
      quantity: 10,
      imageBuffer: sharedPhoto,
    });

    // Donor B sends 3 donations rapidly + high quantity (100 strips) + reuses cross-account photo
    await createAndSubmitDonation(actors.tokenB, {
      name: 'Paracetamol A',
      batch: 'PCM-1',
      quantity: 10,
      imageBuffer: await createStripJpeg(23),
    });
    await createAndSubmitDonation(actors.tokenB, {
      name: 'Paracetamol B',
      batch: 'PCM-2',
      quantity: 10,
      imageBuffer: await createStripJpeg(31),
    });

    const flagged = await createAndSubmitDonation(actors.tokenB, {
      name: 'Paracetamol Mega',
      batch: 'PCM-3',
      quantity: 120,
      imageBuffer: slightlyBrighterCopy,
    });

    // Status MUST stay under_verification — risk NEVER auto-rejects or auto-blocks!
    expect(flagged.submitBody.data.status).toBe('under_verification');
    const donorBAfter = await User.findById(actors.donorB._id).lean();
    expect(donorBAfter.accountStatus).toBe('active');

    const flaggedDoc = await Donation.findById(flagged.donationId)
      .select('+riskAssessment')
      .lean();
    expect(flaggedDoc.riskAssessment.level).toBe('high');
    expect(flaggedDoc.riskAssessment.score).toBeGreaterThanOrEqual(60);

    const codes = flaggedDoc.riskAssessment.signals.map((s) => s.code);
    expect(codes).toContain('DUPLICATE_PHOTO_CROSS_ACCOUNT');
    expect(codes).toContain('HIGH_SUBMISSION_VELOCITY');
    expect(codes).toContain('UNUSUAL_QUANTITY');

    // Audit log written without phash or PII
    const riskAudit = await AuditLog.findOne({
      action: 'RISK_FLAGGED',
      'meta.donationCode': flaggedDoc.donationCode,
    }).lean();
    expect(riskAudit).toBeTruthy();
    expect(JSON.stringify(riskAudit)).not.toMatch(/phash/i);

    // Single notification for admin on high risk
    const adminNotifs = await Notification.find({
      userId: actors.admin._id,
      type: 'risk_high',
      link: `/admin/risk/${flagged.donationId}`,
    }).lean();
    expect(adminNotifs).toHaveLength(1);

    // Pharmacist summary & queue filter/sort work and expose zero points/evidence/PII
    const summaryRes = await request(app)
      .get('/api/verification/summary')
      .set('Cookie', [`mb_token=${actors.tokenPharm}`])
      .expect(200);
    expect(summaryRes.body.data.flaggedInQueue).toBeGreaterThanOrEqual(1);

    const queueRes = await request(app)
      .get('/api/verification/queue?tab=all&risk=flagged&sort=risk_first')
      .set('Cookie', [`mb_token=${actors.tokenPharm}`])
      .expect(200);
    expect(queueRes.body.data.queue.length).toBeGreaterThanOrEqual(1);
    const firstCard = queueRes.body.data.queue[0];
    expect(firstCard.donationId).toBe(String(flagged.donationId));
    expect(firstCard.risk).toEqual({ level: 'high', flagged: true });
    expect(firstCard.risk.score).toBeUndefined();

    const pharmDetailRes = await request(app)
      .get(`/api/verification/donations/${flagged.donationId}`)
      .set('Cookie', [`mb_token=${actors.tokenPharm}`])
      .expect(200);
    const pharmRisk = pharmDetailRes.body.data.risk;
    expect(pharmRisk.level).toBe('high');
    expect(pharmRisk.score).toBeUndefined();
    for (const sig of pharmRisk.signals) {
      expect(Object.keys(sig).sort()).toEqual(['code', 'message']);
      expect(sig.message).not.toMatch(/Donor Alpha|risk\.alpha/i);
    }

    // RBAC: non-admins receive 403 on admin risk routes
    await request(app)
      .get('/api/admin/risk/donations')
      .set('Cookie', [`mb_token=${actors.tokenPharm}`])
      .expect(403);
    await request(app)
      .get('/api/admin/risk/donations')
      .set('Cookie', [`mb_token=${actors.tokenA}`])
      .expect(403);
    await request(app)
      .get('/api/admin/risk/donations')
      .set('Cookie', [`mb_token=${actors.tokenNgo}`])
      .expect(403);

    // Admin detail + PATCH human review + recompute; admin list hides email/phone/address
    const adminListRes = await request(app)
      .get('/api/admin/risk/donations?level=high&review=pending')
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .expect(200);
    expect(adminListRes.body.data.items[0]._id).toBe(String(flagged.donationId));
    expect(adminListRes.body.data.items[0].donor.email).toBeUndefined();
    expect(adminListRes.body.data.items[0].donor.ref).toMatch(/^DNR-/);

    const reviewRes = await request(app)
      .patch(`/api/admin/risk/donations/${flagged.donationId}/review`)
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .send({
        decision: 'cleared',
        note: 'Verified donation photos manually and confirmed benign community drive.',
      })
      .expect(200);
    expect(reviewRes.body.data.riskReview.decision).toBe('cleared');
    expect(reviewRes.body.data.riskReviewHistory).toHaveLength(1);

    // Privacy deep-scan across NGO, claims, transfers, analytics, reports/CSV, custody, and unapproved pharmacist 403
    const unapprovedPharm = await User.create({
      name: 'Pending Pharm',
      email: 'pending.pharm.risk@example.com',
      phone: '9876543299',
      passwordHash: actors.pharmacist.passwordHash,
      role: 'pharmacist',
      approvalStatus: 'pending',
      licenseNumber: 'MH-PEND-1',
      pharmacyName: 'PendRx',
      accountStatus: 'active',
    });
    const pendingPharmToken = makeToken(unapprovedPharm);
    await request(app)
      .get('/api/verification/queue')
      .set('Cookie', [`mb_token=${pendingPharmToken}`])
      .expect(403);
    await request(app)
      .get('/api/admin/risk/donations')
      .set('Cookie', [`mb_token=${pendingPharmToken}`])
      .expect(403);

    const [ngoAvailRes, ngoClaimsRes, donorClaimsRes, donorTransRes, analyticsOverviewRes, reportCsvRes, custodyRes] =
      await Promise.all([
        request(app).get('/api/ngo/available').set('Cookie', [`mb_token=${actors.tokenNgo}`]).expect(200),
        request(app).get('/api/claims/my').set('Cookie', [`mb_token=${actors.tokenNgo}`]).expect(200),
        request(app).get('/api/claims/my').set('Cookie', [`mb_token=${actors.tokenB}`]).expect(200),
        request(app).get('/api/transfers/my').set('Cookie', [`mb_token=${actors.tokenB}`]).expect(200),
        request(app).get('/api/admin/analytics/overview').set('Cookie', [`mb_token=${actors.tokenAdmin}`]).expect(200),
        request(app).get('/api/admin/reports/donations?format=csv').set('Cookie', [`mb_token=${actors.tokenAdmin}`]).expect(200),
        request(app)
          .get(`/api/custody/donations/${flagged.donationId}`)
          .set('Cookie', [`mb_token=${actors.tokenB}`])
          .expect(200),
      ]);

    assertNoSensitiveKeysDeep(ngoAvailRes.body, 'ngoAvailable');
    assertNoSensitiveKeysDeep(ngoClaimsRes.body, 'ngoClaims');
    assertNoSensitiveKeysDeep(donorClaimsRes.body, 'donorClaims');
    assertNoSensitiveKeysDeep(donorTransRes.body, 'donorTransfers');
    assertNoSensitiveKeysDeep(analyticsOverviewRes.body, 'analyticsOverview');
    assertNoSensitiveKeysDeep(custodyRes.body, 'custodyTrace');
    expect(String(reportCsvRes.text || '')).not.toMatch(/riskAssessment|riskReview|phash|phashChunks/i);

    await request(app)
      .post(`/api/admin/risk/donations/${flagged.donationId}/recompute`)
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .expect(200);

    const recomputeAudit = await AuditLog.countDocuments({
      action: 'RISK_RECOMPUTED',
      'meta.donationId': flagged.donationId,
    });
    expect(recomputeAudit).toBe(1);
  });

  test('same-donor photo reuse skips same medicine/batch and flags different medicine/batch', async () => {
    const actors = await seedActors();
    const img = await createStripJpeg(55);

    const d1 = await createAndSubmitDonation(actors.tokenA, {
      name: 'Ibuprofen 200',
      batch: 'SAME-B1',
      imageBuffer: img,
    });
    const d1Doc = await Donation.findById(d1.donationId).select('+riskAssessment').lean();
    expect(d1Doc.riskAssessment.signals.map((s) => s.code)).not.toContain('DUPLICATE_PHOTO_SAME_DONOR');

    // Same donor reuses exact same photo for same medicine & batch -> allowed without DUPLICATE_PHOTO_SAME_DONOR
    const d2Same = await createAndSubmitDonation(actors.tokenA, {
      name: 'Ibuprofen 200',
      batch: 'SAME-B1',
      imageBuffer: img,
    });
    const d2Doc = await Donation.findById(d2Same.donationId).select('+riskAssessment').lean();
    expect(d2Doc.riskAssessment.signals.map((s) => s.code)).not.toContain('DUPLICATE_PHOTO_SAME_DONOR');

    // Same donor reuses exact same photo for a DIFFERENT medicine name -> flagged with DUPLICATE_PHOTO_SAME_DONOR (+10 pts)
    const d3Diff = await createAndSubmitDonation(actors.tokenA, {
      name: 'Azithromycin 500',
      batch: 'DIFF-B9',
      imageBuffer: img,
    });
    const d3Doc = await Donation.findById(d3Diff.donationId).select('+riskAssessment').lean();
    expect(d3Doc.riskAssessment.signals.map((s) => s.code)).toContain('DUPLICATE_PHOTO_SAME_DONOR');
  });

  test('shared batch pattern across 3 donors & pharmacist counterfeit rejection history signal', async () => {
    const actors = await seedActors();

    // Shared batch across 3 donors
    await createAndSubmitDonation(actors.tokenA, {
      name: 'Metformin',
      batch: 'SHARED-BATCH-88',
      daysAhead: 400,
    });
    await createAndSubmitDonation(actors.tokenB, {
      name: 'Metformin',
      batch: 'SHARED-BATCH-88',
      daysAhead: 400,
    });
    const thirdShared = await createAndSubmitDonation(actors.tokenC, {
      name: 'Metformin',
      batch: 'SHARED-BATCH-88',
      daysAhead: 400,
    });

    const docC = await Donation.findById(thirdShared.donationId).select('+riskAssessment').lean();
    expect(docC.riskAssessment.signals.map((s) => s.code)).toContain('SHARED_BATCH_PATTERN');

    // Simulate pharmacist counterfeit rejection on Donor A's medicine item, then submit another donation
    const firstMed = await Medicine.findOne({ donorId: actors.donorA._id });
    firstMed.status = 'rejected';
    firstMed.rejectionSource = 'pharmacist';
    await firstMed.save();

    await Verification.create({
      medicineId: firstMed._id,
      donationId: firstMed.donationId,
      pharmacistId: actors.pharmacist._id,
      decision: 'rejected',
      reasonCode: 'SUSPECTED_COUNTERFEIT_OR_TAMPERED',
      reason: 'Tampered blister print',
      checklist: {
        packagingIntact: false,
        batchReadable: false,
        expiryValid: true,
        storageReliable: true,
        authenticityEstablished: false,
        policyEligible: true,
      },
      snapshot: {
        name: firstMed.name,
        batchNumber: firstMed.batchNumber,
        expiryDate: firstMed.expiryDate,
        quantity: firstMed.quantity,
        packagingCondition: firstMed.packagingCondition,
      },
      round: 1,
    });

    const followupA = await createAndSubmitDonation(actors.tokenA, {
      name: 'Ibuprofen 400mg',
      batch: 'IBU-77',
    });
    const docA2 = await Donation.findById(followupA.donationId).select('+riskAssessment').lean();
    expect(docA2.riskAssessment.signals.map((s) => s.code)).toContain('PHARMACIST_COUNTERFEIT_HISTORY');
  });

  test('fail-safe guarantee: DB error inside risk engine stores riskAssessment=null and submit STILL returns 200', async () => {
    const actors = await seedActors();
    const img = await createStripJpeg(19);
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    const ip = nextIp();

    const draftRes = await request(app)
      .post('/api/donations')
      .set('X-Forwarded-For', ip)
      .set('Cookie', [`mb_token=${actors.tokenA}`])
      .send({
        items: [
          {
            name: 'Aspirin 75mg',
            genericName: 'Aspirin',
            batchNumber: 'ASP-01',
            expiryDate: futureExpiry,
            quantity: 10,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '12 Station Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { lat: 18.5204, lng: 73.8567 },
        contactPhone: '9876543201',
      })
      .expect(201);

    const donationId = draftRes.body.data._id;
    const itemId = draftRes.body.data.items[0]._id;

    await request(app)
      .post(`/api/donations/${donationId}/items/${itemId}/photos`)
      .set('X-Forwarded-For', ip)
      .set('Cookie', [`mb_token=${actors.tokenA}`])
      .attach('photo', img, 'strip.jpg')
      .expect(201);

    // Let first User.findById (protect auth middleware) succeed, throw on second (buildRiskContext)
    const origFindById = User.findById.bind(User);
    let findCalls = 0;
    const spy = jest.spyOn(User, 'findById').mockImplementation((...args) => {
      findCalls += 1;
      if (findCalls === 2) {
        throw new Error('Simulated DB transient failure during risk scoring');
      }
      return origFindById(...args);
    });

    const submitRes = await request(app)
      .post(`/api/donations/${donationId}/submit`)
      .set('X-Forwarded-For', ip)
      .set('Cookie', [`mb_token=${actors.tokenA}`])
      .send({
        declarations: {
          sealedAndUnused: true,
          storedProperly: true,
          notControlled: true,
          genuineInfo: true,
        },
      })
      .expect(200);

    spy.mockRestore();

    expect(submitRes.body.statusCode).toBe(200);
    expect(submitRes.body.data.status).toBe('under_verification');

    const stored = await Donation.findById(donationId).select('+riskAssessment').lean();
    expect(stored.riskAssessment).toBeNull();
  });

  test('backfillMissingPhashes computes hashes idempotently for legacy photos', async () => {
    const actors = await seedActors();
    const img = await createStripJpeg(41);

    const { itemId } = await createAndSubmitDonation(actors.tokenA, {
      name: 'Atorvastatin',
      batch: 'ATV-404',
      imageBuffer: img,
    });

    // Clear phash to simulate pre-upgrade legacy photo
    await Medicine.updateOne(
      { _id: itemId },
      { $set: { 'photos.0.phash': null, 'photos.0.phashChunks': [] } }
    );

    const firstRun = await backfillMissingPhashes();
    expect(firstRun.updatedPhotos).toBe(1);

    const medAfter = await Medicine.findById(itemId).select('+photos.phash +photos.phashChunks').lean();
    expect(medAfter.photos[0].phash).toMatch(/^[0-9a-f]{16}$/);
    expect(medAfter.photos[0].phashChunks).toHaveLength(4);

    // Second run finds zero missing hashes
    const secondRun = await backfillMissingPhashes();
    expect(secondRun.updatedPhotos).toBe(0);
  });

  test('indexed queries for risk scoring execute without COLLSCAN (explain check)', async () => {
    const actors = await seedActors();
    await createAndSubmitDonation(actors.tokenA, { name: 'Omeprazole', batch: 'OME-1' });

    const donExplain = await Donation.find({
      donorId: actors.donorA._id,
      status: { $in: ['submitted', 'under_verification'] },
      submittedAt: { $gte: new Date(Date.now() - 86400000) },
    })
      .select('_id submittedAt')
      .explain('executionStats');

    const stageStr = JSON.stringify(donExplain.queryPlanner.winningPlan);
    expect(stageStr).toContain('IXSCAN');
    expect(stageStr).not.toContain('COLLSCAN');

    const medChunkExplain = await Medicine.find({
      'photos.phashChunks': { $in: ['abcd'] },
      donorId: actors.donorA._id,
    }).explain('executionStats');
    const medStageStr = JSON.stringify(medChunkExplain.queryPlanner.winningPlan);
    expect(medStageStr).toContain('IXSCAN');
    expect(medStageStr).not.toContain('COLLSCAN');
  });
});
