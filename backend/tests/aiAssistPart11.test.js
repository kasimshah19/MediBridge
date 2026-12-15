import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../scripts/consistencyCheck.js';
import { computeDHashFromBuffer } from '../src/utils/phash.js';
import { riskLimiter } from '../src/config/rateLimits.js';
import adminRoutes from '../src/routes/admin.routes.js';
import env from '../src/config/env.js';
import {
  APPROVAL_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  ORG_STATUS,
  RISK_LEVELS,
  RISK_SIGNAL_CODES,
  ROLES,
} from '../src/config/constants.js';

const FORBIDDEN_PII_KEYS = new Set([
  'password',
  'passwordHash',
  'contactPhone',
  'line1',
  'street',
  'endpoint',
  'keys',
  'p256dh',
  'auth',
  'verificationNotes',
  'internalNotes',
  'ngoToDonor',
]);

function deepScanForPii(payload, { secretStrings = [], allowKeys = new Set(), pathPrefix = '$' } = {}) {
  const findings = [];
  if (payload === null || payload === undefined) return findings;

  if (typeof payload === 'string') {
    for (const secret of secretStrings) {
      if (secret && payload.includes(secret)) {
        findings.push(`${pathPrefix}: contains secret value "${secret}"`);
      }
    }
    return findings;
  }

  if (Array.isArray(payload)) {
    payload.forEach((item, i) => {
      findings.push(
        ...deepScanForPii(item, { secretStrings, allowKeys, pathPrefix: `${pathPrefix}[${i}]` })
      );
    });
    return findings;
  }

  if (typeof payload === 'object') {
    for (const [k, v] of Object.entries(payload)) {
      if (FORBIDDEN_PII_KEYS.has(k) && !allowKeys.has(k)) {
        findings.push(`${pathPrefix}.${k}: forbidden key present`);
      }
      if ((k === 'email' || k === 'phone') && !allowKeys.has(k) && v) {
        findings.push(`${pathPrefix}.${k}: personal contact field exposed`);
      }
      findings.push(
        ...deepScanForPii(v, { secretStrings, allowKeys, pathPrefix: `${pathPrefix}.${k}` })
      );
    }
  }
  return findings;
}

async function createSyntheticPackPng(labelText = 'MEDIBRIDGE 500') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240">
    <rect width="320" height="240" fill="#ffffff"/>
    <rect x="20" y="20" width="280" height="200" fill="#0f766e" rx="14"/>
    <text x="45" y="130" font-size="24" font-family="sans-serif" fill="#ffffff">${labelText}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

describe('AI Assist Pack Part 11: Similar Photos Compare, Extended qa:consistency, Deep PII & Hint Immutability', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let NameAlias;
  let OrgStats;
  let AnomalyAlert;
  let saveMedicinePhoto;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part11_556677';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: NameAlias } = await import('../src/models/NameAlias.js'));
    ({ default: OrgStats } = await import('../src/models/OrgStats.js'));
    ({ default: AnomalyAlert } = await import('../src/models/AnomalyAlert.js'));
    ({ saveMedicinePhoto } = await import('../src/services/storage.service.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({
    name,
    role,
    email,
    phone = '9876500001',
    approvalStatus = APPROVAL_STATUS.APPROVED,
  }) {
    const passwordHash = await bcrypt.hash('Password@123', 4);
    const user = await User.create({
      name,
      firstName: name.split(' ')[0],
      email,
      phone,
      passwordHash,
      role,
      approvalStatus,
      accountStatus: 'active',
      isEmailVerified: true,
      city: 'Mumbai',
      state: 'Maharashtra',
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, token };
  }

  it('returns max 6 similar-photo matches for admin with blobs, Hamming distance, qualityFlags & zero donor PII, enforces RBAC/rate-limit, and leaves statuses unchanged', async () => {
    const { user: adminUser, token: adminToken } = await createSignedInUser({
      name: 'Admin Reviewer',
      role: ROLES.ADMIN,
      email: 'admin@p11.test',
    });
    const { token: pharmacistToken } = await createSignedInUser({
      name: 'Pharma User',
      role: ROLES.PHARMACIST,
      email: 'pharma@p11.test',
    });
    const { user: donorA, token: donorAToken } = await createSignedInUser({
      name: 'Alice SecretDonorA',
      role: ROLES.DONOR,
      email: 'alice.secret.p11@example.com',
      phone: '9998887771',
    });
    const { user: donorB } = await createSignedInUser({
      name: 'Bob SecretDonorB',
      role: ROLES.DONOR,
      email: 'bob.secret.p11@example.com',
      phone: '9998887772',
    });

    const pngBuf = await createSyntheticPackPng('PARACETAMOL 500');
    const { phash, phashChunks } = await computeDHashFromBuffer(pngBuf);
    const fakeDonIdA = new mongoose.Types.ObjectId();
    const fakeItemIdA = new mongoose.Types.ObjectId();
    const fakeDonIdB = new mongoose.Types.ObjectId();
    const fakeItemIdB = new mongoose.Types.ObjectId();

    const donA = await Donation.create({
      _id: fakeDonIdA,
      donationCode: 'DON-2026-P11SRC',
      donorId: donorA._id,
      status: DONATION_STATUS.SUBMITTED,
      submittedAt: new Date(),
      pickupAddress: { line1: 'Line A Secret', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9998887771',
      riskAssessment: {
        level: RISK_LEVELS.MEDIUM,
        score: 30,
        signals: [
          {
            code: RISK_SIGNAL_CODES.DUPLICATE_PHOTO_CROSS_ACCOUNT,
            points: 30,
            message: 'A similar photo appears in another recent donation.',
            evidence: { matchedPhotos: 1, distinctMatchingDonations: 1, minDistance: 0 },
          },
        ],
      },
    });
    const savedSrc = await saveMedicinePhoto(donA._id, fakeItemIdA, {
      buffer: pngBuf,
      originalname: 'src-pack.png',
      mimetype: 'image/png',
    });
    const medA = await Medicine.create({
      _id: fakeItemIdA,
      donationId: donA._id,
      donorId: donorA._id,
      name: 'Dolo 650',
      canonicalKey: 'paracetamol',
      genericKey: 'paracetamol',
      category: 'analgesic_antipyretic',
      batchNumber: 'P11A',
      expiryDate: new Date(Date.now() + 250 * 86400000),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      status: MEDICINE_STATUS.PENDING_VERIFICATION,
      photos: [
        {
          originalName: 'src-pack.png',
          storedName: savedSrc.storedName,
          mimeType: savedSrc.mimeType || 'image/png',
          size: savedSrc.size || pngBuf.length,
          phash: savedSrc.phash || phash,
          phashChunks: savedSrc.phashChunks?.length ? savedSrc.phashChunks : phashChunks,
          qualityFlags: ['blurry'],
        },
      ],
    });
    donA.items = [medA._id];
    await donA.save();

    const savedMatch = await saveMedicinePhoto(fakeDonIdB, fakeItemIdB, {
      buffer: pngBuf,
      originalname: 'match-pack.png',
      mimetype: 'image/png',
    });

    // Seed 7 matching cross-account submissions (> cap 6)
    const createdMatches = [];
    for (let i = 0; i < 7; i += 1) {
      const mDon = await Donation.create({
        ...(i === 0 ? { _id: fakeDonIdB } : {}),
        donationCode: `DON-2026-P11M${i}`,
        donorId: donorB._id,
        status: DONATION_STATUS.APPROVED,
        submittedAt: new Date(Date.now() - (i + 1) * 3600000),
        pickupAddress: { line1: `Secret Street ${i}`, city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        contactPhone: '9998887772',
      });
      const mMed = await Medicine.create({
        ...(i === 0 ? { _id: fakeItemIdB } : {}),
        donationId: mDon._id,
        donorId: donorB._id,
        name: `Crocin ${i}`,
        batchNumber: `B${i}`,
        expiryDate: new Date(Date.now() + 260 * 86400000),
        quantity: 1,
        unit: 'strip',
        medicineType: 'tablet',
        status: MEDICINE_STATUS.APPROVED,
        photos: [
          {
            originalName: `match-${i}.png`,
            storedName: savedMatch.storedName,
            mimeType: savedMatch.mimeType || 'image/png',
            size: savedMatch.size || pngBuf.length,
            phash: savedMatch.phash || phash,
            phashChunks: savedMatch.phashChunks?.length ? savedMatch.phashChunks : phashChunks,
            qualityFlags: i === 0 ? ['glare'] : [],
          },
        ],
      });
      mDon.items = [mMed._id];
      await mDon.save();
      createdMatches.push({ mDon, mMed });
    }

    // Snapshot DB states before hint endpoints
    const beforeDonA = await Donation.findById(donA._id).lean();
    const beforeMedA = await Medicine.findById(medA._id).lean();

    // RBAC: pharmacist and donor blocked (403)
    const pharmRes = await request(app)
      .get(`/api/admin/risk/donations/${donA._id}/similar-photos`)
      .set('Authorization', `Bearer ${pharmacistToken}`);
    expect(pharmRes.status).toBe(403);

    const donorRes = await request(app)
      .get(`/api/admin/risk/donations/${donA._id}/similar-photos`)
      .set('Authorization', `Bearer ${donorAToken}`);
    expect(donorRes.status).toBe(403);

    const adminBlobDeniedToPharm = await request(app)
      .get(
        `/api/admin/risk/donations/${donA._id}/items/${medA._id}/photos/${medA.photos[0]._id}/file`
      )
      .set('Authorization', `Bearer ${pharmacistToken}`);
    expect(adminBlobDeniedToPharm.status).toBe(403);

    // Admin fetches similar photos -> capped at 6, zero donor PII, qualityFlags preserved
    const simRes = await request(app)
      .get(`/api/admin/risk/donations/${donA._id}/similar-photos`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(simRes.status).toBe(200);
    expect(simRes.body.data.hasDuplicatePhotoSignal).toBe(true);
    expect(simRes.body.data.totalFound).toBe(7);
    expect(simRes.body.data.cappedAt).toBe(6);
    expect(simRes.body.data.matches).toHaveLength(6);

    const piiFindings = deepScanForPii(simRes.body.data, {
      secretStrings: [
        'Alice SecretDonorA',
        'Bob SecretDonorB',
        'alice.secret.p11@example.com',
        'bob.secret.p11@example.com',
        '9998887771',
        '9998887772',
        'Line A Secret',
        'Secret Street',
      ],
    });
    expect(piiFindings).toEqual([]);
    expect(simRes.body.data.matches[0].sourcePhoto.qualityFlags).toContain('blurry');
    expect(simRes.body.data.matches[0].matchedPhoto.donorRef).toBe(
      `DNR-${String(donorB._id).slice(-6).toUpperCase()}`
    );
    expect(simRes.body.data.matches[0].hammingDistance).toBe(0);

    // Admin fetches source & match photo blobs via authenticated admin photo endpoint
    const blobSrcRes = await request(app)
      .get(`/api${simRes.body.data.matches[0].sourcePhoto.blobPath}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blobSrcRes.status).toBe(200);
    expect(blobSrcRes.headers['content-type']).toMatch(/^image\/(png|jpeg)/);

    const blobMatchRes = await request(app)
      .get(`/api${simRes.body.data.matches[0].matchedPhoto.blobPath}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blobMatchRes.status).toBe(200);
    expect(blobMatchRes.headers['content-type']).toMatch(/^image\/(png|jpeg)/);

    // Verify riskLimiter is attached to both routes
    const simLayer = adminRoutes.stack.find(
      (l) => l.route?.path === '/risk/donations/:id/similar-photos'
    );
    const fileLayer = adminRoutes.stack.find(
      (l) => l.route?.path === '/risk/donations/:donationId/items/:itemId/photos/:photoId/file'
    );
    expect(simLayer?.route?.stack?.some((s) => s.handle === riskLimiter)).toBe(true);
    expect(fileLayer?.route?.stack?.some((s) => s.handle === riskLimiter)).toBe(true);

    // Hint endpoints (duplicate-check, category-suggest, routing suggestions, help ask, similar-photos) never mutate statuses or updatedAt
    await request(app)
      .post('/api/donations/duplicate-check')
      .set('Authorization', `Bearer ${donorAToken}`)
      .send({
        items: [{ name: 'Dolo 650', batchNumber: 'P11A', expiry: '2028-01' }],
      })
      .expect(200);

    await request(app)
      .get('/api/medicines/category-suggest?name=Dolo+650')
      .set('Authorization', `Bearer ${donorAToken}`)
      .expect(200);

    await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${donorAToken}`)
      .send({ text: 'status of my donation' })
      .expect(200);

    const afterDonA = await Donation.findById(donA._id).lean();
    const afterMedA = await Medicine.findById(medA._id).lean();
    expect(afterDonA.status).toBe(beforeDonA.status);
    expect(afterDonA.updatedAt.toISOString()).toBe(beforeDonA.updatedAt.toISOString());
    expect(afterMedA.status).toBe(beforeMedA.status);
    expect(afterMedA.updatedAt.toISOString()).toBe(beforeMedA.updatedAt.toISOString());

    // Feature flag photoCompare=false -> 404
    const prevPhotoFlag = env.FEATURE_PHOTO_COMPARE;
    env.FEATURE_PHOTO_COMPARE = false;
    try {
      await request(app)
        .get(`/api/admin/risk/donations/${donA._id}/similar-photos`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
      await request(app)
        .get(`/api${simRes.body.data.matches[0].sourcePhoto.blobPath}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    } finally {
      env.FEATURE_PHOTO_COMPARE = prevPhotoFlag;
    }

    // Verify all AI Assist endpoints pass deep PII scan
    const endpointChecks = [
      await request(app)
        .get('/api/admin/routing/worklist')
        .set('Authorization', `Bearer ${adminToken}`),
      await request(app)
        .get('/api/admin/anomalies')
        .set('Authorization', `Bearer ${adminToken}`),
      await request(app)
        .get('/api/admin/analytics/categories')
        .set('Authorization', `Bearer ${adminToken}`),
      await request(app)
        .get('/api/admin/help/stats')
        .set('Authorization', `Bearer ${adminToken}`),
    ];
    for (const r of endpointChecks) {
      expect(r.status).toBe(200);
      expect(
        deepScanForPii(r.body.data, {
          secretStrings: [
            'alice.secret.p11@example.com',
            'bob.secret.p11@example.com',
            '9998887771',
            '9998887772',
          ],
        })
      ).toEqual([]);
    }
    expect(adminUser._id).toBeTruthy();
  });

  it('extended qa:consistency flags orphan NameAlias rows, stale OrgStats, and duplicate AnomalyAlert dedup entries', async () => {
    const { user: adminUser } = await createSignedInUser({
      name: 'Consistency Admin',
      role: ROLES.ADMIN,
      email: 'cons-admin@p11.test',
    });
    const org = await Organization.create({
      ownerId: adminUser._id,
      contactPerson: 'Org Lead',
      name: 'Consistency NGO',
      type: 'ngo',
      registrationNumber: 'NGO-CONS-11',
      address: 'Main Rd',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      email: 'org-cons@p11.test',
      phone: '9876540011',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });

    // Clean baseline passes
    await NameAlias.create({
      aliasKey: 'cleanbrand',
      canonicalKey: 'paracetamol',
      genericKey: 'paracetamol',
      displayName: 'Paracetamol',
      source: 'admin',
      status: 'active',
      createdBy: adminUser._id,
    });
    await OrgStats.create({
      organizationId: org._id,
      updatedAt: new Date(),
    });
    await AnomalyAlert.create({
      alertCode: 'ANM-P11-001',
      dedupKey: 'submission_spike:2026-12-15',
      type: 'submission_spike',
      severity: 'warning',
      metric: 'daily_donations',
      value: 12,
      baseline: 3,
      threshold: 3,
      messageKey: 'anomalies.messages.submission_spike',
      status: 'open',
    });

    const cleanReport = await runConsistencyCheck({ staleOrgStatsHours: 48 });
    expect(cleanReport.ok).toBe(true);
    expect(cleanReport.anomalies).toEqual([]);

    // Inject: (1) orphan NameAlias, (2) stale OrgStats, (3) duplicate open AnomalyAlert for same type+subjectRef
    await NameAlias.create({
      aliasKey: 'orphanbrand',
      canonicalKey: 'ibuprofen',
      genericKey: 'ibuprofen',
      displayName: 'Ibuprofen',
      source: 'admin',
      status: 'active',
      createdBy: new mongoose.Types.ObjectId(),
    });
    await OrgStats.updateOne(
      { organizationId: org._id },
      { $set: { updatedAt: new Date(Date.now() - 72 * 3600000) } }
    );
    await AnomalyAlert.create({
      alertCode: 'ANM-P11-002',
      dedupKey: 'submission_spike:2026-12-14',
      type: 'submission_spike',
      severity: 'warning',
      metric: 'daily_donations',
      value: 15,
      baseline: 3,
      threshold: 3,
      messageKey: 'anomalies.messages.submission_spike',
      status: 'open',
    });

    const badReport = await runConsistencyCheck({ staleOrgStatsHours: 48 });
    expect(badReport.ok).toBe(false);
    const rules = badReport.anomalies.map((a) => a.rule);
    expect(rules).toContain('ORPHAN_NAME_ALIAS');
    expect(rules).toContain('STALE_ORGSTATS');
    expect(rules).toContain('DUPLICATE_ANOMALY_ALERT_DEDUP');
  });
});
