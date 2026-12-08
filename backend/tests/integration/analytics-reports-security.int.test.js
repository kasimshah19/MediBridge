import { execFileSync } from 'child_process';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Verification;
let Claim;
let Transfer;
let AuditLog;
let Notification;
let analyticsService;
let createLimiter;
let errorHandler;

const PII_KEYS = new Set(['phone', 'contactphone', 'email', 'address', 'pickupaddress', 'password', 'passwordhash']);

function assertNoPiiKeys(obj, trail = '') {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoPiiKeys(item, `${trail}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (PII_KEYS.has(k.toLowerCase())) {
      throw new Error(`PII key leaked in analytics response: ${trail}.${k}`);
    }
    assertNoPiiKeys(v, `${trail}.${k}`);
  }
}

async function seedAdmin() {
  const admin = await User.create({
    name: 'Analytics Admin',
    email: 'an.admin@example.com',
    phone: '9876500500',
    passwordHash: await bcrypt.hash('Password123', 10),
    role: 'admin',
    city: 'Mumbai',
    approvalStatus: 'approved',
    accountStatus: 'active',
  });
  const token = jwt.sign({ id: admin._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { admin, token };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  env = (await import('../../src/config/env.js')).default;
  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  analyticsService = (await import('../../src/services/analytics.service.js')).default;
  ({ createLimiter } = await import('../../src/config/rateLimits.js'));
  ({ errorHandler } = await import('../../src/middleware/errorHandler.js'));
  app = (await import('../../src/app.js')).default;
}, 90000);

beforeEach(async () => {
  await clearTestDb();
  analyticsService.clearAnalyticsCache();
});

afterAll(async () => {
  await stopTestDb();
}, 30000);

describe('Integration Section B.8 / B.11: Analytics, Reports, Security & Index Explanations', () => {
  describe('B.8 Real-DB Analytics & Reports (PDF/CSV + Formula Injection + Zero-Fill + No PII)', () => {
    it('computes exact KPIs across all 10 analytics endpoints, handles empty ranges cleanly, and downloads all reports safely', async () => {
      const { admin, token: adminToken } = await seedAdmin();

      const donor = await User.create({
        name: '=CMD("calc") Donor',
        email: 'd.ana@example.com',
        phone: '9876500501',
        passwordHash: 'hash',
        role: 'donor',
        city: 'Mumbai',
      });
      const donorToken = jwt.sign({ id: donor._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });

      const pharm = await User.create({
        name: 'Vikram Singh',
        email: 'p.ana@example.com',
        phone: '9876500502',
        passwordHash: 'hash',
        role: 'pharmacist',
        city: 'Mumbai',
        approvalStatus: 'approved',
        pharmacistProfile: { licenseNumber: 'MH-11', pharmacyName: 'Life Pharmacy', registrationState: 'MH' },
      });
      const ngoUser = await User.create({
        name: 'NGO Owner',
        email: 'n.ana@example.com',
        phone: '9876500503',
        passwordHash: 'hash',
        role: 'ngo',
        city: 'Mumbai',
        approvalStatus: 'approved',
      });
      const org = await Organization.create({
        ownerId: ngoUser._id,
        name: '+Seva Health Trust',
        type: 'ngo',
        registrationNumber: 'NGO-ANA-1',
        contactPerson: 'NGO Lead',
        email: 'contact@seva.org',
        phone: '9876500503',
        address: 'Private Street 1',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
        location: { type: 'Point', coordinates: [72.8777123, 19.076123] },
        verificationStatus: 'verified',
      });

      const don = await Donation.create({
        donorId: donor._id,
        donationCode: 'DON-ANA-1',
        status: 'completed',
        pickupAddress: { line1: 'Hidden Street 9', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        pickupLocation: { city: 'Mumbai', state: 'Maharashtra', coordinates: [72.877789, 19.076456] },
        location: { type: 'Point', coordinates: [72.877789, 19.076456] },
        contactPhone: '9876500501',
        submittedAt: new Date(),
      });
      const med1 = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        medicineId: 'MED-ANA-1',
        name: '=HYPERLINK("http://evil")',
        nameLower: 'paracetamol',
        batchNumber: '+BATCH1',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 25,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'transferred',
        priority: 'normal',
        screening: { status: 'passed', reasons: [] },
      });
      const med2 = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        medicineId: 'MED-ANA-2',
        name: 'Expired Syrup',
        nameLower: 'expired syrup',
        batchNumber: '-BATCH2',
        expiryDate: new Date(Date.now() - 86400000),
        quantity: 5,
        unit: 'bottle',
        medicineType: 'syrup',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'expired',
        priority: 'critical',
        rejectionSource: 'auto_screening',
        screening: { status: 'rejected', reasons: [{ code: 'EXPIRED_MEDICINE', message: 'Expired' }] },
      });
      don.items = [med1._id, med2._id];
      await don.save();

      await Verification.create({
        medicineId: med1._id,
        donationId: don._id,
        pharmacistId: pharm._id,
        decision: 'approved',
        checklist: { packagingIntact: true, batchReadable: true, expiryValid: true, storageReliable: true, authenticityEstablished: true, policyEligible: true },
        snapshot: { name: med1.name, batchNumber: med1.batchNumber, expiryDate: med1.expiryDate, quantity: 25, packagingCondition: 'sealed' },
        verifiedAt: new Date(),
      });

      const claim = await Claim.create({
        claimCode: 'CLM-ANA-1',
        donationId: don._id,
        donorId: donor._id,
        organizationId: org._id,
        initiatedBy: 'ngo',
        initiatedByUserId: ngoUser._id,
        medicineIds: [med1._id],
        itemsSnapshot: [{ medicineId: med1._id, name: med1.name, batchNumber: med1.batchNumber, expiryDate: med1.expiryDate, quantity: 25, unit: 'strip' }],
        status: 'completed',
        expiresAt: new Date(Date.now() + 72 * 3600000),
        respondedAt: new Date(),
        respondedBy: donor._id,
        distanceKm: 2,
      });

      await Transfer.create({
        transferCode: 'TRF-ANA-1',
        claimId: claim._id,
        donationId: don._id,
        donorId: donor._id,
        organizationId: org._id,
        status: 'completed',
        completedAt: new Date(),
        items: [{
          medicineId: med1._id,
          medicineCode: 'MED-ANA-1',
          snapshot: { name: med1.name, batchNumber: med1.batchNumber, expiryDate: med1.expiryDate, quantity: 25, unit: 'strip' },
          status: 'received',
          receivedQuantity: 25,
          receivedAt: new Date(),
        }],
      });

      await Notification.create({ userId: donor._id, title: 'Unread', message: 'Hi', type: 'system', isRead: false });
      await AuditLog.create({ userId: admin._id, action: 'LOGIN_FAILED', ip: '10.0.0.2' });

      // Non-admin blocked
      expect((await request(app).get('/api/admin/analytics/overview').set('Authorization', `Bearer ${donorToken}`)).status).toBe(403);
      expect((await request(app).get('/api/admin/reports/donations?format=csv').set('Authorization', `Bearer ${donorToken}`)).status).toBe(403);

      // Range > 366 days -> 422
      const tooWide = await request(app)
        .get('/api/admin/analytics/overview?from=2024-01-01&to=2026-01-01')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(tooWide.status).toBe(422);

      // All 10 analytics endpoints
      const endpoints = [
        '/api/admin/analytics/overview',
        '/api/admin/analytics/timeseries?metric=donations&interval=day',
        '/api/admin/analytics/timeseries?metric=verifications&interval=week',
        '/api/admin/analytics/timeseries?metric=handovers&interval=month',
        '/api/admin/analytics/timeseries?metric=medicines&interval=day',
        '/api/admin/analytics/timeseries?metric=matches&interval=day',
        '/api/admin/analytics/timeseries?metric=users&interval=day',
        '/api/admin/analytics/funnel',
        '/api/admin/analytics/rejections',
        '/api/admin/analytics/expiry',
        '/api/admin/analytics/top-medicines?limit=10',
        '/api/admin/analytics/organizations',
        '/api/admin/analytics/pharmacists',
        '/api/admin/analytics/geo',
        '/api/admin/analytics/system',
      ];

      for (const ep of endpoints) {
        const res = await request(app).get(ep).set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        assertNoPiiKeys(res.body.data, ep);
        expect(JSON.stringify(res.body)).not.toContain('9876500501');
        expect(JSON.stringify(res.body)).not.toContain('Hidden Street');
      }

      const ov = await request(app).get('/api/admin/analytics/overview').set('Authorization', `Bearer ${adminToken}`);
      expect(ov.body.data.current.donationsSubmitted).toBe(1);
      expect(ov.body.data.current.medicinesSubmitted).toBe(2);
      expect(ov.body.data.current.wastagePreventedUnits).toBe(25);
      expect(ov.body.data.current.handoversCompleted).toBe(1);

      // Empty date range returns zero-filled buckets cleanly
      const emptyTs = await request(app)
        .get('/api/admin/analytics/timeseries?metric=donations&interval=day&from=2020-01-01&to=2020-01-05')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(emptyTs.status).toBe(200);
      expect(emptyTs.body.data.series.length).toBe(5);
      expect(emptyTs.body.data.series.every((b) => b.value === 0)).toBe(true);

      // Reports: invalid format combinations -> 422
      expect((await request(app).get('/api/admin/reports/platform-summary?format=csv').set('Authorization', `Bearer ${adminToken}`)).status).toBe(422);
      expect((await request(app).get('/api/admin/reports/audit?format=pdf').set('Authorization', `Bearer ${adminToken}`)).status).toBe(422);

      // All valid PDF reports
      for (const type of ['platform-summary', 'donations', 'verifications', 'handovers', 'expiry']) {
        const r = await request(app).get(`/api/admin/reports/${type}?format=pdf`).set('Authorization', `Bearer ${adminToken}`);
        expect(r.status).toBe(200);
        expect(r.headers['content-type']).toMatch(/application\/pdf/);
      }

      // All valid CSV reports + CSV formula injection neutralized
      for (const type of ['donations', 'verifications', 'handovers', 'expiry', 'audit']) {
        const r = await request(app).get(`/api/admin/reports/${type}?format=csv`).set('Authorization', `Bearer ${adminToken}`);
        expect(r.status).toBe(200);
        expect(r.headers['content-type']).toMatch(/text\/csv/);
        // Ensure no cell starts unescaped with = or + or - formula
        expect(r.text).not.toMatch(/(?:^|,)=HYPERLINK/m);
        expect(r.text).not.toMatch(/(?:^|,)\+BATCH1/m);
      }

      // Wait briefly for audit log insert
      await new Promise((r) => setTimeout(r, 150));
      expect(await AuditLog.countDocuments({ action: 'REPORT_GENERATED' })).toBeGreaterThanOrEqual(5);
    });
  });

  describe('B.11 Security Headers, Error Sanitization, Rate Limiting, Env Prod Guard & Mongo Explain', () => {
    it('returns strict Helmet headers, hides stack trace in production errorHandler, triggers 429 Retry-After, and enforces env secrets in production', async () => {
      const h = await request(app).get('/api/health');
      expect(h.headers['x-frame-options']).toBe('DENY');
      expect(h.headers['x-content-type-options']).toBe('nosniff');
      expect(h.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
      expect(h.headers['x-request-id']).toBeTruthy();

      // Oversized JSON > 100kb -> 413
      const bigJson = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send({ email: 'a@b.com', password: 'x'.repeat(130 * 1024) });
      expect(bigJson.status).toBe(413);

      // Rate limiter enforces 429 with Retry-After
      const miniApp = express();
      miniApp.use(createLimiter({ windowMs: 60000, max: 2, skip: () => false }));
      miniApp.get('/ping', (_req, res) => res.json({ ok: true }));
      await request(miniApp).get('/ping');
      await request(miniApp).get('/ping');
      const blocked = await request(miniApp).get('/ping');
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();

      // Production errorHandler strips stack & keeps requestId
      const origEnv = env.NODE_ENV;
      env.NODE_ENV = 'production';
      const errApp = express();
      errApp.use((req, _res, next) => { req.id = 'req-qa-123'; next(); });
      errApp.get('/boom', () => { throw new Error('Sensitive SQL or Mongo internals'); });
      errApp.use(errorHandler);
      const errRes = await request(errApp).get('/boom');
      env.NODE_ENV = origEnv;
      expect(errRes.status).toBe(500);
      expect(errRes.body.stack).toBeUndefined();
      expect(errRes.body.requestId).toBe('req-qa-123');
      expect(errRes.body.message).not.toContain('Sensitive');

      // Production env validation refuses weak/placeholder secrets
      expect(() =>
        execFileSync(process.execPath, ['-e', "import('./src/config/env.js')"], {
          env: {
            ...process.env,
            NODE_ENV: 'production',
            MONGODB_URI: 'mongodb://localhost:27017/medibridge_test',
            JWT_SECRET: 'change_this_placeholder_secret_123456',
            CRON_SECRET: 'short',
            QR_SIGNING_SECRET: 'change_this_qr_secret_123456',
          },
          stdio: 'pipe',
        })
      ).toThrow();
    });

    it('verifies heavy queries use indexes without COLLSCAN via MongoDB explain()', async () => {
      const db = (await import('mongoose')).default.connection.db;

      const geoExplain = await db.command({
        explain: {
          aggregate: 'organizations',
          pipeline: [
            {
              $geoNear: {
                near: { type: 'Point', coordinates: [72.8777, 19.076] },
                distanceField: 'd',
                maxDistance: 10000,
                spherical: true,
                key: 'location',
                query: { verificationStatus: 'verified' },
              },
            },
          ],
          cursor: {},
        },
        verbosity: 'queryPlanner',
      });
      expect(JSON.stringify(geoExplain)).toMatch(/GEO_NEAR_2DSPHERE|geoNearCursor/);

      const queueExplain = await Donation.find({ status: 'under_verification' }).sort({ submittedAt: 1 }).explain('queryPlanner');
      expect(JSON.stringify(queueExplain)).toMatch(/IXSCAN/);

      const expiryExplain = await Medicine.find({ status: 'approved', expiryDate: { $lte: new Date() } }).explain('queryPlanner');
      expect(JSON.stringify(expiryExplain)).toMatch(/IXSCAN/);
    });
  });
});
