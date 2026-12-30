import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  initClientMonitoring,
  captureClientException,
  setMonitoringUser,
  isClientMonitoringInitialized,
  resetClientMonitoringForTest,
  MAX_EVENTS_PER_SESSION,
} from '../utils/monitoring';
import ErrorBoundary from '../components/common/ErrorBoundary';

function createMockSentryReact() {
  const scopeTags = {};
  let scopeUser = null;
  const scopeMock = {
    setTag: vi.fn((k, v) => {
      scopeTags[k] = v;
    }),
    setUser: vi.fn((u) => {
      scopeUser = u;
    }),
  };
  return {
    init: vi.fn(),
    withScope: vi.fn((cb) => cb(scopeMock)),
    captureException: vi.fn(),
    setUser: vi.fn((u) => {
      scopeUser = u;
    }),
    _scopeTags: scopeTags,
    getUser: () => scopeUser,
  };
}

describe('Phase C Step 5: Frontend Lazy Privacy-First Error Monitoring (Sentry)', () => {
  beforeEach(() => {
    resetClientMonitoringForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetClientMonitoringForTest();
  });

  it('never loads SDK or captures anything when VITE_SENTRY_DSN is empty', async () => {
    const loadSdk = vi.fn();
    const res = await initClientMonitoring({ dsn: '', loadSdk });
    expect(res).toEqual({ enabled: false, initialized: false });
    expect(isClientMonitoringInitialized()).toBe(false);
    expect(loadSdk).not.toHaveBeenCalled();

    const captured = await captureClientException(new Error('UI boom'), { statusCode: 500 });
    expect(captured).toBe(false);
  });

  it('initializes lazily with zero replays/traces, scrubs PII & drops noisy/4xx errors, and caps at 20 events per session', async () => {
    const mockSdk = createMockSentryReact();
    const loadSdk = vi.fn().mockResolvedValue(mockSdk);

    const res = await initClientMonitoring({
      dsn: 'https://key@o0.ingest.sentry.io/999',
      environment: 'production',
      release: '1.0.0+abc1234',
      loadSdk,
    });
    expect(res).toEqual({ enabled: true, initialized: true });
    expect(loadSdk).toHaveBeenCalledTimes(1);

    const cfg = mockSdk.init.mock.calls[0][0];
    expect(cfg.sendDefaultPii).toBe(false);
    expect(cfg.tracesSampleRate).toBe(0);
    expect(cfg.replaysSessionSampleRate).toBe(0);
    expect(cfg.replaysOnErrorSampleRate).toBe(0);

    setMonitoringUser({ _id: '65f000000000000000000001', role: 'donor', email: 'donor@example.com' });
    expect(mockSdk.getUser().role).toBe('donor');
    expect(mockSdk.getUser().id).toMatch(/^u_[a-f0-9]{16}$/);
    expect(mockSdk.getUser().email).toBeUndefined();

    // Noise and 4xx filtering
    expect(cfg.beforeSend({ message: 'ResizeObserver loop completed' }, {})).toBeNull();
    expect(
      cfg.beforeSend(
        { message: 'Extension bug' },
        { originalException: { stack: 'at chrome-extension://abcd/content.js:1' } }
      )
    ).toBeNull();
    expect(
      cfg.beforeSend(
        { message: '422 error' },
        { originalException: { response: { status: 422 } } }
      )
    ).toBeNull();
    expect(cfg.beforeBreadcrumb({ message: 'SW fetch', data: { url: '/sw.js' } })).toBeNull();

    // Scrubber removes sensitive tokens, phones, Devanagari phones, Aadhaar, coordinates, codes & bodies
    const sanitized = cfg.beforeSend(
      {
        message:
          'Failed donor@example.com phone 9876543210 dev ९८७६५४३२१० aadhaar 1234 5678 9012 coords 19.0760, 72.8777 TRF-2026-000123 Batch: BX442 Paracetamol 650mg',
        user: { id: '65f000000000000000000001', role: 'donor', email: 'donor@example.com' },
        request: {
          url: 'https://app.example.com/donor/donate/65f000000000000000000001?token=secret123',
          headers: {
            authorization: 'Bearer abcdefghijk',
            cookie: 'mb_token=xyz',
            'idempotency-key': 'idem-key-1234567890',
          },
          cookies: { mb_token: 'xyz' },
          data: { password: 'secret', medicineName: 'Azithromycin' },
        },
        extra: { ocrText: 'Secret label scan', chat: 'Hi', reportContent: 'Unsafe' },
      },
      { originalException: new Error('Real 500 server crash') }
    );

    const dump = JSON.stringify(sanitized);
    expect(dump).not.toContain('donor@example.com');
    expect(dump).not.toContain('9876543210');
    expect(dump).not.toContain('९८७६५४३२१०');
    expect(dump).not.toContain('1234 5678 9012');
    expect(dump).not.toContain('19.0760');
    expect(dump).not.toContain('TRF-2026-000123');
    expect(dump).not.toContain('BX442');
    expect(dump).not.toContain('Paracetamol 650mg');
    expect(sanitized.request.headers.authorization).toBeUndefined();
    expect(sanitized.request.headers.cookie).toBeUndefined();
    expect(sanitized.request.headers['idempotency-key']).toBeUndefined();
    expect(dump).not.toContain('Secret label scan');
    expect(dump).not.toContain('mb_token');
    expect(dump).not.toContain('idem-key-1234567890');
    expect(sanitized.request.data).toBeUndefined();
    expect(sanitized.request.cookies).toBeUndefined();

    // Session event cap (already sent 1 above; consume remaining 19, 21st returns null)
    for (let i = 1; i < MAX_EVENTS_PER_SESSION; i += 1) {
      expect(cfg.beforeSend({ message: `Err ${i}` }, {})).not.toBeNull();
    }
    expect(cfg.beforeSend({ message: 'Overflow 21st' }, {})).toBeNull();
  });

  it('ErrorBoundary forwards unexpected UI crashes cleanly to monitoring when initialized', async () => {
    const mockSdk = createMockSentryReact();
    await initClientMonitoring({
      dsn: 'https://key@o0.ingest.sentry.io/999',
      loadSdk: vi.fn().mockResolvedValue(mockSdk),
    });

    const spyConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Bomb() {
      throw new Error('Synthetic UI crash for donor@example.com');
    }

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );

    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(mockSdk.captureException).toHaveBeenCalledTimes(1);
    expect(mockSdk._scopeTags.module).toBe('ErrorBoundary');
    spyConsole.mockRestore();
  });
});
