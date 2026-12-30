import { jest } from '@jest/globals';
import {
  initErrorMonitoring,
  isMonitoringEnabled,
  captureExceptionSafe,
  captureJobFailureSafe,
  captureOutboxFailureSafe,
  scrubEventPii,
  redactPiiString,
  resetMonitoringStateForTest,
} from '../src/config/monitoring.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { triggerSentryTestError } from '../src/controllers/admin.controller.js';
import env from '../src/config/env.js';
import ApiError from '../src/utils/ApiError.js';

function createMockSentry() {
  const scopeTags = {};
  let capturedUser = null;
  const scopeMock = {
    setTag: jest.fn((k, v) => {
      scopeTags[k] = v;
    }),
    setUser: jest.fn((u) => {
      capturedUser = u;
    }),
  };
  return {
    init: jest.fn(),
    withScope: jest.fn((cb) => cb(scopeMock)),
    captureException: jest.fn(),
    flush: jest.fn().mockResolvedValue(true),
    _scopeTags: scopeTags,
    _scopeMock: scopeMock,
    getUser: () => capturedUser,
  };
}

describe('Phase C Step 5: Optional Privacy-First Error Monitoring (Backend Sentry)', () => {
  afterEach(() => {
    resetMonitoringStateForTest();
    jest.restoreAllMocks();
  });

  it('stays completely disabled and executes zero SDK calls when SENTRY_DSN is empty', () => {
    const mockSentry = createMockSentry();
    const res = initErrorMonitoring({ dsn: '', sentryClient: mockSentry });

    expect(res).toEqual({ enabled: false, initialized: false });
    expect(isMonitoringEnabled()).toBe(false);
    expect(mockSentry.init).not.toHaveBeenCalled();

    expect(
      captureExceptionSafe(
        new Error('Database error'),
        { statusCode: 500, requestId: 'req-001' },
        mockSentry
      )
    ).toBe(false);
    expect(captureJobFailureSafe('expiry_check', new Error('Job fail'), {}, mockSentry)).toBe(false);
    expect(captureOutboxFailureSafe({ eventType: 'notify' }, new Error('Fail'), mockSentry)).toBe(false);
    expect(mockSentry.captureException).not.toHaveBeenCalled();
  });

  it('initializes with sendDefaultPii: false, tracesSampleRate: 0, beforeSend and beforeBreadcrumb', () => {
    const mockSentry = createMockSentry();
    const res = initErrorMonitoring({
      dsn: 'https://publickey@o0.ingest.sentry.io/123456',
      environment: 'production',
      release: 'abc1234',
      sentryClient: mockSentry,
    });

    expect(res).toEqual({ enabled: true, initialized: true });
    expect(isMonitoringEnabled()).toBe(true);
    expect(mockSentry.init).toHaveBeenCalledTimes(1);

    const cfg = mockSentry.init.mock.calls[0][0];
    expect(cfg.sendDefaultPii).toBe(false);
    expect(cfg.tracesSampleRate).toBe(0);
    expect(cfg.release).toBe('abc1234');
    expect(typeof cfg.beforeSend).toBe('function');
    expect(typeof cfg.beforeBreadcrumb).toBe('function');
  });

  it('scrubs bodies, cookies, headers, query tokens, Devanagari/Latin phones, Aadhaar, coords, TRF codes, batch, OCR, chat and replaces user with opaque hash+role', () => {
    const mockSentry = createMockSentry();
    initErrorMonitoring({
      dsn: 'https://publickey@o0.ingest.sentry.io/123456',
      sentryClient: mockSentry,
    });
    const { beforeSend, beforeBreadcrumb } = mockSentry.init.mock.calls[0][0];

    const dirtyEvent = {
      message:
        'User donor@example.com phone 9876543210 dev ९८७६५४३२१० aadhaar 1234-5678-9012 coords 19.0760, 72.8777 handover TRF-2026-000123 Batch: XY9876 Amoxicillin 500mg URI mongodb+srv://admin:secret@cluster0.mongodb.net/medibridge?token=supersecret123',
      tags: { requestId: 'req-777', route: '/api/donations/submit' },
      user: {
        id: '65f000000000000000000001',
        role: 'donor',
        email: 'donor@example.com',
        phone: '9876543210',
        ip_address: '10.0.0.5',
      },
      request: {
        url: 'https://api.example.com/api/donations/65f000000000000000000001/submit?token=reset123',
        query_string: 'token=reset123&mode=strict',
        headers: {
          authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjEifQ.sig',
          cookie: 'mb_token=secret123',
          'x-cron-secret': 'cron-top-secret-999',
          'idempotency-key': 'idem-key-uuid-0001',
          'user-agent': 'vitest',
        },
        cookies: { mb_token: 'secret123' },
        data: {
          email: 'donor@example.com',
          password: 'Password123!',
          pickupAddress: { line1: '10 Marine Drive', city: 'Mumbai' },
          medicineName: 'Paracetamol 500',
        },
      },
      extra: {
        mongodbUri: 'mongodb://user:pass@localhost:27017/medibridge',
        ocrText: 'Cipla Azithromycin 500',
        chat: 'Private support message',
        reportContent: 'Abuse details',
        safeCount: 3,
      },
      contexts: {
        replay: { sessionId: 'drop-me' },
        screenshot: { url: 'drop-me' },
      },
      breadcrumbs: [
        { category: 'xhr', message: 'GET /sw.js', data: { url: '/sw.js' } },
        {
          category: 'http',
          message: 'POST TRF-2026-000999 for ९८७६५४३२१०',
          data: { url: '/api/claims?token=secret', body: { phone: '9876543210' } },
        },
      ],
      exception: {
        values: [
          {
            type: 'Error',
            value:
              'Token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaaaaaaa.bbbbbbbb failed for 9876543210 at 19.0760, 72.8777',
          },
        ],
      },
    };

    const sanitized = beforeSend(dirtyEvent);
    const serialized = JSON.stringify(sanitized);

    expect(serialized).not.toContain('donor@example.com');
    expect(serialized).not.toContain('9876543210');
    expect(serialized).not.toContain('९८७६५४३२१०');
    expect(serialized).not.toContain('1234-5678-9012');
    expect(serialized).not.toContain('19.0760');
    expect(serialized).not.toContain('TRF-2026-000123');
    expect(serialized).not.toContain('XY9876');
    expect(serialized).not.toContain('Amoxicillin 500mg');
    expect(sanitized.request.headers.authorization).toBeUndefined();
    expect(sanitized.request.headers.cookie).toBeUndefined();
    expect(sanitized.request.headers['x-cron-secret']).toBeUndefined();
    expect(sanitized.request.headers['idempotency-key']).toBeUndefined();
    expect(sanitized.request.headers['user-agent']).toBe('vitest');
    expect(serialized).not.toContain('Password123!');
    expect(serialized).not.toContain('secret123');
    expect(serialized).not.toContain('cron-top-secret-999');
    expect(serialized).not.toContain('idem-key-uuid-0001');
    expect(serialized).not.toContain('admin:secret');
    expect(serialized).not.toContain('eyJhbGci');
    expect(serialized).not.toContain('10 Marine Drive');
    expect(serialized).not.toContain('Paracetamol 500');
    expect(serialized).not.toContain('Cipla Azithromycin');
    expect(serialized).not.toContain('Private support message');
    expect(serialized).not.toContain('Abuse details');
    expect(serialized).not.toContain('65f000000000000000000001');
    expect(sanitized.request.data).toBeUndefined();
    expect(sanitized.request.cookies).toBeUndefined();
    expect(sanitized.contexts.replay).toBeUndefined();
    expect(sanitized.user.role).toBe('donor');
    expect(sanitized.user.id).toMatch(/^[a-f0-9]{16}$/);
    expect(sanitized.tags.requestId).toBe('req-777');
    expect(sanitized.extra.safeCount).toBe(3);
    expect(sanitized.breadcrumbs).toHaveLength(1);
    expect(beforeBreadcrumb({ message: 'SW update /sw.js' })).toBeNull();
    expect(redactPiiString('Call ९८७६५४३२१० or alice@clinic.org')).toBe(
      'Call [REDACTED_PHONE] or [REDACTED_EMAIL]'
    );
  });

  it('captures 5xx, JobRun failures, and Outbox exhaustion with route pattern & tags while ignoring 4xx', () => {
    const mockSentry = createMockSentry();
    initErrorMonitoring({
      dsn: 'https://publickey@o0.ingest.sentry.io/123456',
      release: 'rel-v1',
      sentryClient: mockSentry,
    });

    const clientErr = captureExceptionSafe(
      new ApiError(422, 'Validation failed'),
      { statusCode: 422, requestId: 'req-422', route: '/api/claims' },
      mockSentry
    );
    expect(clientErr).toBe(false);
    expect(mockSentry.captureException).not.toHaveBeenCalled();

    const serverErr = captureExceptionSafe(
      new Error('Unexpected database timeout'),
      {
        statusCode: 500,
        requestId: 'req-500-abc',
        route: '/api/transfers/65f000000000000000000001/receive?token=secret',
        module: 'transfers',
        method: 'post',
        errorCode: 'INTERNAL_SERVER_ERROR',
        user: { _id: '65f000000000000000000009', role: 'ngo' },
      },
      mockSentry
    );
    expect(serverErr).toBe(true);
    expect(mockSentry._scopeTags).toEqual({
      requestId: 'req-500-abc',
      route: '/api/transfers/:id/receive',
      module: 'transfers',
      release: 'rel-v1',
      method: 'POST',
      errorCode: 'INTERNAL_SERVER_ERROR',
      statusCode: '500',
    });
    expect(mockSentry.getUser()).toEqual({
      id: expect.stringMatching(/^[a-f0-9]{16}$/),
      role: 'ngo',
    });

    expect(
      captureJobFailureSafe('hourly_maintenance', new Error('Lock boom'), { trigger: 'cron' }, mockSentry)
    ).toBe(true);
    expect(
      captureOutboxFailureSafe({ eventType: 'email', template: 'org_verified' }, null, mockSentry)
    ).toBe(true);
    expect(mockSentry.captureException).toHaveBeenCalledTimes(3);
  });

  it('errorHandler preserves JSON response and triggerSentryTestError stays disabled in prod unless SENTRY_TEST_ROUTE=true', async () => {
    const json = jest.fn();
    const res = { status: jest.fn(() => ({ json })) };
    const req = {
      id: 'req-eh-99',
      method: 'POST',
      originalUrl: '/api/donations/submit?foo=bar',
    };

    errorHandler(new Error('Boom internal'), req, res, () => {});
    expect(res.status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        requestId: 'req-eh-99',
        code: 'INTERNAL_SERVER_ERROR',
      })
    );

    // Hidden admin test route gating
    const prevNodeEnv = env.NODE_ENV;
    const prevFlag = env.SENTRY_TEST_ROUTE;
    try {
      env.NODE_ENV = 'production';
      env.SENTRY_TEST_ROUTE = false;
      const nextProdDisabled = jest.fn();
      await triggerSentryTestError({}, {}, nextProdDisabled);
      expect(nextProdDisabled).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 404 })
      );

      env.SENTRY_TEST_ROUTE = true;
      const nextProdEnabled = jest.fn();
      await triggerSentryTestError({}, {}, nextProdEnabled);
      expect(nextProdEnabled).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
          code: 'SENTRY_TEST_ERROR',
          module: 'admin-sentry-test',
        })
      );
    } finally {
      env.NODE_ENV = prevNodeEnv;
      env.SENTRY_TEST_ROUTE = prevFlag;
    }
  });
});
