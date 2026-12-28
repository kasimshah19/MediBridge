import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import syncDatabaseCollections from '../src/config/syncDatabase.js';
import { runConsistencyCheck } from './consistencyCheck.js';
import CustodyEvent from '../src/models/CustodyEvent.js';
import { verifyChain } from '../src/services/custody.service.js';

const mode = process.argv[2] || 'consistency';

async function run() {
  let server = null;
  let uri = process.env.TEST_MONGODB_URI;

  if (uri) {
    if (!/test/i.test(uri)) {
      throw new Error(`Refusing TEST_MONGODB_URI that does not contain "test": ${uri}`);
    }
  } else {
    server = await MongoMemoryServer.create({
      instance: { dbName: 'medibridge_qa_verify_test' },
    });
    uri = server.getUri();
  }

  try {
    await mongoose.connect(uri);
    await syncDatabaseCollections();

    if (mode === 'consistency') {
      const report = await runConsistencyCheck({ uri });
      console.log('=== Isolated DB Consistency Verification ===');
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
    } else if (mode === 'custody') {
      const distinctMedicineIds = await CustodyEvent.distinct('medicineId');
      let broken = 0;
      for (const medId of distinctMedicineIds) {
        const res = await verifyChain(medId);
        if (!res.valid) broken += 1;
      }
      console.log('=== Isolated DB Custody Verification ===');
      console.log(JSON.stringify({ chainsChecked: distinctMedicineIds.length, brokenChains: broken }, null, 2));
      if (broken > 0) process.exitCode = 1;
    } else {
      throw new Error(`Unknown mode "${mode}". Use "consistency" or "custody".`);
    }
  } finally {
    await mongoose.disconnect().catch(() => {});
    if (server) await server.stop().catch(() => {});
  }
}

run().catch((err) => {
  console.error('❌ qaVerifyDb failed:', err);
  process.exit(1);
});
