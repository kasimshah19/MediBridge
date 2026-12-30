import mongoose from 'mongoose';

const FOUR_HUNDRED_DAYS_SECONDS = 400 * 24 * 60 * 60;

const collectionSummarySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    count: { type: Number, default: 0, min: 0 },
    dataBytes: { type: Number, default: 0, min: 0 },
    storageBytes: { type: Number, default: 0, min: 0 },
    indexBytes: { type: Number, default: 0, min: 0 },
    totalBytes: { type: Number, default: 0, min: 0 },
    avgObjSize: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const storageSnapshotSchema = new mongoose.Schema(
  {
    date: {
      type: String, // YYYY-MM-DD in Asia/Kolkata
      required: true,
      unique: true,
      trim: true,
    },
    totalBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    dataBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    storageBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    indexBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    gridfsBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    perCollection: {
      type: [collectionSummarySchema],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'storagesnapshots',
    timestamps: false,
    versionKey: false,
  }
);

storageSnapshotSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: FOUR_HUNDRED_DAYS_SECONDS, name: 'storagesnapshots_ttl_400d' }
);

const StorageSnapshot =
  mongoose.models.StorageSnapshot || mongoose.model('StorageSnapshot', storageSnapshotSchema);

export default StorageSnapshot;
