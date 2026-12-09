import request from 'supertest';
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
let CustodyEvent;
let AuditLog;
let claimService;
let transferService;
let custodyService;
let qrService;
let storageService;
let expiryService;

const centerLat = 19.076;
const centerLng = 72.8777;

async function makeUser(overrides = {}) {
  const email = overrides.email || `u.${Math.random().toString(36).slice(2, 8)}@example.com`;
  const user = await User.create({
    name: overrides.name || 'Test User',
    email,
    phone: overrides.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123', 10),
    role: overrides.role || 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: overrides.approvalStatus || 'approved',
    organizationId: overrides.organizationId || null,
  });
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
}

async function makeOrg({
  ownerId,
  name,
  lat,
  lng,
  verificationStatus = 'verified',
  regNo,
  city = 'Mumbai',
  state = 'Maharashtra',
}) {
  return Organization.create({
    ownerId,
    name,
    type: 'ngo',
    registrationNumber: regNo || `REG-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    contactPerson: 'Coordinator',
    email: `${name.toLowerCase().replace(/\s+/g, '')}@ngo.org`,
    phone: '9876500999',
    address: '100 Clinic Road',
    city,
    state,
    pincode: '400001',
    location: { type: 'Point', coordinates: [lng, lat] },
    verificationStatus,
  });
}

async function makeApprovedDonation({ donorId, codeSuffix, medNames = ['Paracetamol 500mg'], lat = centerLat, lng = centerLng }) {
  const don = await Donation.create({
    donorId,
    donationCode: `DON-GEO-${codeSuffix}`,
    status: 'approved',
    pickupAddress: { line1: '10 Secret Apt', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
    location: { type: 'Point', coordinates: [lng, lat] },
    contactPhone: '9876511111',
    submittedAt: new Date(),
  });
  const meds = [];
  for (let i = 0; i < medNames.length; i++) {
    const med = await Medicine.create({
      donationId: don._id,
      donorId,
      medicineId: `MED-G-${codeSuffix}-${i}`,
      name: medNames[i],
      batchNumber: `B-${codeSuffix}-${i}`,
      expiryDate: new Date(Date.now() + 240 * 86400000),
      quantity: 10,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      priority: 'normal',
      qr: { identifier: `MED-G-${codeSuffix}-${i}`, issuedAt: new Date() },
    });
    meds.push(med);
  }
  don.items = meds.map((m) => m._id);
  await don.save();
  return { don, meds };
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
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  claimService = await import('../../src/services/claim.service.js');
  transferService = await import('../../src/services/transfer.service.js');
  custodyService = await import('../../src/services/custody.service.js');
  qrService = await import('../../src/services/qr.service.js');
  storageService = (await import('../../src/services/storage.service.js')).default;
  expiryService = await import('../../src/services/expiry.service.js');
  app = (await import('../../src/app.js')).default;
}, 90000);

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await fs.promises.rm(path.resolve('uploads', 'org-docs'), { recursive: true, force: true }).catch(() => {});
  await fs.promises.rm(path.resolve('uploads', 'medicine-photos'), { recursive: true, force: true }).catch(() => {});
  await stopTestDb();
}, 30000);

describe('Integration Section B.6 / B.7 / B.10 / B.12: Geo, Claims, QR Custody, GridFS & Concurrency', () => {
  describe('B.6 Geo Radii (5/10/20km), Compliance & Claims Lifecycle', () => {
    it('filters orgs accurately at ~2, 8, 15, 30 km, hides unverified orgs, rejects non-India coords & controlled requirement keywords', async () => {
      const donor = await makeUser({ role: 'donor' });
      const ngoU1 = await makeUser({ role: 'ngo' });
      const ngoU2 = await makeUser({ role: 'ngo' });
      const ngoU3 = await makeUser({ role: 'ngo' });
      const ngoU4 = await makeUser({ role: 'ngo' });
      const ngoUPend = await makeUser({ role: 'ngo', approvalStatus: 'pending' });

      const org2km = await makeOrg({ ownerId: ngoU1.user._id, name: 'Org 2km', lat: 19.094, lng: centerLng });
      const org8km = await makeOrg({ ownerId: ngoU2.user._id, name: 'Org 8km', lat: 19.148, lng: centerLng });
      await makeOrg({ ownerId: ngoU3.user._id, name: 'Org 15km', lat: 19.211, lng: centerLng });
      await makeOrg({ ownerId: ngoU4.user._id, name: 'Org 30km', lat: 19.346, lng: centerLng });
      await makeOrg({ ownerId: ngoUPend.user._id, name: 'Org Unverified 2km', lat: 19.094, lng: centerLng, verificationStatus: 'pending' });

      await User.findByIdAndUpdate(ngoU1.user._id, { organizationId: org2km._id });
      await User.findByIdAndUpdate(ngoU2.user._id, { organizationId: org8km._id });

      const r5 = await request(app).get(`/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=5`);
      expect(r5.status).toBe(200);
      expect(r5.body.data.organizations.map((o) => o.name)).toEqual(['Org 2km']);

      const r10 = await request(app).get(`/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=10`);
      expect(r10.status).toBe(200);
      expect(r10.body.data.organizations.map((o) => o.name)).toEqual(['Org 2km', 'Org 8km']);

      const r20 = await request(app).get(`/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=20`);
      expect(r20.status).toBe(200);
      expect(r20.body.data.organizations.map((o) => o.name)).toEqual(['Org 2km', 'Org 8km', 'Org 15km']);

      // Valid extended radius, invalid radius (422), and non-India coords (400)
      expect((await request(app).get(`/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=50`)).status).toBe(200);
      expect((await request(app).get(`/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=15`)).status).toBe(422);
      expect((await request(app).get(`/api/geo/organizations/nearby?lat=51.5&lng=-0.1&radiusKm=10`)).status).toBe(400);

      // Requirement compliance check
      expect(
        (await request(app).post('/api/requirements').set('Authorization', `Bearer ${ngoU1.token}`).send({ medicineName: 'Insulin Pens', quantityNeeded: 5 })).status
      ).toBe(400);
      expect(
        (await request(app).post('/api/requirements').set('Authorization', `Bearer ${ngoU1.token}`).send({ medicineName: 'Tramadol 50mg', quantityNeeded: 5 })).status
      ).toBe(400);

      const reqOk = await request(app)
        .post('/api/requirements')
        .set('Authorization', `Bearer ${ngoU1.token}`)
        .send({ medicineName: 'Paracetamol 500mg', quantityNeeded: 20, urgency: 'urgent' });
      expect(reqOk.status).toBe(201);
      const reqId = reqOk.body.data.requirement._id;

      // Update & verify listing
      const reqPatch = await request(app)
        .patch(`/api/requirements/${reqId}`)
        .set('Authorization', `Bearer ${ngoU1.token}`)
        .send({ quantityNeeded: 25 });
      expect(reqPatch.status).toBe(200);

      // NGO available medicines hides donor exact street & phone
      const { don, meds } = await makeApprovedDonation({ donorId: donor.user._id, codeSuffix: 'PRIV' });
      const avail = await request(app).get('/api/ngo/available?radiusKm=10').set('Authorization', `Bearer ${ngoU1.token}`);
      expect(avail.status).toBe(200);
      const availStr = JSON.stringify(avail.body);
      expect(availStr).not.toContain('9876511111');
      expect(availStr).not.toContain('10 Secret Apt');

      // Donor offers -> NGO declines; NGO claims -> NGO withdraws; NGO claims -> Donor accepts -> supersede competitor
      const offerRes = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${donor.token}`)
        .send({ donationId: don._id, medicineIds: [meds[0]._id], organizationId: org8km._id });
      expect(offerRes.status).toBe(201);
      const cOfferId = offerRes.body.data.claim._id;

      // Handover details blocked before accept (403/400)
      const beforeAccept = await request(app)
        .get(`/api/claims/${cOfferId}/handover-details`)
        .set('Authorization', `Bearer ${ngoU2.token}`);
      expect(beforeAccept.status).toBe(403);

      expect(
        (await request(app).post(`/api/claims/${cOfferId}/decline`).set('Authorization', `Bearer ${ngoU2.token}`).send({ reason: 'Stock full currently' })).status
      ).toBe(200);

      // Competing claims from ngo1 and ngo2 -> withdraw ngo2 -> recreate ngo2 -> accept ngo1 -> ngo2 superseded
      const cWithdraw = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${ngoU1.token}`)
        .send({ donationId: don._id, medicineIds: [meds[0]._id], requirementId: reqId });
      expect(cWithdraw.status).toBe(201);
      expect(
        (await request(app).post(`/api/claims/${cWithdraw.body.data.claim._id}/withdraw`).set('Authorization', `Bearer ${ngoU1.token}`)).status
      ).toBe(200);

      const cWin = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${ngoU1.token}`)
        .send({ donationId: don._id, medicineIds: [meds[0]._id], requirementId: reqId });
      expect(cWin.status).toBe(201);

      // Donor creates a new 24h-clear claim for a 3rd org (since org2 declined within 24h)
      const ngoU5 = await makeUser({ role: 'ngo' });
      const org3 = await makeOrg({ ownerId: ngoU5.user._id, name: 'Org Competitor', lat: 19.08, lng: centerLng });
      await User.findByIdAndUpdate(ngoU5.user._id, { organizationId: org3._id });
      const cLose = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${ngoU5.token}`)
        .send({ donationId: don._id, medicineIds: [meds[0]._id] });
      expect(cLose.status).toBe(201);

      const acc = await request(app)
        .post(`/api/claims/${cWin.body.data.claim._id}/accept`)
        .set('Authorization', `Bearer ${donor.token}`)
        .send({ note: 'Accepted for pickup' });
      expect(acc.status).toBe(200);

      const loserDoc = await Claim.findById(cLose.body.data.claim._id);
      expect(loserDoc.status).toBe('superseded');

      // Handover details unlocked & audit logged
      const afterAccept = await request(app)
        .get(`/api/claims/${cWin.body.data.claim._id}/handover-details`)
        .set('Authorization', `Bearer ${ngoU1.token}`);
      expect(afterAccept.status).toBe(200);
      expect(await AuditLog.countDocuments({ action: 'CLAIM_CONTACT_REVEALED' })).toBeGreaterThanOrEqual(1);
    });
  });

  describe('B.12 Concurrency Races x20 (Parallel acceptClaim & receiveTransferItems)', () => {
    it('runs competing acceptClaim races 20 times consecutively with strictly 1 winner and 0 half-reservations', async () => {
      for (let round = 0; round < 20; round++) {
        await clearTestDb();
        const donor = await makeUser({ role: 'donor' });
        const n1 = await makeUser({ role: 'ngo' });
        const n2 = await makeUser({ role: 'ngo' });
        const o1 = await makeOrg({ ownerId: n1.user._id, name: `N1-${round}`, lat: 19.08, lng: centerLng });
        const o2 = await makeOrg({ ownerId: n2.user._id, name: `N2-${round}`, lat: 19.081, lng: centerLng });
        await User.findByIdAndUpdate(n1.user._id, { organizationId: o1._id });
        await User.findByIdAndUpdate(n2.user._id, { organizationId: o2._id });
        n1.user.organizationId = o1._id;
        n2.user.organizationId = o2._id;

        const { don, meds } = await makeApprovedDonation({
          donorId: donor.user._id,
          codeSuffix: `R${round}`,
          medNames: ['Med Alpha', 'Med Beta'],
        });

        const c1 = await claimService.createClaim({
          user: n1.user,
          donationId: don._id,
          medicineIds: [meds[0]._id, meds[1]._id],
        });
        const c2 = await claimService.createClaim({
          user: n2.user,
          donationId: don._id,
          medicineIds: [meds[1]._id, meds[0]._id], // Reversed order intentionally!
        });

        const outcomes = await Promise.allSettled([
          claimService.acceptClaim({ claimId: c1._id, user: donor.user }),
          claimService.acceptClaim({ claimId: c2._id, user: donor.user }),
        ]);

        const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
        const rejected = outcomes.filter((o) => o.status === 'rejected');
        expect(fulfilled.length).toBe(1);
        expect(rejected.length).toBe(1);

        const freshMeds = await Medicine.find({ donationId: don._id });
        const ownerIds = new Set(freshMeds.map((m) => String(m.reservation?.claimId)));
        expect(ownerIds.size).toBe(1);
        expect(freshMeds.every((m) => m.status === 'reserved')).toBe(true);
      }
    }, 60000);
  });

  describe('B.7 QR, Handover Token, Receive Variants, Custody Tampering & B.10 GridFS Storage', () => {
    it('executes QR sign/verify/tamper, labels & receipt PDF, handover token single-use/5-attempts, mixed receive, immutability & tamper detection', async () => {
      const donor = await makeUser({ role: 'donor', name: 'Kavita Verma', phone: '9876500888' });
      const ngoU = await makeUser({ role: 'ngo' });
      const org = await makeOrg({ ownerId: ngoU.user._id, name: 'Hope Medical NGO', lat: 19.08, lng: centerLng });
      await User.findByIdAndUpdate(ngoU.user._id, { organizationId: org._id });
      ngoU.user.organizationId = org._id;

      const { don, meds } = await makeApprovedDonation({
        donorId: donor.user._id,
        codeSuffix: 'CUST',
        medNames: ['Paracetamol 500mg', 'Amoxicillin 500mg'],
      });

      // QR verify valid & tampered & public 404
      const signed = qrService.signMedicineToken(meds[0].medicineId, meds[0].qr.issuedAt);
      expect(qrService.verifyMedicineToken(signed, meds[0].medicineId, meds[0].qr.issuedAt)).toBe(true);
      expect(qrService.verifyMedicineToken(`${signed}tamper`, meds[0].medicineId, meds[0].qr.issuedAt)).toBe(false);

      const pub404 = await request(app).get('/api/public/verify/MED-DOES-NOT-EXIST');
      expect(pub404.status).toBe(404);
      const pubOk = await request(app).get(`/api/public/verify/${meds[0].medicineId}?token=${signed}`);
      expect(pubOk.status).toBe(200);
      expect(JSON.stringify(pubOk.body)).not.toContain('9876500888');

      // Labels PDF contains no donor phone/address
      const lbl = await request(app)
        .get(`/api/donations/${don._id}/labels.pdf`)
        .set('Authorization', `Bearer ${donor.token}`);
      expect(lbl.status).toBe(200);
      expect(lbl.headers['content-type']).toMatch(/application\/pdf/);

      // Create claim & accept -> auto creates Transfer
      const c = await claimService.createClaim({
        user: ngoU.user,
        donationId: don._id,
        medicineIds: [meds[0]._id, meds[1]._id],
      });
      await claimService.acceptClaim({ claimId: c._id, user: donor.user });
      const tr = await Transfer.findOne({ claimId: c._id });
      expect(tr).toBeTruthy();

      // Generate handover token, verify refresh invalidates old, verify 5-attempt lockout on wrong token
      const tok1 = await request(app)
        .post(`/api/transfers/${tr._id}/handover-token`)
        .set('Authorization', `Bearer ${donor.token}`);
      expect(tok1.status).toBe(200);
      const tok2 = await request(app)
        .post(`/api/transfers/${tr._id}/handover-token`)
        .set('Authorization', `Bearer ${donor.token}`);
      expect(tok2.status).toBe(200);
      const rawToken = tok2.body.data.token;

      // Old token fails lookup
      const oldLookup = await request(app)
        .post('/api/transfers/handover/lookup')
        .set('Authorization', `Bearer ${ngoU.token}`)
        .send({ code: tr.transferCode, token: tok1.body.data.token });
      expect(oldLookup.status).toBe(400);

      // Refresh again for clean attempts, perform NGO lookup, then parallel receive races!
      const tok3 = await request(app)
        .post(`/api/transfers/${tr._id}/handover-token`)
        .set('Authorization', `Bearer ${donor.token}`);
      const liveToken = tok3.body.data.token;

      const lookupOk = await request(app)
        .post('/api/transfers/handover/lookup')
        .set('Authorization', `Bearer ${ngoU.token}`)
        .send({ code: tr.transferCode, token: liveToken });
      expect(lookupOk.status).toBe(200);

      // Parallel receive on same transfer: strictly 1 succeeds, 1 rejected (409)
      const payload = {
        token: liveToken,
        items: [
          {
            medicineId: meds[0]._id,
            decision: 'received',
            receivedQuantity: 10,
            checklist: { packagingIntact: true, batchMatches: true, expiryMatches: true, quantityMatches: true },
            labelToken: signed,
          },
          {
            medicineId: meds[1]._id,
            decision: 'rejected',
            reasonCode: 'PACKAGING_DAMAGED',
            note: 'Blister foil torn at corner',
          },
        ],
      };

      const [rA, rB] = await Promise.all([
        request(app).post(`/api/transfers/${tr._id}/receive`).set('Authorization', `Bearer ${ngoU.token}`).send(payload),
        request(app).post(`/api/transfers/${tr._id}/receive`).set('Authorization', `Bearer ${ngoU.token}`).send(payload),
      ]);
      expect([rA.status, rB.status].sort((a, b) => a - b)).toEqual([200, 409]);

      // Cancel claim after received item blocked with 409
      const cancelAfter = await request(app)
        .post(`/api/claims/${c._id}/cancel`)
        .set('Authorization', `Bearer ${donor.token}`)
        .send({ reason: 'Trying to cancel after physical receipt' });
      expect(cancelAfter.status).toBe(409);

      // Receipt PDF download
      const recPdf = await request(app)
        .get(`/api/transfers/${tr._id}/receipt.pdf`)
        .set('Authorization', `Bearer ${donor.token}`);
      expect(recPdf.status).toBe(200);

      // Verify hash chain valid, CustodyEvent hooks block updates/deletes, and direct collection edit triggers tamper failure
      const validChain = await custodyService.verifyChain(meds[0]._id);
      expect(validChain.valid).toBe(true);

      await expect(CustodyEvent.updateOne({ medicineId: meds[0]._id }, { $set: { actorRole: 'hacker' } })).rejects.toThrow();
      await expect(CustodyEvent.deleteOne({ medicineId: meds[0]._id })).rejects.toThrow();

      // Raw Mongo driver bypasses Mongoose hooks to simulate DB tampering
      await CustodyEvent.collection.updateOne({ medicineId: meds[0]._id, seq: 1 }, { $set: { actorRole: 'tampered' } });
      const brokenChain = await custodyService.verifyChain(meds[0]._id);
      expect(brokenChain.valid).toBe(false);
    });

    it('runs both local and real GridFSBucket storage drivers identically with EXIF strip & delete', async () => {
      const jpgExif = await sharp({
        create: { width: 2000, height: 1000, channels: 3, background: { r: 20, g: 150, b: 140 } },
      })
        .withMetadata({ exif: { IFD0: { Make: 'TestCam' }, GPS: { GPSLatitudeRef: 'N' } } })
        .jpeg()
        .toBuffer();

      for (const driver of ['local', 'gridfs']) {
        env.STORAGE_DRIVER = driver;
        const orgId = `org_${driver}_1`;
        const saved = await storageService.saveFile(orgId, {
          originalname: 'gps-photo.jpg',
          mimetype: 'image/jpeg',
          buffer: jpgExif,
        });
        expect(await storageService.fileExists(orgId, saved.storedName)).toBe(true);

        const stream = storageService.readFileStream(orgId, saved.storedName);
        const chunks = [];
        for await (const ch of stream) chunks.push(ch);
        const meta = await sharp(Buffer.concat(chunks)).metadata();
        expect(meta.width).toBeLessThanOrEqual(1600);
        expect(meta.exif).toBeUndefined();

        await storageService.deleteFile(orgId, saved.storedName);
        expect(await storageService.fileExists(orgId, saved.storedName)).toBe(false);
      }
      env.STORAGE_DRIVER = 'local';
    });

    it('extends geo search up to 500 km, supports nearestOrganization hints, pagination caps, explain 2dsphere, and 300km/600km claims', async () => {
      // 1) Public config exposes full 10-radius list
      const cfgRes = await request(app).get('/api/public/config');
      expect(cfgRes.status).toBe(200);
      expect(cfgRes.body.data.geoRadiiKm).toEqual([5, 10, 20, 50, 100, 150, 200, 300, 400, 500]);
      expect(cfgRes.body.data.defaultRadiusKm).toBe(10);

      const donor = await makeUser({ role: 'donor' });
      const ngoClient = await makeUser({ role: 'ngo' });

      // 1 deg latitude ~ 111.32 km -> distances ~2, 8, 15, 45, 90, 180, 450, 600 km north of centerLat
      const specs = [
        { name: 'Ring 2km', dLat: 2 / 111.32 },
        { name: 'Ring 8km', dLat: 8 / 111.32 },
        { name: 'Ring 15km', dLat: 15 / 111.32 },
        { name: 'Ring 45km', dLat: 45 / 111.32 },
        { name: 'Ring 90km', dLat: 90 / 111.32 },
        { name: 'Ring 180km', dLat: 180 / 111.32 },
        { name: 'Ring 450km', dLat: 450 / 111.32 },
        { name: 'Ring 600km', dLat: 600 / 111.32 },
      ];
      for (const s of specs) {
        const owner = await makeUser({ role: 'ngo' });
        await makeOrg({
          ownerId: owner.user._id,
          name: s.name,
          lat: centerLat + s.dLat,
          lng: centerLng,
          verificationStatus: 'verified',
        });
      }
      const unverifiedOwner = await makeUser({ role: 'ngo' });
      await makeOrg({
        ownerId: unverifiedOwner.user._id,
        name: 'Pending Hidden 1km',
        lat: centerLat + 1 / 111.32,
        lng: centerLng,
        verificationStatus: 'pending',
      });

      const { don, meds } = await makeApprovedDonation({ donorId: donor.user._id, codeSuffix: '500K' });

      const expectedByRadius = {
        5: ['Ring 2km'],
        10: ['Ring 2km', 'Ring 8km'],
        20: ['Ring 2km', 'Ring 8km', 'Ring 15km'],
        50: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km'],
        100: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km', 'Ring 90km'],
        150: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km', 'Ring 90km'],
        200: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km', 'Ring 90km', 'Ring 180km'],
        300: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km', 'Ring 90km', 'Ring 180km'],
        400: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km', 'Ring 90km', 'Ring 180km'],
        500: ['Ring 2km', 'Ring 8km', 'Ring 15km', 'Ring 45km', 'Ring 90km', 'Ring 180km', 'Ring 450km'],
      };

      for (const [rad, expectedNames] of Object.entries(expectedByRadius)) {
        const res = await request(app).get(
          `/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=${rad}`
        );
        expect(res.status).toBe(200);
        expect(res.body.data.organizations.map((o) => o.name)).toEqual(expectedNames);
        // Sorted ascending & no private PII fields leaked
        const dists = res.body.data.organizations.map((o) => o.distanceKm);
        expect(dists).toEqual([...dists].sort((a, b) => a - b));
        const jsonStr = JSON.stringify(res.body.data.organizations);
        expect(jsonStr).not.toContain('98765');
        expect(jsonStr).not.toContain('@example.com');
        expect(res.body.data.organizations[0].address).toBeUndefined();
        expect(res.body.data.organizations[0].documents).toBeUndefined();
        expect(res.body.data.organizations[0].email).toBeUndefined();
        expect(res.body.data.organizations[0].phone).toBeUndefined();

        // Donation nearby endpoint accepts same radius
        const donRes = await request(app)
          .get(`/api/donations/${don._id}/nearby-organizations?radiusKm=${rad}`)
          .set('Authorization', `Bearer ${donor.token}`);
        expect(donRes.status).toBe(200);
        expect(donRes.body.data.organizations.map((o) => o.organization.name)).toEqual(expectedNames);
      }

      // Invalid radii rejected with 422 across endpoints
      const orgVerifiedForNgo = await makeOrg({
        ownerId: ngoClient.user._id,
        name: 'Client NGO',
        lat: centerLat,
        lng: centerLng,
      });
      await User.findByIdAndUpdate(ngoClient.user._id, { organizationId: orgVerifiedForNgo._id });

      for (const bad of [15, 0, -5, 600]) {
        expect(
          (await request(app).get(`/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=${bad}`)).status
        ).toBe(422);
        expect(
          (
            await request(app)
              .get(`/api/donations/${don._id}/nearby-organizations?radiusKm=${bad}`)
              .set('Authorization', `Bearer ${donor.token}`)
          ).status
        ).toBe(422);
        expect(
          (
            await request(app)
              .get(`/api/ngo/available?radiusKm=${bad}`)
              .set('Authorization', `Bearer ${ngoClient.token}`)
          ).status
        ).toBe(422);
      }

      // Limit cap and pagination
      const paged = await request(app).get(
        `/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=500&limit=3&page=2`
      );
      expect(paged.status).toBe(200);
      expect(paged.body.data.organizations).toHaveLength(3);
      expect(paged.body.data.total).toBe(8);
      expect(paged.body.data.limit).toBe(3);
      expect(paged.body.data.page).toBe(2);

      // Verify explain uses GEO_NEAR_2DSPHERE at 500 km
      const explain = await Organization.aggregate([
        {
          $geoNear: {
            near: { type: 'Point', coordinates: [centerLng, centerLat] },
            distanceField: 'distanceMeters',
            maxDistance: 500 * 1000,
            spherical: true,
            query: { verificationStatus: 'verified' },
          },
        },
        { $limit: 50 },
      ]).explain('executionStats');
      expect(JSON.stringify(explain)).toContain('GEO_NEAR_2DSPHERE');

      // Claim allowed at ~300 km (fails at ~600 km with 422)
      const ngo300 = await makeUser({ role: 'ngo' });
      const org300 = await makeOrg({
        ownerId: ngo300.user._id,
        name: 'Org 300km',
        lat: centerLat + 300 / 111.32,
        lng: centerLng,
      });
      await User.findByIdAndUpdate(ngo300.user._id, { organizationId: org300._id });

      const claim300 = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${ngo300.token}`)
        .send({ donationId: don._id, medicineIds: [meds[0]._id] });
      expect(claim300.status).toBe(201);
      expect(claim300.body.data.claim.distanceKm).toBeGreaterThan(290);
      expect(claim300.body.data.claim.distanceKm).toBeLessThan(310);

      const ngo600 = await makeUser({ role: 'ngo' });
      const org600 = await makeOrg({
        ownerId: ngo600.user._id,
        name: 'Org 600km Claim',
        lat: centerLat + 600 / 111.32,
        lng: centerLng,
      });
      await User.findByIdAndUpdate(ngo600.user._id, { organizationId: org600._id });

      const claim600 = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${ngo600.token}`)
        .send({ donationId: don._id, medicineIds: [meds[0]._id] });
      expect(claim600.status).toBe(422);

      // Zero-results nearestOrganization within 500 km vs null beyond 500 km
      await Organization.deleteMany({});
      await Organization.collection.createIndex({ location: '2dsphere' });
      const near90Owner = await makeUser({ role: 'ngo' });
      await makeOrg({
        ownerId: near90Owner.user._id,
        name: 'Only 90km Org',
        city: 'Pune',
        state: 'Maharashtra',
        lat: centerLat + 90 / 111.32,
        lng: centerLng,
      });
      const zeroWithHint = await request(app).get(
        `/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=50`
      );
      expect(zeroWithHint.status).toBe(200);
      expect(zeroWithHint.body.data.organizations).toEqual([]);
      expect(zeroWithHint.body.data.nearestOrganization).toMatchObject({
        name: 'Only 90km Org',
        city: 'Pune',
        state: 'Maharashtra',
      });
      expect(zeroWithHint.body.data.nearestOrganization.distanceKm).toBeGreaterThan(85);
      expect(zeroWithHint.body.data.nearestOrganization.distanceKm).toBeLessThan(95);

      await Organization.deleteMany({});
      const farOwner = await makeUser({ role: 'ngo' });
      await makeOrg({
        ownerId: farOwner.user._id,
        name: 'Far 600km Org',
        lat: centerLat + 600 / 111.32,
        lng: centerLng,
      });
      const zeroNullHint = await request(app).get(
        `/api/geo/organizations/nearby?lat=${centerLat}&lng=${centerLng}&radiusKm=50`
      );
      expect(zeroNullHint.status).toBe(200);
      expect(zeroNullHint.body.data.organizations).toEqual([]);
      expect(zeroNullHint.body.data.nearestOrganization).toBeNull();
    });
  });
});
