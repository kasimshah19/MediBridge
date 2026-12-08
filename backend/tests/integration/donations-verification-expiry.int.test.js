import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { DateTime } from 'luxon';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Donation;
let Medicine;
let Verification;
let Notification;
let JobRun;
let expiryService;
let verificationService;

const makeValidJpg = () =>
  sharp({
    create: { width: 100, height: 100, channels: 3, background: { r: 10, g: 130, b: 120 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();

const futureMonthStr = (daysAhead) => {
  const dt = DateTime.now().setZone('Asia/Kolkata').plus({ days: daysAhead });
  return dt.toFormat('yyyy-MM');
};

const baseAddress = {
  line1: '42 Marine Drive',
  city: 'Mumbai',
  state: 'Maharashtra',
  pincode: '400020',
};
const baseLocation = { lat: 18.9438, lng: 72.8232 };

const validItem = (overrides = {}) => ({
  name: 'Paracetamol 500mg',
  genericName: 'Acetaminophen',
  batchNumber: 'PCM-2027-A',
  expiryDate: futureMonthStr(240),
  quantity: 5,
  unit: 'strip',
  medicineType: 'tablet',
  packagingCondition: 'sealed',
  storageCondition: 'room_temperature',
  ...overrides,
});

const allChecks = {
  packagingIntact: true,
  batchReadable: true,
  expiryValid: true,
  storageReliable: true,
  authenticityEstablished: true,
  policyEligible: true,
};

const validDeclarations = {
  sealedAndUnused: true,
  storedProperly: true,
  notControlled: true,
  genuineInfo: true,
};

async function createActor({ name, email, phone, role, approvalStatus = 'approved' }) {
  const user = await User.create({
    name,
    email,
    phone,
    passwordHash: await bcrypt.hash('Password123', 10),
    role,
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus,
    ...(role === 'pharmacist'
      ? {
          pharmacistProfile: {
            licenseNumber: `LIC-${phone.slice(-4)}`,
            pharmacyName: 'Metro Pharmacy',
            registrationState: 'Maharashtra',
          },
        }
      : {}),
  });
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_DRIVER = 'local';
  env = (await import('../../src/config/env.js')).default;
  env.STORAGE_DRIVER = 'local';

  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  JobRun = (await import('../../src/models/JobRun.js')).default;
  expiryService = await import('../../src/services/expiry.service.js');
  verificationService = await import('../../src/services/verification.service.js');
  app = (await import('../../src/app.js')).default;
}, 90000);

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await fs.promises.rm(path.resolve('uploads', 'medicine-photos'), { recursive: true, force: true }).catch(() => {});
  await stopTestDb();
}, 30000);

describe('Integration Section B.3 / B.4 / B.5: Donations, Screening, Expiry & Verification', () => {
  describe('B.3 Donations, Limits, Screening Matrix & Photo Access RBAC', () => {
    it('enforces draft limit of 5, 10 items max, 4 photos max, and photo access matrix', async () => {
      const donorA = await createActor({ name: 'Donor A', email: 'da@example.com', phone: '9876500101', role: 'donor' });
      const donorB = await createActor({ name: 'Donor B', email: 'db@example.com', phone: '9876500102', role: 'donor' });
      const pharm = await createActor({ name: 'Pharm A', email: 'pa@example.com', phone: '9876500103', role: 'pharmacist', approvalStatus: 'approved' });
      const pendingPharm = await createActor({ name: 'Pharm Pend', email: 'pp@example.com', phone: '9876500104', role: 'pharmacist', approvalStatus: 'pending' });
      const admin = await createActor({ name: 'Admin A', email: 'aa@example.com', phone: '9876500105', role: 'admin' });

      // >10 items rejected
      const tooManyItems = await request(app)
        .post('/api/donations')
        .set('Authorization', `Bearer ${donorA.token}`)
        .send({
          items: Array.from({ length: 11 }, (_, i) => validItem({ name: `Med ${i}`, batchNumber: `B${i}` })),
          pickupAddress: baseAddress,
          location: baseLocation,
          contactPhone: '9876500101',
        });
      expect(tooManyItems.status).toBe(400);

      // Create 5 drafts
      let firstDraftId;
      let firstItemId;
      for (let i = 0; i < 5; i++) {
        const dRes = await request(app)
          .post('/api/donations')
          .set('Authorization', `Bearer ${donorA.token}`)
          .send({
            items: [validItem({ name: `Draft Med ${i}`, batchNumber: `DR-${i}` })],
            pickupAddress: baseAddress,
            location: baseLocation,
            contactPhone: '9876500101',
          });
        expect(dRes.status).toBe(201);
        if (i === 0) {
          firstDraftId = dRes.body.data._id;
          firstItemId = dRes.body.data.items[0]._id;
        }
      }

      // 6th draft blocked with 409
      const sixthDraft = await request(app)
        .post('/api/donations')
        .set('Authorization', `Bearer ${donorA.token}`)
        .send({
          items: [validItem({ name: 'Draft 6', batchNumber: 'DR-6' })],
          pickupAddress: baseAddress,
          location: baseLocation,
          contactPhone: '9876500101',
        });
      expect(sixthDraft.status).toBe(409);

      // Upload 4 photos, 5th blocked
      const jpg = await makeValidJpg();
      let firstPhotoId;
      for (let i = 0; i < 4; i++) {
        const up = await request(app)
          .post(`/api/donations/${firstDraftId}/items/${firstItemId}/photos`)
          .set('Authorization', `Bearer ${donorA.token}`)
          .attach('photo', jpg, `med-${i}.jpg`);
        expect(up.status).toBe(201);
        if (i === 0) firstPhotoId = up.body.data._id;
      }
      const fifthPhoto = await request(app)
        .post(`/api/donations/${firstDraftId}/items/${firstItemId}/photos`)
        .set('Authorization', `Bearer ${donorA.token}`)
        .attach('photo', jpg, 'med-5.jpg');
      expect(fifthPhoto.status).toBe(400);

      // Photo RBAC matrix
      const photoUrl = `/api/donations/${firstDraftId}/items/${firstItemId}/photos/${firstPhotoId}/file`;
      expect((await request(app).get(photoUrl).set('Authorization', `Bearer ${donorA.token}`)).status).toBe(200);
      expect((await request(app).get(photoUrl).set('Authorization', `Bearer ${admin.token}`)).status).toBe(200);
      expect((await request(app).get(photoUrl).set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);
      expect((await request(app).get(photoUrl).set('Authorization', `Bearer ${donorB.token}`)).status).toBe(403);
      expect((await request(app).get(photoUrl).set('Authorization', `Bearer ${pendingPharm.token}`)).status).toBe(403);

      // Other donor cannot fetch Donor A donation
      const otherView = await request(app)
        .get(`/api/donations/${firstDraftId}`)
        .set('Authorization', `Bearer ${donorB.token}`);
      expect([403, 404]).toContain(otherView.status);
    });

    it('screens duplicate items, MM/YYYY IST end-of-month, invalid mixes, and allows cancel before approval', async () => {
      const donor = await createActor({ name: 'Screen Donor', email: 'scr@example.com', phone: '9876500110', role: 'donor' });
      const jpg = await makeValidJpg();
      const goodExpiry = futureMonthStr(240);

      // First valid submission
      const d1 = await request(app)
        .post('/api/donations')
        .set('Authorization', `Bearer ${donor.token}`)
        .send({
          items: [validItem({ name: 'Amoxicillin 500mg', batchNumber: 'AMX-55', expiryDate: goodExpiry })],
          pickupAddress: baseAddress,
          location: baseLocation,
          contactPhone: '9876500110',
        });
      const id1 = d1.body.data._id;
      const item1 = d1.body.data.items[0]._id;
      await request(app)
        .post(`/api/donations/${id1}/items/${item1}/photos`)
        .set('Authorization', `Bearer ${donor.token}`)
        .attach('photo', jpg, 'p.jpg');

      const sub1 = await request(app)
        .post(`/api/donations/${id1}/submit`)
        .set('Authorization', `Bearer ${donor.token}`)
        .send({ declarations: validDeclarations });
      expect(sub1.status).toBe(200);
      expect(sub1.body.data.status).toBe('under_verification');

      // Second submission with duplicate item + Insulin + Tramadol + opened + valid item
      const d2 = await request(app)
        .post('/api/donations')
        .set('Authorization', `Bearer ${donor.token}`)
        .send({
          items: [
            validItem({ name: 'Amoxicillin 500mg', batchNumber: 'AMX-55', expiryDate: goodExpiry }),
            validItem({ name: 'Insulin Glargine', batchNumber: 'INS-1', medicineType: 'other', storageCondition: 'refrigerated' }),
            validItem({ name: 'Tramadol 50mg', batchNumber: 'TRM-1' }),
            validItem({ name: 'Opened Strip', batchNumber: 'OPN-1', packagingCondition: 'opened' }),
            validItem({ name: 'Cetirizine 10mg', batchNumber: 'CET-OK', expiryDate: futureMonthStr(200) }),
          ],
          pickupAddress: baseAddress,
          location: baseLocation,
          contactPhone: '9876500110',
        });
      const id2 = d2.body.data._id;
      const cetItem = d2.body.data.items.find((x) => x.name === 'Cetirizine 10mg');
      await request(app)
        .post(`/api/donations/${id2}/items/${cetItem._id}/photos`)
        .set('Authorization', `Bearer ${donor.token}`)
        .attach('photo', jpg, 'cet.jpg');

      const sub2 = await request(app)
        .post(`/api/donations/${id2}/submit`)
        .set('Authorization', `Bearer ${donor.token}`)
        .send({ declarations: validDeclarations });
      expect(sub2.status).toBe(200);
      const items2 = sub2.body.data.items;
      expect(items2.find((x) => x.name === 'Amoxicillin 500mg').screening.reasons.some((r) => r.code === 'DUPLICATE_ITEM')).toBe(true);
      expect(items2.find((x) => x.name === 'Insulin Glargine').screening.status).toBe('rejected');
      expect(items2.find((x) => x.name === 'Tramadol 50mg').screening.status).toBe('rejected');
      expect(items2.find((x) => x.name === 'Opened Strip').screening.status).toBe('rejected');
      expect(items2.find((x) => x.name === 'Cetirizine 10mg').screening.status).toBe('passed');

      // Cancel donation 2 while under_verification
      const cancelRes = await request(app)
        .post(`/api/donations/${id2}/cancel`)
        .set('Authorization', `Bearer ${donor.token}`)
        .send({ reason: 'Changed my mind during QA verification test' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.status).toBe('cancelled');

      // Normalize MM/YYYY in IST sets end of month
      const endFeb = expiryService.normalizeExpiryDate('2027-02');
      const istDt = DateTime.fromJSDate(endFeb).setZone('Asia/Kolkata');
      expect(istDt.day).toBe(28);
      expect(istDt.hour).toBe(23);
    });
  });

  describe('B.4 Expiry Boundaries, Job Idempotency, Lock, Internal Auth & Notification Retention', () => {
    it('computes exact priority boundaries and executes expiry job idempotently with notification purge keeping unread', async () => {
      const donor = await createActor({ name: 'Exp Donor', email: 'expd@example.com', phone: '9876500120', role: 'donor' });
      const admin = await createActor({ name: 'Exp Admin', email: 'expa@example.com', phone: '9876500121', role: 'admin' });
      const baseNow = DateTime.fromISO('2026-06-15T12:00:00', { zone: 'Asia/Kolkata' }).toJSDate();

      // Priority boundary checks: 181, 180, 91, 90, 31, 30, 0, -1
      const atOffset = (d) => DateTime.fromJSDate(baseNow).setZone('Asia/Kolkata').plus({ days: d }).toJSDate();
      expect(expiryService.calculatePriority(atOffset(181), baseNow)).toBe('normal');
      expect(expiryService.calculatePriority(atOffset(180), baseNow)).toBe('medium');
      expect(expiryService.calculatePriority(atOffset(91), baseNow)).toBe('medium');
      expect(expiryService.calculatePriority(atOffset(90), baseNow)).toBe('high');
      expect(expiryService.calculatePriority(atOffset(31), baseNow)).toBe('high');
      expect(expiryService.calculatePriority(atOffset(30), baseNow)).toBe('critical');
      expect(expiryService.calculatePriority(atOffset(0), baseNow)).toBe('critical');
      expect(expiryService.calculatePriority(atOffset(-1), baseNow)).toBe('critical');

      // Seed donation + expired medicine + old read & old unread notifications
      const don = await Donation.create({
        donorId: donor.user._id,
        donationCode: 'DON-EXP-01',
        status: 'approved',
        pickupAddress: baseAddress,
        location: { type: 'Point', coordinates: [baseLocation.lng, baseLocation.lat] },
        contactPhone: '9876500120',
      });
      await Medicine.create({
        donationId: don._id,
        donorId: donor.user._id,
        name: 'Already Expired Med',
        batchNumber: 'EXP-1',
        expiryDate: new Date(Date.now() - 2 * 86400000),
        quantity: 3,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'approved',
        priority: 'high',
      });

      const oldDate = new Date(Date.now() - 120 * 86400000);
      await Notification.collection.insertMany([
        { userId: donor.user._id, title: 'Old Read', message: 'Purge me', type: 'system', isRead: true, createdAt: oldDate, updatedAt: oldDate },
        { userId: donor.user._id, title: 'Old Unread', message: 'Keep me', type: 'system', isRead: false, createdAt: oldDate, updatedAt: oldDate },
      ]);

      // Dry run does not mutate DB
      const dry = await expiryService.runExpiryCheck({ dryRun: true, trigger: 'manual_admin' });
      expect(dry.stats.newlyExpired).toBe(1);
      expect((await Donation.findById(don._id)).status).toBe('approved');

      // Real run marks expired, auto-closes donation, purges ONLY old read notification
      const real = await expiryService.runExpiryCheck({ dryRun: false, trigger: 'manual_admin' });
      expect(real.stats.newlyExpired).toBe(1);
      expect(real.stats.notificationsPurged).toBe(1);
      expect((await Donation.findById(don._id)).status).toBe('rejected');
      expect(await Notification.countDocuments({ title: 'Old Read' })).toBe(0);
      expect(await Notification.countDocuments({ title: 'Old Unread' })).toBe(1);

      // Re-run is idempotent
      const rerun = await expiryService.runExpiryCheck({ dryRun: false, trigger: 'manual_admin' });
      expect(rerun.stats.newlyExpired).toBe(0);
      expect(rerun.stats.notificationsCreated).toBe(0);

      // Internal cron endpoint security
      env.CRON_SECRET = 'test_cron_secret_min_24_chars_1234';
      const noSec = await request(app).post('/api/internal/jobs/expiry').send({});
      expect(noSec.status).toBe(401);
      const wrongSec = await request(app)
        .post('/api/internal/jobs/expiry')
        .set('x-cron-secret', 'wrong_secret_value_123456')
        .send({});
      expect(wrongSec.status).toBe(401);
      const rightSec = await request(app)
        .post('/api/internal/jobs/expiry')
        .set('x-cron-secret', env.CRON_SECRET)
        .send({});
      expect(rightSec.status).toBe(200);

      // Expiry endpoints per role
      expect((await request(app).get('/api/expiry/summary').set('Authorization', `Bearer ${admin.token}`)).status).toBe(200);
      expect((await request(app).get('/api/expiry/items').set('Authorization', `Bearer ${donor.token}`)).status).toBe(200);
      expect((await request(app).get('/api/expiry/timeline').set('Authorization', `Bearer ${donor.token}`)).status).toBe(200);
    });
  });

  describe('B.5 Verification Claim Locking, More-Info Rounds, Privacy & Parallel Race', () => {
    it('enforces claim lock/takeover/force-release, max 3 more-info rounds, donor response, PII hiding & parallel race winner', async () => {
      const donor = await createActor({ name: 'Ver Donor', email: 'verd@example.com', phone: '9876500130', role: 'donor' });
      const pharm1 = await createActor({ name: 'Dr Ravi Kumar', email: 'ravi.p@example.com', phone: '9876500131', role: 'pharmacist', approvalStatus: 'approved' });
      const pharm2 = await createActor({ name: 'Dr Sita Rao', email: 'sita.p@example.com', phone: '9876500132', role: 'pharmacist', approvalStatus: 'approved' });
      const admin = await createActor({ name: 'Ver Admin', email: 'vera@example.com', phone: '9876500133', role: 'admin' });

      const don = await Donation.create({
        donorId: donor.user._id,
        donationCode: 'DON-VER-01',
        status: 'under_verification',
        pickupAddress: { line1: '99 Secret Lane Flat 4B', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { type: 'Point', coordinates: [72.831234, 18.938765] },
        contactPhone: '9876500130',
        submittedAt: new Date(),
      });
      const dummyPhoto = [{ originalName: 'p.jpg', storedName: 'p.jpg', mimeType: 'image/jpeg', size: 100 }];
      const med1 = await Medicine.create({
        donationId: don._id,
        donorId: donor.user._id,
        medicineId: 'MED-VER-001',
        name: 'Metformin 500mg',
        batchNumber: 'MET-22',
        expiryDate: new Date(Date.now() + 240 * 86400000),
        quantity: 10,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'pending',
        priority: 'normal',
        photos: dummyPhoto,
      });
      const med2 = await Medicine.create({
        donationId: don._id,
        donorId: donor.user._id,
        medicineId: 'MED-VER-002',
        name: 'Atorvastatin 10mg',
        batchNumber: 'ATR-22',
        expiryDate: new Date(Date.now() + 240 * 86400000),
        quantity: 5,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'pending',
        priority: 'normal',
        photos: dummyPhoto,
      });
      don.items = [med1._id, med2._id];
      await don.save();

      // Pharm1 claims donation; Pharm2 parallel claim blocked with 409
      const claim1 = await request(app)
        .post(`/api/verification/donations/${don._id}/claim`)
        .set('Authorization', `Bearer ${pharm1.token}`);
      expect(claim1.status).toBe(200);

      const claim2 = await request(app)
        .post(`/api/verification/donations/${don._id}/claim`)
        .set('Authorization', `Bearer ${pharm2.token}`);
      expect(claim2.status).toBe(409);

      // Privacy check: pharmacist detail does not expose donor phone or line1
      const pharmView = await request(app)
        .get(`/api/verification/donations/${don._id}`)
        .set('Authorization', `Bearer ${pharm1.token}`);
      expect(pharmView.status).toBe(200);
      const rawJson = JSON.stringify(pharmView.body);
      expect(rawJson).not.toContain('9876500130');
      expect(rawJson).not.toContain('99 Secret Lane');

      // Admin force release -> Pharm2 claims -> expires claim -> Pharm1 takes over
      const forceRel = await request(app)
        .post(`/api/admin/verification/donations/${don._id}/force-release`)
        .set('Authorization', `Bearer ${admin.token}`);
      expect(forceRel.status).toBe(200);

      expect(
        (await request(app).post(`/api/verification/donations/${don._id}/claim`).set('Authorization', `Bearer ${pharm2.token}`)).status
      ).toBe(200);

      // Simulate expired lock
      await Donation.findByIdAndUpdate(don._id, { 'review.claimExpiresAt': new Date(Date.now() - 1000) });
      expect(
        (await request(app).post(`/api/verification/donations/${don._id}/claim`).set('Authorization', `Bearer ${pharm1.token}`)).status
      ).toBe(200);

      // More-info 3 rounds limit on med1
      for (let round = 1; round <= 3; round++) {
        const mi = await request(app)
          .post(`/api/verification/items/${med1._id}/decision`)
          .set('Authorization', `Bearer ${pharm1.token}`)
          .send({
            decision: 'more_info_requested',
            requestedTypes: ['clearer_batch_photo'],
            question: `Please upload clear batch photo round ${round} verification`,
          });
        expect(mi.status).toBe(200);

        const resp = await request(app)
          .post(`/api/donations/${don._id}/items/${med1._id}/respond`)
          .set('Authorization', `Bearer ${donor.token}`)
          .send({ message: `Uploaded clearer details for round ${round}` });
        expect(resp.status).toBe(200);
      }

      // 4th more-info request rejected with 422
      const mi4 = await request(app)
        .post(`/api/verification/items/${med1._id}/decision`)
        .set('Authorization', `Bearer ${pharm1.token}`)
        .send({
          decision: 'more_info_requested',
          requestedTypes: ['clearer_batch_photo'],
          question: 'Fourth clarification attempt must be blocked',
        });
      expect(mi4.status).toBe(422);

      // Parallel decisions on med2: exactly 1 wins (200), 1 gets 409!
      const [decA, decB] = await Promise.all([
        request(app)
          .post(`/api/verification/items/${med2._id}/decision`)
          .set('Authorization', `Bearer ${pharm1.token}`)
          .send({ decision: 'approved', checklist: allChecks }),
        request(app)
          .post(`/api/verification/items/${med2._id}/decision`)
          .set('Authorization', `Bearer ${pharm1.token}`)
          .send({ decision: 'approved', checklist: allChecks }),
      ]);
      const statuses = [decA.status, decB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      // Donor view strips pharmacist email & phone
      const donorView = await request(app)
        .get(`/api/donations/${don._id}`)
        .set('Authorization', `Bearer ${donor.token}`);
      expect(donorView.status).toBe(200);
      const donorRaw = JSON.stringify(donorView.body);
      expect(donorRaw).not.toContain('ravi.p@example.com');
      expect(donorRaw).not.toContain('9876500131');

      // Append-only verification count matches actual decisions (3 more_info + 1 approve = 4)
      expect(await Verification.countDocuments({ donationId: don._id })).toBe(4);
    });
  });
});
