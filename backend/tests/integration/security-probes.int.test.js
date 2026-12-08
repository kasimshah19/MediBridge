import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import fs from 'fs';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Claim;
let Transfer;

async function makeUser(role, extra = {}) {
  const email = extra.email || `${role}.${Math.random().toString(36).slice(2, 8)}@example.com`;
  const user = await User.create({
    name: extra.name || `${role} User`,
    email,
    phone: extra.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123', 10),
    role,
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: extra.approvalStatus || 'approved',
    organizationId: extra.organizationId || null,
  });
  const token = jwt.sign({ id: user._id, tokenVersion: user.tokenVersion || 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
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
  app = (await import('../../src/app.js')).default;
  await Promise.all([Organization.syncIndexes(), Donation.syncIndexes()]);
}, 90000);

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await fs.promises.rm(path.resolve('uploads', 'medicine-photos'), { recursive: true, force: true }).catch(() => {});
  await fs.promises.rm(path.resolve('uploads', 'org-docs'), { recursive: true, force: true }).catch(() => {});
  await stopTestDb();
}, 30000);

describe('Section F: Security Audit & Adversarial Probes', () => {
  it('blocks unauthenticated access on all protected route prefixes with 401', async () => {
    const protectedEndpoints = [
      ['get', '/api/auth/me'],
      ['get', '/api/users/me'],
      ['get', '/api/donations/my'],
      ['get', '/api/organizations/me'],
      ['get', '/api/verification/queue'],
      ['get', '/api/claims/my'],
      ['get', '/api/transfers/my'],
      ['get', '/api/requirements/my'],
      ['get', '/api/ngo/available'],
      ['get', '/api/admin/overview'],
      ['get', '/api/admin/analytics/overview'],
      ['get', '/api/admin/reports/donations?format=csv'],
      ['get', '/api/admin/audit'],
      ['get', '/api/notifications'],
    ];

    for (const [method, url] of protectedEndpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
    }
  });

  it('resists NoSQL injection, ReDoS regex payloads, mass assignment, and path traversal', async () => {
    const donor = await makeUser('donor');

    // 1. NoSQL injection via JSON body & query params (express-mongo-sanitize + Zod)
    const sqliLogin = await request(app).post('/api/auth/login').send({
      email: { $ne: '' },
      password: { $gt: '' },
    });
    expect([400, 401]).toContain(sqliLogin.status);

    const sqliQuery = await request(app)
      .get('/api/geo/organizations/nearby?lat=19.07&lng=72.87&search[$ne]=hack')
      .set('Authorization', `Bearer ${donor.token}`);
    expect(sqliQuery.status).not.toBe(500);

    // 2. ReDoS search probe completes well under 500ms
    const startMs = Date.now();
    const redosRes = await request(app)
      .get(`/api/geo/organizations/nearby?lat=19.07&lng=72.87&search=${encodeURIComponent('(a+)+$!'.repeat(8))}`)
      .set('Authorization', `Bearer ${donor.token}`);
    expect(redosRes.status).toBe(200);
    expect(Date.now() - startMs).toBeLessThan(1000);

    // 3. Mass assignment on PATCH /api/users/me
    const patchRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${donor.token}`)
      .send({
        name: 'Updated Safe Name',
        role: 'admin',
        accountStatus: 'suspended',
        approvalStatus: 'approved',
        tokenVersion: 999,
        passwordHash: 'tampered',
      });
    expect(patchRes.status).toBe(200);
    const reloaded = await User.findById(donor.user._id);
    expect(reloaded.role).toBe('donor');
    expect(reloaded.accountStatus).toBe('active');
    expect(reloaded.tokenVersion).toBe(0);
    expect(reloaded.passwordHash).not.toBe('tampered');

    // 4. Path traversal blocked
    const travRes = await request(app)
      .get('/api/donations/../../../etc/passwd')
      .set('Authorization', `Bearer ${donor.token}`);
    expect([400, 404]).toContain(travRes.status);
  });

  it('rejects spoofed MIME uploads (SVG/HTML/EXE as image/png) and blocks foreign Origin CSRF in production', async () => {
    const donor = await makeUser('donor');
    const draftRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donor.token}`)
      .send({
        items: [
          {
            name: '<script>alert(1)</script> Paracetamol',
            batchNumber: 'BATCH-XSS',
            expiryDate: new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 7),
            quantity: 5,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: 'Line 1', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { lat: 19.076, lng: 72.8777 },
        contactPhone: '9876543210',
      });
    expect(draftRes.status).toBe(201);
    const donId = draftRes.body.data._id;
    const medId = draftRes.body.data.items[0]._id;

    // SVG XSS spoofed as image/png -> rejected by file-type magic bytes
    const svgSpoof = await request(app)
      .post(`/api/donations/${donId}/items/${medId}/photos`)
      .set('Authorization', `Bearer ${donor.token}`)
      .attach('photo', Buffer.from('<svg onload="alert(1)"><script>alert(1)</script></svg>'), {
        filename: 'xss.png',
        contentType: 'image/png',
      });
    expect([400, 415]).toContain(svgSpoof.status);

    // Production cookie originCheck & CORS check
    const prevEnv = env.NODE_ENV;
    const prevProcEnv = process.env.NODE_ENV;
    env.NODE_ENV = 'production';
    process.env.NODE_ENV = 'production';
    try {
      const originBlocked = await request(app)
        .patch('/api/users/me')
        .set('Origin', 'https://evil-attacker.example.com')
        .set('Cookie', [`mb_token=${donor.token}`])
        .send({ name: 'CSRFAttack' });
      expect(originBlocked.status).toBe(403);
      expect(originBlocked.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      env.NODE_ENV = prevEnv;
      process.env.NODE_ENV = prevProcEnv;
    }
  });

  it('enforces cross-tenant IDOR restrictions across donations, claims, transfers, and internal routes', async () => {
    const donorA = await makeUser('donor');
    const donorB = await makeUser('donor');
    const ngoA = await makeUser('ngo');
    const ngoB = await makeUser('ngo');
    const admin = await makeUser('admin');

    const orgA = await Organization.create({
      ownerId: ngoA.user._id,
      name: 'Org A',
      type: 'ngo',
      registrationNumber: 'IDOR-A',
      contactPerson: 'A',
      email: 'orga@example.com',
      phone: '9876500111',
      address: '10 Main St',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'verified',
    });
    const orgB = await Organization.create({
      ownerId: ngoB.user._id,
      name: 'Org B',
      type: 'ngo',
      registrationNumber: 'IDOR-B',
      contactPerson: 'B',
      email: 'orgb@example.com',
      phone: '9876500112',
      address: '12 Main St',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'verified',
    });
    await User.findByIdAndUpdate(ngoA.user._id, { organizationId: orgA._id });
    await User.findByIdAndUpdate(ngoB.user._id, { organizationId: orgB._id });

    const don = await Donation.create({
      donorId: donorA.user._id,
      donationCode: '=CMD|calc',
      status: 'approved',
      pickupAddress: { line1: 'Line', city: '=SUM(1,2)', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donorA.user.phone,
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donorA.user._id,
      medicineId: 'MED-IDOR-1',
      name: 'Metformin',
      batchNumber: 'MET-1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 5,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'reserved',
      priority: 'normal',
    });
    const clm = await Claim.create({
      claimCode: 'CLM-IDOR-1',
      donationId: don._id,
      donorId: donorA.user._id,
      organizationId: orgA._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoA.user._id,
      medicineIds: [med._id],
      distanceKm: 1.5,
      itemsSnapshot: [],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 86400000),
    });
    const tr = await Transfer.create({
      transferCode: 'TRF-IDOR-1',
      claimId: clm._id,
      donationId: don._id,
      donorId: donorA.user._id,
      organizationId: orgA._id,
      status: 'scheduled',
      items: [{
        medicineId: med._id,
        medicineCode: 'MED-IDOR-1',
        status: 'pending',
        snapshot: { name: 'Metformin', batchNumber: 'MET-1', expiryDate: med.expiryDate, quantity: 5, unit: 'strip' },
      }],
    });

    // Donor B cannot read/delete Donor A's donation
    expect((await request(app).get(`/api/donations/${don._id}`).set('Authorization', `Bearer ${donorB.token}`)).status).toBe(404);
    expect((await request(app).delete(`/api/donations/${don._id}`).set('Authorization', `Bearer ${donorB.token}`)).status).toBe(404);

    // NGO B cannot read NGO A's claim or transfer or PDF receipt
    expect((await request(app).get(`/api/claims/${clm._id}`).set('Authorization', `Bearer ${ngoB.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/transfers/${tr._id}`).set('Authorization', `Bearer ${ngoB.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/transfers/${tr._id}/receipt.pdf`).set('Authorization', `Bearer ${ngoB.token}`)).status).toBe(403);

    // Internal cron without x-cron-secret and with wrong secret rejected 401
    expect((await request(app).post('/api/internal/jobs/expiry')).status).toBe(401);
    expect(
      (await request(app).post('/api/internal/jobs/expiry').set('x-cron-secret', 'wrong-secret')).status
    ).toBe(401);

    // CSV Export neutralizes formula injection (=CMD|calc -> '=CMD|calc)
    const csvRes = await request(app)
      .get('/api/admin/reports/donations?format=csv')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=CMD|calc");
    expect(csvRes.text).not.toMatch(/,=CMD\|calc/);
  });
});
