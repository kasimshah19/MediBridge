import mongoose from 'mongoose';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import { AUDIT_ACTIONS } from '../src/config/constants.js';
import verificationRoutes from '../src/routes/verification.routes.js';
import { assistAuditLimiter } from '../src/config/rateLimits.js';

describe('AI Assist Pack Part 4: Pharmacist Verification Assist Audit & Feature Flag', () => {
  let app;
  let User;
  let AuditLog;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part4_778899';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: AuditLog } = await import('../src/models/AuditLog.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({
    role = 'pharmacist',
    email,
    approvalStatus = 'approved',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name: `Test ${role}`,
      firstName: role === 'pharmacist' ? 'Priya' : 'User',
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus,
      city: 'Pune',
      phone: '9876543210',
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, cookies: [`mb_token=${token}`] };
  }

  it('wires POST /assist-used with rate limiter and strict approved-pharmacist RBAC', async () => {
    const routeLayer = verificationRoutes.stack.find(
      (layer) => layer.route?.path === '/assist-used' && layer.route?.methods?.post
    );
    expect(routeLayer).toBeDefined();
    expect(routeLayer.route.stack.some((s) => s.handle === assistAuditLimiter)).toBe(true);

    const fakeDonationId = new mongoose.Types.ObjectId().toString();

    const unauth = await request(app)
      .post('/api/verification/assist-used')
      .send({ donationId: fakeDonationId });
    expect(unauth.status).toBe(401);

    const { cookies: donorCookies } = await createSignedInUser({
      role: 'donor',
      email: 'donor-assist@example.com',
      approvalStatus: 'not_required',
    });
    const donorRes = await request(app)
      .post('/api/verification/assist-used')
      .set('Cookie', donorCookies)
      .send({ donationId: fakeDonationId });
    expect(donorRes.status).toBe(403);

    const { cookies: pendingPharmCookies } = await createSignedInUser({
      role: 'pharmacist',
      email: 'pending-pharm@example.com',
      approvalStatus: 'pending',
    });
    const pendingRes = await request(app)
      .post('/api/verification/assist-used')
      .set('Cookie', pendingPharmCookies)
      .send({ donationId: fakeDonationId });
    expect(pendingRes.status).toBe(403);
  });

  it('logs VERIFICATION_ASSIST_USED counts only (no OCR contents) and respects FEATURE_PHARMACIST_ASSIST', async () => {
    const { user: pharmacist, cookies: pharmCookies } = await createSignedInUser({
      role: 'pharmacist',
      email: 'approved-pharm@example.com',
      approvalStatus: 'approved',
    });
    const fakeDonationId = new mongoose.Types.ObjectId().toString();

    const invalidRes = await request(app)
      .post('/api/verification/assist-used')
      .set('Cookie', pharmCookies)
      .send({ donationId: 'not-an-object-id' });
    expect(invalidRes.status).toBe(400);

    const okRes = await request(app)
      .post('/api/verification/assist-used')
      .set('Cookie', pharmCookies)
      .send({
        donationId: fakeDonationId,
        photoCount: 3,
        extraSecretText: 'SHOULD_BE_IGNORED',
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.logged).toBe(true);

    const logDoc = await AuditLog.findOne({
      userId: pharmacist._id,
      action: AUDIT_ACTIONS.VERIFICATION_ASSIST_USED,
    }).lean();
    expect(logDoc).toBeTruthy();
    expect(String(logDoc.meta.donationId)).toBe(fakeDonationId);
    expect(logDoc.meta.photoCount).toBe(3);
    expect(logDoc.meta.extraSecretText).toBeUndefined();

    // Flag off returns 404
    const prevFlag = env.FEATURE_PHARMACIST_ASSIST;
    env.FEATURE_PHARMACIST_ASSIST = false;
    try {
      const offRes = await request(app)
        .post('/api/verification/assist-used')
        .set('Cookie', pharmCookies)
        .send({ donationId: fakeDonationId, photoCount: 1 });
      expect(offRes.status).toBe(404);
    } finally {
      env.FEATURE_PHARMACIST_ASSIST = prevFlag;
    }
  });
});
