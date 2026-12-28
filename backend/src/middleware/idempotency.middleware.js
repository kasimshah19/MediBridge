import crypto from 'crypto';
import mongoose from 'mongoose';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import ApiError from '../utils/ApiError.js';

const KEY_REGEX = /^[A-Za-z0-9_.:-]{1,128}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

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
  const payload = canonicalize({
    params: req.params || {},
    body: req.body || {},
  });
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
}

function getNormalizedPath(req) {
  const raw = req.originalUrl || req.url || req.path || '/';
  return String(raw).split('?')[0];
}

function serializeBody(body) {
  if (body === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(body));
  } catch {
    return body;
  }
}

/**
 * Optional Idempotency-Key guard for critical state-changing POST endpoints.
 * - If no Idempotency-Key header is supplied, passes straight through (backward-compatible).
 * - Validates key syntax (1..128 chars, [A-Za-z0-9_.:-]).
 * - Enforces payload match (422 if reused with a different body/params).
 * - Returns 409 if an identical request is currently in_progress.
 * - Replays stored status + JSON body + X-Idempotency-Replayed: true on repeat after completion.
 * - Releases the in_progress lock on 5xx, 429, or premature connection close.
 */
export const idempotentPost = ({ ttlMs = DEFAULT_TTL_MS } = {}) => {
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
          'Idempotency-Key must be 1 to 128 characters matching [A-Za-z0-9_.:-]+',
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

    const scope = {
      userId: req.user._id,
      method: (req.method || 'POST').toUpperCase(),
      path: getNormalizedPath(req),
      key,
    };
    const requestHash = hashRequestPayload(req);
    const expiresAt = new Date(Date.now() + ttlMs);

    let record = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        record = await IdempotencyRecord.create({
          ...scope,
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
          // Concurrent failure released the lock between create and findOne; retry once.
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
              'Idempotency-Key cannot be reused with a different request payload',
              [],
              '',
              null,
              'IDEMPOTENCY_KEY_CONFLICT'
            )
          );
        }

        if (existing.status === 'in_progress') {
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

        res.setHeader('X-Idempotency-Replayed', 'true');
        return res.status(existing.statusCode || 200).json(existing.responseBody);
      }
    }

    if (!record) {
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
        IdempotencyRecord.deleteOne({
          _id: record._id,
          status: 'in_progress',
        }).catch(() => {});
      }
    });

    res.json = (body) => {
      if (settled) {
        return origJson(body);
      }
      settled = true;
      const statusCode = res.statusCode || 200;

      if (statusCode >= 500 || statusCode === 429) {
        IdempotencyRecord.deleteOne({ _id: record._id })
          .catch(() => {})
          .finally(() => origJson(body));
        return res;
      }

      const serialized = serializeBody(body);
      IdempotencyRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            status: 'completed',
            statusCode,
            responseBody: serialized,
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

export default idempotentPost;
