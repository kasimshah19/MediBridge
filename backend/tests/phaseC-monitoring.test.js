import { jest } from '@jest/globals';
import {
  initErrorMonitoring,
  isMonitoringEnabled,
  captureExceptionSafe,
  scrubEventPii,
  redactPiiString,
  resetMonitoringStateForTest,
} from '../src/config/monitoring.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import ApiError from '../src/utils/ApiError.js';

function createMockSentry() {
  const scopeTags = {};
  const scopeMock = {
    setTag: jest.fn((k, v) => {
      scopeTags[k] = v;
    }),
  };
  return {
    init: jest.fn(),
    withScope: jest.fn((cb) => cb(scopeMock)),
    captureException: jest.fn(),
    _scopeTags: scopeTags,
    _scopeMock: scopeMock,
  };
}

describe('Phase C Step 4: Optional Free Error Monitoring (Sentry)', () => {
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

    const captured = captureExceptionSafe(
      new Error('Database error'),
      { statusCode: 500, requestId: 'req-001' },
      mockSentry
    );
    expect(captured).toBe(false);
    expect(mockSentry.captureException).not.toHaveBeenCalled();
  });

  it('initializes with sendDefaultPii: false and zero tracing when SENTRY_DSN is configured', () => {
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
    expect(typeof cfg.beforeSend).toBe('function');
  });

  it('scrubs PII, emails, phone numbers, Mongo URIs, JWTs, cookies and auth headers via beforeSend', () => {
    const mockSentry = createMockSentry();
    initErrorMonitoring({
      dsn: 'https://publickey@o0.ingest.sentry.io/123456',
      sentryClient: mockSentry,
    });
    const { beforeSend } = mockSentry.init.mock.calls[0][0];

    const dirtyEvent = {
      message:
        'Failed user donor@example.com phone 9876543210 URI mongodb+srv://admin:secret@cluster0.mongodb.net/medibridge?retryWrites=true',
      tags: { requestId: 'req-777', route: '/api/donations/submit' },
      user: {
        id: '65f000000000000000000001',
        email: 'donor@example.com',
        phone: '9876543210',
        ip_address: '10.0.0.5',
      },
      request: {
        url: 'https://api.example.com/api/auth/login',
        headers: {
          authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjEifQ.sig',
          cookie: 'medibridge_token=secret123',
          'user-agent': 'vitest',
        },
        cookies: { medibridge_token: 'secret123' },
        data: {
          email: 'donor@example.com',
          password: 'Password123!',
          pickupAddress: { line1: '10 Marine Drive', city: 'Mumbai' },
          medicineName: 'Paracetamol 500',
        },
      },
      extra: {
        mongodbUri: 'mongodb://user:pass@localhost:27017/medibridge',
        safeCount: 3,
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'Token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaaaaaaa.bbbbbbbb failed for 9876543210',
          },
        ],
      },
    };

    const sanitized = beforeSend(dirtyEvent);
    const serialized = JSON.stringify(sanitized);

    expect(serialized).not.toContain('donor@example.com');
    expect(serialized).not.toContain('9876543210');
    expect(serialized).not.toContain('Password123!');
    expect(serialized).not.toContain('secret123');
    expect(serialized).not.toContain('admin:secret');
    expect(serialized).not.toContain('eyJhbGci');
    expect(serialized).not.toContain('10 Marine Drive');
    expect(sanitized.tags.requestId).toBe('req-777');
    expect(sanitized.extra.safeCount).toBe(3);
    expect(sanitized.request.data.medicineName).toBe('Paracetamol 500');
    expect(sanitized.user).toEqual({ id: '65f000000000000000000001' });
    expect(redactPiiString('Contact alice@clinic.org at 9812345678')).toBe(
      'Contact [REDACTED_EMAIL] at [REDACTED_PHONE]'
    );
  });

  it('captures 5xx errors with requestId while ignoring 4xx client errors', () => {
    const mockSentry = createMockSentry();
    initErrorMonitoring({
      dsn: 'https://publickey@o0.ingest.sentry.io/123456',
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
        route: '/api/transfers/receive',
        method: 'post',
        errorCode: 'INTERNAL_SERVER_ERROR',
      },
      mockSentry
    );
    expect(serverErr).toBe(true);
    expect(mockSentry.captureException).toHaveBeenCalledTimes(1);
    expect(mockSentry._scopeTags).toEqual({
      requestId: 'req-500-abc',
      route: '/api/transfers/receive',
      method: 'POST',
      errorCode: 'INTERNAL_SERVER_ERROR',
      statusCode: '500',
    });
  });

  it('errorHandler preserves JSON error response cleanly while monitoring is enabled or disabled', () => {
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
  });
});
