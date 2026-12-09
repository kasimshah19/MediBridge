import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let getCookieBaseOptions;
let generateToken;
let setAuthCookie;
let clearAuthCookie;

const DAY_SEC = 24 * 60 * 60;

async function createTestUser(overrides = {}) {
  const password = overrides.password || 'StrongPass1!';
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name: overrides.name || 'Remember Donor',
    email: overrides.email || `rem.${Math.random().toString(36).slice(2, 8)}@example.com`,
    phone: overrides.phone || `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash,
    role: overrides.role || 'donor',
    city: 'Mumbai',
    state: 'Maharashtra',
    accountStatus: overrides.accountStatus || 'active',
    approvalStatus: overrides.approvalStatus || 'not_required',
    tokenVersion: overrides.tokenVersion ?? 0,
  });
  return { user, password };
}

function findMbCookie(setCookieHeaders = []) {
  return setCookieHeaders.find((c) => c.startsWith('mb_token='));
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  env = (await import('../../src/config/env.js')).default;
  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  ({
    getCookieBaseOptions,
    generateToken,
    setAuthCookie,
    clearAuthCookie,
  } = await import('../../src/utils/token.js'));
  app = (await import('../../src/app.js')).default;
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Remember Me (30-day persistence, session cookies, sliding renewal & revocation)', () => {
  it('returns rememberMeDays in GET /api/public/config and production cookie helper enforces SameSite=lax, Secure=true, no Domain', () => {
    const prevNodeEnv = env.NODE_ENV;
    env.NODE_ENV = 'production';
    const prodOpts = getCookieBaseOptions();
    env.NODE_ENV = prevNodeEnv;

    expect(prodOpts).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(prodOpts.domain).toBeUndefined();
  });

  it('GET /api/public/config exposes rememberMeDays=30', async () => {
    const res = await request(app).get('/api/public/config');
    expect(res.status).toBe(200);
    expect(res.body.data.rememberMeDays).toBe(30);
  });

  it('login with rememberMe=true sets persistent 30d cookie & JWT with rm=true and ignores JWT_EXPIRES_IN', async () => {
    const { user, password } = await createTestUser();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password, rememberMe: true });

    expect(res.status).toBe(200);
    expect(res.body.data.rememberMe).toBe(true);
    expect(res.body.data.sessionExpiresAt).toBeTruthy();

    const mbCookie = findMbCookie(res.headers['set-cookie']);
    expect(mbCookie).toBeDefined();
    expect(mbCookie).toMatch(/Max-Age=2592000/i);
    expect(mbCookie).toMatch(/Expires=/i);
    expect(mbCookie).toMatch(/HttpOnly/i);
    expect(mbCookie).toMatch(/Path=\//i);
    expect(mbCookie).toMatch(/SameSite=Lax/i);
    expect(mbCookie).not.toMatch(/Domain=/i);

    const decoded = jwt.decode(res.body.data.token);
    expect(decoded.rm).toBe(true);
    expect(decoded.exp - decoded.iat).toBe(30 * DAY_SEC);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [mbCookie.split(';')[0]]);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.rememberMe).toBe(true);
    expect(meRes.body.data.sessionExpiresAt).toBeTruthy();
  });

  it('login with rememberMe=false issues 1d JWT (rm=false) and a true session cookie (no Max-Age or Expires)', async () => {
    const { user, password } = await createTestUser();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password, rememberMe: false });

    expect(res.status).toBe(200);
    expect(res.body.data.rememberMe).toBe(false);

    const mbCookie = findMbCookie(res.headers['set-cookie']);
    expect(mbCookie).toBeDefined();
    expect(mbCookie).not.toMatch(/Max-Age=/i);
    expect(mbCookie).not.toMatch(/Expires=/i);
    expect(mbCookie).toMatch(/HttpOnly/i);
    expect(mbCookie).toMatch(/Path=\//i);
    expect(mbCookie).toMatch(/SameSite=Lax/i);
    expect(mbCookie).not.toMatch(/Domain=/i);

    const decoded = jwt.decode(res.body.data.token);
    expect(decoded.rm).toBe(false);
    expect(decoded.exp - decoded.iat).toBe(DAY_SEC);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [mbCookie.split(';')[0]]);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.rememberMe).toBe(false);
  });

  it('accepts 29-day old rm=true token, rejects 31-day expired rm=true token, and rejects 2-day expired rm=false token', async () => {
    const { user } = await createTestUser();
    const nowSec = Math.floor(Date.now() / 1000);

    // Aged 29 days, 1 day left
    const day29Token = jwt.sign(
      {
        id: user._id,
        tokenVersion: user.tokenVersion,
        rm: true,
        iat: nowSec - 29 * DAY_SEC,
        exp: nowSec + 1 * DAY_SEC,
      },
      env.JWT_SECRET
    );
    const ok29 = await request(app).get('/api/auth/me').set('Cookie', [`mb_token=${day29Token}`]);
    expect(ok29.status).toBe(200);
    expect(ok29.body.data.rememberMe).toBe(true);

    // Aged 31 days, expired 1 day ago
    const day31Token = jwt.sign(
      {
        id: user._id,
        tokenVersion: user.tokenVersion,
        rm: true,
        iat: nowSec - 31 * DAY_SEC,
        exp: nowSec - 1 * DAY_SEC,
      },
      env.JWT_SECRET
    );
    const fail31 = await request(app).get('/api/auth/me').set('Cookie', [`mb_token=${day31Token}`]);
    expect(fail31.status).toBe(401);
    expect(findMbCookie(fail31.headers['set-cookie'])).toBeUndefined();

    // Non-remember token aged 2 days (expired 1 day ago)
    const day2SessionToken = jwt.sign(
      {
        id: user._id,
        tokenVersion: user.tokenVersion,
        rm: false,
        iat: nowSec - 2 * DAY_SEC,
        exp: nowSec - 1 * DAY_SEC,
      },
      env.JWT_SECRET
    );
    const fail2 = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`mb_token=${day2SessionToken}`]);
    expect(fail2.status).toBe(401);
  });

  it('sliding renewal re-issues a fresh 30-day cookie only when rm=true and < 15 days remain (not when > 15d or rm=false or unauthenticated)', async () => {
    const { user } = await createTestUser({ tokenVersion: 2 });
    const nowSec = Math.floor(Date.now() / 1000);

    // 10 days remaining (< 15d threshold) -> should renew!
    const needRenewToken = jwt.sign(
      {
        id: user._id,
        tokenVersion: 2,
        rm: true,
        iat: nowSec - 20 * DAY_SEC,
        exp: nowSec + 10 * DAY_SEC,
      },
      env.JWT_SECRET
    );
    const renewedRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`mb_token=${needRenewToken}`]);
    expect(renewedRes.status).toBe(200);
    const renewedCookie = findMbCookie(renewedRes.headers['set-cookie']);
    expect(renewedCookie).toBeDefined();
    expect(renewedCookie).toMatch(/Max-Age=2592000/i);
    const rawJwt = renewedCookie.split(';')[0].replace('mb_token=', '');
    const decodedFresh = jwt.verify(decodeURIComponent(rawJwt), env.JWT_SECRET);
    expect(decodedFresh.rm).toBe(true);
    expect(decodedFresh.tokenVersion).toBe(2);
    expect(decodedFresh.exp - decodedFresh.iat).toBe(30 * DAY_SEC);

    // 20 days remaining (> 15d threshold) -> NO renewal cookie
    const freshToken = jwt.sign(
      {
        id: user._id,
        tokenVersion: 2,
        rm: true,
        iat: nowSec - 10 * DAY_SEC,
        exp: nowSec + 20 * DAY_SEC,
      },
      env.JWT_SECRET
    );
    const noRenewRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`mb_token=${freshToken}`]);
    expect(noRenewRes.status).toBe(200);
    expect(findMbCookie(noRenewRes.headers['set-cookie'])).toBeUndefined();

    // rm=false with 2 hours remaining -> NO renewal cookie
    const shortSessionToken = jwt.sign(
      {
        id: user._id,
        tokenVersion: 2,
        rm: false,
        iat: nowSec - 22 * 3600,
        exp: nowSec + 2 * 3600,
      },
      env.JWT_SECRET
    );
    const sessionRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`mb_token=${shortSessionToken}`]);
    expect(sessionRes.status).toBe(200);
    expect(findMbCookie(sessionRes.headers['set-cookie'])).toBeUndefined();

    // Tampered token -> rejected 401 and NO renewal cookie
    const tampered = `${freshToken.slice(0, -4)}xxxx`;
    const tamperedRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`mb_token=${tampered}`]);
    expect(tamperedRes.status).toBe(401);
    expect(findMbCookie(tamperedRes.headers['set-cookie'])).toBeUndefined();
  });

  it('suspend/block and password change immediately invalidate even active 30-day remembered tokens, and logout clears cookie with identical base attributes', async () => {
    const { user, password } = await createTestUser();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password, rememberMe: true });
    const cookiePair = findMbCookie(loginRes.headers['set-cookie']).split(';')[0];

    // Change password invalidates existing 30-day token via tokenVersion + passwordChangedAt
    const chgRes = await request(app)
      .patch('/api/users/me/password')
      .set('Cookie', [cookiePair])
      .send({
        currentPassword: password,
        newPassword: 'NewStrongPass2!',
        confirmPassword: 'NewStrongPass2!',
      });
    expect(chgRes.status).toBe(200);

    const afterPwdRes = await request(app).get('/api/auth/me').set('Cookie', [cookiePair]);
    expect(afterPwdRes.status).toBe(401);

    // Re-login with new password and rememberMe=true, then suspend user
    const login2 = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'NewStrongPass2!', rememberMe: true });
    const cookie2 = findMbCookie(login2.headers['set-cookie']).split(';')[0];

    await User.findByIdAndUpdate(user._id, {
      accountStatus: 'suspended',
      $inc: { tokenVersion: 1 },
    });
    const afterSuspend = await request(app).get('/api/auth/me').set('Cookie', [cookie2]);
    expect([401, 403]).toContain(afterSuspend.status);

    // Reactivate, re-login, and verify logout clears cookie with matching attributes
    await User.findByIdAndUpdate(user._id, { accountStatus: 'active' });
    const login3 = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'NewStrongPass2!', rememberMe: true });
    const cookie3 = findMbCookie(login3.headers['set-cookie']).split(';')[0];

    const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', [cookie3]);
    expect(logoutRes.status).toBe(200);
    const clearedCookie = findMbCookie(logoutRes.headers['set-cookie']);
    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toMatch(/mb_token=;/i);
    expect(clearedCookie).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect(clearedCookie).toMatch(/HttpOnly/i);
    expect(clearedCookie).toMatch(/Path=\//i);
    expect(clearedCookie).toMatch(/SameSite=Lax/i);
    expect(clearedCookie).not.toMatch(/Domain=/i);
  });
});
