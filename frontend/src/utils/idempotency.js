const IDEMPOTENT_POST_PATTERNS = [
  /^\/donations(?:\/[^/]+\/(?:submit|cancel|items\/[^/]+\/(?:respond|appeal)))?$/,
  /^\/claims(?:\/[^/]+\/(?:accept|decline|cancel))?$/,
  /^\/transfers\/[^/]+\/(?:handover-token|receive)$/,
  /^\/transfers\/handover\/lookup$/,
  /^\/disposal\/records$/,
  /^\/inventory\/lots\/[^/]+\/(?:dispense|write-off)$/,
  /^\/inventory\/movements\/[^/]+\/reverse$/,
  /^\/ratings$/,
  /^\/pickups\/[^/]+\/(?:propose|confirm|decline|reschedule|no-show)$/,
  /^\/abuse-reports$/,
  /^\/safety-reports$/,
  /^\/verification(?:s)?\/(?:donations\/[^/]+\/claim|items\/[^/]+\/decision)$/,
];

/**
 * Generates an RFC 4122 UUID v4 (36 chars) for Idempotency-Key headers.
 */
export function createIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Normalizes an Axios URL path against baseURL for idempotency route matching.
 */
export function normalizeApiPath(rawUrl = '') {
  const withoutOrigin = String(rawUrl || '').replace(/^https?:\/\/[^/]+/i, '');
  const withoutApiPrefix = withoutOrigin.replace(/^\/api(?=\/|$)/i, '');
  const pathOnly = withoutApiPrefix.split('?')[0];
  return pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
}

export function shouldAttachIdempotencyKey(method, url) {
  if (String(method || '').toLowerCase() !== 'post') return false;
  const norm = normalizeApiPath(url);
  return IDEMPOTENT_POST_PATTERNS.some((re) => re.test(norm));
}

export function withIdempotencyConfig(key, config = {}) {
  const existing = config?.headers?.['Idempotency-Key'] || config?.headers?.['idempotency-key'];
  const resolved = existing || key || createIdempotencyKey();
  return {
    ...config,
    headers: {
      ...(config.headers || {}),
      'Idempotency-Key': resolved,
    },
  };
}

/**
 * Tracks one Idempotency-Key per user action intent:
 * reuses the same key across retries until `clear(actionId)` is called on completion.
 */
export function createActionKeyTracker() {
  const keys = new Map();
  return {
    getKey(actionId) {
      const id = String(actionId || 'default');
      if (!keys.has(id)) {
        keys.set(id, createIdempotencyKey());
      }
      return keys.get(id);
    },
    clearKey(actionId) {
      keys.delete(String(actionId || 'default'));
    },
    reset() {
      keys.clear();
    },
  };
}

export default {
  createIdempotencyKey,
  normalizeApiPath,
  shouldAttachIdempotencyKey,
  withIdempotencyConfig,
  createActionKeyTracker,
};
