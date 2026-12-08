import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet = null;

/**
 * Starts an isolated in-memory MongoDB replica set for integration & transaction tests.
 * Never connects to production or external Atlas URIs.
 */
export async function startTestDb() {
  if (!replSet) {
    replSet = await MongoMemoryReplSet.create({
      instanceOpts: [
        {
          launchTimeout: 60000,
        },
      ],
      replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_test' },
    });
  }
  const uri = replSet.getUri();
  if (!/test/i.test(uri)) {
    throw new Error(`Refusing non-test MongoDB URI: ${uri}`);
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongoose.connect(uri, { dbName: 'medibridge_test' });
  await Promise.all(
    Object.values(mongoose.connection.models).map((model) =>
      model.syncIndexes().catch(() => {})
    )
  );
  return uri;
}

export async function clearTestDb() {
  if (mongoose.connection.readyState !== 1) return;
  const dbName = mongoose.connection.db?.databaseName || '';
  if (!/test/i.test(dbName)) {
    throw new Error(`Refusing to clear non-test database: "${dbName}"`);
  }
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    if (!col.collectionName.startsWith('system.')) {
      await col.deleteMany({});
    }
  }
}

export async function stopTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
