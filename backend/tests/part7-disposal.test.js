import request from 'supertest';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import { syncDatabaseCollections } from '../src/config/syncDatabase.js';
import { processDisposalReminders } from '../src/services/disposal.service.js';
import { verifyChain } from '../src/services/custody.service.js';

describe('Part 7 Backend: Safe Disposal Points, Self-Declared Records, Custody, Reminders & Privacy', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let DisposalPoint;
  let DisposalRecord;
  let InventoryLot;
  let Notification;
  let CustodyEvent;
  let AuditLog;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part7_disposal_12345';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: DisposalPoint } = await import('../src/models/DisposalPoint.js'));
    ({ default: DisposalRecord } = await import('../src/models/DisposalRecord.js'));
    ({ default: InventoryLot } = await import('../src/models/InventoryLot.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
    ({ default: CustodyEvent } = await import('../src/models/CustodyEvent.js'));
    ({ default: AuditLog } = await import('../src/models/AuditLog.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createUserAndLogin({
    role = 'donor',
    name = 'Asha Mehta',
    email,
    approvalStatus = 'not_required',
    city = 'Pune',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus,
      city,
      phone: '9876543210',
    });

    const token = jwt.sign(
      { id: user._id, role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const cookies = [`mb_token=${token}`];
    return { user, cookies };
  }

  test('fresh DB sync creates zero seeded disposal points and enforces admin-only CRUD & stale check', async () => {
    await syncDatabaseCollections();
    expect(await DisposalPoint.countDocuments({})).toBe(0);

    const admin = await createUserAndLogin({
      role: 'admin',
      name: 'Admin One',
      email: 'admin.p7@example.com',
    });
    const donor = await createUserAndLogin({
      role: 'donor',
      name: 'Donor One',
      email: 'donor.p7@example.com',
    });

    const org = await Organization.create({
      name: 'Seva Verified NGO',
      type: 'ngo',
      registrationNumber: 'REG-P7-001',
      contactPerson: 'Coordinator',
      email: 'ngo.p7@example.com',
      phone: '9876500000',
      address: '10 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
      ownerId: donor.user._id,
    });

    const forbiddenCreate = await request(app)
      .post('/api/admin/disposal-points')
      .set('Cookie', donor.cookies)
      .send({
        name: 'Unauthorized Point',
        type: 'pharmacy',
        address: '12 Main St',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        location: { lat: 18.5204, lng: 73.8567 },
        verificationNotes: 'Verified',
      });
    expect(forbiddenCreate.status).toBe(403);

    const oldVerifiedAt = new Date(Date.now() - 200 * 86400 * 1000).toISOString();
    const createRes = await request(app)
      .post('/api/admin/disposal-points')
      .set('Cookie', admin.cookies)
      .send({
        name: 'Pune Municipal Collection Desk',
        type: 'municipal',
        address: 'PMC Swachh Kendra, Shivajinagar',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        pincode: '411005',
        location: { lat: 18.5308, lng: 73.8475 },
        openingHours: '09:00 - 17:00 Mon-Sat',
        notes: 'Accepts expired tablets and syrups.',
        contact: '02025501000',
        status: 'active',
        verificationNotes: 'Confirmed with PMC Ward Office',
        optedInOrganizationId: String(org._id),
        lastVerifiedAt: oldVerifiedAt,
      });
    expect(createRes.status).toBe(201);
    const pointId = createRes.body.data.point._id;
    expect(createRes.body.data.point.needsReverification).toBe(true);

    const staleListRes = await request(app)
      .get('/api/admin/disposal-points?staleOnly=true')
      .set('Cookie', admin.cookies);
    expect(staleListRes.status).toBe(200);
    expect(staleListRes.body.data.points).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/admin/disposal-points/${pointId}`)
      .set('Cookie', admin.cookies)
      .send({ lastVerifiedAt: new Date().toISOString() });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.point.needsReverification).toBe(false);

    const auditCount = await AuditLog.countDocuments({
      action: { $in: ['DISPOSAL_POINT_CREATED', 'DISPOSAL_POINT_UPDATED'] },
    });
    expect(auditCount).toBe(2);
  });

  test('public disposal search enforces geo radii, cap 50, active filter, strips private fields & supports reporting', async () => {
    const admin = await createUserAndLogin({
      role: 'admin',
      name: 'Admin Search',
      email: 'admin.search@example.com',
    });
    const donor = await createUserAndLogin({
      role: 'donor',
      name: 'Donor Search',
      email: 'donor.search@example.com',
    });

    // Near Pune active point
    const nearRes = await request(app)
      .post('/api/admin/disposal-points')
      .set('Cookie', admin.cookies)
      .send({
        name: 'Deccan Pharmacy Drop-Off',
        type: 'pharmacy',
        address: '21 FC Road',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411004',
        location: { lat: 18.5204, lng: 73.8567 },
        verificationNotes: 'Private inspector note SECRET_INTERNAL_VERIFICATION',
        status: 'active',
      });
    expect(nearRes.status).toBe(201);
    const activePointId = nearRes.body.data.point._id;

    // Near Pune INACTIVE point (must never show in public search)
    const inactiveRes = await request(app)
      .post('/api/admin/disposal-points')
      .set('Cookie', admin.cookies)
      .send({
        name: 'Inactive Point',
        type: 'hospital',
        address: '14 Tilak Rd',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411030',
        location: { lat: 18.51, lng: 73.85 },
        verificationNotes: 'Temporarily closed',
        status: 'inactive',
      });
    expect(inactiveRes.status).toBe(201);
    const inactivePointId = inactiveRes.body.data.point._id;

    // Far Mumbai point (~120km away)
    await request(app)
      .post('/api/admin/disposal-points')
      .set('Cookie', admin.cookies)
      .send({
        name: 'Dadar Hospital Take-Back',
        type: 'hospital',
        address: '99 Dadar TT',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400014',
        location: { lat: 19.0176, lng: 72.8562 },
        verificationNotes: 'Hospital pharmacy desk',
        status: 'active',
      });

    // Reject invalid radiusKm
    const badRadius = await request(app).get(
      '/api/public/disposal-points?lat=18.5204&lng=73.8567&radiusKm=99'
    );
    expect(badRadius.status).toBe(422);

    // 10km search returns only Deccan active point and strips private fields
    const pubRes = await request(app).get(
      '/api/public/disposal-points?lat=18.5204&lng=73.8567&radiusKm=10'
    );
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.points).toHaveLength(1);
    const returned = pubRes.body.data.points[0];
    expect(returned.name).toBe('Deccan Pharmacy Drop-Off');
    expect(returned.verificationNotes).toBeUndefined();
    expect(returned.createdBy).toBeUndefined();
    expect(JSON.stringify(pubRes.body)).not.toContain('SECRET_INTERNAL_VERIFICATION');

    // Limit capped at 50 max
    const bulkPoints = [];
    for (let i = 0; i < 55; i++) {
      bulkPoints.push({
        name: `Point ${i}`,
        type: 'clinic',
        address: `${i} Clinic St`,
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411004',
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        verificationNotes: 'Verified bulk test',
        status: 'active',
      });
    }
    await DisposalPoint.insertMany(bulkPoints);
    const cappedRes = await request(app).get(
      '/api/public/disposal-points?lat=18.5204&lng=73.8567&radiusKm=10&limit=50'
    );
    expect(cappedRes.status).toBe(200);
    expect(cappedRes.body.data.points.length).toBeLessThanOrEqual(50);

    // Donor can report active disposal point, gets 404 for inactive disposal point
    const reportInactive = await request(app)
      .post('/api/abuse-reports')
      .set('Cookie', donor.cookies)
      .send({
        targetType: 'disposalpoint',
        targetId: inactivePointId,
        category: 'misleading_information',
        description: 'This disposal point appears closed permanently when visited.',
      });
    expect(reportInactive.status).toBe(404);

    const reportActive = await request(app)
      .post('/api/abuse-reports')
      .set('Cookie', donor.cookies)
      .send({
        targetType: 'disposalpoint',
        targetId: activePointId,
        category: 'misleading_information',
        description: 'Opening hours listed on this card were incorrect at the desk.',
      });
    expect(reportActive.status).toBe(201);
  });

  test('donor disposal eligibility, ownership, DISPOSED custody event, append-only immutability, NGO write-off & 14d reminder', async () => {
    const admin = await createUserAndLogin({
      role: 'admin',
      name: 'Admin Disposal',
      email: 'admin.disp@example.com',
    });
    const donor = await createUserAndLogin({
      role: 'donor',
      name: 'Riya Sharma',
      email: 'riya.disp@example.com',
      city: 'Pune',
    });
    const otherDonor = await createUserAndLogin({
      role: 'donor',
      name: 'Other Donor',
      email: 'other.disp@example.com',
      city: 'Nashik',
    });

    const donation = await Donation.create({
      donorId: donor.user._id,
      donationCode: 'DON-2026-000777',
      status: 'rejected',
      pickupAddress: {
        line1: 'Private Secret Street 123',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });

    const medRejected = await Medicine.create({
      donationId: donation._id,
      donorId: donor.user._id,
      medicineId: 'MED-2026-000701',
      name: 'Amoxicillin Rejected',
      batchNumber: 'B701',
      expiryDate: new Date(Date.now() + 90 * 86400 * 1000),
      quantity: 3,
      status: 'rejected',
      rejectionSource: 'pharmacist',
    });

    const medExpired = await Medicine.create({
      donationId: donation._id,
      donorId: donor.user._id,
      medicineId: 'MED-2026-000702',
      name: 'Paracetamol Expired',
      batchNumber: 'B702',
      expiryDate: new Date(Date.now() - 10 * 86400 * 1000),
      quantity: 2,
      status: 'expired',
    });

    const medApproved = await Medicine.create({
      donationId: donation._id,
      donorId: donor.user._id,
      medicineId: 'MED-2026-000703',
      name: 'Approved Ineligible',
      batchNumber: 'B703',
      expiryDate: new Date(Date.now() + 180 * 86400 * 1000),
      quantity: 5,
      status: 'approved',
    });

    const medTransferred = await Medicine.create({
      donationId: donation._id,
      donorId: donor.user._id,
      medicineId: 'MED-2026-000704',
      name: 'Transferred Ineligible',
      batchNumber: 'B704',
      expiryDate: new Date(Date.now() + 180 * 86400 * 1000),
      quantity: 5,
      status: 'transferred',
    });

    const medOldUndisposed = await Medicine.create({
      donationId: donation._id,
      donorId: donor.user._id,
      medicineId: 'MED-2026-000705',
      name: 'Old Unrecorded Expired',
      batchNumber: 'B705',
      expiryDate: new Date(Date.now() - 30 * 86400 * 1000),
      quantity: 4,
      status: 'expired',
    });
    await mongoose.connection.collection('medicines').updateOne(
      { _id: medOldUndisposed._id },
      { $set: { updatedAt: new Date(Date.now() - 16 * 86400 * 1000) } }
    );

    const eligibleRes = await request(app)
      .get('/api/disposal/eligible')
      .set('Cookie', donor.cookies);
    expect(eligibleRes.status).toBe(200);
    expect(eligibleRes.body.data.items.map((i) => i.medicineId).sort()).toEqual([
      'MED-2026-000701',
      'MED-2026-000702',
      'MED-2026-000705',
    ]);

    // Ownership check (403)
    const wrongOwner = await request(app)
      .post('/api/disposal/records')
      .set('Cookie', otherDonor.cookies)
      .send({ medicineIds: [String(medRejected._id)], method: 'pharmacy' });
    expect(wrongOwner.status).toBe(403);

    // Status checks (409 for approved / transferred)
    for (const badId of [medApproved._id, medTransferred._id]) {
      const badStatus = await request(app)
        .post('/api/disposal/records')
        .set('Cookie', donor.cookies)
        .send({ medicineIds: [String(badId)], method: 'pharmacy' });
      expect(badStatus.status).toBe(409);
    }

    // Valid donor disposal of rejected + expired
    const disposeRes = await request(app)
      .post('/api/disposal/records')
      .set('Cookie', donor.cookies)
      .send({
        medicineIds: [String(medRejected._id), String(medExpired._id)],
        method: 'pharmacy',
        note: 'Returned to neighborhood chemist counter',
        confirmed: true,
      });
    expect(disposeRes.status).toBe(201);
    const rec = disposeRes.body.data.record;
    expect(rec.recordCode).toMatch(/^DSP-\d{4}-\d{6}$/);
    expect(rec.selfDeclared).toBe(true);

    // Medicine status moved to disposed; second attempt -> 409
    const updatedMed = await Medicine.findById(medRejected._id).lean();
    expect(updatedMed.status).toBe('disposed');
    const duplicateAttempt = await request(app)
      .post('/api/disposal/records')
      .set('Cookie', donor.cookies)
      .send({ medicineIds: [String(medRejected._id)], method: 'pharmacy' });
    expect(duplicateAttempt.status).toBe(409);

    // Custody chain intact and DISPOSED has method only
    const chainCheck = await verifyChain(medRejected._id);
    expect(chainCheck.valid).toBe(true);
    const disposedEvt = await CustodyEvent.findOne({
      medicineId: medRejected._id,
      type: 'DISPOSED',
    }).lean();
    expect(disposedEvt).toBeTruthy();
    expect(disposedEvt.meta).toEqual({ method: 'pharmacy' });

    // Append-only enforcement on DisposalRecord
    await expect(
      DisposalRecord.updateOne({ _id: rec._id }, { $set: { note: 'tamper' } })
    ).rejects.toThrow(/SECURITY_VIOLATION/i);
    await expect(DisposalRecord.deleteOne({ _id: rec._id })).rejects.toThrow(/SECURITY_VIOLATION/i);

    // NGO inventory write-off creates linked DisposalRecord
    const ngo = await createUserAndLogin({
      role: 'ngo',
      name: 'NGO Rep',
      email: 'ngo.disp@example.com',
      city: 'Pune',
    });
    const org = await Organization.create({
      name: 'Care Clinic Pune',
      type: 'ngo',
      registrationNumber: 'REG-P7-NGO',
      contactPerson: 'NGO Rep',
      email: 'clinic.p7@example.com',
      phone: '9876500111',
      address: '8 Clinic Ln',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411002',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: 'verified',
      ownerId: ngo.user._id,
    });
    await User.findByIdAndUpdate(ngo.user._id, { organizationId: org._id });

    const lot = await InventoryLot.create({
      organizationId: org._id,
      transferId: new mongoose.Types.ObjectId(),
      medicineId: medTransferred._id,
      medicineCode: medTransferred.medicineId,
      name: medTransferred.name,
      batchNumber: medTransferred.batchNumber,
      expiryDate: medTransferred.expiryDate,
      unit: 'strip',
      qtyReceived: 5,
      qtyRemaining: 5,
      receivedAt: new Date(Date.now() - 3600 * 1000),
      status: 'in_stock',
    });

    const woRes = await request(app)
      .post(`/api/inventory/lots/${lot._id}/write-off`)
      .set('Cookie', ngo.cookies)
      .send({
        quantity: 2,
        reasonCode: 'damaged',
        createDisposalRecord: true,
        disposalMethod: 'municipal_collection',
        note: 'Damaged outer carton handled via municipal biomedical pickup',
      });
    expect(woRes.status).toBe(201);
    expect(woRes.body.data.disposalRecord?.recordCode).toMatch(/^DSP-/);
    expect(String(woRes.body.data.movement.disposalRecordId)).toBe(
      String(woRes.body.data.disposalRecord._id)
    );

    // Admin summary strips private donor info (only first name + city)
    const adminSummary = await request(app)
      .get('/api/admin/disposal/summary')
      .set('Cookie', admin.cookies);
    expect(adminSummary.status).toBe(200);
    expect(adminSummary.body.data.counts.totalRecords).toBe(2);
    const bodyText = JSON.stringify(adminSummary.body);
    expect(bodyText).not.toContain('riya.disp@example.com');
    expect(bodyText).not.toContain('9876543210');
    expect(bodyText).not.toContain('Sharma');
    expect(bodyText).toContain('Riya');

    // 14-day gentle disposal reminder runs once for medOldUndisposed
    const r1 = await processDisposalReminders({ now: new Date() });
    expect(r1.notifiedDonors).toBe(1);
    expect(r1.markedMedicines).toBe(1);
    const r2 = await processDisposalReminders({ now: new Date() });
    expect(r2.notifiedDonors).toBe(0);
    expect(
      await Notification.countDocuments({ userId: donor.user._id, type: 'disposal_reminder' })
    ).toBe(1);
  });
});
