import mongoose from 'mongoose';

const orgStatsSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      unique: true,
    },
    window: {
      type: String,
      default: '180d',
      trim: true,
    },
    claimsReceived: {
      type: Number,
      default: 0,
      min: 0,
    },
    claimsAccepted: {
      type: Number,
      default: 0,
      min: 0,
    },
    claimsDeclined: {
      type: Number,
      default: 0,
      min: 0,
    },
    claimsExpiredNoResponse: {
      type: Number,
      default: 0,
      min: 0,
    },
    medianResponseHours: {
      type: Number,
      default: null,
      min: 0,
    },
    handoverCompletionRate: {
      type: Number,
      default: null,
      min: 0,
      max: 1,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
    collection: 'orgstats',
  }
);

const OrgStats = mongoose.models.OrgStats || mongoose.model('OrgStats', orgStatsSchema);

export default OrgStats;
