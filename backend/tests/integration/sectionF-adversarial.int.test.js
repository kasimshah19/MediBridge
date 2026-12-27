import request from 'supertest';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Claim;
let Transfer;
let InventoryLot;
let DisposalRecord;
let Rating;
let AbuseReport;
let PushSubscription;
let emailService;
let pushService;
let digestService;
let reportService;
let errorHandler;

const VALID_PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function makeUser(role, extra = {}) {
  const uid = Math.random().toString(36).slice(2, 8);
  const user = await User.create({
    name: extra.name || `${role}_${uid}`,
    email: extra.email || `${role}.${uid}@medibridge.test`,
    phone: extra.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123!', 10),
    role,
    city: 'Pune',
    state: 'Maharashtra',
    accountStatus: 'active',
    approvalStatus:
      extra.approvalStatus !== undefined
        ? extra.approvalStatus
        : role === 'pharmacist' || role === 'ngo'
          ? 'approved'
          : 'not_required',
    organizationId: extra.organizationId || null,
  });
  const token = jwt.sign(
    { id: user._id.toString(), role: user.role, tokenVersion: 0, jti: crypto.randomUUID() },
    env.JWT_SECRET,
    { expiresIn: '1d' }
  );
  return { user, token };
}

function deepFindForbiddenKeys(obj, forbiddenKeys, trail = '') {
  const hits = [];
  if (!obj || typeof obj !== 'object') return hits;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => hits.push(...deepFindForbiddenKeys(item, forbiddenKeys, `${trail}[${i}]`)));
    return hits;
  }
  for (const [k, v] of Object.entries(obj)) {
    const keyLower = k.toLowerCase();
    const curPath = trail ? `${trail}.${k}` : k;
    if (forbiddenKeys.has(keyLower) && v !== null && v !== undefined && v !== '') {
      hits.push(curPath);
    }
    if (v && typeof v === 'object') {
      hits.push(...deepFindForbiddenKeys(v, forbiddenKeys, curPath));
    }
  }
  return hits;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  env = (await import('../../src/config/env.js')).default;
  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  InventoryLot = (await import('../../src/models/InventoryLot.js')).default;
  DisposalRecord = (await import('../../src/models/DisposalRecord.js')).default;
  Rating = (await import('../../src/models/Rating.js')).default;
  AbuseReport = (await import('../../src/models/AbuseReport.js')).default;
  PushSubscription = (await import('../../src/models/PushSubscription.js')).default;
  emailService = await import('../../src/services/email.service.js');
  pushService = await import('../../src/services/push.service.js');
  digestService = await import('../../src/services/digest.service.js');
  reportService = await import('../../src/services/report.service.js');
  ({ errorHandler } = await import('../../src/middleware/errorHandler.js'));
  app = (await import('../../src/app.js')).default;
  await Promise.all([Organization.syncIndexes(), Donation.syncIndexes(), Medicine.syncIndexes()]);
}, 90000);

beforeEach(async () => {
  await clearTestDb();
  process.env.VAPID_PUBLIC_KEY = 'BTestSectionFVapidPublicKey0123456789ABCDEFGH';
  process.env.VAPID_PRIVATE_KEY = 'TestSectionFVapidPrivateKey0123456789AB';
  process.env.FEATURE_PUSH = 'true';
  process.env.FEATURE_FORECAST = 'true';
  process.env.FEATURE_PICKUPS = 'true';
  process.env.FEATURE_INVENTORY = 'true';
  process.env.FEATURE_RATINGS = 'true';
  process.env.FEATURE_DISPOSAL = 'true';
  process.env.FEATURE_ABUSE_REPORTS = 'true';
  process.env.FEATURE_HELP_ASSISTANT = 'true';
  process.env.FEATURE_PHOTO_COMPARE = 'true';
});

afterAll(async () => {
  await fs.promises.rm(path.resolve('uploads', 'medicine-photos'), { recursive: true, force: true }).catch(() => {});
  await fs.promises.rm(path.resolve('uploads', 'org-docs'), { recursive: true, force: true }).catch(() => {});
  await stopTestDb();
}, 30000);

describe('Section F: Comprehensive Security Probes', () => {
  it('enforces IDOR boundaries across custody, photos, pickups, inventory, ratings, reports, disposal, risk, forecast, and help', async () => {
    const donorA = await makeUser('donor', { phone: '9876500101', name: 'Donor Alpha' });
    const donorB = await makeUser('donor', { phone: '9876500102', name: 'Donor Beta' });
    const pharmApproved = await makeUser('pharmacist', { approvalStatus: 'approved' });
    const pharmPending = await makeUser('pharmacist', { approvalStatus: 'pending' });
    const ngoA = await makeUser('ngo', { approvalStatus: 'approved' });
    const ngoB = await makeUser('ngo', { approvalStatus: 'approved' });
    const ngoUnverified = await makeUser('ngo', { approvalStatus: 'pending' });
    const admin = await makeUser('admin');

    const orgA = await Organization.create({
      ownerId: ngoA.user._id,
      name: 'Care Clinic A',
      type: 'ngo',
      registrationNumber: 'SECF-A',
      contactPerson: 'A Contact',
      email: 'orga@medibridge.test',
      phone: '9876500201',
      address: '10 Secret Street A',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
      isActive: true,
    });
    const orgB = await Organization.create({
      ownerId: ngoB.user._id,
      name: 'Care Clinic B',
      type: 'ngo',
      registrationNumber: 'SECF-B',
      contactPerson: 'B Contact',
      email: 'orgb@medibridge.test',
      phone: '9876500202',
      address: '20 Secret Street B',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411002',
      location: { type: 'Point', coordinates: [73.86, 18.53] },
      verificationStatus: 'verified',
      isActive: true,
    });
    await User.findByIdAndUpdate(ngoA.user._id, { organizationId: orgA._id });
    await User.findByIdAndUpdate(ngoB.user._id, { organizationId: orgB._id });

    // Create Donor A draft with photo + second item rejected for help test
    const donRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorA.token}`)
      .send({
        items: [
          {
            name: 'Paracetamol 500mg',
            batchNumber: 'PARA-SECF-1',
            expiryDate: new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 7),
            quantity: 10,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '99 Private Donor Apt', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { lat: 18.5204, lng: 73.8567 },
        contactPhone: '9876500101',
      });
    expect(donRes.status).toBe(201);
    const donAId = donRes.body.data._id;
    const medAId = donRes.body.data.items[0]._id;

    const upRes = await request(app)
      .post(`/api/donations/${donAId}/items/${medAId}/photos`)
      .set('Authorization', `Bearer ${donorA.token}`)
      .attach('photo', VALID_PNG_1X1, { filename: 'strip.png', contentType: 'image/png' });
    expect([200, 201]).toContain(upRes.status);
    const medReloaded = await Medicine.findById(medAId).lean();
    const photoId = medReloaded.photos[0]._id;

    // Cross-donor & unauthorized NGO photo IDOR check
    expect(
      (await request(app).get(`/api/donations/${donAId}/items/${medAId}/photos/${photoId}`).set('Authorization', `Bearer ${donorB.token}`)).status
    ).toBe(404);
    expect(
      (await request(app).get(`/api/donations/${donAId}/items/${medAId}/photos/${photoId}`).set('Authorization', `Bearer ${ngoB.token}`)).status
    ).toBe(403);

    // BUG-55: Custody trace IDOR (/api/custody/medicines/:id & /donations/:id)
    expect((await request(app).get(`/api/custody/medicines/${medAId}`).set('Authorization', `Bearer ${donorB.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/custody/medicines/${medAId}`).set('Authorization', `Bearer ${ngoB.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/custody/medicines/${medAId}`).set('Authorization', `Bearer ${pharmPending.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/custody/medicines/${medAId}`).set('Authorization', `Bearer ${donorA.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/custody/medicines/${medAId}`).set('Authorization', `Bearer ${pharmApproved.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/custody/medicines/${medAId}`).set('Authorization', `Bearer ${admin.token}`)).status).toBe(200);

    // Claim + Transfer + Pickup + Rating IDOR (NGO B vs Transfer belonging to Donor A & Org A)
    const claimA = await Claim.create({
      claimCode: 'CLM-SECF-1',
      donationId: donAId,
      donorId: donorA.user._id,
      organizationId: orgA._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoA.user._id,
      medicineIds: [medAId],
      distanceKm: 2,
      itemsSnapshot: [],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 86400000),
    });
    const transferA = await Transfer.create({
      transferCode: 'TRF-SECF-1',
      claimId: claimA._id,
      donationId: donAId,
      donorId: donorA.user._id,
      organizationId: orgA._id,
      status: 'completed',
      items: [{
        medicineId: medAId,
        medicineCode: 'MED-SECF-1',
        status: 'received',
        receivedQuantity: 10,
        snapshot: { name: 'Paracetamol 500mg', batchNumber: 'PARA-SECF-1', expiryDate: new Date(Date.now() + 240 * 86400000), quantity: 10, unit: 'strip' },
      }],
    });

    // Inventory lot IDOR (NGO A's lot isolated from NGO B and Donor)
    const lotA = await InventoryLot.create({
      organizationId: orgA._id,
      transferId: transferA._id,
      medicineId: medAId,
      medicineCode: 'MED-LOT-1',
      name: 'Paracetamol 500mg',
      batchNumber: 'PARA-SECF-1',
      expiryDate: new Date(Date.now() + 240 * 86400000),
      unit: 'strip',
      qtyReceived: 10,
      qtyRemaining: 10,
      receivedAt: new Date(),
    });
    expect([403, 404]).toContain((await request(app).get(`/api/inventory/lots/${lotA._id}`).set('Authorization', `Bearer ${ngoB.token}`)).status);
    expect([403, 404]).toContain(
      (
        await request(app)
          .post(`/api/inventory/lots/${lotA._id}/dispense`)
          .set('Authorization', `Bearer ${ngoB.token}`)
          .send({ quantity: 1, purpose: 'outpatient', practitionerConfirmed: true })
      ).status
    );
    expect((await request(app).get(`/api/inventory/lots/${lotA._id}`).set('Authorization', `Bearer ${donorA.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/pickups/${transferA._id}`).set('Authorization', `Bearer ${ngoB.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/pickups/${transferA._id}/calendar.ics`).set('Authorization', `Bearer ${donorB.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/ratings/transfer/${transferA._id}`).set('Authorization', `Bearer ${ngoB.token}`)).status).toBe(403);

    // Disposal IDOR (Donor B cannot log disposal for Donor A's medicine; NGO gets 403 on eligible)
    const dispB = await request(app)
      .post('/api/disposal/records')
      .set('Authorization', `Bearer ${donorB.token}`)
      .send({ medicineId: String(medAId), method: 'take_back_center' });
    expect([400, 403, 404]).toContain(dispB.status);
    expect((await request(app).get('/api/disposal/eligible').set('Authorization', `Bearer ${ngoA.token}`)).status).toBe(403);

    // Risk & Forecast & Safety Reports RBAC / IDOR
    for (const badToken of [donorA.token, pharmApproved.token, ngoA.token]) {
      expect((await request(app).get(`/api/admin/risk/donations/${donAId}`).set('Authorization', `Bearer ${badToken}`)).status).toBe(403);
      expect((await request(app).get(`/api/admin/risk/donations/${donAId}/similar-photos`).set('Authorization', `Bearer ${badToken}`)).status).toBe(403);
      expect((await request(app).get('/api/admin/safety-reports').set('Authorization', `Bearer ${badToken}`)).status).toBe(403);
    }
    expect((await request(app).get('/api/forecast/ngo/summary').set('Authorization', `Bearer ${donorA.token}`)).status).toBe(403);
    expect((await request(app).get('/api/forecast/ngo/summary').set('Authorization', `Bearer ${ngoUnverified.token}`)).status).toBe(403);

    // Help Assistant isolation: Donor B asking donation status does NOT see Donor A's private donation
    await Donation.findByIdAndUpdate(donAId, { status: 'rejected' });
    const helpB = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${donorB.token}`)
      .send({ text: 'Why was my donation rejected?' });
    expect(helpB.status).toBe(200);
    expect(JSON.stringify(helpB.body.data)).not.toContain('Paracetamol 500mg');
    expect(JSON.stringify(helpB.body.data)).not.toContain(String(donAId));

    // Mass assignment on POST /api/donations (forced status='draft', donorId=req.user._id, riskAssessment stripped)
    const massDon = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorB.token}`)
      .send({
        donorId: String(donorA.user._id),
        status: 'approved',
        riskAssessment: { score: 0, level: 'low' },
        items: [{
          name: 'Amoxicillin 500mg',
          batchNumber: 'AMOX-1',
          expiryDate: new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 7),
          quantity: 5,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
        }],
        pickupAddress: { line1: 'Road 2', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { lat: 18.52, lng: 73.85 },
        contactPhone: '9876500102',
      });
    expect(massDon.status).toBe(201);
    expect(massDon.body.data.status).toBe('draft');
    expect(String(massDon.body.data.donorId)).toBe(String(donorB.user._id));

    // Mass assignment on POST /api/organizations (forced verificationStatus='draft' & ownerId=req.user._id)
    const freshNgo = await makeUser('ngo', { approvalStatus: 'approved' });
    const massOrg = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${freshNgo.token}`)
      .send({
        ownerId: String(donorA.user._id),
        verificationStatus: 'verified',
        isActive: true,
        name: 'Unverified Mass Org',
        type: 'ngo',
        registrationNumber: 'MASS-ORG-1',
        contactPerson: 'Tester',
        email: 'massorg@medibridge.test',
        phone: '9876500333',
        address: '123 Test Rd',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        location: { lat: 18.52, lng: 73.85 },
      });
    expect([200, 201]).toContain(massOrg.status);
    const createdOrg = massOrg.body.data.organization || massOrg.body.data;
    expect(createdOrg.verificationStatus).toBe('draft');
    expect(String(createdOrg.ownerId)).toBe(String(freshNgo.user._id));
  });

  it('rejects JWT alg:none, wrong signature, tampered claims, and open redirect/SSRF vectors', async () => {
    const donor = await makeUser('donor');

    // 1. JWT alg: none attack
    const headerNone = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ id: donor.user._id.toString(), role: 'admin', tokenVersion: 0 })).toString('base64url');
    const noneJwt = `${headerNone}.${payload}.`;
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${noneJwt}`)).status).toBe(401);

    // 2. Wrong signing secret
    const forgedJwt = jwt.sign({ id: donor.user._id.toString(), role: 'admin', tokenVersion: 0 }, 'wrong_secret_1234567890');
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forgedJwt}`)).status).toBe(401);

    // 3. SSRF via Web Push endpoint (BUG-54) -> http, localhost, 127.0.0.1, 169.254.169.254, 10.x, [::1] blocked 400
    for (const badEndpoint of [
      'http://127.0.0.1:5000/api/internal/jobs/expiry',
      'https://localhost:3000/steal',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.5/hook',
      'https://192.168.1.1/admin',
      'https://[::1]/hook',
    ]) {
      const ssrfRes = await request(app)
        .post('/api/push/subscribe')
        .set('Authorization', `Bearer ${donor.token}`)
        .send({
          subscription: {
            endpoint: badEndpoint,
            keys: { p256dh: 'BTestKeyValidLength0123456789ABCDEF', auth: 'AuthKey123456' },
          },
        });
      expect(ssrfRes.status).toBe(400);
    }

    // Valid public HTTPS push endpoint still accepted
    const okPush = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', `Bearer ${donor.token}`)
      .send({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-123',
          keys: { p256dh: 'BTestKeyValidLength0123456789ABCDEF', auth: 'AuthKey123456' },
        },
      });
    expect(okPush.status).toBe(201);

    // 4. Open redirect guard in push URL sanitizer
    expect(pushService.sanitizeInternalUrl('//evil.example.com/phish')).toBe('/notifications');
    expect(pushService.sanitizeInternalUrl('https://evil.example.com')).toBe('/notifications');
    expect(pushService.sanitizeInternalUrl('javascript:alert(1)')).toBe('/notifications');
    expect(pushService.sanitizeInternalUrl('/donor/donations/123')).toBe('/donor/donations/123');
  });

  it('escapes HTML XSS in transactional & digest emails, prevents CSV CR/formula injection, and validates PDF receipts', async () => {
    const xssPayload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
    const mail = emailService.renderTransactionalEmail(
      'orgRejected',
      { name: xssPayload, orgName: '"><svg onload=alert(1)>', note: xssPayload },
      'en'
    );
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<img src=x');
    expect(mail.html).not.toContain('<svg onload');
    expect(mail.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');

    const digest = emailService.renderDailyDigestEmail({
      name: xssPayload,
      items: [{ text: xssPayload, path: '//evil.com' }],
      dashboardUrl: 'javascript:alert(1)',
      unsubscribeUrl: 'https://medi-bridge.test/unsub',
      preferencesUrl: 'https://medi-bridge.test/prefs',
    });
    expect(digest.html).not.toContain('<script>');
    expect(digest.html).not.toContain('href="javascript:');
    expect(digest.html).not.toContain('href="//evil.com');

    // CSV CR & formula neutralization (BUG-56)
    expect(reportService.sanitizeCsvCell('=CMD|calc')).toBe("'=CMD|calc");
    expect(reportService.sanitizeCsvCell('+SUM(1,1)')).toBe(`"'+SUM(1,1)"`);
    expect(reportService.sanitizeCsvCell('-1+1')).toBe("'-1+1");
    expect(reportService.sanitizeCsvCell('@SUM(1,1)')).toBe(`"'@SUM(1,1)"`);
    expect(reportService.sanitizeCsvCell('line1\r=cmd')).toBe('"line1\r=cmd"');
  });

  it('handles oversized JSON, malformed JSON, wrong Content-Type, parameter pollution, and production error suppression cleanly', async () => {
    const donor = await makeUser('donor');

    // 1. Oversized payload (> 100kb) -> 413 cleanly
    const hugeBody = { text: 'A'.repeat(130 * 1024) };
    const overRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donor.token}`)
      .send(hugeBody);
    expect(overRes.status).toBe(413);

    // 2. Malformed JSON in production mode -> 400 and NO stack trace leakage
    const prevEnv = env.NODE_ENV;
    env.NODE_ENV = 'production';
    try {
      const badJson = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email": "broken');
      expect(badJson.status).toBe(400);
      expect(badJson.body.stack).toBeUndefined();

      // 3. Unhandled 500 error hides internal stack & message in production
      const leakApp = express();
      leakApp.get('/boom', () => {
        throw new Error('MongoServerError: secret internal connection string leaked');
      });
      leakApp.use(errorHandler);
      const leakRes = await request(leakApp).get('/boom');
      expect(leakRes.status).toBe(500);
      expect(leakRes.body.stack).toBeUndefined();
      expect(leakRes.body.message).not.toContain('secret internal connection');

      // 4. Clickjacking & security headers present on responses
      const healthRes = await request(app).get('/api/health');
      expect(healthRes.headers['x-frame-options']).toBe('DENY');
      expect(healthRes.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    } finally {
      env.NODE_ENV = prevEnv;
    }

    // 5. Wrong Content-Type -> handled cleanly (400 validation error, never 500)
    const wrongCt = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'text/plain')
      .send('email=test@example.com');
    expect(wrongCt.status).toBe(400);

    // 6. HTTP Parameter Pollution (repeated params) -> HPP normalizes without 500
    const hppRes = await request(app)
      .get('/api/donations/my?status=approved&status=rejected&limit=10&limit=15')
      .set('Authorization', `Bearer ${donor.token}`);
    expect(hppRes.status).toBe(200);
    const hppOverLimit = await request(app)
      .get('/api/donations/my?limit=10&limit=999999')
      .set('Authorization', `Bearer ${donor.token}`);
    expect(hppOverLimit.status).toBe(400);
  });

  it('prevents user enumeration, handover token replay, unsubscribe token tampering, and role PII leaks', async () => {
    const donor = await makeUser('donor', { phone: '9876543210', email: 'real.donor@medibridge.test' });
    const pharm = await makeUser('pharmacist', { approvalStatus: 'approved' });
    const ngo = await makeUser('ngo', { approvalStatus: 'approved' });

    // 1. Login & forgot-password non-enumeration
    const loginUnknown = await request(app).post('/api/auth/login').send({ email: 'nobody@medibridge.test', password: 'WrongPassword1!' });
    const loginWrongPass = await request(app).post('/api/auth/login').send({ email: donor.user.email, password: 'WrongPassword1!' });
    expect(loginUnknown.status).toBe(401);
    expect(loginWrongPass.status).toBe(401);
    expect(loginUnknown.body.message).toBe(loginWrongPass.body.message);

    const fpUnknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@medibridge.test' });
    const fpKnown = await request(app).post('/api/auth/forgot-password').send({ email: donor.user.email });
    expect(fpUnknown.status).toBe(200);
    expect(fpKnown.status).toBe(200);
    expect(fpUnknown.body.message).toBe(fpKnown.body.message);

    // 2. Unsubscribe token tampering rejected 400 and does NOT disable digest
    const validUnsubToken = digestService.signDigestUnsubscribeToken(donor.user._id);
    const tamperedToken = `${validUnsubToken.slice(0, -4)}AAAA`;
    const unsubBad = await request(app)
      .get(`/api/public/digest/unsubscribe?token=${encodeURIComponent(tamperedToken)}`)
      .set('Accept', 'application/json');
    expect(unsubBad.status).toBe(400);
    const unsubOk = await request(app)
      .get(`/api/public/digest/unsubscribe?token=${encodeURIComponent(validUnsubToken)}`)
      .set('Accept', 'application/json');
    expect(unsubOk.status).toBe(200);
    expect(unsubOk.body.data.emailDigestEnabled).toBe(false);

    // 3. Push payload copy never includes donor PII or secrets
    const pushCopy = (await import('../../src/i18n/pushDictionaries.js')).getPrivacySafePushCopy({
      type: 'match_accepted',
      lang: 'en',
      link: '/donor/matches',
    });
    expect(JSON.stringify(pushCopy)).not.toMatch(/9876543210|real\.donor@|Secret Street|password/i);

    // 4. Deep PII & hash leak scan on pharmacist queue & public verify
    const don = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-PII-1',
      status: 'under_verification',
      submittedAt: new Date(),
      pickupAddress: { line1: '777 Secret Donor Lane', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
      riskAssessment: { score: 75, level: 'high', signals: [{ code: 'TEST', points: 75, message: 'High risk' }] },
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor.user._id,
      medicineId: 'MED-PII-VERIFY-1',
      name: 'Cetirizine 10mg',
      batchNumber: 'CET-PII',
      expiryDate: new Date(Date.now() + 220 * 86400000),
      quantity: 5,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      priority: 'normal',
    });
    await Donation.findByIdAndUpdate(don._id, { items: [med._id] });

    const pharmQueue = await request(app)
      .get('/api/verification/queue')
      .set('Authorization', `Bearer ${pharm.token}`);
    expect(pharmQueue.status).toBe(200);
    const pharmBodyStr = JSON.stringify(pharmQueue.body);
    expect(pharmBodyStr).not.toContain('9876543210');
    expect(pharmBodyStr).not.toContain('777 Secret Donor Lane');
    expect(pharmBodyStr).not.toContain('real.donor@medibridge.test');
    expect(deepFindForbiddenKeys(pharmQueue.body, new Set(['contactphone', 'email', 'phash', 'phashchunks', 'riskassessment']))).toEqual([]);

    const publicVerify = await request(app).get('/api/public/verify/MED-PII-VERIFY-1');
    expect(publicVerify.status).toBe(200);
    expect(deepFindForbiddenKeys(publicVerify.body, new Set(['contactphone', 'phone', 'email', 'pickupaddress', 'location', 'phash', 'riskassessment']))).toEqual([]);

    // 5. Handover single-use token replay & NGO isolation
    const org = await Organization.create({
      ownerId: ngo.user._id,
      name: 'Verified Clinic',
      type: 'ngo',
      registrationNumber: 'VER-CLN-1',
      contactPerson: 'Manager',
      email: 'clinic@medibridge.test',
      phone: '9876500999',
      address: '10 Clinic Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
      isActive: true,
    });
    await User.findByIdAndUpdate(ngo.user._id, { organizationId: org._id });
    const clm = await Claim.create({
      claimCode: 'CLM-REPLAY-1',
      donationId: don._id,
      donorId: donor.user._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngo.user._id,
      medicineIds: [med._id],
      distanceKm: 1,
      itemsSnapshot: [],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 86400000),
    });
    const tr = await Transfer.create({
      transferCode: 'TRF-REPLAY-1',
      claimId: clm._id,
      donationId: don._id,
      donorId: donor.user._id,
      organizationId: org._id,
      status: 'scheduled',
      items: [{
        medicineId: med._id,
        medicineCode: 'MED-PII-VERIFY-1',
        status: 'pending',
        snapshot: { name: 'Cetirizine 10mg', batchNumber: 'CET-PII', expiryDate: med.expiryDate, quantity: 5, unit: 'strip' },
      }],
    });
    const genRes = await request(app)
      .post(`/api/transfers/${tr._id}/handover-token`)
      .set('Authorization', `Bearer ${donor.token}`);
    expect(genRes.status).toBe(200);
    const handoverToken = genRes.body.data.token;

    const lookupRes = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ngo.token}`)
      .send({ token: handoverToken });
    expect(lookupRes.status).toBe(200);

    const firstRecv = await request(app)
      .post(`/api/transfers/${tr._id}/receive`)
      .set('Authorization', `Bearer ${ngo.token}`)
      .send({
        token: handoverToken,
        items: [{
          medicineId: String(med._id),
          decision: 'received',
          receivedQuantity: 5,
          checklist: { packagingIntact: true, batchMatches: true, expiryMatches: true, quantityMatches: true },
        }],
      });
    expect(firstRecv.status).toBe(200);

    // Replay same token on lookup & receive -> rejected (400 / 409)
    const replayLookup = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${ngo.token}`)
      .send({ token: handoverToken });
    expect(replayLookup.status).toBe(409);

    const replayRecv = await request(app)
      .post(`/api/transfers/${tr._id}/receive`)
      .set('Authorization', `Bearer ${ngo.token}`)
      .send({
        token: handoverToken,
        items: [{
          medicineId: String(med._id),
          decision: 'received',
          receivedQuantity: 5,
          checklist: { packagingIntact: true, batchMatches: true, expiryMatches: true, quantityMatches: true },
        }],
      });
    expect([400, 409]).toContain(replayRecv.status);
  });

  it('blocks PATCH mass assignment, rating/report/routing IDOR, multipart field tricks, PDF XSS execution, and push payload PII', async () => {
    const donorA = await makeUser('donor', { phone: '9876540001', email: 'da.deep@medibridge.test' });
    const donorB = await makeUser('donor', { phone: '9876540002', email: 'db.deep@medibridge.test' });
    const pharm = await makeUser('pharmacist', { approvalStatus: 'approved' });
    const ngo = await makeUser('ngo', { approvalStatus: 'approved' });
    const admin = await makeUser('admin');

    const org = await Organization.create({
      ownerId: ngo.user._id,
      name: '<script>alert("org")</script> Clinic',
      type: 'ngo',
      registrationNumber: 'DEEP-ORG-1',
      contactPerson: 'Org Lead',
      email: 'deeporg@medibridge.test',
      phone: '9876540003',
      address: '100 Org Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
      isActive: true,
    });
    await User.findByIdAndUpdate(ngo.user._id, { organizationId: org._id });

    // 1. Mass assignment on PATCH /api/organizations/me (locked 409 on verified, and ignored on draft) & POST /api/requirements & PATCH /api/donations/:id
    const patchOrgVerified = await request(app)
      .patch('/api/organizations/me')
      .set('Authorization', `Bearer ${ngo.token}`)
      .send({
        description: 'Safe update',
        verificationStatus: 'rejected',
        ownerId: String(donorA.user._id),
      });
    expect(patchOrgVerified.status).toBe(409);

    const draftNgo = await makeUser('ngo', { approvalStatus: 'pending' });
    const draftOrgRes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${draftNgo.token}`)
      .send({
        name: 'Draft Clinic',
        type: 'ngo',
        registrationNumber: 'DRAFT-MASS-1',
        contactPerson: 'Lead',
        email: 'draftclinic@medibridge.test',
        phone: '9876540099',
        address: '101 Draft Ave',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        location: { lat: 18.52, lng: 73.85 },
      });
    expect(draftOrgRes.status).toBe(201);
    const patchDraftOrg = await request(app)
      .patch('/api/organizations/me')
      .set('Authorization', `Bearer ${draftNgo.token}`)
      .send({
        description: 'Safe draft update',
        verificationStatus: 'verified',
        isActive: true,
        ownerId: String(donorA.user._id),
      });
    expect(patchDraftOrg.status).toBe(200);
    const draftOrgId = (draftOrgRes.body.data.organization || draftOrgRes.body.data)._id;
    const reloadedDraftOrg = await Organization.findById(draftOrgId).lean();
    expect(reloadedDraftOrg.verificationStatus).toBe('draft');
    expect(String(reloadedDraftOrg.ownerId)).toBe(String(draftNgo.user._id));

    const reqRes = await request(app)
      .post('/api/requirements')
      .set('Authorization', `Bearer ${ngo.token}`)
      .send({
        medicineName: '<script>alert("req")</script> Amoxicillin 500mg',
        quantityNeeded: 10,
        unit: 'strip',
        urgency: 'routine',
        description: '<img src=x onerror=alert(1)> urgent stock',
        status: 'fulfilled',
        organizationId: String(donorA.user._id),
      });
    expect([200, 201]).toContain(reqRes.status);
    const createdReq = reqRes.body.data.requirement || reqRes.body.data;
    expect(createdReq.status).toBe('open');
    expect(String(createdReq.organizationId)).toBe(String(org._id));

    const donRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorA.token}`)
      .send({
        items: [{
          name: '<script>alert("med")</script> Dolo 650',
          batchNumber: 'DOLO-XSS',
          expiryDate: new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 7),
          quantity: 10,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
        }],
        pickupAddress: { line1: '55 Hidden Lane', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { lat: 18.52, lng: 73.85 },
        contactPhone: '9876540001',
      });
    expect(donRes.status).toBe(201);
    const donId = donRes.body.data._id;
    const medId = donRes.body.data.items[0]._id;

    const patchDon = await request(app)
      .patch(`/api/donations/${donId}`)
      .set('Authorization', `Bearer ${donorA.token}`)
      .send({ status: 'approved', donorId: String(donorB.user._id), contactPhone: '9876540001' });
    expect([200, 400]).toContain(patchDon.status);
    expect((await Donation.findById(donId).lean()).status).toBe('draft');
    expect(String((await Donation.findById(donId).lean()).donorId)).toBe(String(donorA.user._id));

    // 2. Multipart field tricks: wrong field name + oversized >5MB binary + ELF/EXE spoofed JPEG
    const wrongField = await request(app)
      .post(`/api/donations/${donId}/items/${medId}/photos`)
      .set('Authorization', `Bearer ${donorA.token}`)
      .attach('evilField', VALID_PNG_1X1, { filename: 'strip.png', contentType: 'image/png' });
    expect([400, 415]).toContain(wrongField.status);

    const exeSpoof = await request(app)
      .post(`/api/donations/${donId}/items/${medId}/photos`)
      .set('Authorization', `Bearer ${donorA.token}`)
      .attach('photo', Buffer.from('MZ\x90\x00\x03\x00\x00\x00shellcode'), {
        filename: 'evil.php.jpg',
        contentType: 'image/jpeg',
      });
    expect([400, 415]).toContain(exeSpoof.status);

    // 3. Ratings, Safety Reports & Routing IDOR
    const claim = await Claim.create({
      claimCode: 'CLM-DEEP-1',
      donationId: donId,
      donorId: donorA.user._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngo.user._id,
      medicineIds: [medId],
      distanceKm: 1,
      itemsSnapshot: [],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 86400000),
    });
    const tr = await Transfer.create({
      transferCode: 'TRF-DEEP-1',
      claimId: claim._id,
      donationId: donId,
      donorId: donorA.user._id,
      organizationId: org._id,
      status: 'completed',
      completedAt: new Date(),
      items: [{
        medicineId: medId,
        medicineCode: 'MED-DEEP-1',
        status: 'received',
        receivedQuantity: 10,
        snapshot: { name: '<script>alert("med")</script> Dolo 650', batchNumber: 'DOLO-XSS', expiryDate: new Date(Date.now() + 240 * 86400000), quantity: 10, unit: 'strip' },
      }],
    });
    const ratingA = await Rating.create({
      transferId: tr._id,
      donationId: donId,
      direction: 'donor_to_org',
      raterUserId: donorA.user._id,
      targetUserId: ngo.user._id,
      targetOrganizationId: org._id,
      stars: 5,
      tags: ['on_time'],
      comment: '<script>alert("rating")</script> smooth',
    });
    expect((await request(app).patch(`/api/ratings/${ratingA._id}`).set('Authorization', `Bearer ${donorB.token}`).send({ stars: 1 })).status).toBe(403);
    expect([403, 404]).toContain((await request(app).get(`/api/routing/suggestions/${donId}`).set('Authorization', `Bearer ${donorB.token}`)).status);

    await AbuseReport.create({
      reportCode: 'RPT-SECF-1',
      reporterId: donorA.user._id,
      targetType: 'organization',
      targetId: org._id,
      targetOrganizationId: org._id,
      category: 'other',
      description: '<script>alert("report")</script> issue report over 20 characters',
    });
    const reportsB = await request(app).get('/api/safety-reports/my').set('Authorization', `Bearer ${donorB.token}`);
    expect(reportsB.status).toBe(200);
    expect(reportsB.body.data.reports || reportsB.body.data.items || []).toHaveLength(0);

    // 4. Receipt PDF & Admin Donations PDF with XSS strings emit valid %PDF- documents
    const receiptPdf = await request(app)
      .get(`/api/transfers/${tr._id}/receipt.pdf`)
      .set('Authorization', `Bearer ${donorA.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(receiptPdf.status).toBe(200);
    expect(receiptPdf.headers['content-type']).toContain('application/pdf');
    expect(receiptPdf.body.toString('latin1').startsWith('%PDF-')).toBe(true);

    const adminReportPdf = await request(app)
      .get('/api/admin/reports/donations?format=pdf')
      .set('Authorization', `Bearer ${admin.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(adminReportPdf.status).toBe(200);
    expect(adminReportPdf.body.toString('latin1').startsWith('%PDF-')).toBe(true);

    // 5. Pharmacist detail & NGO pre-claim available PII scan
    await Donation.findByIdAndUpdate(donId, { status: 'under_verification', submittedAt: new Date() });
    const pharmDetail = await request(app)
      .get(`/api/verification/donations/${donId}`)
      .set('Authorization', `Bearer ${pharm.token}`);
    expect(pharmDetail.status).toBe(200);
    expect(deepFindForbiddenKeys(pharmDetail.body, new Set(['contactphone', 'email', 'phash', 'phashchunks', 'riskassessment']))).toEqual([]);
    expect(JSON.stringify(pharmDetail.body)).not.toContain('55 Hidden Lane');

    await Medicine.findByIdAndUpdate(medId, { status: 'approved' });
    const ngoAvail = await request(app).get('/api/ngo/available').set('Authorization', `Bearer ${ngo.token}`);
    expect(ngoAvail.status).toBe(200);
    expect(deepFindForbiddenKeys(ngoAvail.body, new Set(['contactphone', 'email', 'phash', 'phashchunks', 'riskassessment']))).toEqual([]);
    expect(JSON.stringify(ngoAvail.body)).not.toContain('9876540001');

    // 6. Live Web Push wire payload excludes all donor PII
    const sentPushPayloads = [];
    pushService.setWebPushClient({
      setVapidDetails() {},
      async sendNotification(sub, payload) {
        sentPushPayloads.push(JSON.parse(payload));
        return { statusCode: 201 };
      },
    });
    await User.findByIdAndUpdate(donorA.user._id, {
      'notificationPrefs.push.enabled': true,
      'notificationPrefs.push.categories': ['match'],
    });
    await PushSubscription.create({
      userId: donorA.user._id,
      endpointHash: pushService.hashEndpoint('https://fcm.googleapis.com/fcm/send/secf-push-1'),
      endpoint: 'https://fcm.googleapis.com/fcm/send/secf-push-1',
      keys: { p256dh: 'BTestKeyValidLength0123456789ABCDEF', auth: 'AuthKey123456' },
      language: 'en',
    });
    const DeliveryModel = (await import('../../src/models/Delivery.js')).default;
    const deliv = await DeliveryModel.create({
      userId: donorA.user._id,
      category: 'match',
      url: '/donor/matches',
      tag: 'mb-match-1',
      urgent: true,
    });
    await pushService.dispatchDelivery(deliv._id);
    pushService.setWebPushClient(null);
    expect(sentPushPayloads.length).toBe(1);
    expect(sentPushPayloads[0]).toMatchObject({ category: 'match', url: '/donor/matches' });
    expect(JSON.stringify(sentPushPayloads[0])).not.toMatch(/9876540001|da\.deep@|55 Hidden Lane/i);
  });
});
