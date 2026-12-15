import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import {
  clearImpactCache,
  getPublicImpactMetrics,
  formatImpactCsv,
  IMPACT_CACHE_TTL_MS,
} from '../src/services/impact.service.js';
import {
  DONATION_STATUS,
  INVENTORY_LOT_STATUS,
  INVENTORY_MOVEMENT_TYPES,
  MEDICINE_STATUS,
  ORG_STATUS,
  REJECTION_SOURCES,
  ROLES,
  TRANSFER_ITEM_STATUS,
  TRANSFER_STATUS,
  VERIFICATION_DECISION,
} from '../src/config/constants.js';

describe('Part 8 Backend: Public Impact Dashboard Aggregates, Privacy, Caching & CSV', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Verification;
  let Transfer;
  let InventoryLot;
  let InventoryMovement;
  let DisposalRecord;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part8_impact_12345';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Verification } = await import('../src/models/Verification.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: InventoryLot } = await import('../src/models/InventoryLot.js'));
    ({ default: InventoryMovement } = await import('../src/models/InventoryMovement.js'));
    ({ default: DisposalRecord } = await import('../src/models/DisposalRecord.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    clearImpactCache();
    await clearTestDb();
  });

  async function seedActorAndOrg({ idx = 1, city = 'Pune', verified = true }) {
    const uid = new mongoose.Types.ObjectId();
    const user = await User.create({
      _id: uid,
      name: `Org Owner ${idx} SecretName`,
      email: `owner${idx}@secretorg.org`,
      passwordHash: '$2a$10$dummyhashvalueforpart8impacttest0000000000000',
      role: ROLES.NGO,
      phone: `98000000${String(idx).padStart(2, '0')}`,
      city,
      state: 'Maharashtra',
    });

    const org = await Organization.create({
      ownerId: user._id,
      name: `Care Relief Secret Clinic ${idx}`,
      type: 'ngo',
      registrationNumber: `REG-IMP-${idx}-${Date.now()}`,
      contactPerson: `Coordinator ${idx}`,
      email: `clinic${idx}@secretorg.org`,
      phone: `98111111${String(idx).padStart(2, '0')}`,
      address: `${idx} Secret Lane`,
      city,
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: verified ? ORG_STATUS.VERIFIED : ORG_STATUS.PENDING,
      verifiedAt: verified ? new Date() : null,
    });

    return { user, org };
  }

  async function seedMedicine({ donationId, donorId, code, status, rejectionSource = null, updatedAt }) {
    const doc = await Medicine.create({
      donationId,
      donorId,
      medicineId: code,
      name: `Paracetamol ${code}`,
      batchNumber: `BCH-${code}`,
      expiryDate: new Date(Date.now() + 180 * 86400000),
      quantity: 10,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status,
      rejectionSource,
      screening: {
        status: rejectionSource === REJECTION_SOURCES.AUTO_SCREENING ? 'rejected' : 'passed',
        checkedAt: updatedAt || new Date(),
      },
    });
    if (updatedAt) {
      await Medicine.collection.updateOne(
        { _id: doc._id },
        { $set: { updatedAt, createdAt: updatedAt } }
      );
    }
    return doc;
  }

  it('returns honest zero-state on an empty database with zero fake numbers', async () => {
    const res = await request(app).get('/api/public/impact?months=12');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('max-age=600');

    const d = res.body.data;
    expect(d.isZeroState).toBe(true);
    expect(d.completedHandovers).toBe(0);
    expect(d.medicinesTransferredUnits).toBe(0);
    expect(d.verifiedOrganizations).toBe(0);
    expect(d.citiesCovered).toBe(0);
    expect(d.itemsSafetyScreenedOut).toBe(0);
    expect(d.pharmacistVerifications).toBe(0);
    expect(d.averageDaysSubmitToHandover).toBeNull();
    expect(d.unitsDispensedReportedByOrganizations).toBe(0);
    expect(d.disposalsSelfDeclared).toBe(0);
    expect(d.monthly).toEqual([]);
    expect(typeof d.generatedAt).toBe('string');
  });

  it('computes exact aggregates, applies small-cell (<3) suppression, ignores reversals & donor cancels, and strips private info', async () => {
    const donor = await User.create({
      name: 'Riya Secret Donor',
      email: 'riya.donor@private.com',
      passwordHash: '$2a$10$dummyhashvalueforpart8impacttest0000000000000',
      role: ROLES.DONOR,
      phone: '9822223333',
      city: 'Pune',
    });

    const pharmacist = await User.create({
      name: 'Dr Pharmacist Secret',
      email: 'pharm@private.com',
      passwordHash: '$2a$10$dummyhashvalueforpart8impacttest0000000000000',
      role: ROLES.PHARMACIST,
      approvalStatus: 'approved',
      phone: '9822224444',
    });

    // City Pune: 2 verified orgs + 1 submitted donation = 3 contributors => COUNTED (citiesCovered += 1)
    // City Nagpur: 1 verified org + 1 submitted donation = 2 contributors => SUPPRESSED (<3)
    // City Thane: 1 pending (unverified) org + 2 draft donations = 0 contributors => NOT COUNTED
    const { org: orgPune1 } = await seedActorAndOrg({ idx: 1, city: 'Pune', verified: true });
    const { org: orgPune2 } = await seedActorAndOrg({ idx: 2, city: ' pUnE ', verified: true });
    const { org: orgNagpur } = await seedActorAndOrg({ idx: 3, city: 'Nagpur', verified: true });
    await seedActorAndOrg({ idx: 4, city: 'Thane', verified: false });

    const submitAt = new Date('2026-07-05T10:00:00.000Z');
    const donPune = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-000101',
      status: DONATION_STATUS.COMPLETED,
      submittedAt: submitAt,
      pickupAddress: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.85, 18.52] },
    });

    const donNagpur = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-000102',
      status: DONATION_STATUS.SUBMITTED,
      submittedAt: submitAt,
      pickupAddress: { city: 'Nagpur', state: 'Maharashtra', pincode: '440001' },
      location: { type: 'Point', coordinates: [79.08, 21.14] },
    });

    // Draft donations must not contribute to city count
    await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-000103',
      status: DONATION_STATUS.DRAFT,
      pickupAddress: { city: 'Thane' },
    });
    await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-000104',
      status: DONATION_STATUS.DRAFT,
      pickupAddress: { city: 'Thane' },
    });

    // Safety screened out items:
    // - 1 auto_screening rejection
    // - 1 pharmacist rejection
    // - 1 receipt rejection (set on BOTH medicine and transfer item -> must NOT double count!)
    // - 1 donor_cancelled -> must NOT count
    const medAuto = await seedMedicine({
      donationId: donPune._id,
      donorId: donor._id,
      code: 'MED-2026-000001',
      status: MEDICINE_STATUS.REJECTED,
      rejectionSource: REJECTION_SOURCES.AUTO_SCREENING,
    });
    const medPharm = await seedMedicine({
      donationId: donPune._id,
      donorId: donor._id,
      code: 'MED-2026-000002',
      status: MEDICINE_STATUS.REJECTED,
      rejectionSource: REJECTION_SOURCES.PHARMACIST,
    });
    const medReceiptRej = await seedMedicine({
      donationId: donPune._id,
      donorId: donor._id,
      code: 'MED-2026-000003',
      status: MEDICINE_STATUS.REJECTED,
      rejectionSource: REJECTION_SOURCES.RECEIVING_ORG,
    });
    await seedMedicine({
      donationId: donPune._id,
      donorId: donor._id,
      code: 'MED-2026-000004',
      status: MEDICINE_STATUS.REJECTED,
      rejectionSource: REJECTION_SOURCES.DONOR_CANCELLED,
    });
    const medRec1 = await seedMedicine({
      donationId: donPune._id,
      donorId: donor._id,
      code: 'MED-2026-000005',
      status: MEDICINE_STATUS.TRANSFERRED,
    });
    const medRec2 = await seedMedicine({
      donationId: donNagpur._id,
      donorId: donor._id,
      code: 'MED-2026-000006',
      status: MEDICINE_STATUS.TRANSFERRED,
    });

    // Pharmacist verifications (2 records)
    await Verification.create({
      medicineId: medRec1._id,
      donationId: donPune._id,
      pharmacistId: pharmacist._id,
      decision: VERIFICATION_DECISION.APPROVED,
      snapshot: {
        name: 'Paracetamol',
        batchNumber: 'B1',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 20,
        packagingCondition: 'sealed',
      },
      verifiedAt: new Date('2026-07-06T09:00:00.000Z'),
    });
    await Verification.create({
      medicineId: medPharm._id,
      donationId: donPune._id,
      pharmacistId: pharmacist._id,
      decision: VERIFICATION_DECISION.REJECTED,
      reasonCode: 'PACKAGING_COMPROMISED',
      snapshot: {
        name: 'Ibuprofen',
        batchNumber: 'B2',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 10,
        packagingCondition: 'opened',
      },
      verifiedAt: new Date('2026-07-06T10:00:00.000Z'),
    });

    // 2 completed transfers (< 5 threshold -> averageDaysSubmitToHandover MUST be null!)
    const tr1 = await Transfer.create({
      transferCode: 'TRF-2026-000001',
      claimId: new mongoose.Types.ObjectId(),
      donationId: donPune._id,
      donorId: donor._id,
      organizationId: orgPune1._id,
      status: TRANSFER_STATUS.COMPLETED,
      completedAt: new Date('2026-07-08T10:00:00.000Z'),
      items: [
        {
          medicineId: medRec1._id,
          medicineCode: 'MED-2026-000005',
          snapshot: {
            name: 'Paracetamol',
            batchNumber: 'B1',
            expiryDate: new Date(Date.now() + 200 * 86400000),
            quantity: 20,
            unit: 'strip',
          },
          status: TRANSFER_ITEM_STATUS.RECEIVED,
          receivedQuantity: 15,
          receivedAt: new Date('2026-07-08T10:00:00.000Z'),
        },
        {
          medicineId: medReceiptRej._id,
          medicineCode: 'MED-2026-000003',
          snapshot: {
            name: 'Amoxicillin',
            batchNumber: 'B3',
            expiryDate: new Date(Date.now() + 200 * 86400000),
            quantity: 5,
            unit: 'strip',
          },
          status: TRANSFER_ITEM_STATUS.REJECTED,
          receivedAt: new Date('2026-07-08T10:00:00.000Z'),
        },
      ],
    });
    await Transfer.create({
      transferCode: 'TRF-2026-000002',
      claimId: new mongoose.Types.ObjectId(),
      donationId: donNagpur._id,
      donorId: donor._id,
      organizationId: orgNagpur._id,
      status: TRANSFER_STATUS.COMPLETED,
      completedAt: new Date('2026-07-09T10:00:00.000Z'),
      items: [
        {
          medicineId: medRec2._id,
          medicineCode: 'MED-2026-000006',
          snapshot: {
            name: 'Metformin',
            batchNumber: 'B4',
            expiryDate: new Date(Date.now() + 200 * 86400000),
            quantity: 25,
            unit: 'strip',
          },
          status: TRANSFER_ITEM_STATUS.RECEIVED,
          receivedQuantity: 25,
          receivedAt: new Date('2026-07-09T10:00:00.000Z'),
        },
      ],
    });

    // NGO inventory dispensing: 12 dispensed + 8 dispensed + reversal of the 8 => net 12 units (only 1 org => reportingOrgs suppressed to null)
    const lot = await InventoryLot.create({
      organizationId: orgPune2._id,
      transferId: tr1._id,
      medicineCode: 'MED-2026-000005',
      name: 'Paracetamol',
      batchNumber: 'B1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      unit: 'strip',
      qtyReceived: 15,
      qtyRemaining: 3,
      receivedAt: new Date('2026-07-08T10:00:00.000Z'),
      status: INVENTORY_LOT_STATUS.IN_STOCK,
    });
    await InventoryMovement.create({
      lotId: lot._id,
      organizationId: orgPune2._id,
      type: INVENTORY_MOVEMENT_TYPES.DISPENSED,
      quantity: 12,
      balanceAfter: 3,
      purpose: 'outpatient',
      practitionerConfirmed: true,
      actorUserId: pharmacist._id,
      at: new Date('2026-07-10T10:00:00.000Z'),
    });
    const mvRevTarget = await InventoryMovement.create({
      lotId: lot._id,
      organizationId: orgPune2._id,
      type: INVENTORY_MOVEMENT_TYPES.DISPENSED,
      quantity: 8,
      balanceAfter: 1,
      purpose: 'camp',
      practitionerConfirmed: true,
      actorUserId: pharmacist._id,
      at: new Date('2026-07-10T11:00:00.000Z'),
    });
    await InventoryMovement.create({
      lotId: lot._id,
      organizationId: orgPune2._id,
      type: INVENTORY_MOVEMENT_TYPES.REVERSAL,
      quantity: 8,
      balanceAfter: 9,
      reversalOfId: mvRevTarget._id,
      actorUserId: pharmacist._id,
      at: new Date('2026-07-10T12:00:00.000Z'),
    });

    // Self-declared disposal record (2 records)
    await DisposalRecord.create({
      recordCode: 'DSP-2026-000001',
      actorType: 'donor',
      actorUserId: donor._id,
      donorId: donor._id,
      medicineIds: [medAuto._id],
      medicineCodes: ['MED-2026-000001'],
      method: 'pharmacy',
      declaredAt: new Date('2026-07-11T10:00:00.000Z'),
    });

    const res = await request(app).get('/api/public/impact?months=12');
    expect(res.status).toBe(200);
    const d = res.body.data;

    expect(d.isZeroState).toBe(false);
    expect(d.completedHandovers).toBe(2);
    expect(d.medicinesTransferredUnits).toBe(40); // 15 + 25
    expect(d.verifiedOrganizations).toBe(3); // orgPune1, orgPune2, orgNagpur (not pending Thane)
    expect(d.citiesCovered).toBe(1); // Only Pune (>=3); Nagpur (2) suppressed!
    expect(d.itemsSafetyScreenedOut).toBe(3); // auto_screening + pharmacist + receiving_org (no double count, no donor_cancelled)
    expect(d.safetyBreakdown).toEqual({
      autoScreening: 1,
      pharmacist: 1,
      receiptRejection: 1,
    });
    expect(d.pharmacistVerifications).toBe(2);
    expect(d.averageDaysSubmitToHandover).toBeNull(); // < 5 completed handovers
    expect(d.unitsDispensedReportedByOrganizations).toBe(12); // 12 + 8 - 8 reversal
    expect(d.dispensingReportingOrganizations).toBeNull(); // < 3 reporting orgs suppressed!
    expect(d.disposalsSelfDeclared).toBe(1);

    // Deep privacy check: NO names, emails, phones, reference codes, coordinates, rupee/lives-saved strings
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toMatch(/SecretName|Secret Clinic|Riya|Pharmacist Secret|secretorg|private\.com/i);
    expect(serialized).not.toMatch(/DON-2026|MED-2026|TRF-2026|DSP-2026/);
    expect(serialized).not.toMatch(/9800000|9811111|982222/);
    expect(serialized).not.toMatch(/73\.85|18\.52|79\.08|21\.14|Nagpur|Pune|Thane/i);
    expect(serialized).not.toMatch(/rupee|INR|lives saved/i);
  });

  it('computes averageDaysSubmitToHandover once >= 5 handovers are completed and buckets IST month boundaries accurately', async () => {
    const donor = await User.create({
      name: 'Donor Timed',
      email: 'timed@example.com',
      passwordHash: '$2a$10$dummyhashvalueforpart8impacttest0000000000000',
      role: ROLES.DONOR,
    });
    const { org } = await seedActorAndOrg({ idx: 10, city: 'Mumbai', verified: true });

    // Create 5 completed transfers taking 2, 4, 6, 8, 10 days => average = 6.0 days
    // Transfer #1 completed at 2026-06-30T18:45:00.000Z => 2026-07-01 00:15 IST (bucket MUST be '2026-07'!)
    const submit1 = new Date('2026-06-28T18:45:00.000Z');
    const complete1 = new Date('2026-06-30T18:45:00.000Z'); // +2 days, July 1 IST

    const durationsDays = [2, 4, 6, 8, 10];
    for (let i = 0; i < durationsDays.length; i += 1) {
      const days = durationsDays[i];
      const submittedAt = i === 0 ? submit1 : new Date('2026-08-01T06:00:00.000Z');
      const completedAt =
        i === 0 ? complete1 : new Date(submittedAt.getTime() + days * 86400000);

      const don = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-2026-00020${i}`,
        status: DONATION_STATUS.COMPLETED,
        submittedAt,
        pickupAddress: { city: 'Mumbai' },
      });
      const med = await seedMedicine({
        donationId: don._id,
        donorId: donor._id,
        code: `MED-2026-00020${i}`,
        status: MEDICINE_STATUS.TRANSFERRED,
      });
      await Transfer.create({
        transferCode: `TRF-2026-00020${i}`,
        claimId: new mongoose.Types.ObjectId(),
        donationId: don._id,
        donorId: donor._id,
        organizationId: org._id,
        status: TRANSFER_STATUS.COMPLETED,
        completedAt,
        items: [
          {
            medicineId: med._id,
            medicineCode: `MED-2026-00020${i}`,
            snapshot: {
              name: 'Cetirizine',
              batchNumber: `B-${i}`,
              expiryDate: new Date(Date.now() + 200 * 86400000),
              quantity: 10,
              unit: 'strip',
            },
            status: TRANSFER_ITEM_STATUS.RECEIVED,
            receivedQuantity: 10,
            receivedAt: completedAt,
          },
        ],
      });
    }

    const impact = await getPublicImpactMetrics({
      months: 12,
      now: new Date('2026-09-15T10:00:00.000Z'),
    });

    expect(impact.completedHandovers).toBe(5);
    expect(impact.averageDaysSubmitToHandover).toBe(6);

    // Monthly series starts at earliest real activity (2026-07 IST, NOT 2026-06 UTC!) and ends 2026-09
    expect(impact.monthly.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(impact.monthly[0].completedHandovers).toBe(1); // 2026-06-30T18:45Z fell in July IST
    expect(impact.monthly[1].completedHandovers).toBe(4);
    expect(impact.monthly[2].completedHandovers).toBe(0); // zero-filled gap to now
  });

  it('caches GET /api/public/impact for 10 minutes and recomputes once expired', async () => {
    const t0 = new Date('2026-08-01T10:00:00.000Z');
    const first = await getPublicImpactMetrics({ months: 12, now: t0 });

    const { org } = await seedActorAndOrg({ idx: 21, city: 'Pune', verified: true });
    expect(org).toBeTruthy();

    // Within 10-minute window -> cache hit returns stale count and same generatedAt
    const withinWindow = await getPublicImpactMetrics({
      months: 12,
      now: new Date(t0.getTime() + IMPACT_CACHE_TTL_MS - 5000),
    });
    expect(withinWindow.generatedAt).toBe(first.generatedAt);
    expect(withinWindow.verifiedOrganizations).toBe(0);

    // Past 10-minute TTL -> cache miss recomputes fresh organization count
    const afterTtl = await getPublicImpactMetrics({
      months: 12,
      now: new Date(t0.getTime() + IMPACT_CACHE_TTL_MS + 1000),
    });
    expect(afterTtl.verifiedOrganizations).toBe(1);
    expect(afterTtl.generatedAt).not.toBe(first.generatedAt);
  });

  it('serves injection-safe CSV from /api/public/impact.csv and neutralizes formula cells', async () => {
    const csvHttp = await request(app).get('/api/public/impact.csv?months=6');
    expect(csvHttp.status).toBe(200);
    expect(csvHttp.headers['content-type']).toContain('text/csv');
    expect(csvHttp.text).toContain('Units as declared by donors');
    expect(csvHttp.text).toContain('Self-reported by participating organizations');

    const maliciousCsv = formatImpactCsv({
      completedHandovers: 1,
      medicinesTransferredUnits: 10,
      verifiedOrganizations: 1,
      citiesCovered: 0,
      itemsSafetyScreenedOut: 0,
      pharmacistVerifications: 0,
      averageDaysSubmitToHandover: null,
      unitsDispensedReportedByOrganizations: 0,
      disposalsSelfDeclared: 0,
      generatedAt: '=CMD|calc',
      monthly: [
        {
          month: '+2026-07',
          completedHandovers: '@SUM(1,2)',
          medicinesTransferredUnits: '-5',
          pharmacistVerifications: 0,
          itemsSafetyScreenedOut: 0,
          unitsDispensedReported: 0,
          disposalsSelfDeclared: 0,
        },
      ],
    });

    expect(maliciousCsv).toContain("'=CMD|calc");
    expect(maliciousCsv).toContain("'+2026-07");
    expect(maliciousCsv).toContain("'@SUM(1,2)");
    expect(maliciousCsv).toContain("'-5");
  });

  it('respects FEATURE_IMPACT_PUBLIC=false feature gate', async () => {
    const { default: env } = await import('../src/config/env.js');
    const prev = env.FEATURE_IMPACT_PUBLIC;
    env.FEATURE_IMPACT_PUBLIC = false;
    try {
      const res = await request(app).get('/api/public/impact');
      expect([403, 404]).toContain(res.status);
    } finally {
      env.FEATURE_IMPACT_PUBLIC = prev;
    }
  });
});
