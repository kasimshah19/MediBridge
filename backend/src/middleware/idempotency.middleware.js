import crypto from 'crypto';
import mongoose from 'mongoose';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import ApiError from '../utils/ApiError.js';

const KEY_REGEX = /^[A-Za-z0-9_.:-]{16,64}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_STORED_BODY_BYTES = 64 * 1024; // 64 KB

const SENSITIVE_FIELD_RE =
  /^(token|rawToken|handoverToken|qrUrl|qrDataUrl|password|passwordHash|secret|jwt|refreshToken|accessToken|cookie|resetPasswordToken|resetToken|encryptionKey|dsn|uri)$/i;

/**
 * Recursively sorts object keys for deterministic payload hashing.
 */
function canonicalize(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      const v = value[k];
      if (v !== undefined) {
        out[k] = canonicalize(v);
      }
    }
    return out;
  }
  return value;
}

export function hashRequestPayload(req) {
  const payload = canonicalize(req.body || {});
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
}

function getNormalizedRoute(req) {
  const raw = req.originalUrl || req.url || req.path || '/';
  return String(raw).split('?')[0];
}

export function scrubSensitiveResponseBody(input, depth = 0) {
  if (depth > 8) return null;
  if (input === null || input === undefined) return input;
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => scrubSensitiveResponseBody(item, depth + 1));
  }
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_FIELD_RE.test(k)) {
      continue;
    }
    out[k] = scrubSensitiveResponseBody(v, depth + 1);
  }
  return out;
}

function prepareStoredBody(body, { handoverTokenIssue = false } = {}) {
  if (handoverTokenIssue) {
    return {
      success: body?.success !== false,
      data: { handoverIssued: true },
    };
  }
  if (body === undefined || body === null) return null;

  let normalized;
  try {
    normalized = JSON.parse(JSON.stringify(body));
  } catch {
    return null;
  }

  const scrubbed = scrubSensitiveResponseBody(normalized);
  try {
    const bytes = Buffer.byteLength(JSON.stringify(scrubbed), 'utf8');
    if (bytes > MAX_STORED_BODY_BYTES) {
      return {
        success: scrubbed?.success ?? true,
        _omittedLargeBody: true,
        _bytes: bytes,
      };
    }
    return scrubbed;
  } catch {
    return null;
  }
}

/**
 * Optional Idempotency-Key guard for critical state-changing POST endpoints.
 * - Optional for legacy callers; validates 16-64 char key syntax when provided.
 * - Scoped by (userId, key, route) via unique MongoDB index.
 * - Enforces SHA-256 canonical body match -> 422 on payload mismatch.
 * - Returns 409 + Retry-After: 2 while identical request is in_progress.
 * - Replays stored 2xx/deterministic 4xx response (<= 64 KB, sensitive-field scrubbed) with
 *   `Idempotent-Replayed: true` (and `X-Idempotency-Replayed: true`).
 * - Handover token issuance never stores tokens and blocks replay under same key with 409.
 * - Marks 5xx / 429 / connection aborts `failed_retryable` so retries cleanly run again.
 */
export const idempotent = ({
  ttlMs = DEFAULT_TTL_MS,
  handoverTokenIssue = false,
} = {}) => {
  return async (req, res, next) => {
    const rawKey = req.get('Idempotency-Key');
    if (rawKey === undefined) {
      return next();
    }

    const key = String(rawKey).trim();
    if (!KEY_REGEX.test(key)) {
      return next(
        new ApiError(
          422,
          'Idempotency-Key must be 16 to 64 characters matching [A-Za-z0-9_.:-]+',
          [],
          '',
          null,
          'IDEMPOTENCY_KEY_INVALID'
        )
      );
    }

    if (mongoose.connection.readyState !== 1 || !req.user?._id) {
      return next();
    }

    const route = getNormalizedRoute(req);
    const scope = {
      userId: req.user._id,
      key,
      route,
    };
    const method = (req.method || 'POST').toUpperCase();
    const requestHash = hashRequestPayload(req);
    const expiresAt = new Date(Date.now() + ttlMs);

    let record = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        record = await IdempotencyRecord.create({
          ...scope,
          method,
          requestHash,
          status: 'in_progress',
          expiresAt,
        });
        break;
      } catch (err) {
        if (err?.code !== 11000) {
          return next(err);
        }

        const existing = await IdempotencyRecord.findOne(scope).lean();
        if (!existing) {
          continue;
        }

        if (existing.expiresAt && new Date(existing.expiresAt) <= new Date()) {
          await IdempotencyRecord.deleteOne({
            _id: existing._id,
            expiresAt: { $lte: new Date() },
          }).catch(() => {});
          continue;
        }

        if (existing.requestHash !== requestHash) {
          return next(
            new ApiError(
              422,
              'Idempotency key reused with a different request',
              [],
              '',
              null,
              'IDEMPOTENCY_KEY_CONFLICT'
            )
          );
        }

        if (existing.status === 'failed_retryable') {
          const reclaimed = await IdempotencyRecord.findOneAndUpdate(
            {
              _id: existing._id,
              status: 'failed_retryable',
              requestHash,
            },
            {
              $set: {
                status: 'in_progress',
                responseStatus: null,
                responseBody: null,
                expiresAt,
              },
            },
            { returnDocument: 'after' }
          );
          if (reclaimed) {
            record = reclaimed;
            break;
          }
          res.setHeader('Retry-After', '2');
          return next(
            new ApiError(
              409,
              'A request with this Idempotency-Key is currently in progress',
              [],
              '',
              null,
              'IDEMPOTENCY_IN_PROGRESS'
            )
          );
        }

        if (existing.status === 'in_progress') {
          res.setHeader('Retry-After', '2');
          return next(
            new ApiError(
              409,
              'A request with this Idempotency-Key is currently in progress',
              [],
              '',
              null,
              'IDEMPOTENCY_IN_PROGRESS'
            )
          );
        }

        if (handoverTokenIssue || existing.handoverTokenIssued) {
          return next(
            new ApiError(
              409,
              'Handover token already issued under this key; generate again with a new key',
              [],
              '',
              null,
              'HANDOVER_IDEMPOTENCY_REISSUE_BLOCKED'
            )
          );
        }

        res.setHeader('Idempotent-Replayed', 'true');
        res.setHeader('X-Idempotency-Replayed', 'true');
        return res.status(existing.responseStatus || 200).json(existing.responseBody);
      }
    }

    if (!record) {
      res.setHeader('Retry-After', '2');
      return next(
        new ApiError(
          409,
          'Could not acquire idempotency lock; please retry',
          [],
          '',
          null,
          'IDEMPOTENCY_IN_PROGRESS'
        )
      );
    }

    let settled = false;
    const origJson = res.json.bind(res);

    res.on('close', () => {
      if (!settled && !res.writableEnded) {
        settled = true;
        IdempotencyRecord.updateOne(
          { _id: record._id, status: 'in_progress' },
          { $set: { status: 'failed_retryable' } }
        ).catch(() => {});
      }
    });

    res.json = (body) => {
      if (settled) {
        return origJson(body);
      }
      settled = true;
      const statusCode = res.statusCode || 200;

      if (statusCode >= 500 || statusCode === 429) {
        IdempotencyRecord.updateOne(
          { _id: record._id },
          {
            $set: {
              status: 'failed_retryable',
              responseStatus: statusCode,
              responseBody: null,
            },
          }
        )
          .catch(() => {})
          .finally(() => origJson(body));
        return res;
      }

      const storedBody = prepareStoredBody(body, { handoverTokenIssue });
      IdempotencyRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            status: 'completed',
            responseStatus: statusCode,
            responseBody: storedBody,
            handoverTokenIssued: Boolean(handoverTokenIssue && statusCode < 400),
          },
        }
      )
        .catch(() => {})
        .finally(() => origJson(body));

      return res;
    };

    return next();
  };
};

export const idempotentPost = idempotent;

export default idempotent;
