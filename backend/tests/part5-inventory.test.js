import request from 'supertest';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import { generateHandoverToken } from '../src/services/qr.service.js';

describe('Part 5 Backend: NGO Inventory, Anonymized Dispensing, Write-Off, Reversal, Custody & Alerts', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Claim;
  let Transfer;
  let InventoryLot;
  let InventoryMovement;
  let CustodyEvent;
  let Notification;
  let inventoryService;
  let custodyService;
  let hourlyService;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part5_inventory_tests_12345';
    process.env.CRON_SECRET = process.env.CRON_SECRET || 'part5_test_cron_secret_12345';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: InventoryLot } = await import('../src/models/InventoryLot.js'));
    ({ default: InventoryMovement } = await import('../src/models/InventoryMovement.js'));
    ({ default: CustodyEvent } = await import('../src/models/CustodyEvent.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));

    inventoryService = await import('../src/services/inventory.service.js');
    custodyService = await import('../src/services/custody.service.js');
    hourlyService = await import('../src/services/hourly.service.js');
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function seedHandoverReadyScenario({
    medQty = 10,
    daysUntilExpiry = 120,
    medicineCode = 'MED-2026-INV001',
    batchNumber = 'INV-BATCH-1',
    name = 'Amoxicillin 500mg',
  } = {}) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;

    const donorReg = await request(app).post('/api/auth/register').send({
      name: 'Anita Kulkarni',
      email: `donor.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`,
      phone: '9876501001',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Pune',
    });
    const donorUser = donorReg.body.data.user;
    const donorCookies = [`mb_token=${donorReg.body.data.token}`];

    const ngoUser = await User.create({
      name: 'Dr. Kavita Rao',
      email: `ngo1.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`,
      phone: '9876502002',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'ngo',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });

    const otherNgoUser = await User.create({
      name: 'Dr. Mohan Verma',
      email: `ngo2.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`,
      phone: '9876503003',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'ngo',
      city: 'Mumbai',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });

    const pharmUser = await User.create({
      name: 'Rakesh Pharmacist',
      email: `pharm.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`,
      phone: '9876504004',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'pharmacist',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
      pharmacistProfile: {
        licenseNumber: 'PH-MH-9090',
        pharmacyName: 'Care Pharmacy',
        registrationState: 'Maharashtra',
      },
    });
    const pharmCookies = [
      `mb_token=${jwt.sign({ id: pharmUser._id, role: 'pharmacist', tv: pharmUser.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' })}`,
    ];

    const adminUser = await User.create({
      name: 'Platform Admin',
      email: `adm.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`,
      phone: '9876505005',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'admin',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });
    const adminCookies = [
      `mb_token=${jwt.sign({ id: adminUser._id, role: 'admin', tv: adminUser.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' })}`,
    ];

    const org1 = await Organization.create({
      ownerId: ngoUser._id,
      name: 'Seva Care Clinic',
      type: 'ngo',
      registrationNumber: `NGO-${Date.now()}-1`,
      contactPerson: 'Dr. Kavita Rao',
      email: 'contact@sevacare.org',
      phone: '9822000111',
      address: '10 MG Road, Camp',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
    });

    const org2 = await Organization.create({
      ownerId: otherNgoUser._id,
      name: 'Hope Aid Trust',
      type: 'ngo',
      registrationNumber: `NGO-${Date.now()}-2`,
      contactPerson: 'Dr. Mohan Verma',
      email: 'contact@hopeaid.org',
      phone: '9822000222',
      address: '22 Hill Road, Bandra',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
      location: { type: 'Point', coordinates: [72.8311, 19.0596] },
      verificationStatus: 'verified',
    });

    await User.findByIdAndUpdate(ngoUser._id, { organizationId: org1._id });
    await User.findByIdAndUpdate(otherNgoUser._id, { organizationId: org2._id });
    const ngoCookies = [
      `mb_token=${jwt.sign({ id: ngoUser._id, role: 'ngo', tv: ngoUser.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' })}`,
    ];
    const otherNgoCookies = [
      `mb_token=${jwt.sign({ id: otherNgoUser._id, role: 'ngo', tv: otherNgoUser.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' })}`,
    ];

    const donation = await Donation.create({
      donorId: donorUser._id,
      donationCode: `DON-2026-${Math.floor(100000 + Math.random() * 899999)}`,
      pickupAddress: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      status: 'matched',
    });

    const expiryDate = new Date(Date.now() + daysUntilExpiry * 86400 * 1000);
    const medicine = await Medicine.create({
      donationId: donation._id,
      donorId: donorUser._id,
      medicineId: medicineCode,
      name,
      genericName: 'Amoxicillin',
      manufacturer: 'Cipla',
      batchNumber,
      expiryDate,
      quantity: medQty,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'reserved',
    });

    await custodyService.recordEvent({
      medicineId: medicine._id,
      eventType: 'SUBMITTED',
      actor: { _id: donorUser._id, role: 'donor' },
    });
    await custodyService.recordEvent({
      medicineId: medicine._id,
      eventType: 'PHARMACIST_APPROVED',
      actor: { _id: pharmUser._id, role: 'pharmacist' },
    });

    const claim = await Claim.create({
      claimCode: `CLM-2026-${Math.floor(100000 + Math.random() * 899999)}`,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoUser._id,
      donationId: donation._id,
      donorId: donorUser._id,
      organizationId: org1._id,
      status: 'accepted',
      items: [
        {
          medicineId: medicine._id,
          name: medicine.name,
          batchNumber: medicine.batchNumber,
          expiryDate: medicine.expiryDate,
          quantity: medicine.quantity,
          unit: medicine.unit,
        },
      ],
      distanceKm: 4.5,
      respondedAt: new Date(),
      expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
    });

    const { token: rawToken, hash: tokenHash } = generateHandoverToken();
    const now = new Date();
    const transfer = await Transfer.create({
      transferCode: `TRN-2026-${Math.floor(100000 + Math.random() * 899999)}`,
      claimId: claim._id,
      donationId: donation._id,
      donorId: donorUser._id,
      organizationId: org1._id,
      status: 'scheduled',
      items: [
        {
          medicineId: medicine._id,
          medicineCode: medicine.medicineId,
          snapshot: {
            name: medicine.name,
            batchNumber: medicine.batchNumber,
            expiryDate: medicine.expiryDate,
            quantity: medicine.quantity,
            unit: medicine.unit,
          },
          status: 'pending',
        },
      ],
      handoverToken: {
        hash: tokenHash,
        issuedAt: now,
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
        state: 'scanned',
        scannedAt: now,
        scannedByUserId: ngoUser._id,
        scannedByOrganizationId: org1._id,
        scanExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        usedAt: null,
        attempts: 0,
      },
    });

    return {
      donorUser,
      donorCookies,
      ngoUser,
      ngoCookies,
      otherNgoUser,
      otherNgoCookies,
      pharmCookies,
      adminCookies,
      org1,
      org2,
      donation,
      medicine,
      claim,
      transfer,
      rawToken,
    };
  }

  async function receiveViaHandover(scenario, receiveQty) {
    const res = await request(app)
      .post(`/api/transfers/${scenario.transfer._id}/receive`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        token: scenario.rawToken,
        items: [
          {
            medicineId: String(scenario.medicine._id),
            decision: 'received',
            receivedQuantity: receiveQty ?? scenario.medicine.quantity,
            checklist: {
              packagingIntact: true,
              batchMatches: true,
              expiryMatches: true,
              quantityMatches: true,
            },
            labelVerified: true,
            note: 'Verified at clinic desk',
          },
        ],
      });
    return res;
  }

  test('receive handover creates InventoryLot idempotently with partial qty, and backfill is idempotent', async () => {
    const scenario = await seedHandoverReadyScenario({ medQty: 10 });
    const receiveRes = await receiveViaHandover(scenario, 7);
    expect(receiveRes.status).toBe(200);

    const lots = await InventoryLot.find({ organizationId: scenario.org1._id });
    expect(lots).toHaveLength(1);
    expect(lots[0].qtyReceived).toBe(7);
    expect(lots[0].qtyRemaining).toBe(7);
    expect(lots[0].status).toBe('in_stock');
    expect(lots[0].medicineCode).toBe(scenario.medicine.medicineId);

    const movements = await InventoryMovement.find({ lotId: lots[0]._id });
    expect(movements).toHaveLength(1);
    expect(movements[0].type).toBe('received');
    expect(movements[0].quantity).toBe(7);
    expect(movements[0].balanceAfter).toBe(7);

    // Calling ensureLotForReceivedTransferItem again must be strictly idempotent
    const freshTransfer = await Transfer.findById(scenario.transfer._id);
    const secondCall = await inventoryService.ensureLotForReceivedTransferItem({
      transfer: freshTransfer,
      transferItem: freshTransfer.items[0],
      quantity: 7,
      actorUserId: scenario.ngoUser._id,
    });
    expect(secondCall.created).toBe(false);
    expect(await InventoryLot.countDocuments({ organizationId: scenario.org1._id })).toBe(1);
    expect(await InventoryMovement.countDocuments({ lotId: lots[0]._id })).toBe(1);

    // Delete lot + movements manually to test backfill script service function idempotency
    await mongoose.connection.collection('inventorymovements').deleteMany({ lotId: lots[0]._id });
    await InventoryLot.deleteMany({ _id: lots[0]._id });
    expect(await InventoryLot.countDocuments({})).toBe(0);

    const bf1 = await inventoryService.backfillInventoryFromTransfers();
    expect(bf1.createdLots).toBe(1);
    expect(await InventoryLot.countDocuments({ organizationId: scenario.org1._id })).toBe(1);
    expect(await InventoryMovement.countDocuments({})).toBe(1);

    const bf2 = await inventoryService.backfillInventoryFromTransfers();
    expect(bf2.createdLots).toBe(0);
    expect(bf2.existingLots).toBe(1);
    expect(await InventoryLot.countDocuments({ organizationId: scenario.org1._id })).toBe(1);
  });

  test('InventoryMovement schema enforces strict append-only immutability', async () => {
    const scenario = await seedHandoverReadyScenario({ medQty: 5 });
    await receiveViaHandover(scenario, 5);
    const mv = await InventoryMovement.findOne({});
    expect(mv).toBeTruthy();

    await expect(
      InventoryMovement.updateOne({ _id: mv._id }, { $set: { quantity: 999 } })
    ).rejects.toThrow(/append-only/i);
    await expect(
      InventoryMovement.findOneAndUpdate({ _id: mv._id }, { $set: { note: 'tampered' } })
    ).rejects.toThrow(/append-only/i);
    await expect(InventoryMovement.deleteOne({ _id: mv._id })).rejects.toThrow(/append-only/i);
    await expect(InventoryMovement.deleteMany({})).rejects.toThrow(/append-only/i);
  });

  test('20 parallel dispense requests atomically enforce qtyRemaining >= 0 without overselling', async () => {
    const scenario = await seedHandoverReadyScenario({ medQty: 5 });
    await receiveViaHandover(scenario, 5);
    const lot = await InventoryLot.findOne({ organizationId: scenario.org1._id });

    const requests = Array.from({ length: 20 }, (_, i) =>
      request(app)
        .post(`/api/inventory/lots/${lot._id}/dispense`)
        .set('Cookie', scenario.ngoCookies)
        .send({
          quantity: 1,
          purpose: 'outpatient',
          ageBand: 'adult',
          practitionerConfirmed: true,
          note: `OPD dispense batch #${i + 1}`,
        })
    );

    const results = await Promise.all(requests);
    const succeeded = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(5);
    expect(conflicts).toHaveLength(15);

    const updatedLot = await InventoryLot.findById(lot._id);
    expect(updatedLot.qtyRemaining).toBe(0);
    expect(updatedLot.status).toBe('empty');

    const dispenseMovements = await InventoryMovement.find({
      lotId: lot._id,
      type: 'dispensed',
    });
    expect(dispenseMovements).toHaveLength(5);

    // Chain integrity remains valid even after concurrent DISPENSED events
    const integrity = await custodyService.verifyChain(scenario.medicine._id);
    expect(integrity.valid).toBe(true);
    const dispensedEvents = await CustodyEvent.find({
      medicineId: scenario.medicine._id,
      type: 'DISPENSED',
    }).lean();
    expect(dispensedEvents).toHaveLength(5);
    dispensedEvents.forEach((evt) => {
      expect(Object.keys(evt.meta || {}).sort()).toEqual(['quantity', 'remaining']);
    });
  });

  test('dispense validation blocks practitionerConfirmed=false, future/pre-receive date, PII notes & expired stock; public verify hides dispensing', async () => {
    const scenario = await seedHandoverReadyScenario({ medQty: 10, daysUntilExpiry: 90 });
    await receiveViaHandover(scenario, 10);
    const lot = await InventoryLot.findOne({ organizationId: scenario.org1._id });

    // Missing practitioner confirmation
    const noPractitioner = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 2,
        purpose: 'camp',
        practitionerConfirmed: false,
      });
    expect([400, 422]).toContain(noPractitioner.status);

    // PII filters: email, mobile, URL, Aadhaar
    for (const badNote of [
      'Given to patient@gmail.com',
      'Contact 9876543210 for follow up',
      'See https://example.com/record/1',
      'ID 2345 6789 0123 noted',
    ]) {
      const piiRes = await request(app)
        .post(`/api/inventory/lots/${lot._id}/dispense`)
        .set('Cookie', scenario.ngoCookies)
        .send({
          quantity: 1,
          purpose: 'outpatient',
          practitionerConfirmed: true,
          note: badNote,
        });
      expect(piiRes.status).toBe(422);
    }

    // Future date blocked
    const futureRes = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 1,
        purpose: 'outpatient',
        practitionerConfirmed: true,
        dispensedAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
      });
    expect(futureRes.status).toBe(422);

    // Date before lot.receivedAt blocked
    const beforeReceiveRes = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 1,
        purpose: 'outpatient',
        practitionerConfirmed: true,
        dispensedAt: new Date(new Date(lot.receivedAt).getTime() - 600000).toISOString(),
      });
    expect(beforeReceiveRes.status).toBe(422);

    // Valid dispense succeeds and extends custody chain privately
    const okDispense = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 3,
        purpose: 'outpatient',
        ageBand: 'senior',
        practitionerConfirmed: true,
        note: 'Issued at morning OPD shift 1',
      });
    expect(okDispense.status).toBe(201);
    expect(okDispense.body.data.lot.qtyRemaining).toBe(7);

    // Public verification endpoint must NOT expose DISPENSED / WRITTEN_OFF events
    const pubVerify = await request(app).get(`/api/public/verify/${scenario.medicine.medicineId}`);
    expect(pubVerify.status).toBe(200);
    const pubTypes = (pubVerify.body.data.custody.timeline || []).map((t) => t.type);
    expect(pubTypes).toContain('HANDOVER_RECEIVED');
    expect(pubTypes).not.toContain('DISPENSED');
    expect(pubTypes).not.toContain('WRITTEN_OFF');

    // Admin custody trace still verifies the full chain including DISPENSED
    const adminTrace = await request(app)
      .get(`/api/admin/custody/${scenario.medicine._id}`)
      .set('Cookie', scenario.adminCookies);
    expect(adminTrace.status).toBe(200);
    const adminTypes = adminTrace.body.data.timeline.map((t) => t.type);
    expect(adminTypes).toContain('DISPENSED');
    expect(adminTrace.body.data.integrity.valid).toBe(true);

    // Force lot expiration -> dispense returns 409; write-off succeeds!
    await InventoryLot.findByIdAndUpdate(lot._id, {
      expiryDate: new Date(Date.now() - 3 * 86400 * 1000),
    });
    const expiredDispense = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 1,
        purpose: 'emergency',
        practitionerConfirmed: true,
      });
    expect(expiredDispense.status).toBe(409);

    const writeOffRes = await request(app)
      .post(`/api/inventory/lots/${lot._id}/write-off`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 7,
        reasonCode: 'expired',
        note: 'Segregated for authorized biomedical disposal',
      });
    expect(writeOffRes.status).toBe(201);
    expect(writeOffRes.body.data.lot.qtyRemaining).toBe(0);
    expect(writeOffRes.body.data.lot.status).toBe('empty');
  });

  test('reversal works once within 48h, restores status cleanly, and rejects after 48h or on repeat', async () => {
    const scenario = await seedHandoverReadyScenario({ medQty: 4, daysUntilExpiry: 90 });
    await receiveViaHandover(scenario, 4);
    const lot = await InventoryLot.findOne({ organizationId: scenario.org1._id });

    const dispRes = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 4,
        purpose: 'referral',
        practitionerConfirmed: true,
        note: 'Wrong lot picked at clinic',
      });
    expect(dispRes.status).toBe(201);
    expect(dispRes.body.data.lot.status).toBe('empty');
    const dispMvId = dispRes.body.data.movement._id;

    // Reverse twice simultaneously -> 1 succeeds (201), 1 conflicts (409)
    const [revA, revB] = await Promise.all([
      request(app)
        .post(`/api/inventory/movements/${dispMvId}/reverse`)
        .set('Cookie', scenario.ngoCookies)
        .send({ note: 'Data entry correction' }),
      request(app)
        .post(`/api/inventory/movements/${dispMvId}/reverse`)
        .set('Cookie', scenario.ngoCookies)
        .send({ note: 'Duplicate click' }),
    ]);
    const revStatuses = [revA.status, revB.status].sort();
    expect(revStatuses).toEqual([201, 409]);

    const restoredLot = await InventoryLot.findById(lot._id);
    expect(restoredLot.qtyRemaining).toBe(4);
    expect(restoredLot.status).toBe('in_stock');

    // Old movement > 48h cannot be reversed
    const dispRes2 = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 1,
        purpose: 'outpatient',
        practitionerConfirmed: true,
        dispensedAt: new Date(new Date(lot.receivedAt).getTime() + 1000).toISOString(),
      });
    expect(dispRes2.status).toBe(201);
    const oldMvId = dispRes2.body.data.movement._id;
    // Direct collection update solely to simulate a 49-hour-old historical record in test
    await mongoose.connection
      .collection('inventorymovements')
      .updateOne(
        { _id: new mongoose.Types.ObjectId(oldMvId) },
        { $set: { at: new Date(Date.now() - 49 * 3600 * 1000) } }
      );

    const lateReverse = await request(app)
      .post(`/api/inventory/movements/${oldMvId}/reverse`)
      .set('Cookie', scenario.ngoCookies)
      .send({ note: 'Too late' });
    expect(lateReverse.status).toBe(409);
  });

  test('RBAC isolates orgs (403), CSV/PDF reports prevent formula injection, and Admin overview excludes PII', async () => {
    const scenario = await seedHandoverReadyScenario({ medQty: 8 });
    await receiveViaHandover(scenario, 8);
    const lot = await InventoryLot.findOne({ organizationId: scenario.org1._id });

    // Other verified NGO is blocked (403)
    expect(
      (
        await request(app)
          .get(`/api/inventory/lots/${lot._id}`)
          .set('Cookie', scenario.otherNgoCookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/inventory/lots/${lot._id}/dispense`)
          .set('Cookie', scenario.otherNgoCookies)
          .send({ quantity: 1, purpose: 'outpatient', practitionerConfirmed: true })
      ).status
    ).toBe(403);

    // Donor and pharmacist are blocked (403)
    expect(
      (await request(app).get('/api/inventory/summary').set('Cookie', scenario.donorCookies)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/inventory/summary').set('Cookie', scenario.pharmCookies)).status
    ).toBe(403);

    // Formula-injection note in dispense -> escaped cleanly in CSV
    const dispRes = await request(app)
      .post(`/api/inventory/lots/${lot._id}/dispense`)
      .set('Cookie', scenario.ngoCookies)
      .send({
        quantity: 2,
        purpose: 'camp',
        practitionerConfirmed: true,
        note: '=CMD("calc") ward batch',
      });
    expect(dispRes.status).toBe(201);

    const csvRes = await request(app)
      .get('/api/inventory/report?format=csv')
      .set('Cookie', scenario.ngoCookies);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toMatch(/text\/csv/);
    expect(csvRes.text).toContain("'=CMD");
    expect(csvRes.text).not.toContain('9876501001'); // no donor phone

    const pdfRes = await request(app)
      .get('/api/inventory/report?format=pdf')
      .set('Cookie', scenario.ngoCookies)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdfRes.body.slice(0, 5).toString('utf8')).toBe('%PDF-');

    // Admin overview aggregates accurately and blocks non-admin
    expect(
      (await request(app).get('/api/admin/inventory/overview').set('Cookie', scenario.ngoCookies)).status
    ).toBe(403);

    const adminRes = await request(app)
      .get('/api/admin/inventory/overview')
      .set('Cookie', scenario.adminCookies);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.totals.unitsReceived).toBe(8);
    expect(adminRes.body.data.totals.unitsDispensed).toBe(2);
    expect(adminRes.body.data.totals.unitsInStock).toBe(6);
    expect(JSON.stringify(adminRes.body.data)).not.toContain('ward batch');
  });

  test('hourly inventory alerts group per NGO and threshold idempotently without modifying stock', async () => {
    const scenario = await seedHandoverReadyScenario({
      medQty: 6,
      daysUntilExpiry: 5,
      medicineCode: 'MED-EXP-5D',
    });
    await receiveViaHandover(scenario, 6);

    // Seed a second lot expiring in 20 days for the same NGO to verify grouping
    const lot2 = await InventoryLot.create({
      organizationId: scenario.org1._id,
      transferId: scenario.transfer._id,
      medicineCode: 'MED-EXP-20D',
      name: 'Paracetamol 500mg',
      batchNumber: 'P-20D',
      expiryDate: new Date(Date.now() + 20 * 86400 * 1000),
      unit: 'strip',
      qtyReceived: 4,
      qtyRemaining: 4,
      receivedAt: new Date(),
      status: 'in_stock',
    });
    const lot3 = await InventoryLot.create({
      organizationId: scenario.org1._id,
      transferId: scenario.transfer._id,
      medicineCode: 'MED-EXP-20D-2',
      name: 'Cetirizine 10mg',
      batchNumber: 'C-20D',
      expiryDate: new Date(Date.now() + 22 * 86400 * 1000),
      unit: 'strip',
      qtyReceived: 5,
      qtyRemaining: 5,
      receivedAt: new Date(),
      status: 'in_stock',
    });
    expect(lot2._id).toBeTruthy();
    expect(lot3._id).toBeTruthy();

    const firstRun = await inventoryService.processHourlyInventoryAlerts({ now: new Date() });
    // 1 grouped notification for <=7d (1 lot) + 1 grouped notification for <=30d (2 lots)
    expect(firstRun.notified).toBe(2);

    const d30Notif = await Notification.findOne({
      userId: scenario.ngoUser._id,
      'i18n.key': 'notifications.inventoryExpiring30',
    });
    expect(d30Notif?.i18n?.params?.count).toBe(2);

    // Re-running via runHourlyMaintenanceJob immediately must send zero duplicate notifications and preserve qtyRemaining
    const jobRun = await hourlyService.runHourlyMaintenanceJob({ now: new Date() });
    expect(jobRun.skipped).toBe(false);
    expect(jobRun.stats.inventoryAlerts.notified).toBe(0);

    const allLots = await InventoryLot.find({ organizationId: scenario.org1._id });
    expect(allLots.reduce((s, l) => s + l.qtyRemaining, 0)).toBe(15);
  });
});
