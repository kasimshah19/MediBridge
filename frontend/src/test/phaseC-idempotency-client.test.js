import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createIdempotencyKey,
  shouldAttachIdempotencyKey,
  createActionKeyTracker,
  withIdempotencyConfig,
} from '../utils/idempotency';
import api from '../api/axios';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Phase C Step 3: Frontend Idempotency Key Helper & Axios Retry Reuse', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('generates valid RFC 4122 UUID v4 keys (36 chars) per action intent and reuses until cleared', () => {
    const k1 = createIdempotencyKey();
    const k2 = createIdempotencyKey();
    expect(k1).toMatch(UUID_V4_RE);
    expect(k2).toMatch(UUID_V4_RE);
    expect(k1).not.toBe(k2);

    const tracker = createActionKeyTracker();
    const first = tracker.getKey('submit:don-1');
    const retry = tracker.getKey('submit:don-1');
    expect(retry).toBe(first);

    tracker.clearKey('submit:don-1');
    const nextIntent = tracker.getKey('submit:don-1');
    expect(nextIntent).not.toBe(first);
  });

  it('matches all critical POST routes and ignores GET/health routes', () => {
    expect(shouldAttachIdempotencyKey('post', '/donations/123/submit')).toBe(true);
    expect(shouldAttachIdempotencyKey('POST', '/claims/456/accept')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/claims/456/decline')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/transfers/789/handover-token')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/transfers/789/receive')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/inventory/lots/1/dispense')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/disposal/records')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/ratings')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/pickups/1/confirm')).toBe(true);
    expect(shouldAttachIdempotencyKey('post', '/abuse-reports')).toBe(true);
    expect(shouldAttachIdempotencyKey('get', '/donations/123/submit')).toBe(false);
    expect(shouldAttachIdempotencyKey('get', '/health')).toBe(false);
  });

  it('preserves pre-assigned Idempotency-Key across automatic 503 retries in Axios interceptor', async () => {
    const sentKeys = [];
    let callCount = 0;

    const origAdapter = api.defaults.adapter;
    api.defaults.adapter = async (cfg) => {
      sentKeys.push(cfg.headers['Idempotency-Key'] || cfg.headers['idempotency-key']);
      callCount += 1;
      if (callCount === 1) {
        const err = new Error('Gateway waking');
        err.config = cfg;
        err.response = { status: 503, data: { message: 'Service Unavailable' } };
        throw err;
      }
      return {
        data: { success: true, data: { ok: true } },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: cfg,
      };
    };

    try {
      const actionKey = createIdempotencyKey();
      const res = await api.post(
        '/claims',
        { donationId: '1', medicineIds: ['2'] },
        { ...withIdempotencyConfig(actionKey), _skipWakeDetect: false }
      );
      expect(res.data.success).toBe(true);
      expect(callCount).toBe(2);
      expect(sentKeys).toHaveLength(2);
      expect(sentKeys[0]).toBe(actionKey);
      expect(sentKeys[1]).toBe(actionKey);
    } finally {
      api.defaults.adapter = origAdapter;
    }
  }, 15000);
});
