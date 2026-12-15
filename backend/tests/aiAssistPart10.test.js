import fs from 'node:fs';
import express from 'express';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import {
  ROLES,
  DONATION_STATUS,
  MEDICINE_STATUS,
  TRANSFER_STATUS,
  TRANSFER_ITEM_STATUS,
  SCREENING_CODES,
  REJECTION_REASON_CODES,
  RECEIPT_REJECTION_CODES,
  ORG_STATUS,
} from '../src/config/constants.js';
import { matchHelpIntent, normalizeHelpText } from '../src/utils/helpMatcher.js';
import { helpAskLimiter, createLimiter } from '../src/config/rateLimits.js';
import helpRoutes from '../src/routes/help.routes.js';

const HELP_INTENTS_DATA = JSON.parse(
  fs.readFileSync(new URL('../src/data/helpIntents.json', import.meta.url), 'utf8')
);

describe('AI Assist Pack Part 10: Rule-Based Help Assistant (No LLM)', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Verification;
  let Transfer;
  let HelpStat;
  let AuditLog;
  let Notification;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part10_778899';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Verification } = await import('../src/models/Verification.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: HelpStat } = await import('../src/models/HelpStat.js'));
    ({ default: AuditLog } = await import('../src/models/AuditLog.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({
    role = ROLES.DONOR,
    email,
    approvalStatus = 'not_required',
    language = 'en',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password@123', 4);
    const user = await User.create({
      name: `Test ${role}`,
      firstName: 'Test',
      email,
      passwordHash,
      role,
      approvalStatus,
      accountStatus: 'active',
      isEmailVerified: true,
      phone: '9876543210',
      city: 'Mumbai',
      state: 'Maharashtra',
      language,
    });

    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, token };
  }

  it('pure matcher resolves en/hi/mr intents including typos, enforces medical & emergency guardrails, and respects roles', () => {
    expect(normalizeHelpText('Why was १२ rejected?!')).toBe('why was 12 rejected');

    expect(
      matchHelpIntent({
        text: 'y was my donatin rejectd',
        role: 'donor',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('why_rejected');

    expect(
      matchHelpIntent({
        text: 'मेरा दान अस्वीकृत क्यों हुआ',
        role: 'donor',
        language: 'hi',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('why_rejected');

    expect(
      matchHelpIntent({
        text: 'माझ्या देणगीची स्थिती काय आहे',
        role: 'donor',
        language: 'mr',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('status_check');

    expect(
      matchHelpIntent({
        text: 'generat qr pass',
        role: 'donor',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('faq_qr_handover');

    // Medical advice guardrail
    expect(
      matchHelpIntent({
        text: 'how many mg dosage can i take for fever',
        role: 'donor',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('safety_medical_redirect');

    // Emergency guardrail overrides everything
    expect(
      matchHelpIntent({
        text: 'patient unconscious chest pain overdose emergency',
        role: 'donor',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('safety_emergency');

    // Role isolation for NGO FAQ
    expect(
      matchHelpIntent({
        text: 'how to scan handover qr',
        role: 'ngo',
        intentsData: HELP_INTENTS_DATA,
      }).intent
    ).toBe('faq_ngo_handover_scan');

    // Unknown fallback offers top 3 FAQs
    const unknown = matchHelpIntent({
      text: 'zxqv completely unrelated pineapple rocketship',
      role: 'donor',
      intentsData: HELP_INTENTS_DATA,
    });
    expect(unknown.intent).toBe('unknown');
    expect(unknown.topSuggestions.length).toBeLessThanOrEqual(3);
    expect(unknown.topSuggestions.length).toBeGreaterThan(0);
  });

  it('explains donor own stored screening, pharmacist, and receipt rejection codes, enforces strict own-data isolation, and never stores query text', async () => {
    const { user: donorA, token: tokenA } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'donor-a@help.test',
    });
    const { user: donorB } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'donor-b@help.test',
    });
    const { Types } = await import('mongoose');

    // Donor B has a secret rejected donation that User A MUST NEVER read
    const donB = await Donation.create({
      donationCode: 'DON-2026-SECRETB',
      donorId: donorB._id,
      status: DONATION_STATUS.REJECTED,
      pickupAddress: { line1: 'Road B', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543219',
    });
    await Medicine.create({
      donationId: donB._id,
      donorId: donorB._id,
      name: 'UserBPrivateMedicine999',
      batchNumber: 'PRIVB1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      status: MEDICINE_STATUS.REJECTED,
      screening: {
        status: 'rejected',
        reasons: [{ code: SCREENING_CODES.CONTROLLED_SUBSTANCE, message: 'Controlled narcotic' }],
      },
    });

    // Donor A has rejections across auto_screening, pharmacist, and handover receipt
    const donA = await Donation.create({
      donationCode: 'DON-2026-OWN01',
      donorId: donorA._id,
      status: DONATION_STATUS.MATCHED,
      pickupAddress: { line1: 'Road A', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876543210',
    });
    const medScreen = await Medicine.create({
      donationId: donA._id,
      donorId: donorA._id,
      name: 'ShortShelfMed',
      batchNumber: 'SH1',
      expiryDate: new Date(Date.now() + 20 * 86400000),
      quantity: 1,
      unit: 'strip',
      medicineType: 'tablet',
      status: MEDICINE_STATUS.REJECTED,
      screening: {
        status: 'rejected',
        reasons: [{ code: SCREENING_CODES.SHELF_LIFE_TOO_SHORT, message: 'Remaining shelf life too short' }],
      },
    });
    const medPharm = await Medicine.create({
      donationId: donA._id,
      donorId: donorA._id,
      name: 'OpenedStripMed',
      batchNumber: 'OP1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 1,
      unit: 'strip',
      medicineType: 'tablet',
      status: MEDICINE_STATUS.REJECTED,
      rejectionReasonText: 'Blister torn at corner',
    });
    await Verification.create({
      medicineId: medPharm._id,
      donationId: donA._id,
      pharmacistId: new Types.ObjectId(),
      decision: 'rejected',
      reasonCode: REJECTION_REASON_CODES.PACKAGING_COMPROMISED,
      reason: 'Blister torn at corner',
      snapshot: {
        name: medPharm.name,
        batchNumber: medPharm.batchNumber,
        expiryDate: medPharm.expiryDate,
        quantity: medPharm.quantity,
        packagingCondition: medPharm.packagingCondition,
      },
      round: 1,
      verifiedAt: new Date(),
    });
    const org = await Organization.create({
      ownerId: new Types.ObjectId(),
      contactPerson: 'Org Lead',
      name: 'Help Org',
      type: 'ngo',
      registrationNumber: 'NGO-HELP-1',
      address: 'Fort',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      email: 'org@help.test',
      phone: '9876543212',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });
    const trA = await Transfer.create({
      transferCode: 'TRF-2026-HELP1',
      claimId: new Types.ObjectId(),
      donationId: donA._id,
      donorId: donorA._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.PARTIALLY_COMPLETED,
      items: [
        {
          medicineId: medPharm._id,
          medicineCode: 'MED-2026-OP1',
          snapshot: {
            name: 'OpenedStripMed',
            batchNumber: 'OP1',
            expiryDate: new Date(Date.now() + 200 * 86400000),
            quantity: 1,
            unit: 'strip',
          },
          status: TRANSFER_ITEM_STATUS.REJECTED,
          reasonCode: RECEIPT_REJECTION_CODES.BATCH_MISMATCH,
          note: 'Physical pack showed B99',
        },
      ],
    });

    // 1. Rejection explanation uses User A's own stored reason codes only
    const secretProbeText = 'Why was my donation rejected? SECRET_QUERY_TEXT_8812';
    const rejRes = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: secretProbeText });

    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.intent).toBe('why_rejected');
    expect(rejRes.body.data.disclaimer).toContain('not medical advice');
    const serialized = JSON.stringify(rejRes.body.data);
    expect(serialized).toContain('SHELF_LIFE_TOO_SHORT');
    expect(serialized).toContain('PACKAGING_COMPROMISED');
    expect(serialized).toContain('BATCH_MISMATCH');
    expect(serialized).toContain('DON-2026-OWN01');
    expect(serialized).not.toContain('DON-2026-SECRETB');
    expect(serialized).not.toContain('UserBPrivateMedicine999');

    // 2. Trying to spoof donorB's donationId via context NEVER leaks donorB data
    const spoofRes = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        text: 'what is the status of my donation',
        context: { donationId: donB._id.toString() },
      });
    expect(spoofRes.status).toBe(200);
    expect(JSON.stringify(spoofRes.body.data)).not.toContain('DON-2026-SECRETB');
    expect(JSON.stringify(spoofRes.body.data)).not.toContain('UserBPrivateMedicine999');

    // 3. No message text stored anywhere in DB (HelpStat, AuditLog, Notification)
    const [statsDocs, auditDocs, notifDocs] = await Promise.all([
      HelpStat.find().lean(),
      AuditLog.find().lean(),
      Notification.find().lean(),
    ]);
    expect(statsDocs.length).toBeGreaterThan(0);
    const dbDump = JSON.stringify({ statsDocs, auditDocs, notifDocs });
    expect(dbDump).not.toContain('SECRET_QUERY_TEXT_8812');

    // 4. Status query returns donorA's real donation status + QR handover action
    const statusRes = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'status of my handover and donation' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.intent).toBe('status_check');
    expect(JSON.stringify(statusRes.body.data)).toContain('DON-2026-OWN01');
    expect(statusRes.body.data.actions.some((a) => a.route === `/donor/handovers/${trA._id}`)).toBe(true);
  });

  it('handles medical redirect, emergency 112, unknown FAQ + report link, feedback counters, admin stats RBAC, rate limiters & feature flag', async () => {
    const { token: donorToken } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'donor-guard@help.test',
    });
    const { token: adminToken } = await createSignedInUser({
      role: ROLES.ADMIN,
      email: 'admin-guard@help.test',
    });

    // Medical guardrail
    const medRes = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ text: 'Is it safe to take two tablets for headache?' });
    expect(medRes.status).toBe(200);
    expect(medRes.body.data.intent).toBe('safety_medical_redirect');
    expect(JSON.stringify(medRes.body.data.answerBlocks)).toMatch(/pharmacist or doctor/i);

    // Emergency guardrail
    const emgRes = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ text: 'Help my friend took an overdose emergency' });
    expect(emgRes.status).toBe(200);
    expect(emgRes.body.data.intent).toBe('safety_emergency');
    expect(JSON.stringify(emgRes.body.data)).toContain('112');

    // Unknown fallback + feedback + admin stats
    const unkRes = await request(app)
      .post('/api/help/ask')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ text: 'qwerty pineapple astronomy submarine' });
    expect(unkRes.status).toBe(200);
    expect(unkRes.body.data.intent).toBe('unknown');
    expect(unkRes.body.data.topSuggestions.length).toBeGreaterThan(0);
    expect(unkRes.body.data.actions.some((a) => a.id === 'contact_admin')).toBe(true);

    const fbRes = await request(app)
      .post('/api/help/feedback')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ intentId: 'faq_donate', helpful: true });
    expect(fbRes.status).toBe(200);
    expect(fbRes.body.data.recorded).toBe(true);

    // Donor blocked from admin help stats
    const donorAdminStats = await request(app)
      .get('/api/admin/help/stats')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(donorAdminStats.status).toBe(403);

    const adminStats = await request(app)
      .get('/api/admin/help/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminStats.status).toBe(200);
    expect(adminStats.body.data.totalAsks).toBe(3);
    expect(adminStats.body.data.unansweredCount).toBe(1);
    expect(adminStats.body.data.helpfulRatioPct).toBe(100);
    expect(JSON.stringify(adminStats.body.data)).not.toContain('qwerty pineapple astronomy');

    // Verify rate limiter middleware is mounted cleanly on help routes and enforces 429 when active
    const askLayer = helpRoutes.stack.find((l) => l.route?.path === '/ask');
    const fbLayer = helpRoutes.stack.find((l) => l.route?.path === '/feedback');
    expect(askLayer?.route?.stack?.some((s) => s.handle === helpAskLimiter)).toBe(true);
    expect(fbLayer?.route?.stack?.some((s) => s.handle === helpAskLimiter)).toBe(true);

    const rateApp = express();
    rateApp.post(
      '/limited-help',
      createLimiter({ windowMs: 60000, max: 2, skip: () => false }),
      (_req, res) => res.status(200).json({ ok: true })
    );
    await request(rateApp).post('/limited-help').expect(200);
    await request(rateApp).post('/limited-help').expect(200);
    await request(rateApp).post('/limited-help').expect(429);

    // Feature flag off -> 404
    const prevFlag = env.FEATURE_HELP_ASSISTANT;
    env.FEATURE_HELP_ASSISTANT = false;
    try {
      const offAsk = await request(app)
        .post('/api/help/ask')
        .set('Authorization', `Bearer ${donorToken}`)
        .send({ text: 'how do i donate' });
      expect(offAsk.status).toBe(404);

      const offStats = await request(app)
        .get('/api/admin/help/stats')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(offStats.status).toBe(404);
    } finally {
      env.FEATURE_HELP_ASSISTANT = prevFlag;
    }
  });
});
