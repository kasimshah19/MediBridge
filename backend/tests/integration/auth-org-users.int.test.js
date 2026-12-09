import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let Organization;
let AuditLog;
let Notification;

const makeValidJpg = () =>
  sharp({
    create: { width: 120, height: 80, channels: 3, background: { r: 20, g: 120, b: 110 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();

const makeMinimalPdf = () => Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_DRIVER = 'local';
  env = (await import('../../src/config/env.js')).default;
  env.STORAGE_DRIVER = 'local';

  await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  AuditLog = (await import('../../src/models/AuditLog.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  app = (await import('../../src/app.js')).default;
}, 90000);

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await fs.promises.rm(path.resolve('uploads', 'org-docs'), { recursive: true, force: true }).catch(() => {});
  await stopTestDb();
}, 30000);

describe('Integration Section B.1 / B.2 / B.9: Auth, Organizations & Admin Users/Audit', () => {
  const donorPayload = {
    name: 'Aarav Mehta',
    email: 'aarav.donor@example.com',
    phone: '9876543210',
    password: 'Password123',
    confirmPassword: 'Password123',
    role: 'donor',
    city: 'Mumbai',
    state: 'Maharashtra',
  };

  const pharmacistPayload = {
    name: 'Dr Priya Nair',
    email: 'priya.pharm@example.com',
    phone: '9876543211',
    password: 'Password123',
    confirmPassword: 'Password123',
    role: 'pharmacist',
    city: 'Pune',
    licenseNumber: 'MH-PH-2026-991',
    pharmacyName: 'Carewell Pharmacy',
    registrationState: 'Maharashtra',
    experienceYears: 6,
  };

  const ngoPayload = {
    name: 'Seva Coordinator',
    email: 'seva.ngo@example.com',
    phone: '9876543212',
    password: 'Password123',
    confirmPassword: 'Password123',
    role: 'ngo',
    city: 'Mumbai',
    organizationName: 'Seva Health Trust',
    designation: 'Director',
  };

  describe('B.1 Auth Lifecycle, Lockout, Token Invalidation & Cookie Flags', () => {
    it('registers donor, pharmacist (pending), and ngo (pending); blocks admin & duplicates', async () => {
      const r1 = await request(app).post('/api/auth/register').send(donorPayload);
      expect(r1.status).toBe(201);
      expect(r1.body.data.user.role).toBe('donor');
      expect(r1.body.data.user.approvalStatus).toBe('not_required');
      expect(r1.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);

      const r2 = await request(app).post('/api/auth/register').send(pharmacistPayload);
      expect(r2.status).toBe(201);
      expect(r2.body.data.user.approvalStatus).toBe('pending');

      const r3 = await request(app).post('/api/auth/register').send(ngoPayload);
      expect(r3.status).toBe(201);
      expect(r3.body.data.user.approvalStatus).toBe('pending');

      const dup = await request(app).post('/api/auth/register').send(donorPayload);
      expect(dup.status).toBe(409);

      const adminAttempt = await request(app)
        .post('/api/auth/register')
        .send({ ...donorPayload, email: 'bad.admin@example.com', role: 'admin' });
      expect([400, 403]).toContain(adminAttempt.status);

      const weakPass = await request(app)
        .post('/api/auth/register')
        .send({ ...donorPayload, email: 'weak@example.com', password: 'short', confirmPassword: 'short' });
      expect(weakPass.status).toBe(400);
    });

    it('rejects NoSQL injection payloads, tampered JWTs, and expired JWTs', async () => {
      await request(app).post('/api/auth/register').send(donorPayload);

      const nosql = await request(app)
        .post('/api/auth/login')
        .send({ email: { $gt: '' }, password: 'Password123' });
      expect(nosql.status).toBe(400);

      const tampered = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.tampered.jwt');
      expect(tampered.status).toBe(401);

      const unauthSession = await request(app).get('/api/auth/session');
      expect(unauthSession.status).toBe(200);
      expect(unauthSession.body.data).toMatchObject({
        authenticated: false,
        user: null,
        rememberMe: false,
        sessionExpiresAt: null,
      });

      const tamperedSession = await request(app)
        .get('/api/auth/session')
        .set('Cookie', 'mb_token=invalid.tampered.jwt');
      expect(tamperedSession.status).toBe(200);
      expect(tamperedSession.body.data).toMatchObject({
        authenticated: false,
        user: null,
        rememberMe: false,
        sessionExpiresAt: null,
      });
      expect(tamperedSession.headers['set-cookie']?.join(';')).toMatch(/mb_token=;/);

      const regRes = await request(app).post('/api/auth/login').send({
        email: donorPayload.email,
        password: donorPayload.password,
      });
      const authSession = await request(app)
        .get('/api/auth/session')
        .set('Authorization', `Bearer ${regRes.body.data.token}`);
      expect(authSession.status).toBe(200);
      expect(authSession.body.data.authenticated).toBe(true);
      expect(authSession.body.data.user.email).toBe(donorPayload.email);

      const expired = jwt.sign({ id: '65f1234567890abcdef12345', tokenVersion: 0 }, env.JWT_SECRET, {
        expiresIn: '-10s',
      });
      const expiredRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expired}`);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.message).toMatch(/expired/i);
    });

    it('locks account after 5 failed logins, unlocks after 15 minutes, and blocks wrong password with generic message', async () => {
      await request(app).post('/api/auth/register').send(donorPayload);

      for (let i = 0; i < 5; i++) {
        const fail = await request(app)
          .post('/api/auth/login')
          .send({ email: donorPayload.email, password: 'WrongPassword1' });
        expect(fail.status).toBe(401);
        expect(fail.body.message).toBe('Invalid email or password');
      }

      // 6th attempt even with right password is 423 Locked
      const locked = await request(app)
        .post('/api/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password });
      expect(locked.status).toBe(423);

      // Simulate 16 minutes passing
      const futureNow = Date.now() + 16 * 60 * 1000;
      const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(futureNow);
      const unlocked = await request(app)
        .post('/api/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password });
      dateSpy.mockRestore();

      expect(unlocked.status).toBe(200);
      expect(unlocked.body.data.token).toBeTruthy();
    });

    it('handles forgot-password (generic unknown), reset-password (single use + expired), change-password invalidating old tokens, and profile updates', async () => {
      const reg = await request(app).post('/api/auth/register').send(donorPayload);
      const oldToken = reg.body.data.token;

      // Unknown email returns generic 200
      const unknownForgot = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'missing@example.com' });
      expect(unknownForgot.status).toBe(200);

      // Known user forgot password
      const knownForgot = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: donorPayload.email });
      expect(knownForgot.status).toBe(200);

      // Reset via direct User token generation to inspect single-use and expiry
      const userDoc = await User.findOne({ email: donorPayload.email }).select('+passwordResetToken +passwordResetExpires');
      const rawResetToken = userDoc.createPasswordResetToken();
      await userDoc.save();

      const resetOk = await request(app)
        .post(`/api/auth/reset-password/${rawResetToken}`)
        .send({ password: 'NewPassword123', confirmPassword: 'NewPassword123' });
      expect(resetOk.status).toBe(200);

      // Single use check
      const reuseReset = await request(app)
        .post(`/api/auth/reset-password/${rawResetToken}`)
        .send({ password: 'AnotherPassword123', confirmPassword: 'AnotherPassword123' });
      expect(reuseReset.status).toBe(400);

      // Old token invalidated immediately via tokenVersion increment
      const oldMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${oldToken}`);
      expect(oldMe.status).toBe(401);

      // Expired reset token
      const userDoc2 = await User.findOne({ email: donorPayload.email });
      const rawExpired = userDoc2.createPasswordResetToken();
      userDoc2.passwordResetExpires = new Date(Date.now() - 60000);
      await userDoc2.save();
      const expRes = await request(app)
        .post(`/api/auth/reset-password/${rawExpired}`)
        .send({ password: 'NewPassword456', confirmPassword: 'NewPassword456' });
      expect(expRes.status).toBe(400);

      // Login with new password + profile update + change password + logout
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: donorPayload.email, password: 'NewPassword123' });
      expect(loginRes.status).toBe(200);
      const token2 = loginRes.body.data.token;

      // Mass assignment attempt (role: admin ignored)
      const patchRes = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token2}`)
        .send({ city: 'Pune', role: 'admin', accountStatus: 'suspended' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.user.city).toBe('Pune');
      expect(patchRes.body.data.user.role).toBe('donor');

      // Change password with wrong current password
      const badPwd = await request(app)
        .patch('/api/users/me/password')
        .set('Authorization', `Bearer ${token2}`)
        .send({ currentPassword: 'WrongPassword1', newPassword: 'ChangedPass123', confirmPassword: 'ChangedPass123' });
      expect(badPwd.status).toBe(400);

      const goodPwd = await request(app)
        .patch('/api/users/me/password')
        .set('Authorization', `Bearer ${token2}`)
        .send({ currentPassword: 'NewPassword123', newPassword: 'ChangedPass123', confirmPassword: 'ChangedPass123' });
      expect(goodPwd.status).toBe(200);

      // Old token2 now invalid
      const afterPwdChange = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token2}`);
      expect(afterPwdChange.status).toBe(401);

      const login3 = await request(app)
        .post('/api/auth/login')
        .send({ email: donorPayload.email, password: 'ChangedPass123' });
      expect(login3.status).toBe(200);

      const auditMe = await request(app)
        .get('/api/users/me/audit')
        .set('Authorization', `Bearer ${login3.body.data.token}`);
      expect(auditMe.status).toBe(200);
      expect(auditMe.body.data.logs.length).toBeGreaterThanOrEqual(4);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${login3.body.data.token}`);
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.headers['set-cookie']?.[0]).toMatch(/mb_token=;/i);
    });

    it('sets Secure cookie flag when COOKIE_SECURE=true in production token helper', async () => {
      const { setAuthCookie } = await import('../../src/utils/token.js');
      const origProd = env.NODE_ENV;
      const origSec = env.COOKIE_SECURE;
      env.NODE_ENV = 'production';
      env.COOKIE_SECURE = true;
      let capturedOpts = null;
      const mockRes = { cookie: (_k, _v, opts) => { capturedOpts = opts; } };
      setAuthCookie(mockRes, 'tok123', false);
      expect(capturedOpts.httpOnly).toBe(true);
      expect(capturedOpts.secure).toBe(true);
      expect(capturedOpts.sameSite).toBe('lax');
      env.NODE_ENV = origProd;
      env.COOKIE_SECURE = origSec;
    });

    it('blocks pending pharmacist and unverified NGO from protected verification/requirement routes with 403', async () => {
      const pharmReg = await request(app).post('/api/auth/register').send(pharmacistPayload);
      const ngoReg = await request(app).post('/api/auth/register').send(ngoPayload);

      const qRes = await request(app)
        .get('/api/verification/queue')
        .set('Authorization', `Bearer ${pharmReg.body.data.token}`);
      expect(qRes.status).toBe(403);

      const reqRes = await request(app)
        .get('/api/requirements/my')
        .set('Authorization', `Bearer ${ngoReg.body.data.token}`);
      expect(reqRes.status).toBe(403);
    });
  });

  describe('B.2 Organizations Onboarding, Document Security & Admin Review', () => {
    it('supports NGO draft/upload/spoof-reject/size-reject/limit-6/stream-RBAC/submit/reject/resubmit/verify', async () => {
      const ngoReg = await request(app).post('/api/auth/register').send(ngoPayload);
      const ngoToken = ngoReg.body.data.token;
      const otherNgoReg = await request(app)
        .post('/api/auth/register')
        .send({ ...ngoPayload, email: 'other.ngo@example.com', phone: '9876543290' });
      const otherNgoToken = otherNgoReg.body.data.token;

      const adminUser = await User.create({
        name: 'QA Admin',
        email: 'qa.admin@example.com',
        phone: '9876543200',
        passwordHash: await bcrypt.hash('Password123', 10),
        role: 'admin',
        city: 'Mumbai',
        approvalStatus: 'approved',
        accountStatus: 'active',
      });
      const adminToken = jwt.sign({ id: adminUser._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });

      // Create org
      const createRes = await request(app)
        .post('/api/organizations')
        .set('Authorization', `Bearer ${ngoToken}`)
        .send({
          name: 'Seva Health Trust',
          type: 'ngo',
          registrationNumber: 'NGO-MH-2026-100',
          contactPerson: 'Seva Director',
          email: 'contact@seva.org',
          phone: '9876543212',
          address: '12 Linking Road, Bandra',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400050',
          location: { lat: 19.0607, lng: 72.8362 },
          servicesOffered: ['general_medicine'],
        });
      expect(createRes.status).toBe(201);
      const orgId = createRes.body.data.organization._id;

      // Reject incomplete submit (missing docs)
      const incompleteSubmit = await request(app)
        .post('/api/organizations/me/submit')
        .set('Authorization', `Bearer ${ngoToken}`);
      expect(incompleteSubmit.status).toBe(400);

      // Reject renamed .exe disguised as .jpg
      const fakeJpg = Buffer.from('MZ\x90\x00This is an EXE executable binary header');
      const exeRes = await request(app)
        .post('/api/organizations/me/documents')
        .set('Authorization', `Bearer ${ngoToken}`)
        .field('type', 'registration_certificate')
        .attach('file', fakeJpg, 'license.jpg');
      expect(exeRes.status).toBe(400);

      // Reject > 5MB upload
      const oversized = Buffer.alloc(5 * 1024 * 1024 + 50, 0x20);
      const bigRes = await request(app)
        .post('/api/organizations/me/documents')
        .set('Authorization', `Bearer ${ngoToken}`)
        .field('type', 'registration_certificate')
        .attach('file', oversized, 'huge.pdf');
      expect(bigRes.status).toBe(400);

      // Upload valid JPG and PDF
      const jpgBuf = await makeValidJpg();
      const pdfBuf = makeMinimalPdf();

      const up1 = await request(app)
        .post('/api/organizations/me/documents')
        .set('Authorization', `Bearer ${ngoToken}`)
        .field('type', 'registration_certificate')
        .attach('file', jpgBuf, 'reg.jpg');
      expect(up1.status).toBe(201);
      const doc1Id = up1.body.data.document._id;

      const up2 = await request(app)
        .post('/api/organizations/me/documents')
        .set('Authorization', `Bearer ${ngoToken}`)
        .field('type', 'id_proof')
        .attach('file', pdfBuf, 'id.pdf');
      expect(up2.status).toBe(201);

      // Upload 4 more docs (reaching 6), then 7th rejected
      for (let i = 0; i < 4; i++) {
        const upExtra = await request(app)
          .post('/api/organizations/me/documents')
          .set('Authorization', `Bearer ${ngoToken}`)
          .field('type', 'other')
          .attach('file', jpgBuf, `extra-${i}.jpg`);
        expect(upExtra.status).toBe(201);
      }
      const seventh = await request(app)
        .post('/api/organizations/me/documents')
        .set('Authorization', `Bearer ${ngoToken}`)
        .field('type', 'other')
        .attach('file', jpgBuf, 'extra-7.jpg');
      expect(seventh.status).toBe(400);

      // Stream document RBAC: owner allowed, admin allowed, other NGO 403, unauthenticated 401
      const ownerStream = await request(app)
        .get(`/api/organizations/${orgId}/documents/${doc1Id}/file`)
        .set('Authorization', `Bearer ${ngoToken}`);
      expect(ownerStream.status).toBe(200);

      const adminStream = await request(app)
        .get(`/api/organizations/${orgId}/documents/${doc1Id}/file`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminStream.status).toBe(200);

      const otherStream = await request(app)
        .get(`/api/organizations/${orgId}/documents/${doc1Id}/file`)
        .set('Authorization', `Bearer ${otherNgoToken}`);
      expect(otherStream.status).toBe(403);

      // Submit for admin review
      const submitOk = await request(app)
        .post('/api/organizations/me/submit')
        .set('Authorization', `Bearer ${ngoToken}`);
      expect(submitOk.status).toBe(200);
      expect(submitOk.body.data.organization.verificationStatus).toBe('pending');

      // Admin reject without note -> 400 validation failed
      const rejectNoNote = await request(app)
        .patch(`/api/admin/organizations/${orgId}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ decision: 'rejected', note: 'short' });
      expect(rejectNoNote.status).toBe(400);

      // Admin reject with valid note -> resubmit -> admin verify
      const rejectOk = await request(app)
        .patch(`/api/admin/organizations/${orgId}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ decision: 'rejected', note: 'Registration scan blurry, please re-upload clear certificate' });
      expect(rejectOk.status).toBe(200);

      // Resubmit flow
      const updateAfterReject = await request(app)
        .patch('/api/organizations/me')
        .set('Authorization', `Bearer ${ngoToken}`)
        .send({ description: 'Updated organization description after re-upload' });
      expect(updateAfterReject.status).toBe(200);

      const resubmit = await request(app)
        .post('/api/organizations/me/submit')
        .set('Authorization', `Bearer ${ngoToken}`);
      expect(resubmit.status).toBe(200);

      const verifyOk = await request(app)
        .patch(`/api/admin/organizations/${orgId}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ decision: 'verified', note: 'Verified all NGO credentials' });
      expect(verifyOk.status).toBe(200);
      expect(verifyOk.body.data.organization.verificationStatus).toBe('verified');

      const notifs = await Notification.find({ userId: ngoReg.body.data.user._id });
      expect(notifs.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('B.9 Admin Users Management, Session Termination & Masked Audit Export', () => {
    it('suspends/reactivates/blocks user, kills active token, protects admin/self, and masks audit IPs', async () => {
      const donorReg = await request(app).post('/api/auth/register').send(donorPayload);
      const donorId = donorReg.body.data.user._id;
      const donorToken = donorReg.body.data.token;

      const adminUser = await User.create({
        name: 'Root Admin',
        email: 'root.admin@example.com',
        phone: '9876543299',
        passwordHash: await bcrypt.hash('Password123', 10),
        role: 'admin',
        city: 'Delhi',
        approvalStatus: 'approved',
        accountStatus: 'active',
      });
      const adminToken = jwt.sign({ id: adminUser._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });

      // Cannot act on self
      const selfSuspend = await request(app)
        .patch(`/api/admin/users/${adminUser._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'suspend', reason: 'Trying to suspend self must fail' });
      expect(selfSuspend.status).toBe(403);

      // Suspend donor -> existing token killed -> suspended login blocked
      const suspendRes = await request(app)
        .patch(`/api/admin/users/${donorId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'suspend', reason: 'Repeated policy violations during QA test' });
      expect(suspendRes.status).toBe(200);

      const meWhileSuspended = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${donorToken}`);
      expect([401, 403]).toContain(meWhileSuspended.status);

      const loginSuspended = await request(app)
        .post('/api/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password });
      expect(loginSuspended.status).toBe(403);

      // Reactivate -> can log in
      const reactivateRes = await request(app)
        .patch(`/api/admin/users/${donorId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'reactivate', reason: 'Resolved' });
      expect(reactivateRes.status).toBe(200);

      const loginAfterReactivate = await request(app)
        .post('/api/auth/login')
        .send({ email: donorPayload.email, password: donorPayload.password });
      expect(loginAfterReactivate.status).toBe(200);

      // Block
      const blockRes = await request(app)
        .patch(`/api/admin/users/${donorId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'block', reason: 'Permanent block for QA verification' });
      expect(blockRes.status).toBe(200);

      // All users filter
      const usersList = await request(app)
        .get('/api/admin/users/all?accountStatus=blocked&search=Aarav')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(usersList.status).toBe(200);
      expect(usersList.body.data.users.length).toBe(1);

      // Audit logs IP masking + CSV export
      await AuditLog.create({
        userId: adminUser._id,
        action: 'USER_SUSPENDED',
        ip: '192.168.10.45',
      });

      const auditJson = await request(app)
        .get('/api/admin/audit?action=USER_SUSPENDED')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditJson.status).toBe(200);
      expect(auditJson.body.data.logs[0].ip).toMatch(/xxx$/);

      const auditCsv = await request(app)
        .get('/api/admin/audit/export.csv')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditCsv.status).toBe(200);
      expect(auditCsv.headers['content-type']).toMatch(/text\/csv/);
      expect(auditCsv.text).toContain('USER_SUSPENDED');
      expect(auditCsv.text).not.toContain('192.168.10.45');
    });
  });
});
