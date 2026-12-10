import mongoose from 'mongoose';

const ocrUsageSchema = new mongoose.Schema(
  {
    scopeKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    dateKey: {
      type: String,
      required: true,
    },
    count: {
      type: Number,
      default: 0,
      min: 0,
    },
    expireAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: false,
    collection: 'ocrusage',
  }
);

ocrUsageSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

const OcrUsage = mongoose.model('OcrUsage', ocrUsageSchema);

export default OcrUsage;
