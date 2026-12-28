import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../../scripts/consistencyCheck.js';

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
let InventoryLot;
let InventoryMovement;
let DisposalRecord;
let Verification;
let claimService;
let transferService;
let inventoryService;
let disposalService;
let withTransactionUtils;

async function makeUser(overrides = {}) {
  const email = overrides.email || `chaos.${Math.random().toString(36).slice(2, 8)}@example.com`;
  const user = await User.create({
    name: overrides.name || 'Chaos User',
    email,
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

async function seedFlowFixtures({ futureDays = 365 } = {}) {
  const { user: donor, token: donorToken } = await makeUser({ role: 'donor' });
  const { user: ngoUser, token: ngoToken } = await makeUser({ role: 'ngo' });
  const { user: pharmacist } = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });

  const org = await Organization.create({
    name: 'Chaos Relief Clinic',
    type: 'ngo',
    registrationNumber: `REG-CH-${Math.random().toString(36).slice(2, 6)}`,
    ownerId: ngoUser._id,
    contactPerson: 'Chaos Coordinator',
    email: `org.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876501122',
    address: '100 Marine Lines',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
    location: { type: 'Point', coordinates: [72.8777, 19.076] },
    verificationStatus: 'verified',
  });
  ngoUser.organizationId = org._id;
  await ngoUser.save();

  const expiry = new Date(Date.now() + futureDays * 24 * 60 * 60 * 1000);
  const donation = await Donation.create({
    donorId: donor._id,
    donationCode: `DON-2026-${Math.floor(100000 + Math.random() * 899999)}`,
    status: 'approved',
    pickupAddress: {
      line1: '12 Linking Road',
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
    name: 'Chaos Paracetamol 500',
    nameLower: 'chaos paracetamol 500',
    batchNumber: 'CHB001',
    expiryDate: expiry,
    quantity: 4,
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

  const reqDoc = await Request.create({
    organizationId: org._id,
    requestedBy: ngoUser._id,
    medicineName: 'Chaos Paracetamol 500',
    medicineNameLower: 'chaos paracetamol 500',
    quantityNeeded: 4,
    unit: 'strip',
    urgency: 'urgent',
    status: 'open',
    location: { type: 'Point', coordinates: [72.8777, 19.076] },
  });

  return { donor, donorToken, ngoUser, ngoToken, org, donation, med, reqDoc, expiry };
}

beforeAll(async () => {
  await startTestDb();
  app = (await import('../../src/app.js')).default;
  env = (await import('../../src/config/env.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Request = (await import('../../src/models/Request.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  InventoryLot = (await import('../../src/models/InventoryLot.js')).default;
  InventoryMovement = (await import('../../src/models/InventoryMovement.js')).default;
  DisposalRecord = (await import('../../src/models/DisposalRecord.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  claimService = await import('../../src/services/claim.service.js');
  transferService = await import('../../src/services/transfer.service.js');
  inventoryService = await import('../../src/services/inventory.service.js');
  disposalService = await import('../../src/services/disposal.service.js');
  withTransactionUtils = await import('../../src/utils/withTransaction.js');
});

afterEach(async () => {
  jest.restoreAllMocks();
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Phase C Step 1: Multi-Collection ACID Transactions & Chaos Rollback Drills', () => {
  it('verifies MongoMemoryReplSet topology enables real ACID transactions', () => {
    expect(withTransactionUtils.supportsTransactions()).toBe(true);
  });

  it('rolls back acceptClaim cleanly across Medicine, Claim, Request, CustodyEvent & Transfer on mid-flight Transfer save failure', async () => {
    const { donor, ngoUser, org, donation, med, reqDoc } = await seedFlowFixtures();
    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: donation._id,
      medicineIds: [med._id],
      requirementId: reqDoc._id,
      message: 'Need for clinic',
    });

    const spy = jest
      .spyOn(Transfer.prototype, 'save')
      .mockRejectedValueOnce(new Error('CHAOS_TRANSFER_SAVE_FAILURE'));

    await expect(
      claimService.acceptClaim({ claimId: claim._id, user: donor, note: 'Accepting' })
    ).rejects.toThrow('CHAOS_TRANSFER_SAVE_FAILURE');
    expect(spy).toHaveBeenCalledTimes(1);

    const medAfter = await Medicine.findById(med._id);
    const claimAfter = await Claim.findById(claim._id);
    const reqAfter = await Request.findById(reqDoc._id);
    const donAfter = await Donation.findById(donation._id);
    const matchCustodyCount = await CustodyEvent.countDocuments({
      medicineId: med._id,
      eventType: 'match_accepted',
    });
    const transferCount = await Transfer.countDocuments({ claimId: claim._id });

    expect(medAfter.status).toBe('approved');
    expect(medAfter.reservation).toBeNull();
    expect(claimAfter.status).toBe('pending');
    expect(reqAfter.status).toBe('open');
    expect(reqAfter.fulfilledQuantity).toBe(0);
    expect(donAfter.status).toBe('approved');
    expect(matchCustodyCount).toBe(0);
    expect(transferCount).toBe(0);

    const consistency = await runConsistencyCheck({ uri: process.env.MONGODB_URI });
    expect(consistency.ok).toBe(true);
  });

  it('rolls back receiveTransferItems completely if InventoryMovement fails after token lock consumption, and succeeds on retry', async () => {
    const { donor, ngoUser, donation, med } = await seedFlowFixtures();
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

    const spy = jest
      .spyOn(InventoryMovement, 'create')
      .mockRejectedValueOnce(new Error('CHAOS_INVENTORY_MOVEMENT_FAILURE'));

    const itemsPayload = [
      {
        medicineId: med._id,
        decision: 'received',
        receivedQuantity: 4,
        checklist: {
          packagingIntact: true,
          batchMatches: true,
          expiryMatches: true,
          quantityMatches: true,
        },
      },
    ];

    await expect(
      transferService.receiveTransferItems({
        transferId: transfer._id,
        user: ngoUser,
        token: pass.token,
        items: itemsPayload,
      })
    ).rejects.toThrow('CHAOS_INVENTORY_MOVEMENT_FAILURE');
    expect(spy).toHaveBeenCalledTimes(1);

    // Everything rolled back cleanly
    const trfAfterChaos = await Transfer.findById(transfer._id).select('+handoverToken.hash');
    const medAfterChaos = await Medicine.findById(med._id);
    const claimAfterChaos = await Claim.findById(claim._id);
    expect(trfAfterChaos.status).toBe('scheduled');
    expect(trfAfterChaos.handoverToken.state).toBe('scanned');
    expect(trfAfterChaos.handoverToken.usedAt).toBeNull();
    expect(medAfterChaos.status).toBe('reserved');
    expect(claimAfterChaos.status).toBe('accepted');
    expect(await InventoryLot.countDocuments({ transferId: transfer._id })).toBe(0);
    expect(await InventoryMovement.countDocuments({})).toBe(0);
    expect(
      await CustodyEvent.countDocuments({ medicineId: med._id, eventType: 'handover_received' })
    ).toBe(0);

    // Retry with same valid scanned token succeeds cleanly!
    const retried = await transferService.receiveTransferItems({
      transferId: transfer._id,
      user: ngoUser,
      token: pass.token,
      items: itemsPayload,
    });
    expect(retried.status).toBe('completed');
    expect(await InventoryLot.countDocuments({ transferId: transfer._id })).toBe(1);
    expect(await InventoryMovement.countDocuments({ type: 'received' })).toBe(1);

    const consistency = await runConsistencyCheck({ uri: process.env.MONGODB_URI });
    expect(consistency.ok).toBe(true);
  });

  it('rolls back submitDonation completely across Medicine & CustodyEvent if Donation.save throws mid-flight', async () => {
    const { user: donor, token: donorToken } = await makeUser({ role: 'donor' });
    const expiry = new Date(Date.now() + 300 * 24 * 60 * 60 * 1000);

    const draft = await Donation.create({
      donorId: donor._id,
      status: 'draft',
      pickupAddress: { line1: '22 Park St', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: draft._id,
      donorId: donor._id,
      name: 'Chaos Submit Med',
      nameLower: 'chaos submit med',
      batchNumber: 'CSB99',
      expiryDate: expiry,
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
    });
    draft.items = [med._id];
    await draft.save();

    jest.spyOn(Donation.prototype, 'save').mockRejectedValueOnce(new Error('CHAOS_DONATION_SAVE'));

    const res = await request(app)
      .post(`/api/donations/${draft._id}/submit`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({
        declarations: {
          sealedAndUnused: true,
          storedProperly: true,
          notControlled: true,
          genuineInfo: true,
        },
      });

    expect(res.status).toBe(500);
    expect((await Donation.findById(draft._id)).status).toBe('draft');
    const medAfter = await Medicine.findById(med._id);
    expect(medAfter.status).toBe('pending');
    expect(medAfter.screening.status).toBe('not_checked');
    expect(await CustodyEvent.countDocuments({ medicineId: med._id })).toBe(0);

    const consistency = await runConsistencyCheck({ uri: process.env.MONGODB_URI });
    expect(consistency.ok).toBe(true);
  });

  it('rolls back writeOffLot (including InventoryLot qty, DisposalRecord & CustodyEvent) on failure', async () => {
    const { ngoUser, org, med, expiry } = await seedFlowFixtures();
    const lot = await InventoryLot.create({
      organizationId: org._id,
      transferId: med.donationId,
      medicineId: med._id,
      medicineCode: med.medicineId,
      name: med.name,
      nameNormalized: 'chaos paracetamol 500',
      batchNumber: med.batchNumber,
      expiryDate: expiry,
      unit: 'strip',
      qtyReceived: 5,
      qtyRemaining: 5,
      receivedAt: new Date(Date.now() - 10000),
      status: 'in_stock',
    });

    jest
      .spyOn(InventoryMovement, 'create')
      .mockRejectedValueOnce(new Error('CHAOS_WRITEOFF_MOVEMENT_FAIL'));

    await expect(
      inventoryService.writeOffLot({
        lotId: lot._id,
        organizationId: org._id,
        user: ngoUser,
        payload: {
          quantity: 2,
          reasonCode: 'damaged',
          note: 'Crushed pack',
          createDisposalRecord: true,
          disposalMethod: 'pharmacy',
        },
      })
    ).rejects.toThrow('CHAOS_WRITEOFF_MOVEMENT_FAIL');

    const lotAfter = await InventoryLot.findById(lot._id);
    expect(lotAfter.qtyRemaining).toBe(5);
    expect(lotAfter.status).toBe('in_stock');
    expect(await DisposalRecord.countDocuments({})).toBe(0);
    expect(await CustodyEvent.countDocuments({ medicineId: med._id, eventType: 'disposed' })).toBe(0);
  });

  it('rolls back createDonorDisposalRecord across Medicine & DisposalRecord on mid-flight error', async () => {
    const { donor, donation } = await seedFlowFixtures();
    const rejMed = await Medicine.create({
      donationId: donation._id,
      donorId: donor._id,
      medicineId: 'MED-2026-888777',
      name: 'Chaos Rejected Med',
      nameLower: 'chaos rejected med',
      batchNumber: 'REJ1',
      expiryDate: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000),
      quantity: 1,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'rejected',
    });

    jest
      .spyOn(DisposalRecord, 'create')
      .mockRejectedValueOnce(new Error('CHAOS_DISPOSAL_CREATE_FAIL'));

    await expect(
      disposalService.createDonorDisposalRecord({
        user: donor,
        payload: {
          medicineIds: [rejMed._id],
          method: 'municipal_collection',
          confirmed: true,
        },
      })
    ).rejects.toThrow('CHAOS_DISPOSAL_CREATE_FAIL');

    const medAfter = await Medicine.findById(rejMed._id);
    expect(medAfter.status).toBe('rejected');
    expect(medAfter.disposedAt).toBeNull();
    expect(await CustodyEvent.countDocuments({ medicineId: rejMed._id })).toBe(0);
  });
});
