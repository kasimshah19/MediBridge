import 'dotenv/config';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import { backfillInventoryFromTransfers } from '../services/inventory.service.js';

const run = async () => {
  try {
    await connectDB();
    console.log('Running idempotent NGO inventory backfill from received transfers...');
    const result = await backfillInventoryFromTransfers();
    console.log('Backfill complete:', JSON.stringify(result, null, 2));
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Inventory backfill failed:', err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
};

run();
