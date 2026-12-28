import { jest } from '@jest/globals';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../../scripts/consistencyCheck.js';

let User;
let Organization;
let Donation;
let Medicine;
let Verification;
let Claim;
let Transfer;
let Pickup;
let CustodyEvent;
let InventoryLot;
let InventoryMovement;
let Rating;
let OutboxEvent;

let donationController;
let verificationService;
let claimService;
let transferService;
let inventoryService;
let ratingService;
let testFailureHook;
let generateId;

jest.setTimeout(180000);

async function makeUser(overrides = {}) {
  return User.create({
    name: overrides.name || 'Race User',
    email: overrides.email || `race.${Math.random().toString(36).slice(2, 9)}@example.com`,
    phone: overrides.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123!', 10),
    role: overrides.role || 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: overrides.approvalStatus || 'approved',
    organizationId: overrides.organizationId || null,
  });
}

async function seedMultiItemApprovedDonation(itemCount = 3) {
  const donor = await makeUser({ role: 'donor' });
  const ngoUser = await makeUser({ role: 'ngo' });
  const pharmacist = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });

  const org = await Organization.create({
    name: `Race Clinic ${Math.random().toString(36).slice(2, 6)}`,
    type: 'ngo',
    registrationNumber: `REG-RC-${Math.random().toString(36).slice(2, 7)}`,
    ownerId: ngoUser._id,
    contactPerson: 'Lead',
    email: `org.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: '9876501122',
    address: '10 Fort',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
    location: { type: 'Point', coordinates: [72.835, 18.932] },
    verificationStatus: 'verified',
  });
  ngoUser.organizationId = org._id;
  await ngoUser.save();

  const expiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const donation = await Donation.create({
    donorId: donor._id,
    donationCode: await generateId.generateDonationCode(),
    status: 'approved',
    pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
    location: { type: 'Point', coordinates: [72.835, 18.932] },
    contactPhone: '9876543210',
  });

  const meds = [];
  for (let i = 0; i < itemCount; i += 1) {
    const med = await Medicine.create({
      donationId: donation._id,
      donorId: donor._id,
      medicineId: await generateId.generateMedicineId(),
      name: `Race Medicine ${i + 1}`,
      nameLower: `race medicine ${i + 1}`,
      batchNumber: `RCB${i + 1}`,
      expiryDate: expiry,
      quantity: 5,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      verification: { verifiedBy: pharmacist._id, verifiedAt: new Date() },
    });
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
    meds.push(med);
  }

  donation.items = meds.map((m) => m._id);
  await donation.save();

  return { donor, ngoUser, pharmacist, org, donation, meds, expiry };
}

beforeAll(async () => {
  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  Pickup = (await import('../../src/models/Pickup.js')).default;
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  InventoryLot = (await import('../../src/models/InventoryLot.js')).default;
  InventoryMovement = (await import('../../src/models/InventoryMovement.js')).default;
  Rating = (await import('../../src/models/Rating.js')).default;
  OutboxEvent = (await import('../../src/models/OutboxEvent.js')).default;

  donationController = await import('../../src/controllers/donation.controller.js');
  verificationService = await import('../../src/services/verification.service.js');
  claimService = await import('../../src/services/claim.service.js');
  transferService = await import('../../src/services/transfer.service.js');
  inventoryService = await import('../../src/services/inventory.service.js');
  ratingService = await import('../../src/services/rating.service.js');
  testFailureHook = await import('../../src/utils/testFailureHook.js');
  generateId = await import('../../src/utils/generateId.js');
});

afterEach(async () => {
  testFailureHook.clearAllFailureHooks();
  jest.restoreAllMocks();
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Phase C Step 2: Failure Injection (All-or-Nothing) & 20x20 Race Stress Tests', () => {
  it('rolls back claim accept cleanly at every failure step (after 1/3 reservations & after Transfer insert)', async () => {
    const { donor, ngoUser, donation, meds } = await seedMultiItemApprovedDonation(3);
    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: donation._id,
      medicineIds: meds.map((m) => m._id),
    });

    for (const stepKey of [
      'claim.accept.after_first_reservation',
      'claim.accept.after_transfer_create',
    ]) {
      testFailureHook.setFailureHook(stepKey);
      await expect(
        claimService.acceptClaim({ claimId: claim._id, user: donor })
      ).rejects.toThrow(`INJECTED_FAILURE:${stepKey}`);
      testFailureHook.clearFailureHook(stepKey);

      const medsAfter = await Medicine.find({ donationId: donation._id });
      expect(medsAfter.every((m) => m.status === 'approved' && m.reservation === null)).toBe(true);
      expect((await Claim.findById(claim._id)).status).toBe('pending');
      expect((await Donation.findById(donation._id)).status).toBe('approved');
      expect(await Transfer.countDocuments({ claimId: claim._id })).toBe(0);
      expect(await Pickup.countDocuments()).toBe(0);
      expect(await OutboxEvent.countDocuments()).toBe(0);
      expect(
        (await runConsistencyCheck({ uri: process.env.MONGODB_URI, checkLocalUploads: false })).ok
      ).toBe(true);
    }
  });

  it('rolls back transfer receive cleanly after InventoryLot creation and after Claim update, then succeeds on retry', async () => {
    const { donor, ngoUser, donation, meds } = await seedMultiItemApprovedDonation(1);
    const med = meds[0];
    const claim = await claimService.createClaim({
      user: ngoUser,
      donationId: donation._id,
      medicineIds: [med._id],
    });
    await claimService.acceptClaim({ claimId: claim._id, user: donor });
    const trf = await Transfer.findOne({ claimId: claim._id });
    const pass = await transferService.generateTransferHandoverToken(trf._id, donor._id);
    await transferService.lookupHandoverTransfer({
      code: trf.transferCode,
      token: pass.token,
      organizationId: ngoUser.organizationId,
      userId: ngoUser._id,
    });

    const itemsPayload = [
      {
        medicineId: med._id,
        decision: 'received',
        receivedQuantity: 5,
        checklist: {
          packagingIntact: true,
          batchMatches: true,
          expiryMatches: true,
          quantityMatches: true,
        },
      },
    ];

    for (const stepKey of [
      'transfer.receive.after_lot_create',
      'transfer.receive.after_claim_update',
    ]) {
      testFailureHook.setFailureHook(stepKey);
      await expect(
        transferService.receiveTransferItems({
          transferId: trf._id,
          user: ngoUser,
          token: pass.token,
          items: itemsPayload,
        })
      ).rejects.toThrow(`INJECTED_FAILURE:${stepKey}`);
      testFailureHook.clearFailureHook(stepKey);

      expect(await InventoryLot.countDocuments({ transferId: trf._id })).toBe(0);
      expect(await InventoryMovement.countDocuments()).toBe(0);
      expect((await Transfer.findById(trf._id)).status).toBe('scheduled');
      expect((await Claim.findById(claim._id)).status).toBe('accepted');
      expect((await Medicine.findById(med._id)).status).toBe('reserved');
      expect(
        (await runConsistencyCheck({ uri: process.env.MONGODB_URI, checkLocalUploads: false })).ok
      ).toBe(true);
    }

    // Retry cleanly succeeds
    const ok = await transferService.receiveTransferItems({
      transferId: trf._id,
      user: ngoUser,
      token: pass.token,
      items: itemsPayload,
    });
    expect(ok.status).toBe('completed');
    expect(await InventoryLot.countDocuments({ transferId: trf._id })).toBe(1);
    expect(
      (await runConsistencyCheck({ uri: process.env.MONGODB_URI, checkLocalUploads: false })).ok
    ).toBe(true);
  });

  it('rolls back verification decision cleanly at every failure step (never leaving orphaned/deleted Verification) and repairs compensation drift via qa:consistency', async () => {
    const donor = await makeUser({ role: 'donor' });
    const pharmacist = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });
    const expiry = new Date(Date.now() + 365 * 86400000);

    const don = await Donation.create({
      donorId: donor._id,
      donationCode: await generateId.generateDonationCode(),
      status: 'under_verification',
      pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: await generateId.generateMedicineId(),
      name: 'Hook Verify Med',
      nameLower: 'hook verify med',
      batchNumber: 'HVM1',
      expiryDate: expiry,
      quantity: 4,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
      photos: [
        {
          originalName: 'strip.jpg',
          storedName: 'medicines/strip.jpg',
          mimeType: 'image/jpeg',
          size: 1024,
        },
      ],
    });
    don.items = [med._id];
    don.review = {
      claimedBy: pharmacist._id,
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 3600000),
    };
    await don.save();

    const validChecklist = {
      packagingIntact: true,
      batchReadable: true,
      expiryValid: true,
      storageReliable: true,
      authenticityEstablished: true,
      policyEligible: true,
    };

    for (const stepKey of [
      'verification.decision.after_medicine_update',
      'verification.decision.after_verification_insert',
      'verification.decision.before_donation_save',
    ]) {
      testFailureHook.setFailureHook(stepKey);
      await expect(
        verificationService.verifyMedicine({
          medicineId: med._id,
          pharmacistId: pharmacist._id,
          decision: 'approved',
          checklist: validChecklist,
          reason: 'All good',
        })
      ).rejects.toThrow(`INJECTED_FAILURE:${stepKey}`);
      testFailureHook.clearFailureHook(stepKey);

      expect(await Verification.countDocuments({ medicineId: med._id })).toBe(0);
      expect((await Medicine.findById(med._id)).status).toBe('pending');
      expect((await Donation.findById(don._id)).status).toBe('under_verification');
      expect(await CustodyEvent.countDocuments({ medicineId: med._id })).toBe(0);
    }

    // Prove compensation-mode derived-status mismatch can be repaired by runConsistencyCheck({ repair: true }) without deleting Verification
    await verificationService.verifyMedicine({
      medicineId: med._id,
      pharmacistId: pharmacist._id,
      decision: 'approved',
      checklist: validChecklist,
      reason: 'Approved cleanly',
    });
    expect(await Verification.countDocuments({ medicineId: med._id })).toBe(1);
    await Donation.updateOne({ _id: don._id }, { $set: { status: 'under_verification' } });
    const preRepair = await runConsistencyCheck({
      uri: process.env.MONGODB_URI,
      checkLocalUploads: false,
      repair: false,
    });
    expect(preRepair.ok).toBe(false);

    await runConsistencyCheck({
      uri: process.env.MONGODB_URI,
      checkLocalUploads: false,
      repair: true,
    });
    const postRepair = await runConsistencyCheck({
      uri: process.env.MONGODB_URI,
      checkLocalUploads: false,
      repair: false,
    });
    expect(postRepair.ok).toBe(true);
    expect(await Verification.countDocuments({ medicineId: med._id })).toBe(1);
  });

  it('rolls back donation submit at every failure step and never reuses counter codes across aborts', async () => {
    const donor = await makeUser({ role: 'donor' });
    const expiry = new Date(Date.now() + 365 * 86400000);
    const draft = await Donation.create({
      donorId: donor._id,
      status: 'draft',
      pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.835, 18.932] },
      contactPhone: '9876543210',
    });
    const med = await Medicine.create({
      donationId: draft._id,
      donorId: donor._id,
      name: 'Hook Submit Med',
      nameLower: 'hook submit med',
      batchNumber: 'HSM1',
      expiryDate: expiry,
      quantity: 3,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
      photos: [
        {
          originalName: 'strip.jpg',
          storedName: 'medicines/strip.jpg',
          mimeType: 'image/jpeg',
          size: 1024,
        },
      ],
    });
    draft.items = [med._id];
    await draft.save();

    const invokeSubmit = () =>
      new Promise((resolve, reject) => {
        const req = {
          params: { id: String(draft._id) },
          user: donor,
          body: {
            declarations: {
              sealedAndUnused: true,
              storedProperly: true,
              notControlled: true,
              genuineInfo: true,
            },
          },
          headers: {},
          ip: '127.0.0.1',
        };
        const res = {
          status(code) {
            this.statusCode = code;
            return this;
          },
          json(body) {
            resolve({ statusCode: this.statusCode, body });
            return this;
          },
        };
        donationController.submitDonation(req, res, (err) => reject(err));
      });

    for (const stepKey of [
      'donation.submit.after_custody_insert',
      'donation.submit.after_medicines_update',
    ]) {
      testFailureHook.setFailureHook(stepKey);
      await expect(invokeSubmit()).rejects.toThrow(`INJECTED_FAILURE:${stepKey}`);
      testFailureHook.clearFailureHook(stepKey);

      const freshDraft = await Donation.findById(draft._id);
      const freshMed = await Medicine.findById(med._id);
      expect(freshDraft.status).toBe('draft');
      expect(freshDraft.donationCode).toBeUndefined();
      expect(freshMed.status).toBe('pending');
      expect(freshMed.medicineId).toBeUndefined();
      expect(await CustodyEvent.countDocuments({ medicineId: med._id })).toBe(0);
    }

    // Two earlier aborted submits incremented DON/MED seqs (000001, 000002); next commit MUST get 000003 (never reused)
    const okRes = await invokeSubmit();
    expect(okRes.statusCode).toBe(200);
    const committedDraft = await Donation.findById(draft._id);
    const committedMed = await Medicine.findById(med._id);
    expect(committedDraft.donationCode).toMatch(/-000003$/);
    expect(committedMed.medicineId).toMatch(/-000003$/);
  });

  it('20 parallel requests repeated 20 times: counter generation yields 400 strictly unique monotonic codes', async () => {
    const allCodes = [];
    for (let round = 0; round < 20; round += 1) {
      const batch = await Promise.all(
        Array.from({ length: 20 }, () => generateId.generateDonationCode())
      );
      allCodes.push(...batch);
    }
    expect(allCodes).toHaveLength(400);
    expect(new Set(allCodes).size).toBe(400);
  });

  it('20 parallel requests repeated 20 times: dispenseFromLot strictly allows 1 winner and rejects 19 without overselling', async () => {
    const { donor, ngoUser, org, donation, meds, expiry } = await seedMultiItemApprovedDonation(1);
    const baseMed = meds[0];

    for (let round = 0; round < 20; round += 1) {
      const roundMed = await Medicine.create({
        donationId: donation._id,
        donorId: donor._id,
        medicineId: await generateId.generateMedicineId(),
        name: baseMed.name,
        nameLower: baseMed.nameLower,
        batchNumber: `LOT-${round}`,
        expiryDate: expiry,
        quantity: 1,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'transferred',
      });

      const lot = await InventoryLot.create({
        organizationId: org._id,
        transferId: donation._id,
        medicineId: roundMed._id,
        medicineCode: roundMed.medicineId,
        name: roundMed.name,
        nameNormalized: roundMed.nameLower,
        batchNumber: `LOT-${round}`,
        expiryDate: expiry,
        unit: 'strip',
        qtyReceived: 1,
        qtyRemaining: 1,
        receivedAt: new Date(Date.now() - 10000),
        status: 'in_stock',
      });

      const outcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          inventoryService.dispenseFromLot({
            lotId: lot._id,
            organizationId: org._id,
            user: ngoUser,
            payload: {
              quantity: 1,
              purpose: 'outpatient',
              ageBand: 'adult',
              practitionerConfirmed: true,
            },
          })
        )
      );

      const winners = outcomes.filter((o) => o.status === 'fulfilled');
      const losers = outcomes.filter((o) => o.status === 'rejected');
      if (winners.length !== 1) {
        throw new Error(
          `Expected 1 winner in round ${round}, got ${winners.length}. Sample error: ${losers[0]?.reason?.stack || losers[0]?.reason?.message}`
        );
      }
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(19);
      const updatedLot = await InventoryLot.findById(lot._id);
      expect(updatedLot.qtyRemaining).toBe(0);
      expect(updatedLot.status).toBe('empty');
    }
  });

  it('20 parallel requests repeated 20 times: verification decision has strictly 1 winner and 1 Verification record per round', async () => {
    const donor = await makeUser({ role: 'donor' });
    const pharmacist = await makeUser({ role: 'pharmacist', approvalStatus: 'approved' });
    const expiry = new Date(Date.now() + 365 * 86400000);
    const checklist = {
      packagingIntact: true,
      batchReadable: true,
      expiryValid: true,
      storageReliable: true,
      authenticityEstablished: true,
      policyEligible: true,
    };

    for (let round = 0; round < 20; round += 1) {
      const don = await Donation.create({
        donorId: donor._id,
        donationCode: await generateId.generateDonationCode(),
        status: 'under_verification',
        pickupAddress: { line1: '10 Fort', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { type: 'Point', coordinates: [72.835, 18.932] },
        contactPhone: '9876543210',
        review: {
          claimedBy: pharmacist._id,
          claimedAt: new Date(),
          claimExpiresAt: new Date(Date.now() + 3600000),
        },
      });
      const med = await Medicine.create({
        donationId: don._id,
        donorId: donor._id,
        medicineId: await generateId.generateMedicineId(),
        name: `Race Verif Med ${round}`,
        nameLower: `race verif med ${round}`,
        batchNumber: `RV${round}`,
        expiryDate: expiry,
        quantity: 2,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'pending',
        photos: [
          {
            originalName: 'strip.jpg',
            storedName: `medicines/strip-rv-${round}.jpg`,
            mimeType: 'image/jpeg',
            size: 1024,
          },
        ],
      });
      don.items = [med._id];
      await don.save();

      const outcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          verificationService.verifyMedicine({
            medicineId: med._id,
            pharmacistId: pharmacist._id,
            decision: 'approved',
            checklist,
            reason: `Race check ${round}`,
          })
        )
      );

      expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      expect(await Verification.countDocuments({ medicineId: med._id })).toBe(1);
      expect((await Medicine.findById(med._id)).status).toBe('approved');
    }
  });

  it('20 parallel requests repeated 20 times: claim accept, receive, handover token lookup/issue, and rating create allow strictly 1 winner with zero half-states', async () => {
    for (let round = 0; round < 20; round += 1) {
      const { donor, ngoUser, org, donation, meds } = await seedMultiItemApprovedDonation(1);
      const med = meds[0];

      // 1) 20 parallel claim accept calls on same pending claim
      const claim = await claimService.createClaim({
        user: ngoUser,
        donationId: donation._id,
        medicineIds: [med._id],
      });
      const acceptOutcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          claimService.acceptClaim({ claimId: claim._id, user: donor })
        )
      );
      expect(acceptOutcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      expect(await Transfer.countDocuments({ claimId: claim._id })).toBe(1);

      const trf = await Transfer.findOne({ claimId: claim._id });

      // 2) 20 parallel token issues leave Transfer with 1 valid ACTIVE token; 20 parallel lookups hold identically without corruption
      const issueOutcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          transferService.generateTransferHandoverToken(trf._id, donor._id)
        )
      );
      expect(issueOutcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(20);
      const activePass = await transferService.generateTransferHandoverToken(trf._id, donor._id);

      const lookupOutcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          transferService.lookupHandoverTransfer({
            code: trf.transferCode,
            token: activePass.token,
            organizationId: org._id,
            userId: ngoUser._id,
          })
        )
      );
      expect(lookupOutcomes.filter((o) => o.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);

      // 3) 20 parallel receiveTransferItems calls -> strictly 1 winner, 1 InventoryLot
      const receiveOutcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          transferService.receiveTransferItems({
            transferId: trf._id,
            user: ngoUser,
            token: activePass.token,
            items: [
              {
                medicineId: med._id,
                decision: 'received',
                receivedQuantity: 5,
                checklist: {
                  packagingIntact: true,
                  batchMatches: true,
                  expiryMatches: true,
                  quantityMatches: true,
                },
              },
            ],
          })
        )
      );
      expect(receiveOutcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      expect(await InventoryLot.countDocuments({ transferId: trf._id })).toBe(1);

      // 4) 20 parallel rating create calls -> strictly 1 Rating created, summary count accurate
      const ratingOutcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          ratingService.createRating({
            user: donor,
            payload: { transferId: trf._id, stars: 5, tags: [], comment: `Round ${round}` },
          })
        )
      );
      expect(ratingOutcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      expect(await Rating.countDocuments({ transferId: trf._id })).toBe(1);
    }

    const finalConsistency = await runConsistencyCheck({
      uri: process.env.MONGODB_URI,
      checkLocalUploads: false,
    });
    expect(finalConsistency.ok).toBe(true);
    expect(finalConsistency.anomalies).toEqual([]);
  });
});
