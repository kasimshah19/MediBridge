/* global __APP_VERSION__ */
const SENSITIVE_KEY_RE =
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

const MAX_EVENTS_PER_SESSION = 20;
const SESSION_COUNT_KEY = 'mb_sentry_evt_count';

let sentryInstance = null;
let initPromise = null;
let initialized = false;
let sessionEventCount = 0;
let cachedUser = null;
let cachedRelease = null;

function syncOpaqueHash(input) {
  if (!input) return null;
  const str = String(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `u_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function hashFrontendUserId(userId) {
  return syncOpaqueHash(userId);
}

export function redactFrontendString(value) {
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

export function scrubFrontendObject(input, depth = 0) {
  if (depth > 8) return '[MAX_DEPTH]';
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return redactFrontendString(input);
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => scrubFrontendObject(item, depth + 1));
  }
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = scrubFrontendObject(v, depth + 1);
    }
  }
  return out;
}

export function normalizeFrontendUrl(raw = '') {
  const pathOnly = String(raw || '').split('?')[0].split('#')[0];
  return pathOnly
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, '/:id')
    .replace(/\/(TRF|DON|MED|CLM|DSP|ABR)-[A-Z0-9-]+(?=\/|$)/gi, '/:code') || '/';
}

export function shouldIgnoreFrontendError(err, event = null) {
  const status = err?.response?.status ?? err?.statusCode ?? err?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return true;
  }

  const name = String(err?.name || event?.exception?.values?.[0]?.type || '');
  const code = String(err?.code || '');
  const msg = String(
    err?.message || event?.message || event?.exception?.values?.[0]?.value || ''
  );

  if (['AbortError', 'CanceledError'].includes(name) || code === 'ERR_CANCELED') {
    return true;
  }
  if (/cancelled|canceled|aborted/i.test(msg)) {
    return true;
  }
  if (/ResizeObserver loop/i.test(msg)) {
    return true;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (/Network Error|Failed to fetch|Load failed/i.test(msg) && typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (/sw\.js|ocr-sw\.js|serviceWorker|ServiceWorker/i.test(msg)) {
    return true;
  }

  const frames = event?.exception?.values?.[0]?.stacktrace?.frames || [];
  if (
    frames.some((f) =>
      /^(chrome|moz|safari|safari-web|ms-browser)-extension:\/\//i.test(String(f?.filename || ''))
    ) ||
    /(chrome|moz|safari)-extension:\/\//i.test(String(err?.stack || ''))
  ) {
    return true;
  }

  return false;
}

export function scrubFrontendBreadcrumb(bc) {
  if (!bc || typeof bc !== 'object') return bc;
  const rawUrl = String(bc.data?.url || bc.message || '');
  if (/\/sw\.js|\/ocr-sw\.js|service[- ]?worker|extension:\/\//i.test(rawUrl)) {
    return null;
  }
  const copy = { ...bc };
  if (copy.message) copy.message = redactFrontendString(copy.message);
  if (copy.data) {
    const dataCopy = { ...copy.data };
    delete dataCopy.requestBody;
    delete dataCopy.responseBody;
    delete dataCopy.body;
    delete dataCopy.cookies;
    if (dataCopy.url) {
      dataCopy.url = normalizeFrontendUrl(dataCopy.url);
    }
    copy.data = scrubFrontendObject(dataCopy);
  }
  return copy;
}

export function scrubFrontendEvent(event) {
  if (!event || typeof event !== 'object') return event;
  const cleaned = { ...event };

  if (cleaned.message) {
    cleaned.message = redactFrontendString(cleaned.message);
  }

  if (cleaned.user && typeof cleaned.user === 'object') {
    const opaqueId = cleaned.user.id ? hashFrontendUserId(cleaned.user.id) : null;
    cleaned.user = {
      ...(opaqueId ? { id: opaqueId } : {}),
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
      reqCopy.headers = scrubFrontendObject(filteredHeaders);
    }
    if (reqCopy.query_string !== undefined) {
      reqCopy.query_string = redactFrontendString(
        typeof reqCopy.query_string === 'string' ? reqCopy.query_string : ''
      );
    }
    if (reqCopy.url) {
      reqCopy.url = normalizeFrontendUrl(reqCopy.url);
    }
    cleaned.request = reqCopy;
  }

  if (cleaned.extra) {
    cleaned.extra = scrubFrontendObject(cleaned.extra);
  }
  if (cleaned.contexts) {
    const ctxCopy = { ...cleaned.contexts };
    delete ctxCopy.replay;
    delete ctxCopy.screenshot;
    cleaned.contexts = scrubFrontendObject(ctxCopy);
  }
  if (Array.isArray(cleaned.breadcrumbs)) {
    cleaned.breadcrumbs = cleaned.breadcrumbs.map(scrubFrontendBreadcrumb).filter(Boolean);
  }
  if (cleaned.exception?.values) {
    cleaned.exception = {
      ...cleaned.exception,
      values: cleaned.exception.values.map((val) => ({
        ...val,
        ...(val?.value ? { value: redactFrontendString(val.value) } : {}),
      })),
    };
  }

  return cleaned;
}

function getSessionCount() {
  try {
    const stored = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSION_COUNT_KEY) : null;
    const parsed = Number(stored);
    return Number.isFinite(parsed) ? Math.max(sessionEventCount, parsed) : sessionEventCount;
  } catch {
    return sessionEventCount;
  }
}

function incrementSessionCount() {
  sessionEventCount = getSessionCount() + 1;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SESSION_COUNT_KEY, String(sessionEventCount));
    }
  } catch {
    // ignore storage quota errors
  }
  return sessionEventCount;
}

export function getMonitoringEnvConfig() {
  const envObj = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  const dsn = String(envObj.VITE_SENTRY_DSN || '').trim();
  const environment = String(envObj.VITE_SENTRY_ENVIRONMENT || envObj.MODE || 'development').trim();
  const rawTraces = Number(envObj.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0);
  const tracesSampleRate = Number.isFinite(rawTraces) && rawTraces >= 0 && rawTraces <= 1 ? rawTraces : 0;
  const rawSample = Number(envObj.VITE_SENTRY_SAMPLE_RATE ?? 1);
  const sampleRate = Number.isFinite(rawSample) && rawSample >= 0 && rawSample <= 1 ? rawSample : 1;
  const release = String(
    envObj.VITE_SENTRY_RELEASE || (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '')
  ).trim();
  return { dsn, environment, tracesSampleRate, sampleRate, release };
}

/**
 * Dynamically imports and initializes @sentry/react ONLY when VITE_SENTRY_DSN is present.
 * Returns immediately with zero SDK import/network activity when DSN is absent.
 */
export async function initClientMonitoring({
  dsn,
  environment,
  release,
  tracesSampleRate,
  sampleRate,
  loadSdk = () => import('@sentry/react'),
} = {}) {
  const cfg = getMonitoringEnvConfig();
  const resolvedDsn = String(dsn ?? cfg.dsn ?? '').trim();
  if (!resolvedDsn) {
    initialized = false;
    sentryInstance = null;
    return { enabled: false, initialized: false };
  }

  if (initPromise) return initPromise;

  initPromise = (async () => {
    const sdk = await loadSdk();
    const resolvedEnv = environment ?? cfg.environment;
    const resolvedRelease = (release ?? cfg.release) || undefined;
    const resolvedTraces =
      typeof tracesSampleRate === 'number' && tracesSampleRate >= 0 && tracesSampleRate <= 1
        ? tracesSampleRate
        : cfg.tracesSampleRate;
    const resolvedSample =
      typeof sampleRate === 'number' && sampleRate >= 0 && sampleRate <= 1
        ? sampleRate
        : cfg.sampleRate;

    cachedRelease = resolvedRelease || null;

    sdk.init({
      dsn: resolvedDsn,
      environment: resolvedEnv,
      ...(resolvedRelease ? { release: resolvedRelease } : {}),
      sendDefaultPii: false,
      tracesSampleRate: resolvedTraces,
      sampleRate: resolvedSample,
      maxBreadcrumbs: 20,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      beforeBreadcrumb(breadcrumb) {
        return scrubFrontendBreadcrumb(breadcrumb);
      },
      beforeSend(event, hint) {
        if (shouldIgnoreFrontendError(hint?.originalException, event)) {
          return null;
        }
        if (getSessionCount() >= MAX_EVENTS_PER_SESSION) {
          return null;
        }
        incrementSessionCount();
        return scrubFrontendEvent(event);
      },
    });

    if (cachedUser && typeof sdk.setUser === 'function') {
      sdk.setUser(cachedUser);
    }

    sentryInstance = sdk;
    initialized = true;
    return { enabled: true, initialized: true };
  })();

  return initPromise;
}

/**
 * Schedules Sentry SDK lazy-loading cleanly during browser idle time after initial paint.
 */
export function scheduleMonitoringInit(options = {}) {
  const cfg = getMonitoringEnvConfig();
  const dsn = String(options.dsn ?? cfg.dsn ?? '').trim();
  if (!dsn || typeof window === 'undefined') {
    return () => {};
  }

  if (typeof window.requestIdleCallback === 'function') {
    const idleId = window.requestIdleCallback(() => {
      initClientMonitoring(options).catch(() => {});
    }, { timeout: 2500 });
    return () => window.cancelIdleCallback?.(idleId);
  }

  const timerId = window.setTimeout(() => {
    initClientMonitoring(options).catch(() => {});
  }, 1200);
  return () => window.clearTimeout(timerId);
}

export function setMonitoringUser(user) {
  if (!user || (!user._id && !user.id)) {
    cachedUser = null;
  } else {
    cachedUser = {
      id: hashFrontendUserId(user._id || user.id),
      ...(user.role ? { role: String(user.role) } : {}),
    };
  }
  if (initialized && sentryInstance && typeof sentryInstance.setUser === 'function') {
    sentryInstance.setUser(cachedUser);
  }
  return cachedUser;
}

export async function captureClientException(
  err,
  { module: modName = 'client', requestId = null, route = null, statusCode = null } = {}
) {
  const cfg = getMonitoringEnvConfig();
  if (!cfg.dsn && !initialized) return false;
  if (shouldIgnoreFrontendError(err)) return false;
  if (typeof statusCode === 'number' && statusCode < 500) return false;
  if (getSessionCount() >= MAX_EVENTS_PER_SESSION) return false;

  if (!initialized) {
    try {
      await initClientMonitoring();
    } catch {
      return false;
    }
  }
  if (!initialized || !sentryInstance) return false;

  try {
    sentryInstance.withScope((scope) => {
      if (modName) scope.setTag('module', String(modName));
      if (requestId) scope.setTag('requestId', String(requestId));
      const activeRoute =
        route || (typeof window !== 'undefined' ? window.location?.pathname : '/');
      scope.setTag('route', normalizeFrontendUrl(activeRoute));
      if (cachedRelease) scope.setTag('release', cachedRelease);
      if (statusCode) scope.setTag('statusCode', String(statusCode));
      if (cachedUser && typeof scope.setUser === 'function') {
        scope.setUser(cachedUser);
      }
      sentryInstance.captureException(err instanceof Error ? err : new Error(String(err)));
    });
    return true;
  } catch {
    return false;
  }
}

export function isClientMonitoringInitialized() {
  return initialized;
}

export function resetClientMonitoringForTest() {
  sentryInstance = null;
  initPromise = null;
  initialized = false;
  sessionEventCount = 0;
  cachedUser = null;
  cachedRelease = null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_COUNT_KEY);
    }
  } catch {
    // ignore
  }
}

export { MAX_EVENTS_PER_SESSION };
