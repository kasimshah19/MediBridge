import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Writable } from 'stream';
import pino from 'pino';
import env from '../src/config/env.js';
import { createLimiter } from '../src/config/rateLimits.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

let app;
let User;
let Donation;
let AuditLog;
let Notification;
let adminToken;
let suspendedUserToken;

beforeAll(async () => {
  const userModule = await import('../src/models/User.js');
  User = userModule.default;

  const donationModule = await import('../src/models/Donation.js');
  Donation = donationModule.default;

  const auditModule = await import('../src/models/AuditLog.js');
  AuditLog = auditModule.default;

  const notificationModule = await import('../src/models/Notification.js');
  Notification = notificationModule.default;

  const appModule = await import('../src/app.js');
  app = appModule.default;

  adminToken = jwt.sign(
    { id: '65f1234567890abcdef12345', tokenVersion: 0 },
    env.JWT_SECRET,
    { expiresIn: '1d' }
  );

  suspendedUserToken = jwt.sign(
    { id: '65f1234567890abcdef12399', tokenVersion: 0 },
    env.JWT_SECRET,
    { expiresIn: '1d' }
  );
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Phase 8: Security Hardening & Session Revocation Suite', () => {
  describe('Immediate Token Invalidation on Status Change', () => {
    it('should reject requests with 401 when tokenVersion does not match user tokenVersion', async () => {
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: '65f1234567890abcdef12399',
        role: 'donor',
        accountStatus: 'active',
        tokenVersion: 1, // Mismatch!
      });

      const res = await request(app)
        .get('/api/users/me')
        .set('Authorization', `Bearer ${suspendedUserToken}`);

      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/session has been terminated|expired/i);
    });

    it('should reject requests with 403 when user is suspended', async () => {
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: '65f1234567890abcdef12399',
        role: 'donor',
        accountStatus: 'suspended',
        tokenVersion: 0,
      });

      const res = await request(app)
        .get('/api/users/me')
        .set('Authorization', `Bearer ${suspendedUserToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it('should reject requests with 403 when user is blocked', async () => {
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: '65f1234567890abcdef12399',
        role: 'donor',
        accountStatus: 'blocked',
        tokenVersion: 0,
      });

      const res = await request(app)
        .get('/api/users/me')
        .set('Authorization', `Bearer ${suspendedUserToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/blocked/i);
    });
  });

  describe('Admin Self-Modification, Pharmacist Release & Audit Viewer', () => {
    it('should prevent admin from suspending themselves with 403', async () => {
      const adminOid = new mongoose.Types.ObjectId('65f1234567890abcdef12345');
      const adminUser = {
        _id: adminOid,
        role: 'admin',
        accountStatus: 'active',
        tokenVersion: 0,
      };

      jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

      const res = await request(app)
        .patch(`/api/admin/users/${adminOid.toString()}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'suspend', reason: 'Self suspension test note' });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/cannot modify their own account status/i);
    });

    it('should prevent admin from suspending another admin with 403', async () => {
      const requestingAdminOid = new mongoose.Types.ObjectId('65f1234567890abcdef12345');
      const targetAdminOid = new mongoose.Types.ObjectId('65f1234567890abcdef12349');

      const targetAdminUser = {
        _id: targetAdminOid,
        role: 'admin',
        accountStatus: 'active',
        tokenVersion: 0,
      };

      jest.spyOn(User, 'findById').mockImplementation(async (id) => {
        if (id.toString() === requestingAdminOid.toString()) {
          return { _id: requestingAdminOid, role: 'admin', accountStatus: 'active', tokenVersion: 0 };
        }
        return targetAdminUser;
      });

      const res = await request(app)
        .patch(`/api/admin/users/${targetAdminOid.toString()}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'suspend', reason: 'Admin suspension test note' });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/cannot modify the account status of another administrator/i);
    });

    it('should increment tokenVersion and release active verification claims when blocking a pharmacist', async () => {
      const requestingAdminOid = new mongoose.Types.ObjectId('65f1234567890abcdef12345');
      const pharmOid = new mongoose.Types.ObjectId('65f1234567890abcdef12355');

      const pharmUser = {
        _id: pharmOid,
        name: 'Blocked Pharmacist',
        email: 'pharm@example.com',
        role: 'pharmacist',
        accountStatus: 'active',
        tokenVersion: 2,
        save: jest.fn().mockResolvedValue(true),
      };

      jest.spyOn(User, 'findById').mockImplementation(async (id) => {
        if (id.toString() === requestingAdminOid.toString()) {
          return { _id: requestingAdminOid, role: 'admin', accountStatus: 'active', tokenVersion: 0 };
        }
        return pharmUser;
      });

      const releaseSpy = jest.spyOn(Donation, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
      jest.spyOn(Notification, 'create').mockResolvedValue({});
      jest.spyOn(AuditLog, 'create').mockResolvedValue({});

      const res = await request(app)
        .patch(`/api/admin/users/${pharmOid.toString()}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'block', reason: 'Repeated compliance policy violation' });

      expect(res.status).toBe(200);
      expect(pharmUser.tokenVersion).toBe(3);
      expect(pharmUser.accountStatus).toBe('blocked');
      expect(releaseSpy).toHaveBeenCalledWith(
        expect.objectContaining({ 'verificationClaim.pharmacistId': pharmOid }),
        expect.any(Object)
      );
    });

    it('should filter audit logs and mask raw IPs to preserve privacy', async () => {
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: '65f1234567890abcdef12345',
        role: 'admin',
        accountStatus: 'active',
        tokenVersion: 0,
      });

      const mockLogs = [
        {
          _id: 'audit1',
          action: 'USER_SUSPENDED',
          actorType: 'user',
          ip: '103.21.45.88',
          createdAt: new Date(),
        },
      ];

      jest.spyOn(AuditLog, 'find').mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(mockLogs),
      });
      jest.spyOn(AuditLog, 'countDocuments').mockResolvedValue(1);

      const res = await request(app)
        .get('/api/admin/audit?action=USER_SUSPENDED')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.logs[0].ip).toBe('103.21.45.xxx');
      expect(res.body.data.logs[0].ip).not.toContain('88');
    });
  });

  describe('Security Headers, CORS, OriginCheck, HPP & NoSQL Injection', () => {
    it('sets Helmet security headers and X-Request-Id on responses', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['content-security-policy']).toContain("default-src 'none'");
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
      expect(res.headers['x-request-id']).toBeTruthy();
    });

    it('blocks mismatching Origin on POST in production and allows cron secret requests', async () => {
      const origEnv = env.NODE_ENV;
      const origClient = env.CLIENT_URL;
      const origCron = env.CRON_SECRET;

      env.NODE_ENV = 'production';
      env.CLIENT_URL = 'https://medibridge.example.com';
      env.CRON_SECRET = 'super_secret_cron_value_24chars_min';
      jest.spyOn(AuditLog, 'create').mockResolvedValue({});

      try {
        // Foreign Origin on cookie-based POST should be blocked with 403
        const blockedRes = await request(app)
          .post('/api/auth/logout')
          .set('Origin', 'https://evil-attacker.example.com')
          .set('Cookie', ['mb_token=fake']);

        expect(blockedRes.status).toBe(403);
        expect(blockedRes.body.message).toMatch(/cross-origin request blocked/i);

        // Cron request with valid x-cron-secret passes originCheck even from different origin
        const cronBypassed = await request(app)
          .post('/api/internal/expiry-check')
          .set('Origin', 'https://github.com')
          .set('x-cron-secret', env.CRON_SECRET);

        expect(cronBypassed.status).not.toBe(403);
      } finally {
        env.NODE_ENV = origEnv;
        env.CLIENT_URL = origClient;
        env.CRON_SECRET = origCron;
      }
    });

    it('returns 429 with RateLimit/Retry headers when rate limit is exceeded', async () => {
      const testApp = express();
      const strictLimiter = createLimiter({
        windowMs: 60000,
        max: 2,
        skip: () => false,
      });
      testApp.get('/limited', strictLimiter, (_req, res) => res.json({ ok: true }));

      await request(testApp).get('/limited').expect(200);
      await request(testApp).get('/limited').expect(200);
      const third = await request(testApp).get('/limited');
      expect(third.status).toBe(429);
      expect(third.headers['ratelimit'] || third.headers['retry-after'] || third.headers['ratelimit-reset']).toBeDefined();
    });

    it('hides stack traces and internal messages for 500 errors in production', async () => {
      const origEnv = env.NODE_ENV;
      env.NODE_ENV = 'production';
      try {
        const testApp = express();
        testApp.get('/boom', (req, _res, next) => {
          req.id = 'req-prod-test-123';
          next(new Error('Sensitive DB connection failure string'));
        });
        testApp.use(errorHandler);

        const res = await request(testApp).get('/boom');
        expect(res.status).toBe(500);
        expect(res.body.stack).toBeUndefined();
        expect(res.body.message).not.toContain('Sensitive DB');
        expect(res.body.requestId).toBe('req-prod-test-123');
      } finally {
        env.NODE_ENV = origEnv;
      }
    });

    it('neutralizes NoSQL operator injection in login payload', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: { $gt: '' }, password: 'Password123' });

      expect(res.status).toBe(400);
    });

    it('neutralizes HTTP parameter pollution with hpp middleware', async () => {
      const testApp = express();
      const hpp = (await import('hpp')).default;
      testApp.use(hpp());
      testApp.get('/pollute', (req, res) => res.json({ role: req.query.role }));

      const res = await request(testApp).get('/pollute?role=donor&role=admin');
      expect(res.status).toBe(200);
      expect(typeof res.body.role).toBe('string');
      expect(res.body.role).toBe('admin');
    });

    it('redacts sensitive secrets, tokens, emails, and phones in Pino logs', () => {
      let output = '';
      const dest = new Writable({
        write(chunk, _enc, cb) {
          output += chunk.toString();
          cb();
        },
      });

      const testLogger = pino(
        {
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
              '*.password',
              '*.token',
              '*.secret',
              '*.phone',
              '*.email',
            ],
            remove: true,
          },
        },
        dest
      );

      testLogger.info({
        payload: {
          password: 'SuperSecretPassword123',
          token: 'jwt_secret_token_value',
          secret: 'qr_hmac_secret',
          phone: '9876543210',
          email: 'private@example.com',
          safeField: 'visible',
        },
      });

      expect(output).toContain('visible');
      expect(output).not.toContain('SuperSecretPassword123');
      expect(output).not.toContain('jwt_secret_token_value');
      expect(output).not.toContain('qr_hmac_secret');
      expect(output).not.toContain('9876543210');
      expect(output).not.toContain('private@example.com');
    });
  });
});

