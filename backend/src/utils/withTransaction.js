import mongoose from 'mongoose';
import ApiError from './ApiError.js';

/**
 * Checks whether the active Mongoose connection supports multi-document ACID transactions.
 * ReplicaSet and Sharded topologies support transactions; standalone local mongod and
 * unit-test mocks without an active connection fall back cleanly.
 */
export function supportsTransactions() {
  if (mongoose.connection?.readyState !== 1) return false;
  const descType = mongoose.connection?.client?.topology?.description?.type;
  return (
    descType === 'ReplicaSetWithPrimary' ||
    descType === 'ReplicaSetNoPrimary' ||
    descType === 'Sharded'
  );
}

/**
 * Translates MongoDB transient / write-conflict transaction errors cleanly to 409 Conflict.
 */
export function isWriteConflictError(err) {
  if (!err) return false;
  if (err.code === 112) return true;
  if (Array.isArray(err.errorLabels) && err.errorLabels.includes('TransientTransactionError')) {
    return true;
  }
  return /WriteConflict|TransientTransactionError/i.test(String(err.message || ''));
}

/**
 * Executes `fn(session)` inside a MongoDB ACID transaction when supported, or directly
 * with `session = null` when standalone or already inside an outer transaction.
 */
export async function withTransaction(
  fn,
  { session: existingSession = null, conflictMessage = null } = {}
) {
  if (existingSession) {
    return fn(existingSession);
  }

  if (!supportsTransactions()) {
    return fn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (conflictMessage && isWriteConflictError(err)) {
      throw new ApiError(409, conflictMessage);
    }
    throw err;
  } finally {
    await session.endSession();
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
