import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import mongoose from 'mongoose';

const { MongoClient, BSON } = mongoose.mongo;
const { EJSON } = BSON;

const FILE_MAGIC = Buffer.from('MBKPENC1', 'utf8'); // 8 bytes
const SALT_LEN = 16;
const IV_LEN = 12;
const AUTH_TAG_LEN = 16;
const HEADER_LEN = FILE_MAGIC.length + SALT_LEN + IV_LEN + AUTH_TAG_LEN;
const MIN_PASSPHRASE_LENGTH = 12;

/**
 * Redacts credentials/hosts from a MongoDB URI for safe error reporting.
 */
export function maskMongoUri(uri = '') {
  if (!uri || typeof uri !== 'string') return '<empty>';
  try {
    const clean = uri.replace(/^mongodb(\+srv)?:\/\/[^@]+@/, 'mongodb$1://<redacted>@');
    return clean;
  } catch {
    return '<redacted-uri>';
  }
}

/**
 * Extracts the database name from a MongoDB connection URI.
 */
export function extractDbNameFromUri(uri = '') {
  if (!uri || typeof uri !== 'string') return '';
  const withoutQuery = uri.split('?')[0].replace(/\/+$/, '');
  const schemeIdx = withoutQuery.indexOf('://');
  if (schemeIdx === -1) return '';
  const afterHostIdx = withoutQuery.indexOf('/', schemeIdx + 3);
  if (afterHostIdx === -1) return '';
  return withoutQuery.slice(afterHostIdx + 1).trim();
}

/**
 * Strictly ensures a target restore database URI points to a test database (name contains "test" or "restore-test").
 * Throws immediately if missing or targeting a non-test database.
 */
export function assertTestDatabaseUri(uri) {
  if (!uri || typeof uri !== 'string') {
    throw new Error('Restore refused: target MongoDB URI is required.');
  }
  const dbName = extractDbNameFromUri(uri);
  if (!dbName || !/(restore-test|test)/i.test(dbName)) {
    throw new Error(
      `Restore refused: target database name "${dbName || '<default>'}" must contain "test" or "restore-test" (${maskMongoUri(uri)}).`
    );
  }
  return dbName;
}

function validatePassphrase(passphrase) {
  if (!passphrase || typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Backup passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
  }
}

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

function computeCollectionsSha256(collectionsObj) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(collectionsObj), 'utf8')
    .digest('hex');
}

/**
 * Exports all non-system collections (including GridFS files/chunks and indexes)
 * from the source MongoDB database into a gzip-compressed, AES-256-GCM encrypted EJSON archive.
 */
export async function exportEncryptedBackup({
  uri,
  db: providedDb = null,
  outputPath,
  passphrase,
  includeCollections = null,
}) {
  validatePassphrase(passphrase);
  if (!outputPath) {
    throw new Error('outputPath is required for exportEncryptedBackup.');
  }

  let client = null;
  let db = providedDb;
  try {
    if (!db) {
      if (!uri) throw new Error('Either uri or db must be provided to exportEncryptedBackup.');
      client = new MongoClient(uri);
      await client.connect();
      const explicitDbName = extractDbNameFromUri(uri);
      db = explicitDbName ? client.db(explicitDbName) : client.db();
    }

    const allowSet =
      Array.isArray(includeCollections) && includeCollections.length > 0
        ? new Set(includeCollections)
        : null;

    const collectionInfos = await db.listCollections({}, { nameOnly: true }).toArray();
    const collectionNames = collectionInfos
      .map((c) => c.name)
      .filter((name) => name && !name.startsWith('system.') && (!allowSet || allowSet.has(name)))
      .sort();

    const collections = {};
    const collectionCounts = {};
    let totalDocuments = 0;

    for (const name of collectionNames) {
      const col = db.collection(name);
      const docs = await col.find({}).toArray();
      const indexes = await col.indexes().catch(() => []);
      collections[name] = {
        count: docs.length,
        indexes: indexes
          .filter((idx) => idx.name !== '_id_')
          .map(({ key, name: idxName, unique, sparse, expireAfterSeconds, partialFilterExpression }) => ({
            key,
            name: idxName,
            ...(unique !== undefined ? { unique } : {}),
            ...(sparse !== undefined ? { sparse } : {}),
            ...(expireAfterSeconds !== undefined ? { expireAfterSeconds } : {}),
            ...(partialFilterExpression !== undefined ? { partialFilterExpression } : {}),
          })),
        ejson: EJSON.stringify(docs, { relaxed: false }),
      };
      collectionCounts[name] = docs.length;
      totalDocuments += docs.length;
    }

    const payloadSha256 = computeCollectionsSha256(collections);
    const archivePayload = {
      format: 'medibridge-backup-v1',
      createdAt: new Date().toISOString(),
      databaseName: db.databaseName,
      collectionCount: collectionNames.length,
      totalDocuments,
      payloadSha256,
      collections,
    };

    const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(archivePayload), 'utf8'), {
      level: 9,
    });

    const salt = crypto.randomBytes(SALT_LEN);
    const iv = crypto.randomBytes(IV_LEN);
    const key = deriveKey(passphrase, salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const finalBuffer = Buffer.concat([FILE_MAGIC, salt, iv, authTag, ciphertext]);

    const resolvedOut = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
    const tmpPath = `${resolvedOut}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, finalBuffer, { mode: 0o600 });
    fs.renameSync(tmpPath, resolvedOut);

    return {
      outputPath: resolvedOut,
      databaseName: db.databaseName,
      collectionCount: collectionNames.length,
      collections: collectionCounts,
      totalDocuments,
      archiveBytes: compressed.length,
      bytesEncrypted: finalBuffer.length,
      payloadSha256,
      createdAt: archivePayload.createdAt,
    };
  } finally {
    if (client) {
      await client.close().catch(() => {});
    }
  }
}

/**
 * Decrypts, gunzips, and verifies AES-256-GCM authTag + SHA-256 payload digest of an encrypted backup.
 */
export function inspectAndDecryptBackup({ inputPath, passphrase }) {
  validatePassphrase(passphrase);
  if (!inputPath) {
    throw new Error('inputPath is required.');
  }

  const raw = fs.readFileSync(path.resolve(inputPath));
  if (raw.length < HEADER_LEN) {
    throw new Error('Backup file is corrupted or truncated.');
  }

  const magic = raw.subarray(0, FILE_MAGIC.length);
  if (!magic.equals(FILE_MAGIC)) {
    throw new Error('Unsupported or invalid backup file header.');
  }

  let offset = FILE_MAGIC.length;
  const salt = raw.subarray(offset, offset + SALT_LEN);
  offset += SALT_LEN;
  const iv = raw.subarray(offset, offset + IV_LEN);
  offset += IV_LEN;
  const authTag = raw.subarray(offset, offset + AUTH_TAG_LEN);
  offset += AUTH_TAG_LEN;
  const ciphertext = raw.subarray(offset);

  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  let compressed;
  try {
    compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Backup decryption failed: invalid passphrase or tampered archive.');
  }

  const jsonStr = zlib.gunzipSync(compressed).toString('utf8');
  const parsed = JSON.parse(jsonStr);
  if (parsed?.format !== 'medibridge-backup-v1' || !parsed?.collections) {
    throw new Error('Backup archive schema is invalid.');
  }

  const actualSha = computeCollectionsSha256(parsed.collections);
  if (actualSha !== parsed.payloadSha256) {
    throw new Error('Backup integrity check failed: SHA-256 digest mismatch.');
  }

  return parsed;
}

/**
 * Restores an encrypted backup strictly into a TEST MongoDB database (target URI DB name MUST include "test").
 */
export async function restoreEncryptedBackup({
  inputPath,
  targetUri,
  passphrase,
  dropExisting = true,
}) {
  const targetDatabaseName = assertTestDatabaseUri(targetUri);
  const archive = inspectAndDecryptBackup({ inputPath, passphrase });

  const client = new MongoClient(targetUri);
  try {
    await client.connect();
    const db = client.db(targetDatabaseName);

    if (dropExisting) {
      const existing = await db.listCollections({}, { nameOnly: true }).toArray();
      for (const col of existing) {
        if (col.name && !col.name.startsWith('system.')) {
          await db.dropCollection(col.name).catch(() => {});
        }
      }
    }

    const entries = Object.entries(archive.collections);
    let restoredDocs = 0;
    const collectionsRestored = [];

    for (const [name, meta] of entries) {
      const col = await db.createCollection(name).catch(() => db.collection(name));
      const docs = EJSON.parse(meta.ejson || '[]', { relaxed: false });
      if (Array.isArray(docs) && docs.length > 0) {
        const BATCH_SIZE = 500;
        for (let i = 0; i < docs.length; i += BATCH_SIZE) {
          await col.insertMany(docs.slice(i, i + BATCH_SIZE), { ordered: true });
        }
        restoredDocs += docs.length;
      }

      if (Array.isArray(meta.indexes) && meta.indexes.length > 0) {
        for (const idx of meta.indexes) {
          await col.createIndex(idx.key, {
            name: idx.name,
            ...(idx.unique !== undefined ? { unique: idx.unique } : {}),
            ...(idx.sparse !== undefined ? { sparse: idx.sparse } : {}),
            ...(idx.expireAfterSeconds !== undefined
              ? { expireAfterSeconds: idx.expireAfterSeconds }
              : {}),
            ...(idx.partialFilterExpression !== undefined
              ? { partialFilterExpression: idx.partialFilterExpression }
              : {}),
          }).catch(() => {});
        }
      }

      collectionsRestored.push({ name, count: Array.isArray(docs) ? docs.length : 0 });
    }

    return {
      targetDatabaseName,
      sourceDatabaseName: archive.databaseName,
      collectionCount: collectionsRestored.length,
      totalDocuments: restoredDocs,
      payloadSha256: archive.payloadSha256,
      collectionsRestored,
    };
  } finally {
    await client.close().catch(() => {});
  }
}

export default {
  maskMongoUri,
  extractDbNameFromUri,
  assertTestDatabaseUri,
  exportEncryptedBackup,
  inspectAndDecryptBackup,
  restoreEncryptedBackup,
};
