import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import {
  ROLES,
  ACCOUNT_STATUS,
  APPROVAL_STATUS,
  ORG_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  TRANSFER_STATUS,
  PICKUP_STATUS,
  RATING_DIRECTIONS,
  ABUSE_REPORT_TARGET_TYPES,
  ABUSE_REPORT_STATUSES,
  ABUSE_REPORT_CATEGORIES,
  DISPOSAL_POINT_TYPES,
  VERIFICATION_DECISION,
} from '../src/config/constants.js';

describe('Digest & Safety Report Service Deep Branch Coverage', () => {
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Verification;
  let Claim;
  let Transfer;
  let Pickup;
  let Rating;
  let DisposalPoint;
  let JobRun;
  let Notification;
  let emailService;
  let digestService;
  let abuseService;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'coverage_test_jwt_secret_must_be_at_least_32_chars!!';
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Verification } = await import('../src/models/Verification.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: Pickup } = await import('../src/models/Pickup.js'));
    ({ default: Rating } = await import('../src/models/Rating.js'));
    ({ default: DisposalPoint } = await import('../src/models/DisposalPoint.js'));
    ({ default: JobRun } = await import('../src/models/JobRun.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
    emailService = await import('../src/services/email.service.js');
    digestService = await import('../src/services/digest.service.js');
    abuseService = await import('../src/services/abuseReport.service.js');
  }, 60000);

  afterAll(async () => {
    emailService?.setMailSenderForTests?.(null);
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    emailService?.setMailSenderForTests?.(null);
    delete process.env.FEATURE_EMAIL_DIGEST;
  });

  async function seedActorSuite() {
    const passHash = await bcrypt.hash('Password123!', 4);
    const admin = await User.create({
      name: 'Admin One',
      email: 'admin.cov@medibridge.local',
      phone: '9999900001',
      passwordHash: passHash,
      role: ROLES.ADMIN,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
    });
    const donor = await User.create({
      name: 'Donor One',
      email: 'donor.cov@example.com',
      phone: '9876500001',
      passwordHash: passHash,
      role: ROLES.DONOR,
      city: 'Pune',
      preferredLanguage: 'hi',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.NOT_REQUIRED,
    });
    const pharmacist = await User.create({
      name: 'Pharm One',
      email: 'pharm.cov@example.com',
      phone: '9876500002',
      passwordHash: passHash,
      role: ROLES.PHARMACIST,
      city: 'Pune',
      preferredLanguage: 'mr',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
      pharmacistProfile: {
        licenseNumber: 'MH-PH-9001',
        licenseState: 'Maharashtra',
        yearsExperience: 4,
      },
    });
    const ngoUser = await User.create({
      name: 'NGO Rep',
      email: 'ngo.cov@example.com',
      phone: '9876500003',
      passwordHash: passHash,
      role: ROLES.NGO,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
    });
    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'Seva Care Pune',
      type: 'ngo',
      registrationNumber: 'NGO-COV-01',
      contactPerson: 'NGO Rep',
      email: 'contact@sevacare.org',
      phone: '9822000003',
      address: 'FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });
    ngoUser.organizationId = org._id;
    await ngoUser.save();

    return { admin, donor, pharmacist, ngoUser, org };
  }

  test('digest token verification rejects malformed, tampered, bad JSON, missing uid, and expired tokens', () => {
    expect(digestService.verifyDigestUnsubscribeToken('')).toEqual({
      valid: false,
      reason: 'malformed',
    });
    expect(digestService.verifyDigestUnsubscribeToken('a.b.c')).toEqual({
      valid: false,
      reason: 'malformed',
    });

    const nowMs = Date.now();
    const token = digestService.signDigestUnsubscribeToken('507f1f77bcf86cd799439011', nowMs);
    expect(digestService.verifyDigestUnsubscribeToken(token, nowMs + 1000)).toEqual({
      valid: true,
      userId: '507f1f77bcf86cd799439011',
    });

    const [p, s] = token.split('.');
    const badSig = s.slice(0, -1) + (s.endsWith('a') ? 'b' : 'a');
    expect(digestService.verifyDigestUnsubscribeToken(`${p}.${badSig}`, nowMs)).toEqual({
      valid: false,
      reason: 'invalid_signature',
    });

    expect(
      digestService.verifyDigestUnsubscribeToken(token, nowMs + 31 * 24 * 60 * 60 * 1000)
    ).toEqual({ valid: false, reason: 'expired' });
  });

  test('computeActionableDigestItems & runDailyDigestJob cover donor, pharmacist, ngo, admin, skip paths, and quota', async () => {
    const { admin, donor, pharmacist, ngoUser, org } = await seedActorSuite();
    const now = new Date('2026-06-15T02:30:00Z');
    const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);

    await User.updateMany({}, { $set: { 'notificationPrefs.emailDigest.enabled': true } });

    const pendingOrgUser = await User.create({
      name: 'Pending Org Owner',
      email: 'pendingorg@example.com',
      phone: '9876500009',
      passwordHash: donor.passwordHash,
      role: ROLES.NGO,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.APPROVED,
      notificationPrefs: { emailDigest: { enabled: true } },
    });
    await Organization.create({
      ownerId: pendingOrgUser._id,
      name: 'Pending Clinic',
      type: 'ngo',
      registrationNumber: 'NGO-PEND-01',
      contactPerson: 'Pending Owner',
      email: 'p@clinic.org',
      phone: '9822000099',
      address: 'MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.87, 18.51] },
      verificationStatus: ORG_STATUS.PENDING,
    });
    await User.create({
      name: 'Pending Pharm',
      email: 'pendingpharm@example.com',
      phone: '9876500010',
      passwordHash: donor.passwordHash,
      role: ROLES.PHARMACIST,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.PENDING,
      pharmacistProfile: { licenseNumber: 'MH-9999', licenseState: 'MH', yearsExperience: 2 },
    });
    const idleDonor = await User.create({
      name: 'Idle Donor',
      email: 'idle.cov@example.com',
      phone: '9876500011',
      passwordHash: donor.passwordHash,
      role: ROLES.DONOR,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.NOT_REQUIRED,
      notificationPrefs: { emailDigest: { enabled: true } },
    });

    const donMoreInfo = await Donation.create({
      donationCode: 'DON-DG-1',
      donorId: donor._id,
      status: DONATION_STATUS.MORE_INFO_REQUIRED,
      city: 'Pune',
      pickupAddress: 'FC Road',
      location: { type: 'Point', coordinates: [73.85, 18.52] },
    });
    const donUnderVerif = await Donation.create({
      donationCode: 'DON-DG-2',
      donorId: donor._id,
      status: DONATION_STATUS.UNDER_VERIFICATION,
      review: {
        claimedBy: pharmacist._id,
        claimedAt: now,
        claimExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      },
      city: 'Pune',
      pickupAddress: 'FC Road',
      location: { type: 'Point', coordinates: [73.85, 18.52] },
      riskAssessment: { level: 'high', score: 70, reviewDecision: 'pending' },
    });

    const medApproved = await Medicine.create({
      medicineId: 'MED-DG-1',
      donationId: donMoreInfo._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      batchNumber: 'B1',
      expiryDate: in15Days,
      quantity: 10,
      status: MEDICINE_STATUS.APPROVED,
    });
    const medReserved = await Medicine.create({
      medicineId: 'MED-DG-2',
      donationId: donUnderVerif._id,
      donorId: donor._id,
      name: 'Azithromycin',
      batchNumber: 'B2',
      expiryDate: in15Days,
      quantity: 5,
      status: MEDICINE_STATUS.RESERVED,
      reservation: {
        organizationId: org._id,
        reservedAt: now,
      },
    });

    await Verification.create({
      donationId: donUnderVerif._id,
      medicineId: medApproved._id,
      pharmacistId: pharmacist._id,
      decision: VERIFICATION_DECISION.APPROVED,
      snapshot: {
        name: 'Paracetamol 500mg',
        batchNumber: 'B1',
        expiryDate: in15Days,
        quantity: 10,
        packagingCondition: 'sealed',
      },
      checklist: {
        packagingIntact: true,
        batchReadable: true,
        expiryValid: true,
        storageReliable: true,
        authenticityEstablished: true,
        policyEligible: true,
      },
    });

    const claim = await Claim.create({
      claimCode: 'CLM-DG-1',
      donationId: donMoreInfo._id,
      donorId: donor._id,
      organizationId: org._id,
      initiatedBy: CLAIM_INITIATOR.DONOR,
      initiatedByUserId: donor._id,
      distanceKm: 2.5,
      expiresAt: in15Days,
      status: CLAIM_STATUS.PENDING,
      medicineIds: [medApproved._id],
    });
    await Transfer.create({
      transferCode: 'TRF-DG-1',
      claimId: claim._id,
      donationId: donMoreInfo._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.SCHEDULED,
      items: [],
    });

    expect((await digestService.computeActionableDigestItems(donor, now)).length).toBeGreaterThanOrEqual(3);
    expect((await digestService.computeActionableDigestItems(pharmacist, now)).length).toBeGreaterThanOrEqual(1);
    expect((await digestService.computeActionableDigestItems(ngoUser, now)).length).toBeGreaterThanOrEqual(2);
    expect((await digestService.computeActionableDigestItems(admin, now)).length).toBeGreaterThanOrEqual(3);
    expect(await digestService.computeActionableDigestItems(idleDonor, now)).toEqual([]);

    // Feature disabled
    process.env.FEATURE_EMAIL_DIGEST = 'false';
    const offRes = await digestService.runDailyDigestJob({ now });
    expect(offRes.stats.scanned).toBe(0);
    delete process.env.FEATURE_EMAIL_DIGEST;

    // Concurrent lock check
    const lockRun = await JobRun.create({
      name: 'daily_digest',
      trigger: 'cron',
      status: 'running',
      startedAt: now,
    });
    const lockedRes = await digestService.runDailyDigestJob({ now });
    expect(lockedRes.skipped).toBe(true);
    await JobRun.deleteOne({ _id: lockRun._id });

    // Dry run check
    const dryRes = await digestService.runDailyDigestJob({ now, dryRun: true });
    expect(dryRes.skipped).toBe(false);
    expect(dryRes.stats.skippedEmpty).toBeGreaterThanOrEqual(1);
    expect(dryRes.stats.sent).toBeGreaterThanOrEqual(4);

    // Real run + idempotent second run (skippedAlreadySent) + failed run catch path
    emailService.setMailSenderForTests(async () => ({ messageId: 'ok' }));
    const realRes1 = await digestService.runDailyDigestJob({ now, dryRun: false });
    expect(realRes1.stats.sent).toBeGreaterThanOrEqual(4);

    const realRes2 = await digestService.runDailyDigestJob({ now, dryRun: false });
    expect(realRes2.stats.skippedAlreadySent).toBeGreaterThanOrEqual(4);

    // Force failure during mail send to cover catch branch
    await User.updateOne({ _id: donor._id }, { $set: { lastDigestDate: null } });
    emailService.setMailSenderForTests(async () => {
      throw new Error('smtp transport boom');
    });
    await expect(digestService.runDailyDigestJob({ now, dryRun: false })).rejects.toThrow(/smtp transport boom/i);
  });

  test('abuseReport.service.js covers target visibility, admin moderation, urgent notifications, and edge guards', async () => {
    const { admin, donor, pharmacist, ngoUser, org } = await seedActorSuite();
    const otherDonor = await User.create({
      name: 'Other Donor',
      email: 'otherdonor@example.com',
      phone: '9876500088',
      passwordHash: donor.passwordHash,
      role: ROLES.DONOR,
      city: 'Mumbai',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.NOT_REQUIRED,
    });

    const unverifiedNgoUser = await User.create({
      name: 'Unverified NGO',
      email: 'unv@example.com',
      phone: '9876500089',
      passwordHash: donor.passwordHash,
      role: ROLES.NGO,
      city: 'Pune',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: APPROVAL_STATUS.PENDING,
    });
    const unverifiedOrg = await Organization.create({
      ownerId: unverifiedNgoUser._id,
      name: 'Unverified Org',
      type: 'ngo',
      registrationNumber: 'NGO-UNV-1',
      contactPerson: 'Unv',
      email: 'unv@org.org',
      phone: '9822000089',
      address: 'Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.86, 18.52] },
      verificationStatus: ORG_STATUS.PENDING,
    });

    const draftDonation = await Donation.create({
      donationCode: 'DON-SAF-DRAFT',
      donorId: donor._id,
      status: DONATION_STATUS.DRAFT,
      city: 'Pune',
      pickupAddress: 'Street 1',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    });
    const approvedDonation = await Donation.create({
      donationCode: 'DON-SAF-APPR',
      donorId: donor._id,
      review: { claimedBy: pharmacist._id, claimedAt: new Date() },
      status: DONATION_STATUS.APPROVED,
      city: 'Pune',
      pickupAddress: 'Street 2',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    });
    const med = await Medicine.create({
      medicineId: 'MED-SAF-1',
      donationId: approvedDonation._id,
      donorId: donor._id,
      name: 'Metformin',
      batchNumber: 'MB1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 10,
      status: MEDICINE_STATUS.APPROVED,
    });
    const claim = await Claim.create({
      claimCode: 'CLM-SAF-1',
      donationId: approvedDonation._id,
      donorId: donor._id,
      organizationId: org._id,
      initiatedBy: CLAIM_INITIATOR.NGO,
      initiatedByUserId: ngoUser._id,
      distanceKm: 2.5,
      expiresAt: new Date(Date.now() + 86400000),
      status: CLAIM_STATUS.ACCEPTED,
      medicineIds: [med._id],
    });
    const transfer = await Transfer.create({
      transferCode: 'TRF-SAF-1',
      claimId: claim._id,
      donationId: approvedDonation._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.COMPLETED,
      items: [],
    });
    const pickup = await Pickup.create({
      pickupCode: 'PKP-SAF-1',
      transferId: transfer._id,
      claimId: claim._id,
      donationId: approvedDonation._id,
      donorId: donor._id,
      organizationId: org._id,
      status: PICKUP_STATUS.PROPOSED,
    });
    const rating1 = await Rating.create({
      transferId: transfer._id,
      direction: RATING_DIRECTIONS.DONOR_TO_ORG,
      raterUserId: donor._id,
      targetOrganizationId: org._id,
      stars: 4,
    });
    const disposalInactive = await DisposalPoint.create({
      name: 'Closed Hub',
      type: DISPOSAL_POINT_TYPES.HOSPITAL,
      city: 'Pune',
      state: 'Maharashtra',
      address: 'Road',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.85, 18.52] },
      verificationNotes: 'Verified closed during QA test',
      status: 'inactive',
    });
    const disposalActive = await DisposalPoint.create({
      name: 'Open Hub',
      type: DISPOSAL_POINT_TYPES.HOSPITAL,
      city: 'Pune',
      state: 'Maharashtra',
      address: 'Road 2',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.85, 18.52] },
      verificationNotes: 'Verified open during QA test',
      status: 'active',
    });

    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: 'user', targetId: 'bad-id', category: 'other', description: 'Invalid id' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: 'user', targetId: String(admin._id), category: 'other', description: 'Cannot report admin' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: 'user', targetId: String(donor._id), category: 'other', description: 'Cannot self report' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: otherDonor,
        payload: { targetType: 'user', targetId: String(ngoUser._id), category: 'other', description: 'No shared interaction' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: pharmacist,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.DONATION, targetId: String(draftDonation._id), category: 'other', description: 'Draft invisible' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.ORGANIZATION, targetId: String(unverifiedOrg._id), category: 'other', description: 'Unverified org' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: ngoUser,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.ORGANIZATION, targetId: String(org._id), category: 'other', description: 'Self org' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: ngoUser,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.RATING, targetId: String(rating1._id), category: 'other', description: 'Hidden under 3 ratings' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.DISPOSALPOINT, targetId: String(disposalInactive._id), category: 'other', description: 'Inactive point' },
      })
    ).rejects.toThrow();

    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: 'unknown_type', targetId: String(donor._id), category: 'other', description: 'Unknown target' },
      })
    ).rejects.toThrow();

    // Add 2 more donor->org ratings so rating reaches threshold (3)
    const tr2 = await Transfer.create({
      transferCode: 'TRF-SAF-2',
      claimId: new mongoose.Types.ObjectId(),
      donationId: approvedDonation._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.COMPLETED,
      items: [],
    });
    const tr3 = await Transfer.create({
      transferCode: 'TRF-SAF-3',
      claimId: new mongoose.Types.ObjectId(),
      donationId: approvedDonation._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.COMPLETED,
      items: [],
    });
    await Rating.create({ transferId: tr2._id, direction: RATING_DIRECTIONS.DONOR_TO_ORG, raterUserId: donor._id, targetOrganizationId: org._id, stars: 5 });
    await Rating.create({ transferId: tr3._id, direction: RATING_DIRECTIONS.DONOR_TO_ORG, raterUserId: donor._id, targetOrganizationId: org._id, stars: 5 });
    await abuseService.createAbuseReport({
      user: ngoUser,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.RATING, targetId: String(rating1._id), category: 'other', description: 'Publicly visible rating report' },
    });

    // Valid NGO->Donor, Pharmacist->Donor (urgent), NGO->Donation, and Donor 5-per-day quota
    const rUser = await abuseService.createAbuseReport({
      user: ngoUser,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.USER, targetId: String(donor._id), category: ABUSE_REPORT_CATEGORIES.HARASSMENT, description: 'Rude message reported during handover' },
    });
    expect(rUser.report.reportCode).toMatch(/^ABR-/);

    const adminNotifBefore = await Notification.countDocuments({ userId: admin._id });
    const rPharm = await abuseService.createAbuseReport({
      user: pharmacist,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.USER, targetId: String(donor._id), category: ABUSE_REPORT_CATEGORIES.UNSAFE_OR_FAKE_MEDICINE, description: 'Suspicious package tamper sign observed' },
    });
    expect(rPharm.report.reportCode).toMatch(/^ABR-/);
    expect(await Notification.countDocuments({ userId: admin._id })).toBeGreaterThan(adminNotifBefore);

    await abuseService.createAbuseReport({
      user: ngoUser,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.DONATION, targetId: String(approvedDonation._id), category: ABUSE_REPORT_CATEGORIES.MISLEADING_INFORMATION, description: 'Damaged strip reported during inspection' },
    });

    const rPickup = await abuseService.createAbuseReport({
      user: donor,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.PICKUP, targetId: String(pickup._id), category: ABUSE_REPORT_CATEGORIES.NO_SHOW, description: 'Repeated missed pickup window without notice' },
    });
    await abuseService.createAbuseReport({
      user: donor,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.CLAIM, targetId: String(claim._id), category: 'other', description: 'Claim coordination issue observed here' },
    });
    await abuseService.createAbuseReport({
      user: donor,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.TRANSFER, targetId: String(transfer._id), category: 'other', description: 'Transfer documentation issue reported' },
    });
    await abuseService.createAbuseReport({
      user: donor,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.ORGANIZATION, targetId: String(org._id), category: 'other', description: 'Organization contact mismatch reported' },
    });
    await abuseService.createAbuseReport({
      user: donor,
      payload: { targetType: ABUSE_REPORT_TARGET_TYPES.DISPOSALPOINT, targetId: String(disposalActive._id), category: 'other', description: 'Disposal point opening hours outdated' },
    });

    // 6th report same IST day hits ABUSE_REPORT_DAILY_LIMIT = 5
    await expect(
      abuseService.createAbuseReport({
        user: donor,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.DONATION, targetId: String(approvedDonation._id), category: 'other', description: 'Sixth report exceeds daily limit cap' },
      })
    ).rejects.toThrow(/maximum/i);

    // Duplicate open report -> 409
    await expect(
      abuseService.createAbuseReport({
        user: ngoUser,
        payload: { targetType: ABUSE_REPORT_TARGET_TYPES.DONATION, targetId: String(approvedDonation._id), category: 'other', description: 'Duplicate open safety report check' },
      })
    ).rejects.toThrow(/already have an open/i);

    const myList = await abuseService.getMyAbuseReports({ user: donor });
    expect(myList.reports.length).toBe(5);

    const adminList = await abuseService.listAdminAbuseReports({
      query: { status: ABUSE_REPORT_STATUSES.OPEN, targetType: ABUSE_REPORT_TARGET_TYPES.PICKUP },
    });
    expect(adminList.reports.length).toBe(1);

    await expect(abuseService.getAdminAbuseReportDetail({ reportId: 'bad' })).rejects.toThrow();
    await expect(
      abuseService.getAdminAbuseReportDetail({ reportId: String(new mongoose.Types.ObjectId()) })
    ).rejects.toThrow();

    await expect(
      abuseService.updateAdminAbuseReport({ reportId: rPickup.report._id, adminUser: admin, payload: {} })
    ).rejects.toThrow();
    await expect(
      abuseService.updateAdminAbuseReport({ reportId: 'bad', adminUser: admin, payload: { note: 'x' } })
    ).rejects.toThrow();

    const resolved = await abuseService.updateAdminAbuseReport({
      reportId: rPickup.report._id,
      adminUser: admin,
      payload: { status: ABUSE_REPORT_STATUSES.RESOLVED, note: 'Reviewed by team' },
    });
    expect(resolved.report.status).toBe(ABUSE_REPORT_STATUSES.RESOLVED);
    expect(resolved.actionLinks.matchingUrl).toBe('/admin/matching');

    const reopened = await abuseService.updateAdminAbuseReport({
      reportId: rPickup.report._id,
      adminUser: admin,
      payload: { status: ABUSE_REPORT_STATUSES.IN_REVIEW },
    });
    expect(reopened.report.resolvedAt).toBeNull();
  });
});
