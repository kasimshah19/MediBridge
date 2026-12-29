import mongoose from 'mongoose';
import ApiError from './ApiError.js';

let loggedCapabilityKey = null;
let cachedProbeResult = null;

function isTestDatabaseName(dbName = '') {
  return /test/i.test(String(dbName || ''));
}

/**
 * Detects whether a MongoDB error label/code represents a transient transaction error
 * safe for retry at the transaction boundary.
 */
export function isTransientTransactionError(err) {
  if (!err) return false;
  if (typeof err.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) {
    return true;
  }
  if (Array.isArray(err.errorLabels) && err.errorLabels.includes('TransientTransactionError')) {
    return true;
  }
  if (err.code === 112 || err.code === 251) return true; // WriteConflict / NoSuchTransaction
  return /WriteConflict|TransientTransactionError/i.test(String(err.message || ''));
}

/**
 * Detects whether commit uncertainty can be retried.
 */
export function isUnknownTransactionCommitResult(err) {
  if (!err) return false;
  if (
    typeof err.hasErrorLabel === 'function' &&
    err.hasErrorLabel('UnknownTransactionCommitResult')
  ) {
    return true;
  }
  if (
    Array.isArray(err.errorLabels) &&
    err.errorLabels.includes('UnknownTransactionCommitResult')
  ) {
    return true;
  }
  return /UnknownTransactionCommitResult/i.test(String(err.message || ''));
}

/**
 * Translates MongoDB transient / write-conflict transaction errors cleanly to 409 Conflict.
 */
export function isWriteConflictError(err) {
  if (!err) return false;
  if (isTransientTransactionError(err)) return true;
  return /WriteConflict|TransientTransactionError/i.test(String(err.message || ''));
}

/**
 * Synchronously checks whether the active Mongoose connection supports multi-document ACID transactions.
 * ReplicaSet and Sharded topologies support transactions; standalone local mongod and
 * unit-test mocks without an active connection fall back cleanly to compensation mode.
 */
export function supportsTransactions() {
  if (mongoose.connection?.readyState !== 1) return false;
  const descType = mongoose.connection?.client?.topology?.description?.type;
  if (
    descType === 'ReplicaSetWithPrimary' ||
    descType === 'ReplicaSetNoPrimary' ||
    descType === 'Sharded'
  ) {
    return true;
  }
  if (cachedProbeResult && typeof cachedProbeResult.supported === 'boolean') {
    return cachedProbeResult.supported;
  }
  return false;
}

/**
 * Probes MongoDB topology capability at startup (or after reconnect) and logs the mode ONCE.
 * - On production / non-test databases: inspects read-only `hello` + topology metadata (zero writes).
 * - On test databases (name contains "test"): additionally verifies starting & aborting a session transaction.
 */
export async function probeTransactionSupport({ force = false } = {}) {
  if (mongoose.connection?.readyState !== 1) {
    return { supported: false, mode: 'disconnected', topologyType: null };
  }

  const db = mongoose.connection.db;
  const dbName = db?.databaseName || mongoose.connection.name || '';
  const topologyType = mongoose.connection?.client?.topology?.description?.type || 'Unknown';
  const cacheKey = `${mongoose.connection.host || 'local'}/${dbName}:${topologyType}`;

  if (!force && cachedProbeResult && loggedCapabilityKey === cacheKey) {
    return cachedProbeResult;
  }

  let helloSupported =
    topologyType === 'ReplicaSetWithPrimary' ||
    topologyType === 'ReplicaSetNoPrimary' ||
    topologyType === 'Sharded';
  let setName = null;

  try {
    const hello = await db.admin().command({ hello: 1 });
    setName = hello?.setName || null;
    if (Boolean(hello?.setName) || hello?.msg === 'isdbgrid') {
      helloSupported = true;
    } else if (topologyType === 'Single' || topologyType === 'Standalone') {
      helloSupported = false;
    }
  } catch {
    // Fallback strictly to driver topology description if admin hello command is restricted
  }

  let probeVerified = helloSupported;
  let probeNote = null;

  // On test databases only, safely start and abort an empty session transaction to verify support
  if (helloSupported && isTestDatabaseName(dbName)) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        maxTimeMS: 5000,
      });
      await session.abortTransaction();
      probeVerified = true;
    } catch (err) {
      probeVerified = false;
      probeNote = err?.message || 'Transaction probe aborted';
    } finally {
      await session.endSession().catch(() => {});
    }
  }

  const result = {
    supported: Boolean(probeVerified),
    mode: probeVerified ? 'acid_transactions' : 'compensation_mode',
    topologyType,
    replicaSet: setName,
    ...(probeNote ? { note: probeNote } : {}),
  };

  cachedProbeResult = result;
  if (loggedCapabilityKey !== cacheKey) {
    loggedCapabilityKey = cacheKey;
    if (result.supported) {
      console.log(
        `🔒 [DB] Multi-document ACID transactions: ENABLED (topology=${topologyType}${setName ? `, rs=${setName}` : ''})`
      );
    } else {
      console.warn(
        `⚠️  [DB] Multi-document ACID transactions UNAVAILABLE (topology=${topologyType}${probeNote ? `, reason=${probeNote}` : ''}). Using documented compensation mode.`
      );
    }
  }

  return result;
}

export function resetTransactionProbeCacheForTest() {
  loggedCapabilityKey = null;
  cachedProbeResult = null;
}

function logCompensationOnce(reason = 'Standalone topology') {
  const key = `comp:${mongoose.connection?.host || 'none'}:${mongoose.connection?.name || 'none'}:${reason}`;
  if (loggedCapabilityKey !== key && mongoose.connection?.readyState === 1) {
    loggedCapabilityKey = key;
    console.warn(
      `⚠️  [DB] Running multi-document write in compensation mode (${reason}); transactions unavailable.`
    );
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function commitWithRetry(session, retriesRemaining) {
  let attempt = 0;
  while (true) {
    try {
      await session.commitTransaction();
      return;
    } catch (err) {
      if (isUnknownTransactionCommitResult(err) && attempt < retriesRemaining) {
        attempt += 1;
        await sleep(15 * attempt);
        continue;
      }
      throw err;
    }
  }
}

/**
 * Executes `fn(session)` inside a MongoDB ACID transaction with majority writeConcern,
 * short maxTimeMS, and retry logic for TransientTransactionError and UnknownTransactionCommitResult.
 * Falls back cleanly to compensation mode (`fn(null)`) ONLY when transactions are unavailable.
 */
export async function withTransaction(
  fn,
  {
    session: existingSession = null,
    retries = 12,
    maxTimeMS = 10000,
    conflictMessage = 'Conflict: Concurrent modification detected; please retry your request.',
  } = {}
) {
  if (existingSession) {
    return fn(existingSession);
  }

  if (!supportsTransactions()) {
    if (mongoose.connection?.readyState === 1) {
      logCompensationOnce(
        mongoose.connection?.client?.topology?.description?.type || 'Single'
      );
    }
    return fn(null);
  }

  const maxAttempts = Math.max(1, Number(retries) + 1 || 1);
  const startedAt = Date.now();
  const maxRetryWindowMs = Math.max(maxTimeMS, 15000);
  const session = await mongoose.startSession();
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        session.startTransaction({
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
          maxTimeMS,
        });

        const result = await fn(session);
        await commitWithRetry(session, Math.max(0, maxAttempts - attempt));
        return result;
      } catch (err) {
        if (session.inTransaction()) {
          await session.abortTransaction().catch(() => {});
        }
        if (err instanceof ApiError) {
          throw err;
        }
        if (
          isTransientTransactionError(err) &&
          attempt < maxAttempts &&
          Date.now() - startedAt < maxRetryWindowMs
        ) {
          const backoff = Math.min(200, 15 * attempt) + Math.floor(Math.random() * 45);
          await sleep(backoff);
          continue;
        }
        if (conflictMessage && isWriteConflictError(err)) {
          throw new ApiError(409, conflictMessage);
        }
        throw err;
      }
    }
  } finally {
    await session.endSession().catch(() => {});
  }
}

/**
 * Creates a single Mongoose document cleanly with or without a transaction session,
 * preserving unit-test compatibility when Model.create is mocked.
 */
export async function createDoc(Model, doc, session = null) {
  if (session) {
    const arr = await Model.create([doc], { session });
    return arr[0];
  }
  return Model.create(doc);
}

/**
 * Attaches `.session(session)` cleanly only when a live session exists,
 * preserving unit-test compatibility when Model queries return plain resolved Promises.
 */
export function withSession(query, session = null) {
  if (session && query && typeof query.session === 'function') {
    return query.session(session);
  }
  return query;
}
