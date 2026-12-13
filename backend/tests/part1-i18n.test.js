import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';

describe('Part 1 Backend: preferredLanguage, Machine Error Codes & en/hi/mr Email Templates', () => {
  let app;
  let User;
  let renderTransactionalEmail;
  let notify;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part1_i18n_tests_12345';
    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ renderTransactionalEmail } = await import('../src/services/email.service.js'));
    ({ notify } = await import('../src/services/notification.service.js'));
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  test('validates preferredLanguage across register, GET /auth/me, and PATCH /users/me', async () => {
    // Reject unsupported language on register
    const badReg = await request(app).post('/api/auth/register').send({
      name: 'Ravi Patil',
      email: 'ravi.badlang@example.com',
      phone: '9876501234',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Pune',
      preferredLanguage: 'fr',
    });
    expect(badReg.status).toBe(400);
    expect(badReg.body.code).toBe('VALIDATION_ERROR');
    expect(badReg.body.errors[0].code).toBe('VALIDATION_ERROR');

    // Register with Marathi ('mr')
    const okReg = await request(app).post('/api/auth/register').send({
      name: 'Ravi Patil',
      email: 'ravi.mr@example.com',
      phone: '9876501234',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Pune',
      preferredLanguage: 'mr',
    });
    expect(okReg.status).toBe(201);
    expect(okReg.body.data.user.preferredLanguage).toBe('mr');
    const token = okReg.body.data.token;

    // GET /auth/me returns preferredLanguage
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.preferredLanguage).toBe('mr');

    // PATCH /users/me updates to Hindi ('hi')
    const patchRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferredLanguage: 'hi' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.preferredLanguage).toBe('hi');

    // Invalid language on PATCH /users/me rejected with VALIDATION_ERROR
    const badPatch = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferredLanguage: 'de' });
    expect(badPatch.status).toBe(400);
    expect(badPatch.body.code).toBe('VALIDATION_ERROR');
  });

  test('every error response includes a stable machine error code and error.code object', async () => {
    // 1. 404 Route Not Found
    const notFound = await request(app).get('/api/does-not-exist-part1');
    expect(notFound.status).toBe(404);
    expect(notFound.body.code).toBe('NOT_FOUND');
    expect(notFound.body.error.code).toBe('NOT_FOUND');

    // 2. 401 Invalid credentials
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'Password123!',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(badLogin.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');

    // 3. 409 Duplicate email
    const existing = await User.create({
      name: 'Existing User',
      email: 'dup.code@example.com',
      phone: '9876502222',
      passwordHash: await bcrypt.hash('Password123!', 10),
      role: 'donor',
      city: 'Mumbai',
      preferredLanguage: 'hi',
    });
    const dupReg = await request(app).post('/api/auth/register').send({
      name: 'Other User',
      email: 'dup.code@example.com',
      phone: '9876503333',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Mumbai',
    });
    expect(dupReg.status).toBe(409);
    expect(dupReg.body.code).toBe('AUTH_EMAIL_EXISTS');

    // 4. 400 Invalid Mongo ObjectId (CastError)
    const token = jwt.sign(
      { id: existing._id.toString(), role: 'donor', tokenVersion: 0 },
      process.env.JWT_SECRET
    );
    const badIdRes = await request(app)
      .get('/api/donations/not-an-object-id')
      .set('Authorization', `Bearer ${token}`);
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.code).toBe('INVALID_ID');

    // 5. 403 Blocked account
    await User.updateOne({ _id: existing._id }, { accountStatus: 'blocked' });
    const blockedLogin = await request(app).post('/api/auth/login').send({
      email: 'dup.code@example.com',
      password: 'Password123!',
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('ACCOUNT_BLOCKED');
  });

  test('renders all 9 transactional email templates in en, hi, and mr cleanly', () => {
    const templates = [
      ['passwordReset', { name: 'Ramesh', resetToken: 'abc' }],
      ['orgVerified', { name: 'Meera', orgName: 'Seva Trust' }],
      ['orgRejected', { name: 'Meera', orgName: 'Seva Trust', note: 'Clearer certificate needed' }],
      ['userApproved', { name: 'Dr. Joshi', role: 'pharmacist' }],
      ['userRejected', { name: 'Dr. Joshi', role: 'pharmacist', note: 'License expired' }],
      ['expiryAlert', { name: 'Anita', count: 2, type: 'warning' }],
      ['verificationDecision', { name: 'Anita', donationCode: 'DON-2026-01', donationId: '1', approvedCount: 2, rejectedCount: 1 }],
      ['verificationMoreInfo', { name: 'Anita', donationCode: 'DON-2026-01', donationId: '1', medicineName: 'Dolo 650', question: 'Confirm batch' }],
      ['accountStatusChanged', { name: 'Anita', action: 'suspend', reason: 'Review' }],
    ];

    for (const [key, params] of templates) {
      const rendered = {
        en: renderTransactionalEmail(key, params, 'en'),
        hi: renderTransactionalEmail(key, params, 'hi'),
        mr: renderTransactionalEmail(key, params, 'mr'),
      };

      expect(rendered.en.html).toContain('<html lang="en">');
      expect(rendered.hi.html).toContain('<html lang="hi">');
      expect(rendered.mr.html).toContain('<html lang="mr">');

      expect(rendered.hi.subject).not.toBe(rendered.en.subject);
      expect(rendered.mr.subject).not.toBe(rendered.en.subject);
      expect(rendered.hi.html).toMatch(/[\u0900-\u097F]/);
      expect(rendered.mr.html).toMatch(/[\u0900-\u097F]/);
      expect({
        enSubject: rendered.en.subject,
        hiSubject: rendered.hi.subject,
        mrSubject: rendered.mr.subject,
      }).toMatchSnapshot(`${key}-subjects`);
    }
  });

  test('notify stores i18n payload cleanly alongside English fallback for client rendering', async () => {
    const user = await User.create({
      name: 'Sita',
      email: 'sita@example.com',
      phone: '9876504444',
      passwordHash: await bcrypt.hash('Pass1234!', 10),
      role: 'donor',
      city: 'Nagpur',
      preferredLanguage: 'hi',
    });

    const n = await notify(user._id, {
      type: 'match_accepted',
      i18nKey: 'notifications.matchAccepted',
      params: { claimCode: 'CLM-2026-099', phone: '9999999999' },
      link: '/donor/matches',
    });

    expect(n.title).toBe('Match Accepted! 🎉');
    expect(n.i18n).toEqual({
      key: 'notifications.matchAccepted',
      params: { claimCode: 'CLM-2026-099' },
    });
  });
});
