import request from 'supertest';
import nock from 'nock';
import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let Donation;
let Medicine;
let Request;
let Claim;
let Transfer;
let Notification;
let geoService;
let verificationService;
let custodyService;
let claimService;
let expiryService;
let storageService;
let transferService;
let errorHandler;

async function makeActor(role, extra = {}) {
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
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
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
  Request = (await import('../../src/models/Request.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  geoService = await import('../../src/services/geo.service.js');
  verificationService = await import('../../src/services/verification.service.js');
  custodyService = await import('../../src/services/custody.service.js');
  claimService = await import('../../src/services/claim.service.js');
  expiryService = await import('../../src/services/expiry.service.js');
  storageService = (await import('../../src/services/storage.service.js')).default;
  transferService = await import('../../src/services/transfer.service.js');
  ({ errorHandler } = await import('../../src/middleware/errorHandler.js'));
  app = (await import('../../src/app.js')).default;
  await Promise.all([Organization.syncIndexes(), Donation.syncIndexes()]);
}, 90000);

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await fs.promises.rm(path.resolve('uploads', 'medicine-photos'), { recursive: true, force: true }).catch(() => {});
  await stopTestDb();
}, 30000);

describe('Section A.3 / B Deep Service & Middleware Coverage Suite', () => {
  it('covers geo.service findNearbyOrganizationsForDonation, filters & sorts', async () => {
    const donor = await makeActor('donor');
    const ngoU = await makeActor('ngo');
    const org = await Organization.create({
      ownerId: ngoU.user._id,
      name: 'Nearby Hope NGO',
      type: 'ngo',
      registrationNumber: 'NGO-DEP-1',
      contactPerson: 'Lead',
      email: 'hope@ngo.org',
      phone: '9876500777',
      address: '10 Main St',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'verified',
    });
    await User.findByIdAndUpdate(ngoU.user._id, { organizationId: org._id });

    await Request.create({
      organizationId: org._id,
      requestedBy: ngoU.user._id,
      medicineName: 'Amoxicillin 500mg',
      quantityNeeded: 10,
      urgency: 'urgent',
      status: 'open',
    });

    const don = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-DEP-1',
      status: 'approved',
      pickupAddress: { line1: 'Line 1', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876500778',
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor.user._id,
      medicineId: 'MED-DEP-1',
      name: 'Amoxicillin 500mg',
      batchNumber: 'AMX-D1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 10,
      unit: 'strip',
      medicineType: 'capsule',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      priority: 'normal',
    });
    don.items = [med._id];
    await don.save();

    const byScore = await geoService.findNearbyOrganizationsForDonation(don, { radiusKm: 10, sort: 'best_match' });
    expect(byScore.length).toBe(1);
    const byDist = await geoService.findNearbyOrganizationsForDonation(don, { radiusKm: 10, sort: 'nearest' });
    expect(byDist.length).toBe(1);

    for (const sort of ['nearest', 'expiry_soonest', 'newest', 'best_match']) {
      const avail = await geoService.findAvailableMedicinesNear(org, {
        radiusKm: 10,
        type: 'capsule',
        priority: 'normal',
        sort,
      });
      expect(avail.total).toBe(1);
    }

    const resEndpoint = await request(app)
      .get(`/api/donations/${don._id}/nearby-organizations?radiusKm=10`)
      .set('Authorization', `Bearer ${donor.token}`);
    expect(resEndpoint.status).toBe(200);
  });

  it('covers verification.service summary/queue/release/reject/history and role/upload edge cases', async () => {
    const donor = await makeActor('donor');
    const pharm = await makeActor('pharmacist', { approvalStatus: 'approved' });
    const admin = await makeActor('admin');

    const don = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-VD-1',
      status: 'under_verification',
      pickupAddress: { line1: 'Line', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: donor.user.phone,
      submittedAt: new Date(),
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor.user._id,
      medicineId: 'MED-VD-1',
      name: 'Azithromycin',
      batchNumber: 'AZ-1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 5,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
      priority: 'normal',
    });
    don.items = [med._id];
    await don.save();

    expect((await request(app).get('/api/verification/summary').set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);
    for (const tab of ['awaiting', 'mine', 'needs_info', 'all']) {
      expect((await request(app).get(`/api/verification/queue?tab=${tab}`).set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);
    }

    // Claim -> Release -> Reclaim -> Reject
    expect((await request(app).post(`/api/verification/donations/${don._id}/claim`).set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);
    expect((await request(app).post(`/api/verification/donations/${don._id}/release`).set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);
    expect((await request(app).post(`/api/verification/donations/${don._id}/claim`).set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);
    const rej = await request(app)
      .post(`/api/verification/items/${med._id}/decision`)
      .set('Authorization', `Bearer ${pharm.token}`)
      .send({
        decision: 'rejected',
        reasonCode: 'PACKAGING_COMPROMISED',
        reason: 'Blister strip corner has visible puncture damage',
      });
    expect(rej.status).toBe(200);
    expect((await request(app).get('/api/verification/history').set('Authorization', `Bearer ${pharm.token}`)).status).toBe(200);

    // Admin overview, verification log & summary
    expect((await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${admin.token}`)).status).toBe(200);
    expect((await request(app).get('/api/admin/verification/summary').set('Authorization', `Bearer ${admin.token}`)).status).toBe(200);
    expect((await request(app).get('/api/admin/verification/log').set('Authorization', `Bearer ${admin.token}`)).status).toBe(200);
  });

  it('covers expiry.service alerts (d7/d30/d90), claim TTL expiry, requirement expiry & 3d/14d transfer interplay', async () => {
    const donor = await makeActor('donor');
    const ngoU = await makeActor('ngo');
    const org = await Organization.create({
      ownerId: ngoU.user._id,
      name: 'Expiry NGO',
      type: 'ngo',
      registrationNumber: 'NGO-EXP-99',
      contactPerson: 'Lead',
      email: 'exp@ngo.org',
      phone: '9876500888',
      address: '10 Main St',
      city: 'Mumbai',
      state: 'MH',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'verified',
    });

    const don = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-EX-9',
      status: 'approved',
      pickupAddress: { line1: 'Line', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });

    const dIn5 = new Date(Date.now() + 5 * 86400000);
    const dIn20 = new Date(Date.now() + 20 * 86400000);
    const dIn70 = new Date(Date.now() + 70 * 86400000);
    const mPast = new Date(Date.now() - 2 * 86400000);

    const m7 = await Medicine.create({ donationId: don._id, donorId: donor.user._id, name: 'M7', batchNumber: 'B7', expiryDate: dIn5, quantity: 1, unit: 'strip', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', status: 'approved', priority: 'normal' });
    const m30 = await Medicine.create({ donationId: don._id, donorId: donor.user._id, name: 'M30', batchNumber: 'B30', expiryDate: dIn20, quantity: 1, unit: 'strip', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', status: 'approved', priority: 'normal' });
    const m90 = await Medicine.create({ donationId: don._id, donorId: donor.user._id, name: 'M90', batchNumber: 'B90', expiryDate: dIn70, quantity: 1, unit: 'strip', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', status: 'approved', priority: 'normal' });
    const mExp = await Medicine.create({ donationId: don._id, donorId: donor.user._id, medicineId: 'MED-EXP-99', name: 'MExp', batchNumber: 'BEX', expiryDate: mPast, quantity: 1, unit: 'strip', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', status: 'reserved', priority: 'normal' });
    don.items = [m7._id, m30._id, m90._id, mExp._id];
    await don.save();

    // Pending claim referencing expired item + stale pending claim
    await Claim.create({
      claimCode: 'CLM-EXP-1',
      donationId: don._id,
      donorId: donor.user._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoU.user._id,
      medicineIds: [mExp._id],
      distanceKm: 2.5,
      itemsSnapshot: [],
      status: 'pending',
      expiresAt: new Date(Date.now() + 3600000),
    });
    const don2 = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-EX-10',
      status: 'approved',
      pickupAddress: { line1: 'Line', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });
    await Claim.create({
      claimCode: 'CLM-STALE-1',
      donationId: don2._id,
      donorId: donor.user._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoU.user._id,
      medicineIds: [m7._id],
      distanceKm: 2.5,
      itemsSnapshot: [],
      status: 'pending',
      expiresAt: new Date(Date.now() - 3600000),
    });

    // Requirement past neededBy
    await Request.create({
      organizationId: org._id,
      requestedBy: ngoU.user._id,
      medicineName: 'Zinc',
      quantityNeeded: 5,
      status: 'open',
      neededBy: new Date(Date.now() - 86400000),
    });

    // Reminder transfer (4 days old) & stale auto-cancel transfer (16 days old)
    const old16 = new Date(Date.now() - 16 * 86400000);
    const old4 = new Date(Date.now() - 4 * 86400000);
    const don3 = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-EX-11',
      status: 'approved',
      pickupAddress: { line1: 'Line', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });
    const accClaim = await Claim.create({
      claimCode: 'CLM-AUTOCAN',
      donationId: don3._id,
      donorId: donor.user._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoU.user._id,
      medicineIds: [mExp._id],
      distanceKm: 2.5,
      itemsSnapshot: [],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 3600000),
    });
    await Transfer.collection.insertOne({
      transferCode: 'TRF-OLD-16',
      claimId: accClaim._id,
      donationId: don._id,
      donorId: donor.user._id,
      organizationId: org._id,
      status: 'scheduled',
      reminderSentAt: old4,
      createdAt: old16,
      updatedAt: old16,
      items: [{ medicineId: m7._id, medicineCode: 'M7', status: 'pending', snapshot: { name: 'M7', batchNumber: 'B7', expiryDate: dIn5, quantity: 1, unit: 'strip' } }],
    });
    const don4 = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-EX-12',
      status: 'approved',
      pickupAddress: { line1: 'Line', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });
    const accClaim2 = await Claim.create({
      claimCode: 'CLM-AUTOREM',
      donationId: don4._id,
      donorId: donor.user._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoU.user._id,
      medicineIds: [m30._id],
      distanceKm: 2.5,
      itemsSnapshot: [],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 3600000),
    });
    await Transfer.collection.insertOne({
      transferCode: 'TRF-REM-4',
      claimId: accClaim2._id,
      donationId: don4._id,
      donorId: donor.user._id,
      organizationId: org._id,
      status: 'scheduled',
      reminderSentAt: null,
      createdAt: old4,
      updatedAt: old4,
      items: [{ medicineId: m30._id, medicineCode: 'M30', status: 'pending', snapshot: { name: 'M30', batchNumber: 'B30', expiryDate: dIn20, quantity: 1, unit: 'strip' } }],
    });

    const job = await expiryService.runExpiryCheck({ dryRun: false, trigger: 'cron' });
    expect(job.stats.newlyExpired).toBe(1);
    expect(job.stats.notificationsCreated).toBeGreaterThanOrEqual(4);
    expect((await Transfer.findOne({ transferCode: 'TRF-OLD-16' })).status).toBe('cancelled');
    expect((await Transfer.findOne({ transferCode: 'TRF-REM-4' })).reminderSentAt).toBeTruthy();
  });

  it('covers storage medicine photos (local & gridfs), transfer lookup 5-attempt lockout, not_presented partial receipt, custody traces & errorHandler cases', async () => {
    const donor = await makeActor('donor');
    const ngoU = await makeActor('ngo');
    const org = await Organization.create({
      ownerId: ngoU.user._id,
      name: 'Transfer NGO',
      type: 'ngo',
      registrationNumber: 'NGO-TR-1',
      contactPerson: 'Lead',
      email: 'tr@ngo.org',
      phone: '9876500998',
      address: '10 Main St',
      city: 'Mumbai',
      state: 'MH',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'verified',
    });
    await User.findByIdAndUpdate(ngoU.user._id, { organizationId: org._id });
    ngoU.user.organizationId = org._id;

    // Storage medicine photo CRUD across both drivers
    const jpg = await sharp({ create: { width: 80, height: 80, channels: 3, background: { r: 10, g: 80, b: 80 } } }).jpeg().toBuffer();
    for (const drv of ['local', 'gridfs']) {
      env.STORAGE_DRIVER = drv;
      const saved = await storageService.saveMedicinePhoto('don1', 'item1', { originalname: 'p.jpg', mimetype: 'image/jpeg', buffer: jpg });
      expect(await storageService.medicinePhotoExists('don1', 'item1', saved.storedName)).toBe(true);
      const rs = storageService.readMedicinePhotoStream('don1', 'item1', saved.storedName);
      for await (const _chunk of rs) { /* consume */ }
      await storageService.deleteMedicinePhoto('don1', 'item1', saved.storedName);
      expect(await storageService.medicinePhotoExists('don1', 'item1', saved.storedName)).toBe(false);
    }
    env.STORAGE_DRIVER = 'local';

    const don = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-TR-9',
      status: 'approved',
      pickupAddress: { line1: 'Line', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });
    const m1 = await Medicine.create({ donationId: don._id, donorId: donor.user._id, medicineId: 'MED-TR-1', name: 'M1', batchNumber: 'B1', expiryDate: new Date(Date.now() + 200 * 86400000), quantity: 4, unit: 'strip', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', status: 'approved', priority: 'normal', qr: { identifier: 'MED-TR-1', issuedAt: new Date() } });
    const m2 = await Medicine.create({ donationId: don._id, donorId: donor.user._id, medicineId: 'MED-TR-2', name: 'M2', batchNumber: 'B2', expiryDate: new Date(Date.now() + 200 * 86400000), quantity: 4, unit: 'strip', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', status: 'approved', priority: 'normal', qr: { identifier: 'MED-TR-2', issuedAt: new Date() } });
    don.items = [m1._id, m2._id];
    await don.save();

    const clm = await claimService.createClaim({ user: ngoU.user, donationId: don._id, medicineIds: [m1._id, m2._id] });
    await claimService.acceptClaim({ claimId: clm._id, user: donor.user });
    const tr = await Transfer.findOne({ claimId: clm._id });
    const tokRes = await transferService.generateTransferHandoverToken(tr._id, donor.user._id);

    // 5 failed lookup attempts trigger 429 lockout
    for (let i = 0; i < 4; i++) {
      await expect(transferService.lookupHandoverTransfer({ code: tr.transferCode, token: 'BADTOKEN', organizationId: org._id })).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(transferService.lookupHandoverTransfer({ code: tr.transferCode, token: 'BADTOKEN', organizationId: org._id })).rejects.toMatchObject({ statusCode: 429 });

    // Re-issue token -> lookup first -> partial receipt with not_presented
    const tokRes2 = await transferService.generateTransferHandoverToken(tr._id, donor.user._id);
    await transferService.lookupHandoverTransfer({
      code: tr.transferCode,
      token: tokRes2.token,
      organizationId: org._id,
      userId: ngoU.user._id,
    });
    const updated = await transferService.receiveTransferItems({
      transferId: tr._id,
      user: ngoU.user,
      token: tokRes2.token,
      items: [
        { medicineId: m1._id, decision: 'received', receivedQuantity: 4, checklist: { packagingIntact: true, batchMatches: true, expiryMatches: true, quantityMatches: true } },
        { medicineId: m2._id, decision: 'not_presented' },
      ],
    });
    expect(updated.status).toBe('partially_completed');

    // Endpoints: transfers/my, transfers/:id, custody endpoints
    expect((await request(app).get('/api/transfers/my').set('Authorization', `Bearer ${donor.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/transfers/${tr._id}`).set('Authorization', `Bearer ${ngoU.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/custody/medicines/${m1._id}`).set('Authorization', `Bearer ${donor.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/custody/donations/${don._id}`).set('Authorization', `Bearer ${ngoU.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/custody/donations/${don._id}`).set('Authorization', `Bearer ${donor.token}`)).status).toBe(200);
    expect(await custodyService.buildTrace(m1._id, 'public')).toBeTruthy();

    // ErrorHandler branches (CastError, ValidationError, 11000, JWT)
    const errApp = express();
    errApp.get('/cast', (_r, _s, n) => n(Object.assign(new Error('cast'), { name: 'CastError', path: 'id', value: 'bad' })));
    errApp.get('/val', (_r, _s, n) => n(Object.assign(new Error('val'), { name: 'ValidationError', errors: { f: { message: 'bad field' } } })));
    errApp.get('/dup', (_r, _s, n) => n(Object.assign(new Error('dup'), { code: 11000, keyValue: { email: 'x' } })));
    errApp.get('/jwt1', (_r, _s, n) => n(Object.assign(new Error('jwt'), { name: 'JsonWebTokenError' })));
    errApp.get('/jwt2', (_r, _s, n) => n(Object.assign(new Error('exp'), { name: 'TokenExpiredError' })));
    errApp.use(errorHandler);
    expect((await request(errApp).get('/cast')).status).toBe(400);
    expect((await request(errApp).get('/val')).status).toBe(400);
    expect((await request(errApp).get('/dup')).status).toBe(409);
    expect((await request(errApp).get('/jwt1')).status).toBe(401);
    expect((await request(errApp).get('/jwt2')).status).toBe(401);

    // Mocked Nominatim HTTP calls via nock for /api/geocode/search and /api/geocode/reverse
    const scope = nock('https://nominatim.openstreetmap.org')
      .get('/search')
      .query(true)
      .reply(200, [
        { display_name: 'Mumbai, Maharashtra, India', lat: '19.076', lon: '72.8777', address: { city: 'Mumbai', state: 'Maharashtra', postcode: '400001' } },
      ])
      .get('/reverse')
      .query(true)
      .reply(200, { display_name: 'Fort, Mumbai, India', lat: '19.076', lon: '72.8777', address: { suburb: 'Fort', city: 'Mumbai', state: 'Maharashtra', postcode: '400001' } });
    const geoSearchRes = await request(app).get('/api/geocode/search?q=Mumbai').set('Authorization', `Bearer ${donor.token}`);
    expect(geoSearchRes.status).toBe(200);
    expect(geoSearchRes.body.data.results[0].city).toBe('Mumbai');
    const geoRevRes = await request(app).get('/api/geocode/reverse?lat=19.076&lng=72.8777').set('Authorization', `Bearer ${donor.token}`);
    expect(geoRevRes.status).toBe(200);
    expect(geoRevRes.body.data.location.city).toBe('Mumbai');
    expect(scope.isDone()).toBe(true);
    nock.cleanAll();
  }, 30000);

  it('covers donor-initiated claims, rejectClaim, cancelClaim with accepted transfer, role.middleware, upload.middleware & GridFS doc deletion', async () => {
    const donor = await makeActor('donor');
    const unlinkedNgo = await makeActor('ngo', { approvalStatus: 'pending' });
    const pendingOrgUser = await makeActor('ngo', { approvalStatus: 'pending' });
    const verifiedNgo = await makeActor('ngo', { approvalStatus: 'approved' });
    const pendingPharm = await makeActor('pharmacist', { approvalStatus: 'pending' });

    const pendOrg = await Organization.create({
      ownerId: pendingOrgUser.user._id,
      name: 'Pending Org',
      type: 'ngo',
      registrationNumber: 'NGO-PEND-1',
      contactPerson: 'P',
      email: 'pend@ngo.org',
      phone: '9876500123',
      address: '10 Main',
      city: 'Mumbai',
      state: 'MH',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'pending',
    });
    await User.findByIdAndUpdate(pendingOrgUser.user._id, { organizationId: pendOrg._id });

    const verOrg = await Organization.create({
      ownerId: verifiedNgo.user._id,
      name: 'Verified Org',
      type: 'ngo',
      registrationNumber: 'NGO-VER-1',
      contactPerson: 'V',
      email: 'ver@ngo.org',
      phone: '9876500124',
      address: '11 Main',
      city: 'Mumbai',
      state: 'MH',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      verificationStatus: 'verified',
    });
    await User.findByIdAndUpdate(verifiedNgo.user._id, { organizationId: verOrg._id });
    verifiedNgo.user.organizationId = verOrg._id;

    // Role & upload middleware edge branches
    expect((await request(app).get('/api/ngo/available').set('Authorization', `Bearer ${donor.token}`)).status).toBe(403);
    expect((await request(app).get('/api/ngo/available').set('Authorization', `Bearer ${unlinkedNgo.token}`)).status).toBe(403);
    expect((await request(app).get('/api/ngo/available').set('Authorization', `Bearer ${pendingOrgUser.token}`)).status).toBe(403);
    expect((await request(app).get('/api/verification/queue').set('Authorization', `Bearer ${pendingPharm.token}`)).status).toBe(403);

    const don = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-CLM-DEPTH',
      status: 'approved',
      pickupAddress: { line1: '10 Main', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor.user._id,
      medicineId: 'MED-CLM-DEPTH-1',
      name: 'Ciprofloxacin',
      batchNumber: 'CIP-1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 8,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      priority: 'normal',
    });
    don.items = [med._id];
    await don.save();

    // Missing file upload rejected by uploadMiddleware
    expect(
      (await request(app).post(`/api/donations/${don._id}/items/${med._id}/photos`).set('Authorization', `Bearer ${donor.token}`)).status
    ).toBe(400);

    // Donor initiates claim -> NGO declines it
    const clm1 = await claimService.createClaim({
      user: donor.user,
      donationId: don._id,
      organizationId: verOrg._id,
      medicineIds: [med._id],
      message: 'Donor offering nearby',
    });
    const declined = await claimService.declineClaim({
      claimId: clm1._id,
      user: verifiedNgo.user,
      reason: 'Insufficient shelf space currently',
    });
    expect(declined.status).toBe('declined');

    // Second donor-initiated claim on fresh donation -> NGO accepts -> NGO cancels BEFORE receipt (triggers cancelTransferForClaim)
    const don2 = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-CLM-DEPTH-2',
      status: 'approved',
      pickupAddress: { line1: '10 Main', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.88, 19.08] },
      contactPhone: donor.user.phone,
    });
    const med2 = await Medicine.create({
      donationId: don2._id,
      donorId: donor.user._id,
      medicineId: 'MED-CLM-DEPTH-2',
      name: 'Ciprofloxacin 2',
      batchNumber: 'CIP-2',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 8,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      priority: 'normal',
    });
    don2.items = [med2._id];
    await don2.save();

    const clm2 = await claimService.createClaim({
      user: donor.user,
      donationId: don2._id,
      organizationId: verOrg._id,
      medicineIds: [med2._id],
      message: 'Retry offer on fresh donation',
    });
    await claimService.acceptClaim({ claimId: clm2._id, user: verifiedNgo.user });
    const cancelled = await claimService.cancelClaim({
      claimId: clm2._id,
      user: verifiedNgo.user,
      reason: 'Clinic closed for maintenance',
    });
    expect(cancelled.status).toBe('cancelled');

    const medAfterCancel = await Medicine.findById(med2._id);
    expect(medAfterCancel.status).toBe('approved');
    for (const r of ['donor', 'pharmacist', 'ngo', 'admin', 'public']) {
      expect(await custodyService.buildTrace(med2._id, r)).toBeTruthy();
    }

    // GridFS deleteFile via org doc upload & remove
    const prevDrv = env.STORAGE_DRIVER;
    env.STORAGE_DRIVER = 'gridfs';
    try {
      const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 20, g: 90, b: 90 } } }).png().toBuffer();
      const savedDoc = await storageService.saveFile(verOrg._id, {
        buffer: png,
        originalname: 'cert.png',
        mimetype: 'image/png',
        size: png.length,
      });
      await storageService.deleteFile(verOrg._id, savedDoc.storedName);
    } finally {
      env.STORAGE_DRIVER = prevDrv;
    }
  }, 30000);
});
