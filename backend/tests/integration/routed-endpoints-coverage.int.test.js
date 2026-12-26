import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Requirement;
let Claim;
let Notification;
let PushSubscription;
let DisposalRecord;

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const signToken = (user) =>
  jwt.sign({ id: user._id, tokenVersion: user.tokenVersion || 0 }, env.JWT_SECRET, { expiresIn: '1d' });

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  env = (await import('../../src/config/env.js')).default;
  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Requirement = (await import('../../src/models/Request.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  PushSubscription = (await import('../../src/models/PushSubscription.js')).default;
  DisposalRecord = (await import('../../src/models/DisposalRecord.js')).default;
  app = (await import('../../src/app.js')).default;
}, 90000);

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
}, 30000);

describe('Integration: Remaining Routed Endpoints Direct Verification (17 routes)', () => {
  it('covers public/stats, ngo/summary, requirements/:id/close, org document delete, disposal/records/my, notifications, push device delete, and admin summary/review/cancel/risk/forecast routes', async () => {
    const hash = await bcrypt.hash('Password123!', 10);

    const admin = await User.create({
      name: 'Route Admin',
      email: 'route.admin@example.com',
      phone: '9876543001',
      passwordHash: hash,
      role: 'admin',
      approvalStatus: 'approved',
      accountStatus: 'active',
    });

    const donor = await User.create({
      name: 'Route Donor',
      email: 'route.donor@example.com',
      phone: '9876543002',
      passwordHash: hash,
      role: 'donor',
      city: 'Mumbai',
      state: 'Maharashtra',
      approvalStatus: 'approved',
      accountStatus: 'active',
    });

    const pendingPharm = await User.create({
      name: 'Pending Pharm',
      email: 'route.pharm@example.com',
      phone: '9876543003',
      passwordHash: hash,
      role: 'pharmacist',
      city: 'Pune',
      approvalStatus: 'pending',
      accountStatus: 'active',
      pharmacistProfile: { licenseNumber: 'MH-PH-9991', pharmacyName: 'Test Pharmacy', registrationState: 'MH' },
    });

    const ngoUser = await User.create({
      name: 'Route NGO User',
      email: 'route.ngo@example.com',
      phone: '9876543004',
      passwordHash: hash,
      role: 'ngo',
      city: 'Mumbai',
      state: 'Maharashtra',
      approvalStatus: 'approved',
      accountStatus: 'active',
    });

    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'Route Test Clinic',
      registrationNumber: 'REG-ROUTE-001',
      type: 'ngo',
      verificationStatus: 'verified',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      address: '1 Main Rd, Fort',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      contactPerson: 'Route NGO User',
      phone: '9876543004',
      email: 'route.ngo@example.com',
      documents: [],
    });
    await User.findByIdAndUpdate(ngoUser._id, { organizationId: org._id });

    const adminTok = signToken(admin);
    const donorTok = signToken(donor);
    const ngoTok = signToken(ngoUser);

    // 1. GET /api/public/stats
    const statsRes = await request(app).get('/api/public/stats');
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.success).toBe(true);

    // 2. GET /api/ngo/summary (auth & role + happy path)
    expect((await request(app).get('/api/ngo/summary')).status).toBe(401);
    expect((await request(app).get('/api/ngo/summary').set('Authorization', `Bearer ${donorTok}`)).status).toBe(403);
    const ngoSummaryRes = await request(app).get('/api/ngo/summary').set('Authorization', `Bearer ${ngoTok}`);
    expect(ngoSummaryRes.status).toBe(200);
    expect(ngoSummaryRes.body.success).toBe(true);

    // 3. POST /api/requirements/:id/close (uses schema default REQUEST_STATUS.OPEN)
    const reqDoc = await Requirement.create({
      organizationId: org._id,
      requestedBy: ngoUser._id,
      medicineName: 'Paracetamol',
      quantityNeeded: 20,
      unit: 'strip',
      urgency: 'routine',
      neededBy: new Date(Date.now() + 20 * 86400000),
    });
    expect(
      (await request(app).post(`/api/requirements/${reqDoc._id}/close`).set('Authorization', `Bearer ${donorTok}`)).status
    ).toBe(403);
    const closeReqRes = await request(app)
      .post(`/api/requirements/${reqDoc._id}/close`)
      .set('Authorization', `Bearer ${ngoTok}`)
      .send({ reason: 'Stock acquired locally' });
    expect({ status: closeReqRes.status, body: closeReqRes.body }).toMatchObject({ status: 200 });
    expect(closeReqRes.body.data.requirement.status).toBe('closed');

    // 4. DELETE /api/organizations/me/documents/:docId (allowed in draft/rejected; blocked once verified)
    const draftNgoUser = await User.create({
      name: 'Draft NGO User',
      email: 'draft.ngo@example.com',
      phone: '9876543005',
      passwordHash: hash,
      role: 'ngo',
      city: 'Pune',
      state: 'Maharashtra',
      approvalStatus: 'pending',
      accountStatus: 'active',
    });
    await Organization.create({
      ownerId: draftNgoUser._id,
      name: 'Draft Test Clinic',
      registrationNumber: 'REG-DRAFT-001',
      type: 'ngo',
      verificationStatus: 'draft',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      address: '2 Hill Rd',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      contactPerson: 'Draft NGO User',
      phone: '9876543005',
      email: 'draft.ngo@example.com',
      documents: [],
    });
    const draftNgoTok = signToken(draftNgoUser);
    const upDocRes = await request(app)
      .post('/api/organizations/me/documents')
      .set('Authorization', `Bearer ${draftNgoTok}`)
      .field('type', 'registration_certificate')
      .attach('file', PNG_1X1, { filename: 'doc.png', contentType: 'image/png' });
    expect(upDocRes.status).toBe(201);
    const docId = upDocRes.body?.data?.document?._id;
    expect(docId).toBeDefined();
    const delDocRes = await request(app)
      .delete(`/api/organizations/me/documents/${docId}`)
      .set('Authorization', `Bearer ${draftNgoTok}`);
    expect(delDocRes.status).toBe(200);

    // 5. Seed donation, medicine & claim for admin claim cancel + risk/forecast/disposal checks
    const donation = await Donation.create({
      donationCode: 'DON-2026-990001',
      donorId: donor._id,
      status: 'approved',
      pickupAddress: { line1: '10 Marine Dr', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      pickupLocation: { city: 'Mumbai', state: 'Maharashtra', coordinates: [72.8777, 19.076] },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      submittedAt: new Date(),
    });
    const med = await Medicine.create({
      medicineId: 'MED-2026-990001',
      donationId: donation._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      nameLower: 'paracetamol 500mg',
      genericKey: 'paracetamol',
      quantity: 20,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      batchNumber: 'P-9901',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      status: 'approved',
    });
    donation.items = [med._id];
    await donation.save();

    const claim = await Claim.create({
      claimCode: 'CLM-2026-990001',
      initiatedBy: 'ngo',
      initiatedByUserId: ngoUser._id,
      distanceKm: 1.5,
      expiresAt: new Date(Date.now() + 72 * 3600000),
      donationId: donation._id,
      donorId: donor._id,
      organizationId: org._id,
      medicineIds: [med._id],
      itemsSnapshot: [
        {
          medicineId: med._id,
          name: 'Paracetamol 500mg',
          batchNumber: 'P-9901',
          expiryDate: new Date(Date.now() + 200 * 86400000),
          quantity: 10,
          unit: 'strip',
        },
      ],
      status: 'pending',
    });

    // 6. Admin endpoints: organizations/map, users/:id/review, matching/summary, claims/:id/cancel, transfers/summary
    expect((await request(app).get('/api/admin/organizations/map').set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);
    expect((await request(app).get('/api/admin/matching/summary').set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);
    expect((await request(app).get('/api/admin/transfers/summary').set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);

    const reviewUserRes = await request(app)
      .patch(`/api/admin/users/${pendingPharm._id}/review`)
      .set('Authorization', `Bearer ${adminTok}`)
      .send({ decision: 'approved', note: 'License checked' });
    expect(reviewUserRes.status).toBe(200);
    expect(reviewUserRes.body.data.user.approvalStatus).toBe('approved');

    const badCancelRes = await request(app)
      .post(`/api/admin/claims/${claim._id}/cancel`)
      .set('Authorization', `Bearer ${adminTok}`)
      .send({ reason: 'short' });
    expect([400, 422]).toContain(badCancelRes.status);

    const cancelClaimRes = await request(app)
      .post(`/api/admin/claims/${claim._id}/cancel`)
      .set('Authorization', `Bearer ${adminTok}`)
      .send({ reason: 'Cancelled during administrative audit verification' });
    expect(cancelClaimRes.status).toBe(200);
    expect(cancelClaimRes.body.data.claim.status).toBe('cancelled');

    // 7. Admin risk & forecast detail endpoints
    expect((await request(app).get('/api/admin/risk/summary').set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);
    expect((await request(app).get(`/api/admin/risk/donors/${donor._id}`).set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);
    expect((await request(app).get('/api/admin/forecast/medicines/paracetamol').set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);

    // 8. Notification routes: read-all, /:id/read, DELETE /:id
    const n1 = await Notification.create({
      userId: donor._id,
      type: 'system',
      title: 'Test Notice 1',
      message: 'First notification',
    });
    const n2 = await Notification.create({
      userId: donor._id,
      type: 'system',
      title: 'Test Notice 2',
      message: 'Second notification',
    });
    expect(
      (await request(app).patch(`/api/notifications/${n1._id}/read`).set('Authorization', `Bearer ${donorTok}`)).status
    ).toBe(200);
    expect(
      (await request(app).patch('/api/notifications/read-all').set('Authorization', `Bearer ${donorTok}`)).status
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/notifications/${n2._id}`).set('Authorization', `Bearer ${donorTok}`)).status
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/notifications/${n1._id}`).set('Authorization', `Bearer ${ngoTok}`)).status
    ).toBe(404);

    // 9. DELETE /api/push/devices/:id
    const sub = await PushSubscription.create({
      userId: donor._id,
      endpoint: 'https://fcm.googleapis.com/fcm/send/route-cov-test',
      endpointHash: 'hash_route_cov_1',
      keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' },
    });
    expect([400, 422]).toContain(
      (await request(app).delete('/api/push/devices/not-an-objectid').set('Authorization', `Bearer ${donorTok}`)).status
    );
    expect(
      (await request(app).delete(`/api/push/devices/${sub._id}`).set('Authorization', `Bearer ${ngoTok}`)).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/push/devices/${sub._id}`).set('Authorization', `Bearer ${donorTok}`)).status
    ).toBe(200);

    // 10. GET /api/disposal/records/my
    await DisposalRecord.create({
      recordCode: 'DSP-2026-990001',
      actorType: 'donor',
      actorUserId: donor._id,
      donorId: donor._id,
      donationId: donation._id,
      medicineIds: [med._id],
      medicineCodes: ['MED-2026-990001'],
      method: 'take_back_point',
      disposedAt: new Date(),
    });
    const myDispRes = await request(app)
      .get('/api/disposal/records/my')
      .set('Authorization', `Bearer ${donorTok}`);
    expect(myDispRes.status).toBe(200);
    expect(myDispRes.body.data.records.length).toBe(1);
  });
});
