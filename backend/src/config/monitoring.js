import crypto from 'crypto';
import * as Sentry from '@sentry/node';
import env from './env.js';

let monitoringEnabled = false;
let activeRelease = null;

const SENSITIVE_KEY_PATTERN =
  /(password|passphrase|token|secret|jwt|cookie|set-cookie|authorization|x-cron-secret|idempotency-key|x-idempotency-replayed|uri|dsn|phone|email|address|pickupAddress|line1|coordinates|lat|lng|latitude|longitude|vapid|smtp|credit|card|aadhaar|ocr|ocrText|rawText|image|images|photo|photos|chat|message|messages|report|reports|reportContent|medicineName|batch|batchNumber|handoverCode|transferCode)/i;

const MONGO_URI_RE = /mongodb(\+srv)?:\/\/[^\s'"]+/gi;
const BEARER_RE = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const QUERY_TOKEN_RE = /([?&](?:token|handoverToken|resetToken|auth|key|secret|code)=)[^&\s#'"]+/gi;
const INDIA_PHONE_RE = /(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)/g;
const DEVANAGARI_PHONE_RE = /(?<![०-९])[०-९]{10}(?![०-९])/g;
const AADHAAR_LATIN_RE = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;
const AADHAAR_DEV_RE = /(?<![०-९])[०-९]{4}[\s-]?[०-९]{4}[\s-]?[०-९]{4}(?![०-९])/g;
const COORDS_PAIR_RE = /(-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,})/g;
const HANDOVER_CODE_RE = /\b(TRF|HANDOVER)-[A-Z0-9-]{3,}\b/gi;
const CLINICAL_ID_RE = /\b(MED|DON|CLM|DSP|ABR)-\d{4}-\d{3,}\b/gi;
const BATCH_FREE_TEXT_RE = /\b(Batch(?:\s*(?:No\.?|Number|#))?[:\s#-]*)[A-Za-z0-9-]{3,}\b/gi;
const MEDICINE_DOSE_RE =
  /\b(?:(?:medicine(?:\s*name)?|drug|item)\s*[:=]\s*[^\s,;}\]]+(?:\s+[A-Za-z0-9.-]+){0,3}|[A-Z][A-Za-z]{2,}(?:\s+[A-Za-z]+)?\s+\d{1,4}\s?(?:mg|mcg|ml|iu|gm)\b)/gi;
const DROP_HEADER_KEY_RE =
  /^(authorization|cookie|set-cookie|x-cron-secret|idempotency-key|x-idempotency-replayed)$/i;

export function hashOpaqueUserId(rawId) {
  if (!rawId) return null;
  return crypto
    .createHash('sha256')
    .update(String(rawId))
    .digest('hex')
    .slice(0, 16);
}

/**
 * Redacts PII, tokens, coordinates, codes, and secrets from arbitrary strings before leaving the server.
 */
export function redactPiiString(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(MONGO_URI_RE, 'mongodb$1://<redacted>')
    .replace(BEARER_RE, 'Bearer [REDACTED_TOKEN]')
    .replace(JWT_RE, '[REDACTED_JWT]')
    .replace(QUERY_TOKEN_RE, '$1[REDACTED_TOKEN]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(AADHAAR_LATIN_RE, '[REDACTED_ID]')
    .replace(AADHAAR_DEV_RE, '[REDACTED_ID]')
    .replace(INDIA_PHONE_RE, '[REDACTED_PHONE]')
    .replace(DEVANAGARI_PHONE_RE, '[REDACTED_PHONE]')
    .replace(COORDS_PAIR_RE, '[REDACTED_COORDS]')
    .replace(HANDOVER_CODE_RE, '[REDACTED_CODE]')
    .replace(CLINICAL_ID_RE, '[REDACTED_REF]')
    .replace(MEDICINE_DOSE_RE, '[REDACTED_MEDICINE]')
    .replace(BATCH_FREE_TEXT_RE, '$1[REDACTED_BATCH]');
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

export function normalizeRoutePattern(reqOrUrl = '') {
  if (!reqOrUrl) return '/';
  if (typeof reqOrUrl === 'object') {
    if (reqOrUrl.route?.path) {
      const base = reqOrUrl.baseUrl || '';
      const routePath = typeof reqOrUrl.route.path === 'string' ? reqOrUrl.route.path : '';
      return `${base}${routePath}` || '/';
    }
    const raw = reqOrUrl.originalUrl || reqOrUrl.url || '/';
    return normalizeRoutePattern(String(raw));
  }
  const pathOnly = String(reqOrUrl).split('?')[0];
  return pathOnly
    .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, '/:id')
    .replace(/\/(TRF|DON|MED|CLM|DSP|ABR)-[A-Z0-9-]+(?=\/|$)/gi, '/:code');
}

export function scrubBreadcrumb(breadcrumb) {
  if (!breadcrumb || typeof breadcrumb !== 'object') return breadcrumb;
  const url = String(breadcrumb.data?.url || breadcrumb.message || '');
  if (/\/sw\.js|\/ocr-sw\.js|service[- ]?worker/i.test(url)) {
    return null;
  }
  const copy = { ...breadcrumb };
  if (copy.message) copy.message = redactPiiString(copy.message);
  if (copy.data) {
    const dataCopy = { ...copy.data };
    delete dataCopy.requestBody;
    delete dataCopy.responseBody;
    delete dataCopy.body;
    delete dataCopy.cookies;
    if (dataCopy.url) {
      dataCopy.url = normalizeRoutePattern(String(dataCopy.url));
    }
    copy.data = scrubObjectPii(dataCopy);
  }
  return copy;
}

export function shouldIgnoreServerError(err, statusCode = 500) {
  if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) return true;
  if (err && typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500) {
    return true;
  }
  const name = String(err?.name || '');
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  if (['ValidationError', 'CastError', 'AbortError', 'CanceledError'].includes(name)) {
    return true;
  }
  if (['ERR_CANCELED', 'ECONNRESET', 'EPIPE'].includes(code)) {
    return true;
  }
  if (/sw\.js|service worker/i.test(msg)) {
    return true;
  }
  return false;
}

/**
 * Sentry beforeSend sanitizer ensuring zero PII, request bodies, cookies, or secrets leave the server.
 */
export function scrubEventPii(event) {
  if (!event || typeof event !== 'object') return event;

  const cleaned = { ...event };

  if (cleaned.message) {
    cleaned.message = redactPiiString(cleaned.message);
  }

  if (cleaned.user && typeof cleaned.user === 'object') {
    const hashed = cleaned.user.id ? hashOpaqueUserId(cleaned.user.id) : null;
    cleaned.user = {
      ...(hashed ? { id: hashed } : {}),
      ...(cleaned.user.role ? { role: String(cleaned.user.role) } : {}),
    };
  }

  if (cleaned.request && typeof cleaned.request === 'object') {
    const reqCopy = { ...cleaned.request };
    delete reqCopy.cookies;
    delete reqCopy.data;
    if (reqCopy.headers && typeof reqCopy.headers === 'object') {
      const filteredHeaders = {};
      for (const [hk, hv] of Object.entries(reqCopy.headers)) {
        if (!DROP_HEADER_KEY_RE.test(hk)) {
          filteredHeaders[hk] = hv;
        }
      }
      reqCopy.headers = scrubObjectPii(filteredHeaders);
    }
    if (reqCopy.query_string !== undefined) {
      reqCopy.query_string = redactPiiString(
        typeof reqCopy.query_string === 'string' ? reqCopy.query_string : ''
      );
    }
    if (reqCopy.url) {
      reqCopy.url = normalizeRoutePattern(String(reqCopy.url));
    }
    cleaned.request = reqCopy;
  }

  if (cleaned.extra) {
    cleaned.extra = scrubObjectPii(cleaned.extra);
  }

  if (cleaned.contexts) {
    const ctxCopy = { ...cleaned.contexts };
    delete ctxCopy.replay;
    delete ctxCopy.screenshot;
    cleaned.contexts = scrubObjectPii(ctxCopy);
  }

  if (Array.isArray(cleaned.breadcrumbs)) {
    cleaned.breadcrumbs = cleaned.breadcrumbs.map(scrubBreadcrumb).filter(Boolean);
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
  environment = env.SENTRY_ENVIRONMENT || env.NODE_ENV,
  release = env.SENTRY_RELEASE || process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || '',
  tracesSampleRate = env.SENTRY_TRACES_SAMPLE_RATE ?? 0,
  sentryClient = Sentry,
} = {}) {
  const cleanDsn = typeof dsn === 'string' ? dsn.trim() : '';
  if (!cleanDsn) {
    monitoringEnabled = false;
    activeRelease = null;
    return { enabled: false, initialized: false };
  }

  activeRelease = release ? String(release).trim() : null;
  const resolvedRate =
    typeof tracesSampleRate === 'number' && tracesSampleRate >= 0 && tracesSampleRate <= 1
      ? tracesSampleRate
      : 0;

  sentryClient.init({
    dsn: cleanDsn,
    environment,
    ...(activeRelease ? { release: activeRelease } : {}),
    sendDefaultPii: false,
    tracesSampleRate: resolvedRate,
    beforeBreadcrumb(breadcrumb) {
      return scrubBreadcrumb(breadcrumb);
    },
    beforeSend(event, hint) {
      if (hint?.originalException && shouldIgnoreServerError(hint.originalException)) {
        return null;
      }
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
 * Captures 5xx server/unexpected errors when monitoring is enabled. Never throws and ignores 4xx/cancelled.
 */
export function captureExceptionSafe(
  err,
  {
    statusCode = 500,
    requestId = null,
    route = null,
    module: modName = null,
    method = null,
    errorCode = null,
    user = null,
  } = {},
  sentryClient = Sentry
) {
  if (!monitoringEnabled) return false;
  if (shouldIgnoreServerError(err, statusCode)) return false;

  try {
    sentryClient.withScope((scope) => {
      if (requestId) scope.setTag('requestId', String(requestId));
      if (route) scope.setTag('route', normalizeRoutePattern(String(route)));
      if (modName) scope.setTag('module', String(modName));
      if (activeRelease) scope.setTag('release', activeRelease);
      if (method) scope.setTag('method', String(method).toUpperCase());
      if (errorCode) scope.setTag('errorCode', String(errorCode));
      scope.setTag('statusCode', String(statusCode || 500));
      if (user && (user._id || user.id) && typeof scope.setUser === 'function') {
        scope.setUser({
          id: hashOpaqueUserId(user._id || user.id),
          ...(user.role ? { role: String(user.role) } : {}),
        });
      }
      sentryClient.captureException(err instanceof Error ? err : new Error(String(err)));
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Captures failed background JobRun executions using job/trigger codes only (zero PII).
 */
export function captureJobFailureSafe(
  jobName,
  err,
  { trigger = 'unknown', runId = null, durationMs = null } = {},
  sentryClient = Sentry
) {
  return captureExceptionSafe(
    err instanceof Error ? err : new Error(String(err || `Job failed: ${jobName}`)),
    {
      statusCode: 500,
      route: `job:${String(jobName || 'unknown')}`,
      module: 'cron-job',
      errorCode: 'JOB_RUN_FAILED',
      requestId: runId ? String(runId) : `job-${jobName}-${trigger}`,
      ...(durationMs !== null ? { method: String(trigger) } : {}),
    },
    sentryClient
  );
}

/**
 * Captures exhausted/failed Outbox rows using safe event/template codes only (zero PII).
 */
export function captureOutboxFailureSafe(
  { eventType = 'unknown', template = 'none', errorCode = 'OUTBOX_DELIVERY_FAILED' } = {},
  err = null,
  sentryClient = Sentry
) {
  const safeErr =
    err instanceof Error
      ? err
      : new Error(`Outbox delivery exhausted: type=${eventType}, template=${template || 'none'}`);
  return captureExceptionSafe(
    safeErr,
    {
      statusCode: 500,
      route: `outbox:${String(eventType)}:${String(template || 'none')}`,
      module: 'outbox',
      errorCode: String(errorCode),
    },
    sentryClient
  );
}

export async function flushMonitoringSafe(timeoutMs = 1500, sentryClient = Sentry) {
  if (!monitoringEnabled || typeof sentryClient.flush !== 'function') return false;
  try {
    return await sentryClient.flush(timeoutMs);
  } catch {
    return false;
  }
}

export function resetMonitoringStateForTest() {
  monitoringEnabled = false;
  activeRelease = null;
}

export default {
  initErrorMonitoring,
  isMonitoringEnabled,
  captureExceptionSafe,
  captureJobFailureSafe,
  captureOutboxFailureSafe,
  flushMonitoringSafe,
  scrubEventPii,
  scrubObjectPii,
  scrubBreadcrumb,
  redactPiiString,
  normalizeRoutePattern,
  hashOpaqueUserId,
  resetMonitoringStateForTest,
};
