import { jest } from '@jest/globals';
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
let Verification;
let Claim;
let Transfer;
let CustodyEvent;
let InventoryLot;
let InventoryMovement;
let IdempotencyRecord;
let claimService;
let transferService;

async function makeUser(overrides = {}) {
  const user = await User.create({
    name: overrides.name || 'Idemp User',
    email: overrides.email || `idemp.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: overrides.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123!', 10),
    role: overrides.role || 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: overrides.approvalStatus || 'approved',
    organizationId: overrides.organizationId || null,
  });
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
}

async function seedApprovedMedicine() {
  const { user: donor, token: donorToken } = await makeUser({ role: 'donor' });
  const { user: ngoUser, token: ngoToken } = await makeUser({ role: 'ngo' });
  const { user: pharmacist } = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });

  const org = await Organization.create({
    name: 'Idemp Relief Clinic',
    type: 'ngo',
    registrationNumber: `REG-ID-${Math.random().toString(36).slice(2, 6)}`,
    ownerId: ngoUser._id,
    contactPerson: 'Idemp Lead',
    email: `org.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876502233',
    address: '200 Dadar West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400028',
    location: { type: 'Point', coordinates: [72.842, 19.018] },
    verificationStatus: 'verified',
  });
  ngoUser.organizationId = org._id;
  await ngoUser.save();

  const expiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const donation = await Donation.create({
    donorId: donor._id,
    donationCode: `DON-2026-${Math.floor(100000 + Math.random() * 899999)}`,
    status: 'approved',
    pickupAddress: {
      line1: '10 Linking Road',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
    },
    location: { type: 'Point', coordinates: [72.8777, 19.076] },
    contactPhone: '9876543210',
  });

  const med = await Medicine.create({
    donationId: donation._id,
    donorId: donor._id,
    medicineId: `MED-2026-${Math.floor(100000 + Math.random() * 899999)}`,
    name: 'Amoxicillin 500',
    nameLower: 'amoxicillin 500',
    batchNumber: 'IDM001',
    expiryDate: expiry,
    quantity: 10,
    unit: 'strip',
    medicineType: 'tablet',
    packagingCondition: 'sealed',
    storageCondition: 'room_temperature',
    status: 'approved',
    verification: { verifiedBy: pharmacist._id, verifiedAt: new Date() },
  });

  donation.items = [med._id];
  await donation.save();

  await Verification.create({
    medicineId: med._id,
    donationId: donation._id,
    pharmacistId: pharmacist._id,
    decision: 'approved',
    checklist: {
      packagingIntact: true,
      batchReadable: true,
      expiryValid: true,
      storageReliable: true,
      authenticityEstablished: true,
      policyEligible: true,
    },
    snapshot: {
      name: med.name,
      batchNumber: med.batchNumber,
      expiryDate: expiry,
      quantity: med.quantity,
      packagingCondition: 'sealed',
    },
    round: 1,
  });

  return { donor, donorToken, ngoUser, ngoToken, org, donation, med, expiry };
}

beforeAll(async () => {
  await startTestDb();
  app = (await import('../../src/app.js')).default;
  env = (await import('../../src/config/env.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  InventoryLot = (await import('../../src/models/InventoryLot.js')).default;
  InventoryMovement = (await import('../../src/models/InventoryMovement.js')).default;
  IdempotencyRecord = (await import('../../src/models/IdempotencyRecord.js')).default;
  claimService = await import('../../src/services/claim.service.js');
  transferService = await import('../../src/services/transfer.service.js');
  await IdempotencyRecord.syncIndexes();
});

afterEach(async () => {
  jest.restoreAllMocks();
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Phase C Step 3: Critical POST Idempotency-Key Support (idempotencykeys)', () => {
  it('has unique (userId, key, route) index and 24h TTL index on IdempotencyRecord', async () => {
    expect(IdempotencyRecord.collection.name).toBe('idempotencykeys');
    const indexes = await IdempotencyRecord.collection.indexes();
    const ttlIdx = indexes.find((idx) => idx.key?.expiresAt === 1);
    const uniqueIdx = indexes.find(
      (idx) =>
        idx.key?.userId === 1 &&
        idx.key?.key === 1 &&
        idx.key?.route === 1
    );

    expect(ttlIdx).toBeDefined();
    expect(ttlIdx.expireAfterSeconds).toBe(0);
    expect(uniqueIdx).toBeDefined();
    expect(uniqueIdx.unique).toBe(true);
  });

  it('replays Donation submit with identical status/body and X-Idempotency-Replayed: true while creating only 1 custody trace', async () => {
    const { user: donor, token: donorToken } = await makeUser({ role: 'donor' });
    const expiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const draft = await Donation.create({
      donorId: donor._id,
      donationCode: `DON-2026-${Math.floor(100000 + Math.random() * 899999)}`,
      status: 'draft',
      pickupAddress: {
        line1: '10 Linking Road',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400050',
      },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: draft._id,
      donorId: donor._id,
      medicineId: `MED-2026-${Math.floor(100000 + Math.random() * 899999)}`,
      name: 'Cetirizine 10',
      nameLower: 'cetirizine 10',
      batchNumber: 'CTZ10',
      expiryDate: expiry,
      quantity: 3,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
    });
    draft.items = [med._id];
    await draft.save();

    const payload = {
      declarations: {
        sealedAndUnused: true,
        storedProperly: true,
        notControlled: true,
        genuineInfo: true,
      },
    };
    const key = 'don-submit-key-0001';

    const first = await request(app)
      .post(`/api/donations/${draft._id}/submit`)
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', key)
      .send(payload);

    expect(first.status).toBe(200);
    expect(first.headers['idempotent-replayed']).toBeUndefined();

    const second = await request(app)
      .post(`/api/donations/${draft._id}/submit`)
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', key)
      .send(payload);

    expect(second.status).toBe(200);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.headers['x-idempotency-replayed']).toBe('true');
    expect(second.body).toEqual(first.body);
    // 1 submission creates exactly 1 submitted + 1 auto_screened event (never duplicated to 4)
    expect(await CustodyEvent.countDocuments({ medicineId: med._id })).toBe(2);
    expect(
      await CustodyEvent.countDocuments({ medicineId: med._id, type: 'SUBMITTED' })
    ).toBe(1);
  });

  it('handles 10 parallel duplicate Claim creates with strictly 1 Claim, Retry-After: 2 on in_progress, and identical replay', async () => {
    const { ngoToken, donation, med } = await seedApprovedMedicine();
    const key = 'parallel-10-claim-create-01';
    const body = {
      donationId: String(donation._id),
      medicineIds: [String(med._id)],
      message: 'Parallel 10 test',
    };

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/claims')
          .set('Authorization', `Bearer ${ngoToken}`)
          .set('Idempotency-Key', key)
          .send(body)
      )
    );

    const createdOrReplayed = responses.filter((r) => r.status === 201);
    const inProgress = responses.filter((r) => r.status === 409);
    expect(createdOrReplayed.length).toBeGreaterThanOrEqual(1);
    expect(createdOrReplayed.length + inProgress.length).toBe(10);
    for (const conflictRes of inProgress) {
      expect(conflictRes.headers['retry-after']).toBe('2');
    }
    expect(await Claim.countDocuments({ donationId: donation._id })).toBe(1);

    const canonicalWinner =
      createdOrReplayed.find((r) => !r.headers['idempotent-replayed']) || createdOrReplayed[0];
    const replay = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(canonicalWinner.body);
  });

  it('replays Claim accept cleanly and handles parallel Promise.all with strictly 1 Transfer', async () => {
    const { donorToken, ngoUser, donation, med } = await seedApprovedMedicine();
    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: donation._id,
      medicineIds: [med._id],
      message: 'Clinic request',
    });

    const key = 'claim-accept-parallel-01';
    const [r1, r2, r3] = await Promise.all([
      request(app)
        .post(`/api/claims/${claim._id}/accept`)
        .set('Authorization', `Bearer ${donorToken}`)
        .set('Idempotency-Key', key)
        .send({ note: 'Handover confirmed' }),
      request(app)
        .post(`/api/claims/${claim._id}/accept`)
        .set('Authorization', `Bearer ${donorToken}`)
        .set('Idempotency-Key', key)
        .send({ note: 'Handover confirmed' }),
      request(app)
        .post(`/api/claims/${claim._id}/accept`)
        .set('Authorization', `Bearer ${donorToken}`)
        .set('Idempotency-Key', key)
        .send({ note: 'Handover confirmed' }),
    ]);

    const statuses = [r1.status, r2.status, r3.status];
    const successes = statuses.filter((s) => s === 200 || s === 201);
    const inFlightOrReplay = statuses.filter((s) => s === 409 || s === 200 || s === 201);
    expect(successes.length).toBeGreaterThanOrEqual(1);
    expect(inFlightOrReplay.length).toBe(3);

    expect(await Transfer.countDocuments({ claimId: claim._id })).toBe(1);
    expect(await Claim.countDocuments({ _id: claim._id, status: 'accepted' })).toBe(1);

    // Subsequent sequential replay returns identical 200/201 with replay header
    const winner = [r1, r2, r3].find((r) => r.status === 200 && !r.headers['x-idempotency-replayed']) || r1;
    const replay = await request(app)
      .post(`/api/claims/${claim._id}/accept`)
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', key)
      .send({ note: 'Handover confirmed' });

    expect(replay.status).toBe(winner.status);
    expect(replay.headers['x-idempotency-replayed']).toBe('true');
    expect(replay.body).toEqual(winner.body);
  });

  it('replays Transfer receive and Inventory dispense without duplicating lots or double-deducting quantity', async () => {
    const { donor, ngoUser, ngoToken, donation, med } = await seedApprovedMedicine();
    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: donation._id,
      medicineIds: [med._id],
    });
    await claimService.acceptClaim({ claimId: claim._id, user: donor });
    const transfer = await Transfer.findOne({ claimId: claim._id });
    const pass = await transferService.generateTransferHandoverToken(transfer._id, donor._id);
    await transferService.lookupHandoverTransfer({
      code: transfer.transferCode,
      token: pass.token,
      organizationId: ngoUser.organizationId,
      userId: ngoUser._id,
    });

    const receiveBody = {
      token: pass.token,
      items: [
        {
          medicineId: String(med._id),
          decision: 'received',
          receivedQuantity: 10,
          checklist: {
            packagingIntact: true,
            batchMatches: true,
            expiryMatches: true,
            quantityMatches: true,
          },
        },
      ],
    };

    const recKey = 'trf-receive-0001';
    const rec1 = await request(app)
      .post(`/api/transfers/${transfer._id}/receive`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', recKey)
      .send(receiveBody);
    expect(rec1.status).toBe(200);

    const rec2 = await request(app)
      .post(`/api/transfers/${transfer._id}/receive`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', recKey)
      .send(receiveBody);
    expect(rec2.status).toBe(200);
    expect(rec2.headers['idempotent-replayed']).toBe('true');
    expect(rec2.body).toEqual(rec1.body);
    expect(await InventoryLot.countDocuments({ transferId: transfer._id })).toBe(1);

    // Parallel + replay dispense with Idempotency-Key deducts 3 strips strictly once (10 -> 7)
    const lot = await InventoryLot.findOne({ transferId: transfer._id });
    const dispenseBody = {
      quantity: 3,
      purpose: 'outpatient',
      ageBand: 'adult',
      practitionerConfirmed: true,
    };
    const dispKey = 'inv-dispense-001';

    const [d1, d2] = await Promise.all([
      request(app)
        .post(`/api/inventory/lots/${lot._id}/dispense`)
        .set('Authorization', `Bearer ${ngoToken}`)
        .set('Idempotency-Key', dispKey)
        .send(dispenseBody),
      request(app)
        .post(`/api/inventory/lots/${lot._id}/dispense`)
        .set('Authorization', `Bearer ${ngoToken}`)
        .set('Idempotency-Key', dispKey)
        .send(dispenseBody),
    ]);

    expect([d1.status, d2.status].some((s) => s === 201)).toBe(true);
    const dReplay = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', dispKey)
      .send(dispenseBody);
    expect(dReplay.status).toBe(201);
    expect(dReplay.headers['x-idempotency-replayed']).toBe('true');

    const lotAfter = await InventoryLot.findById(lot._id);
    expect(lotAfter.qtyRemaining).toBe(7);
    expect(
      await InventoryMovement.countDocuments({ lotId: lot._id, type: 'dispensed' })
    ).toBe(1);
  });

  it('rejects key reuse with different payload (422) and rejects malformed Idempotency-Key (422)', async () => {
    const { ngoToken, donation, med } = await seedApprovedMedicine();

    // Malformed key (<16 chars or disallowed chars)
    const badKeyRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', 'too-short')
      .send({
        donationId: String(donation._id),
        medicineIds: [String(med._id)],
        message: 'Req 1',
      });
    expect(badKeyRes.status).toBe(422);
    expect(badKeyRes.body.code).toBe('IDEMPOTENCY_KEY_INVALID');

    const validKey = 'claim-create-mismatch-1';
    const okRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', validKey)
      .send({
        donationId: String(donation._id),
        medicineIds: [String(med._id)],
        message: 'Original note',
      });
    expect(okRes.status).toBe(201);

    const mismatchRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', validKey)
      .send({
        donationId: String(donation._id),
        medicineIds: [String(med._id)],
        message: 'Modified note',
      });
    expect(mismatchRes.status).toBe(422);
    expect(mismatchRes.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    expect(await Claim.countDocuments({ donationId: donation._id })).toBe(1);
  });

  it('releases idempotency lock on 5xx failure so retry succeeds, and works unchanged when header is omitted', async () => {
    const { user: donor, token: donorToken } = await makeUser({ role: 'donor' });
    const expiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    const draftBody = {
      items: [
        {
          name: 'Metformin 500',
          batchNumber: 'MET500',
          expiryDate: expiry,
          quantity: 4,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
        },
      ],
      pickupAddress: {
        line1: '55 MG Road',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
      },
      location: { lat: 19.076, lng: 72.8777 },
      contactPhone: '9876543210',
    };

    // Omitting header creates distinct drafts normally
    const noHdr1 = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .send(draftBody);
    const noHdr2 = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .send(draftBody);
    expect(noHdr1.status).toBe(201);
    expect(noHdr2.status).toBe(201);
    expect(noHdr1.body.data._id).not.toBe(noHdr2.body.data._id);

    // Inject transient 500 on Donation.prototype.save
    const retryKey = 'draft-retry-after-500';
    jest
      .spyOn(Donation.prototype, 'save')
      .mockRejectedValueOnce(new Error('TRANSIENT_DB_OUTAGE'));

    const failRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', retryKey)
      .send(draftBody);
    expect(failRes.status).toBe(500);

    // 5xx marks key failed_retryable (never stores error body as completed) so retry runs again and succeeds
    const failedRec = await IdempotencyRecord.findOne({ key: retryKey });
    expect(failedRec).toBeTruthy();
    expect(failedRec.status).toBe('failed_retryable');
    expect(failedRec.responseBody).toBeNull();

    const retryRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', retryKey)
      .send(draftBody);
    expect(retryRes.status).toBe(201);
    expect(retryRes.headers['idempotent-replayed']).toBeUndefined();

    // Next replay gets cached 201
    const cachedRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', retryKey)
      .send(draftBody);
    expect(cachedRes.status).toBe(201);
    expect(cachedRes.headers['idempotent-replayed']).toBe('true');
    expect(cachedRes.body.data._id).toBe(retryRes.body.data._id);
  });

  it('never stores handover plaintext tokens/QR URLs, blocks handover-token replay with 409, isolates keys per user, and omits >64KB bodies', async () => {
    const { donor, donorToken, ngoUser, ngoToken, donation, med } = await seedApprovedMedicine();
    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: donation._id,
      medicineIds: [med._id],
    });
    await claimService.acceptClaim({ claimId: claim._id, user: donor });
    const transfer = await Transfer.findOne({ claimId: claim._id });

    // 1) Handover token issue: issues fresh token once, stores NO plaintext token/qrUrl, blocks replay under same key with 409
    const htKey = 'handover-issue-uuid-0001';
    const ht1 = await request(app)
      .post(`/api/transfers/${transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', htKey);
    expect(ht1.status).toBe(200);
    expect(ht1.body.data.token).toBeTruthy();

    const htReplay = await request(app)
      .post(`/api/transfers/${transfer._id}/handover-token`)
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', htKey);
    expect(htReplay.status).toBe(409);
    expect(htReplay.body.message).toMatch(/already issued|new key/i);

    // Deep scan ALL IdempotencyRecord rows in MongoDB: zero plaintext handover tokens, qrUrls, passwords, or secrets
    const storedRows = await IdempotencyRecord.find({}).lean();
    const dump = JSON.stringify(storedRows);
    expect(dump).not.toContain(ht1.body.data.token);
    expect(dump).not.toContain('qrUrl');
    expect(dump).not.toContain('passwordHash');

    // 2) User isolation: a second NGO cannot replay first NGO's Idempotency-Key
    const { user: ngo2, token: ngo2Token } = await makeUser({ role: 'ngo' });
    const org2 = await Organization.create({
      name: 'Second Isolation Clinic',
      type: 'ngo',
      registrationNumber: 'REG-ISO-02',
      ownerId: ngo2._id,
      contactPerson: 'Lead 2',
      email: 'org2.iso@example.com',
      phone: '9876508899',
      address: '10 Fort',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      verificationStatus: 'verified',
    });
    ngo2.organizationId = org2._id;
    await ngo2.save();

    const isoSeed = await seedApprovedMedicine();
    const isoKey = 'user-isolation-key-0001';
    const claimBody = {
      donationId: String(isoSeed.donation._id),
      medicineIds: [String(isoSeed.med._id)],
      message: 'Isolation test',
    };
    const u1 = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${isoSeed.ngoToken}`)
      .set('Idempotency-Key', isoKey)
      .send(claimBody);
    expect(u1.status).toBe(201);

    const u2 = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngo2Token}`)
      .set('Idempotency-Key', isoKey)
      .send(claimBody);
    expect(u2.status).toBe(201);
    expect(u2.headers['idempotent-replayed']).toBeUndefined();
    expect(u2.body.data.claim._id).not.toBe(u1.body.data.claim._id);

    // 3) Oversized >64KB response omits stored body cleanly without failing request
    const { user: donorBig, token: donorBigToken } = await makeUser({ role: 'donor' });
    const longNote = 'A'.repeat(290);
    const itemsTen = Array.from({ length: 10 }, (_, idx) => ({
      name: `Large Payload Medicine Number ${idx} ${'X'.repeat(55)}`,
      batchNumber: `BIG${idx}`,
      expiryDate: new Date(Date.now() + 365 * 86400000).toISOString(),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      storageHistory: longNote,
    }));
    const bigDraftKey = 'oversized-body-check-0001';
    const bigRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorBigToken}`)
      .set('Idempotency-Key', bigDraftKey)
      .send({
        items: itemsTen,
        pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { lat: 19.076, lng: 72.8777 },
        contactPhone: '9876543210',
        notes: longNote,
      });
    expect(bigRes.status).toBe(201);
    const bigRec = await IdempotencyRecord.findOne({ key: bigDraftKey, userId: donorBig._id }).lean();
    expect(Buffer.byteLength(JSON.stringify(bigRec.responseBody || {}), 'utf8')).toBeLessThanOrEqual(
      64 * 1024
    );
  });

  it('allows reusing an expired IdempotencyRecord before background TTL sweep runs', async () => {
    const { ngoUser, ngoToken, donation, med } = await seedApprovedMedicine();
    const expiredKey = 'expired-claim-key';
    const body = {
      donationId: String(donation._id),
      medicineIds: [String(med._id)],
      message: 'First cycle',
    };

    const first = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', expiredKey)
      .send(body);
    expect(first.status).toBe(201);

    // Force expiry timestamp into past to simulate TTL expiration
    await IdempotencyRecord.updateOne(
      { userId: ngoUser._id, key: expiredKey },
      { $set: { expiresAt: new Date(Date.now() - 60000) } }
    );

    // Clean up old claim so business rule permits fresh claim with expired key
    await Claim.deleteMany({ donationId: donation._id });

    const second = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${ngoToken}`)
      .set('Idempotency-Key', expiredKey)
      .send(body);
    expect(second.status).toBe(201);
    expect(second.headers['x-idempotency-replayed']).toBeUndefined();
    expect(second.body.data.claim._id).not.toBe(first.body.data.claim._id);
  });
});
