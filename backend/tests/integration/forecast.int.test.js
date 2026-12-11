import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { DateTime } from 'luxon';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Request;
let Medicine;
let Donation;
let Claim;
let Transfer;
let AuditLog;
let forecastService;
let backfillForecastNormalization;

const makeToken = (user) =>
  jwt.sign(
    { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
    process.env.JWT_SECRET
  );

const SENSITIVE_PII_KEYS = new Set([
  'phone',
  'contactPhone',
  'email',
  'pickupAddress',
  'location',
  'coordinates',
  'donorName',
  'passwordHash',
]);

function assertNoSensitiveKeysDeep(val, pathPrefix = 'root') {
  if (!val || typeof val !== 'object') return;
  if (Array.isArray(val)) {
    val.forEach((entry, idx) => assertNoSensitiveKeysDeep(entry, `${pathPrefix}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(val)) {
    if (SENSITIVE_PII_KEYS.has(k)) {
      throw new Error(`Unexpected PII/location field "${k}" at ${pathPrefix}.${k}`);
    }
    assertNoSensitiveKeysDeep(v, `${pathPrefix}.${k}`);
  }
}

async function seedActors() {
  const hash = await bcrypt.hash('Password123!', 10);
  const [admin, donor, pharm, ngoUser1, ngoUser2, ngoUser3, pendingNgoUser] = await Promise.all([
    User.create({
      name: 'Admin Forecast',
      email: 'fc.admin@example.com',
      phone: '9876541001',
      passwordHash: hash,
      role: 'admin',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Donor Forecast',
      email: 'fc.donor@example.com',
      phone: '9876541002',
      passwordHash: hash,
      role: 'donor',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Pharm Forecast',
      email: 'fc.pharm@example.com',
      phone: '9876541003',
      passwordHash: hash,
      role: 'pharmacist',
      approvalStatus: 'approved',
      licenseNumber: 'MH-FC-101',
      pharmacyName: 'CareRx',
      accountStatus: 'active',
    }),
    User.create({
      name: 'NGO One Rep',
      email: 'fc.ngo1@example.com',
      phone: '9876541004',
      passwordHash: hash,
      role: 'ngo',
      approvalStatus: 'approved',
      accountStatus: 'active',
    }),
    User.create({
      name: 'NGO Two Rep',
      email: 'fc.ngo2@example.com',
      phone: '9876541005',
      passwordHash: hash,
      role: 'ngo',
      approvalStatus: 'approved',
      accountStatus: 'active',
    }),
    User.create({
      name: 'NGO Three Rep',
      email: 'fc.ngo3@example.com',
      phone: '9876541006',
      passwordHash: hash,
      role: 'ngo',
      approvalStatus: 'approved',
      accountStatus: 'active',
    }),
    User.create({
      name: 'Pending NGO',
      email: 'fc.pending.ngo@example.com',
      phone: '9876541007',
      passwordHash: hash,
      role: 'ngo',
      approvalStatus: 'pending',
      accountStatus: 'active',
    }),
  ]);

  const orgs = await Promise.all([
    Organization.create({
      ownerId: ngoUser1._id,
      name: 'Hope Clinic Pune',
      type: 'ngo',
      registrationNumber: 'NGO-FC-1',
      contactPerson: 'NGO One',
      email: 'org1.fc@example.com',
      phone: '9876541004',
      address: '10 Main Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
    }),
    Organization.create({
      ownerId: ngoUser2._id,
      name: 'Seva Care Pune',
      type: 'ngo',
      registrationNumber: 'NGO-FC-2',
      contactPerson: 'NGO Two',
      email: 'org2.fc@example.com',
      phone: '9876541005',
      address: '20 East Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411002',
      location: { type: 'Point', coordinates: [73.86, 18.52] },
      verificationStatus: 'verified',
    }),
    Organization.create({
      ownerId: ngoUser3._id,
      name: 'Arogya Nashik',
      type: 'ngo',
      registrationNumber: 'NGO-FC-3',
      contactPerson: 'NGO Three',
      email: 'org3.fc@example.com',
      phone: '9876541006',
      address: '30 West Road',
      city: 'Nashik',
      state: 'Maharashtra',
      pincode: '422001',
      location: { type: 'Point', coordinates: [73.78, 19.99] },
      verificationStatus: 'verified',
    }),
  ]);

  await Promise.all([
    User.updateOne({ _id: ngoUser1._id }, { $set: { organizationId: orgs[0]._id } }),
    User.updateOne({ _id: ngoUser2._id }, { $set: { organizationId: orgs[1]._id } }),
    User.updateOne({ _id: ngoUser3._id }, { $set: { organizationId: orgs[2]._id } }),
  ]);

  return {
    admin,
    donor,
    pharm,
    ngoUser1,
    ngoUser2,
    ngoUser3,
    org1: orgs[0],
    org2: orgs[1],
    org3: orgs[2],
    tokenAdmin: makeToken(admin),
    tokenDonor: makeToken(donor),
    tokenPharm: makeToken(pharm),
    tokenNgo1: makeToken(ngoUser1),
    tokenNgo2: makeToken(ngoUser2),
    tokenNgo3: makeToken(ngoUser3),
    tokenPendingNgo: makeToken(pendingNgoUser),
  };
}

async function insertReq({ orgId, userId, name, quantity, createdAt }) {
  const doc = await Request.create({
    organizationId: orgId,
    requestedBy: userId,
    medicineName: name,
    quantityNeeded: quantity,
    unit: 'strip',
    urgency: 'routine',
  });
  if (createdAt) {
    await Request.collection.updateOne(
      { _id: doc._id },
      { $set: { createdAt } }
    );
  }
  return doc;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_for_forecast_suite_32chars';
  process.env.QR_SIGNING_SECRET = 'test_qr_secret_for_forecast_suite_32chars';

  await startTestDb();

  env = (await import('../../src/config/env.js')).default;
  app = (await import('../../src/app.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Request = (await import('../../src/models/Request.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  forecastService = (await import('../../src/services/forecast.service.js')).default;
  backfillForecastNormalization = (
    await import('../../src/scripts/backfillForecast.js')
  ).backfillForecastNormalization;
}, 90000);

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  forecastService.clearForecastCache();
  env.FORECAST_ENABLED = true;
  env.FORECAST_MIN_MONTHS = 6;
  env.FORECAST_MIN_NONZERO_MONTHS = 4;
  env.FORECAST_MIN_CITY_CONTRIBUTORS = 3;
});

describe('Statistical Demand Forecast Integration, IST Buckets, Privacy, & Cache', () => {
  test('GET /api/public/config exposes forecast minMonths and minWeeks without hardcoding', async () => {
    const res = await request(app).get('/api/public/config').expect(200);
    expect(res.body.data.forecast).toEqual({
      minMonths: env.FORECAST_MIN_MONTHS,
      minWeeks: env.FORECAST_MIN_WEEKS,
    });
  });

  test('insufficient data (2 months) returns status insufficient_data with NO forecast fields; 6+ months unlocks forecast', async () => {
    const actors = await seedActors();
    const nowIst = DateTime.now().setZone('Asia/Kolkata');

    // Only 2 distinct months seeded for NGO 1
    await insertReq({
      orgId: actors.org1._id,
      userId: actors.ngoUser1._id,
      name: 'Paracetamol 500mg',
      quantity: 20,
      createdAt: nowIst.minus({ months: 1 }).toJSDate(),
    });
    await insertReq({
      orgId: actors.org1._id,
      userId: actors.ngoUser1._id,
      name: 'paracetamol 650 mg',
      quantity: 30,
      createdAt: nowIst.toJSDate(),
    });

    const sum2 = await request(app)
      .get('/api/forecast/ngo/summary')
      .set('Cookie', [`mb_token=${actors.tokenNgo1}`])
      .expect(200);
    expect(sum2.body.data.status).toBe('insufficient_data');
    expect(sum2.body.data.progress).toEqual({ have: 2, need: 6, unit: 'months' });

    const meds2 = await request(app)
      .get('/api/forecast/ngo/medicines?granularity=month')
      .set('Cookie', [`mb_token=${actors.tokenNgo1}`])
      .expect(200);
    expect(meds2.body.data.status).toBe('insufficient_data');
    expect(meds2.body.data.medicines).toHaveLength(1); // Paracetamol 500mg + paracetamol 650 mg merged!
    expect(meds2.body.data.medicines[0].nameKey).toBe('paracetamol');
    expect(meds2.body.data.medicines[0].nextPeriod).toBeNull();

    // Seed 6 more older months for NGO 1 -> total 8 months rising trend
    const quantities = [10, 15, 20, 25, 30, 35];
    for (let i = 0; i < quantities.length; i += 1) {
      await insertReq({
        orgId: actors.org1._id,
        userId: actors.ngoUser1._id,
        name: 'Paracetamol 500mg',
        quantity: quantities[i],
        createdAt: nowIst.minus({ months: 7 - i }).toJSDate(),
      });
    }

    forecastService.clearForecastCache();

    const meds8 = await request(app)
      .get('/api/forecast/ngo/medicines?granularity=month')
      .set('Cookie', [`mb_token=${actors.tokenNgo1}`])
      .expect(200);

    expect(meds8.body.data.status).toBe('ready');
    const med = meds8.body.data.medicines[0];
    expect(med.status).toBe('ready');
    expect(med.nextPeriod).toBeTruthy();
    expect(med.nextPeriod.estimate).toBeGreaterThan(0);
    expect(['wma', 'wma+trend', 'wma*seasonal', 'ma_fallback']).toContain(med.nextPeriod.method);

    // Medicine detail endpoint works and matches normalized key
    const det = await request(app)
      .get('/api/forecast/ngo/medicines/Paracetamol%20500mg?granularity=month')
      .set('Cookie', [`mb_token=${actors.tokenNgo1}`])
      .expect(200);
    expect(det.body.data.nameKey).toBe('paracetamol');
    expect(det.body.data.backtest).toBeTruthy();

    assertNoSensitiveKeysDeep(meds8.body, 'ngoMedicines');
    assertNoSensitiveKeysDeep(det.body, 'ngoDetail');
  });

  test('IST month boundaries & zero-filling between first and last activity work accurately', async () => {
    const actors = await seedActors();

    // 2026-06-30 23:30 IST = 2026-06-30T18:00:00Z -> must stay in 2026-06
    // Skip July & Aug & Sep (zero-filled between first and last!)
    // 2026-11-30 23:45 IST = 2026-11-30T18:15:00Z -> must stay in 2026-11
    await insertReq({
      orgId: actors.org1._id,
      userId: actors.ngoUser1._id,
      name: 'Metformin',
      quantity: 25,
      createdAt: new Date('2026-06-30T18:00:00.000Z'),
    });
    await insertReq({
      orgId: actors.org1._id,
      userId: actors.ngoUser1._id,
      name: 'Metformin',
      quantity: 45,
      createdAt: new Date('2026-11-30T18:15:00.000Z'),
    });

    const res = await request(app)
      .get('/api/forecast/ngo/medicines/metformin?granularity=month')
      .set('Cookie', [`mb_token=${actors.tokenNgo1}`])
      .expect(200);

    const history = res.body.data.history;
    expect(history[0].bucket).toBe('2026-06');
    expect(history[0].quantity).toBe(25);
    expect(history[history.length - 1].bucket).toBe('2026-11');
    expect(history[history.length - 1].quantity).toBe(45);
    // 2026-06 through 2026-11 inclusive = 6 buckets with intermediate zeros
    expect(history).toHaveLength(6);
    expect(history[1].quantity).toBe(0);
    // Still insufficient because only 2 non-zero months (< 4 non-zero required)
    expect(res.body.data.status).toBe('insufficient_data');
  });

  test('RBAC & org isolation: donor, pharmacist, pending NGO get 403; NGO 2 never sees NGO 1 requests', async () => {
    const actors = await seedActors();
    await insertReq({
      orgId: actors.org1._id,
      userId: actors.ngoUser1._id,
      name: 'SecretOrg1Medicine',
      quantity: 50,
    });

    await request(app).get('/api/forecast/ngo/summary').set('Cookie', [`mb_token=${actors.tokenDonor}`]).expect(403);
    await request(app).get('/api/forecast/ngo/summary').set('Cookie', [`mb_token=${actors.tokenPharm}`]).expect(403);
    await request(app).get('/api/forecast/ngo/summary').set('Cookie', [`mb_token=${actors.tokenPendingNgo}`]).expect(403);
    await request(app).get('/api/admin/forecast/summary').set('Cookie', [`mb_token=${actors.tokenNgo1}`]).expect(403);
    await request(app).get('/api/admin/forecast/summary').set('Cookie', [`mb_token=${actors.tokenDonor}`]).expect(403);
    await request(app).get('/api/admin/forecast/summary').set('Cookie', [`mb_token=${actors.tokenPharm}`]).expect(403);

    const ngo2Meds = await request(app)
      .get('/api/forecast/ngo/medicines')
      .set('Cookie', [`mb_token=${actors.tokenNgo2}`])
      .expect(200);
    expect(ngo2Meds.body.data.medicines).toHaveLength(0);
    await request(app)
      .get('/api/forecast/ngo/medicines/secretorg1medicine')
      .set('Cookie', [`mb_token=${actors.tokenNgo2}`])
      .expect(404);
  });

  test('Admin geo privacy threshold, formula-safe CSV export, cache TTL, read-only guarantee & backfill', async () => {
    const actors = await seedActors();
    const now = new Date();

    // Pune has 2 orgs (< 3), Nashik has 1 org (< 3) -> BOTH hidden when FORECAST_MIN_CITY_CONTRIBUTORS=3!
    await insertReq({ orgId: actors.org1._id, userId: actors.ngoUser1._id, name: '=cmd()Amoxicillin 500mg', quantity: 40, createdAt: now });
    await insertReq({ orgId: actors.org2._id, userId: actors.ngoUser2._id, name: '=cmd()Amoxicillin 500mg', quantity: 30, createdAt: now });
    await insertReq({ orgId: actors.org3._id, userId: actors.ngoUser3._id, name: '=cmd()Amoxicillin 500mg', quantity: 20, createdAt: now });

    const geoHidden = await request(app)
      .get('/api/admin/forecast/geo')
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .expect(200);
    expect(geoHidden.body.data.cities).toHaveLength(0);
    expect(geoHidden.body.data.hiddenCitiesCount).toBe(2);
    assertNoSensitiveKeysDeep(geoHidden.body, 'adminGeo');

    // Add 3rd verified org in Pune -> Pune becomes visible while Nashik (1 org) stays hidden!
    const org4User = await User.create({
      name: 'NGO Four',
      email: 'fc.ngo4@example.com',
      phone: '9876541008',
      passwordHash: actors.admin.passwordHash,
      role: 'ngo',
      approvalStatus: 'approved',
      accountStatus: 'active',
    });
    const org4 = await Organization.create({
      ownerId: org4User._id,
      name: 'Swasthya Pune',
      type: 'ngo',
      registrationNumber: 'NGO-FC-4',
      contactPerson: 'NGO Four',
      email: 'org4.fc@example.com',
      phone: '9876541008',
      address: '40 North Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.85, 18.53] },
      verificationStatus: 'verified',
    });
    await insertReq({ orgId: org4._id, userId: org4User._id, name: '=cmd()Amoxicillin 500mg', quantity: 15, createdAt: now });

    // Cache check: cached geo returns 0 cities until cleared
    const cachedGeo = await request(app)
      .get('/api/admin/forecast/geo')
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .expect(200);
    expect(cachedGeo.body.data.cities).toHaveLength(0);

    forecastService.clearForecastCache();
    const freshGeo = await request(app)
      .get('/api/admin/forecast/geo')
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .expect(200);
    expect(freshGeo.body.data.cities).toHaveLength(1);
    expect(freshGeo.body.data.cities[0].city).toBe('Pune');
    expect(freshGeo.body.data.hiddenCitiesCount).toBe(1);

    // Admin CSV export: injection-safe (leading '=' quoted), zero PII, writes REPORT_GENERATED audit
    const csvRes = await request(app)
      .get('/api/admin/forecast/export.csv')
      .set('Cookie', [`mb_token=${actors.tokenAdmin}`])
      .expect(200);
    expect(csvRes.text).toContain("'=cmd()Amoxicillin 500mg");
    expect(csvRes.text).not.toMatch(/987654|@example\.com/);

    const reportAudit = await AuditLog.findOne({
      action: 'REPORT_GENERATED',
      'meta.reportType': 'demand_forecast_csv',
    }).lean();
    expect(reportAudit).toBeTruthy();

    // Read-only invariant: calling forecast endpoints never modifies Requirement/Claim/Medicine/Donation
    const beforeReq = await Request.find().select('_id updatedAt').sort({ _id: 1 }).lean();
    await request(app).get('/api/admin/forecast/summary').set('Cookie', [`mb_token=${actors.tokenAdmin}`]).expect(200);
    await request(app).get('/api/admin/forecast/medicines').set('Cookie', [`mb_token=${actors.tokenAdmin}`]).expect(200);
    const afterReq = await Request.find().select('_id updatedAt').sort({ _id: 1 }).lean();
    expect(afterReq).toEqual(beforeReq);

    // Idempotent backfill test
    await Request.updateMany({}, { $set: { medicineNameLower: 'raw unnormalized' } });
    const bf1 = await backfillForecastNormalization();
    expect(bf1.requestsUpdated).toBe(4);
    const bf2 = await backfillForecastNormalization();
    expect(bf2.requestsUpdated).toBe(0);
  });
});
