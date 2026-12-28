import * as Sentry from '@sentry/node';
import env from './env.js';

let monitoringEnabled = false;

const SENSITIVE_KEY_PATTERN =
  /(password|passphrase|token|secret|jwt|cookie|authorization|uri|dsn|phone|email|address|coordinates|vapid|smtp|credit|card)/i;

const MONGO_URI_RE = /mongodb(\+srv)?:\/\/[^\s'"]+/gi;
const BEARER_RE = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const INDIA_PHONE_RE = /(?<!\d)[6-9]\d{9}(?!\d)/g;

/**
 * Redacts PII and secrets from arbitrary strings before leaving the server.
 */
export function redactPiiString(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(MONGO_URI_RE, 'mongodb$1://<redacted>')
    .replace(BEARER_RE, 'Bearer [REDACTED_TOKEN]')
    .replace(JWT_RE, '[REDACTED_JWT]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INDIA_PHONE_RE, '[REDACTED_PHONE]');
}

/**
 * Recursively scrubs sensitive keys and inline PII strings from plain objects/arrays.
 */
export function scrubObjectPii(input, depth = 0) {
  if (depth > 8) return '[MAX_DEPTH]';
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return redactPiiString(input);
  if (typeof input !== 'object') return input;

  if (Array.isArray(input)) {
    return input.map((item) => scrubObjectPii(item, depth + 1));
  }

  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = scrubObjectPii(v, depth + 1);
    }
  }
  return out;
}

/**
 * Sentry beforeSend sanitizer ensuring zero PII, credentials, or auth headers ever leave the app.
 */
export function scrubEventPii(event) {
  if (!event || typeof event !== 'object') return event;

  const cleaned = { ...event };

  if (cleaned.message) {
    cleaned.message = redactPiiString(cleaned.message);
  }

  if (cleaned.user) {
    cleaned.user = cleaned.user.id ? { id: String(cleaned.user.id) } : undefined;
  }

  if (cleaned.request && typeof cleaned.request === 'object') {
    const reqCopy = { ...cleaned.request };
    delete reqCopy.cookies;
    if (reqCopy.headers) {
      reqCopy.headers = scrubObjectPii(reqCopy.headers);
    }
    if (reqCopy.data !== undefined) {
      reqCopy.data = scrubObjectPii(reqCopy.data);
    }
    if (reqCopy.query_string !== undefined) {
      reqCopy.query_string = scrubObjectPii(reqCopy.query_string);
    }
    if (reqCopy.url) {
      reqCopy.url = redactPiiString(String(reqCopy.url));
    }
    cleaned.request = reqCopy;
  }

  if (cleaned.extra) {
    cleaned.extra = scrubObjectPii(cleaned.extra);
  }

  if (cleaned.contexts) {
    cleaned.contexts = scrubObjectPii(cleaned.contexts);
  }

  if (Array.isArray(cleaned.breadcrumbs)) {
    cleaned.breadcrumbs = cleaned.breadcrumbs.map((bc) => ({
      ...bc,
      ...(bc?.message ? { message: redactPiiString(bc.message) } : {}),
      ...(bc?.data ? { data: scrubObjectPii(bc.data) } : {}),
    }));
  }

  if (cleaned.exception?.values) {
    cleaned.exception = {
      ...cleaned.exception,
      values: cleaned.exception.values.map((val) => ({
        ...val,
        ...(val?.value ? { value: redactPiiString(val.value) } : {}),
      })),
    };
  }

  return cleaned;
}

/**
 * Initializes optional free Sentry SDK monitoring ONLY when SENTRY_DSN is explicitly configured.
 */
export function initErrorMonitoring({
  dsn = env.SENTRY_DSN,
  environment = env.NODE_ENV,
  release = env.SENTRY_RELEASE || undefined,
  sentryClient = Sentry,
} = {}) {
  const cleanDsn = typeof dsn === 'string' ? dsn.trim() : '';
  if (!cleanDsn) {
    monitoringEnabled = false;
    return { enabled: false, initialized: false };
  }

  sentryClient.init({
    dsn: cleanDsn,
    environment,
    ...(release ? { release } : {}),
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend(event) {
      return scrubEventPii(event);
    },
  });

  monitoringEnabled = true;
  return { enabled: true, initialized: true };
}

export function isMonitoringEnabled() {
  return monitoringEnabled;
}

/**
 * Captures 5xx server/unexpected errors when monitoring is enabled. Never throws and ignores 4xx.
 */
export function captureExceptionSafe(
  err,
  { statusCode = 500, requestId = null, route = null, method = null, errorCode = null } = {},
  sentryClient = Sentry
) {
  if (!monitoringEnabled) return false;
  if (typeof statusCode === 'number' && statusCode < 500) return false;

  try {
    sentryClient.withScope((scope) => {
      if (requestId) scope.setTag('requestId', String(requestId));
      if (route) scope.setTag('route', redactPiiString(String(route)));
      if (method) scope.setTag('method', String(method).toUpperCase());
      if (errorCode) scope.setTag('errorCode', String(errorCode));
      scope.setTag('statusCode', String(statusCode || 500));
      sentryClient.captureException(err instanceof Error ? err : new Error(String(err)));
    });
    return true;
  } catch {
    return false;
  }
}

export function resetMonitoringStateForTest() {
  monitoringEnabled = false;
}

export default {
  initErrorMonitoring,
  isMonitoringEnabled,
  captureExceptionSafe,
  scrubEventPii,
  scrubObjectPii,
  redactPiiString,
  resetMonitoringStateForTest,
};
