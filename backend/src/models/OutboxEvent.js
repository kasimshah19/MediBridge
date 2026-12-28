import mongoose from 'mongoose';

const FOURTEEN_DAYS_SECONDS = 14 * 24 * 60 * 60;

const outboxSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['notify', 'email'],
      required: true,
    },
    template: {
      type: String,
      default: null,
    },
    // Strict no-PII payload (reference IDs, codes, non-PII params only)
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    dedupKey: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'done', 'failed'],
      default: 'pending',
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    nextAttemptAt: {
      type: Date,
      default: () => new Date(),
    },
    completedAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'outbox',
    timestamps: true,
  }
);

outboxSchema.index({ dedupKey: 1 }, { unique: true });
outboxSchema.index({ status: 1, nextAttemptAt: 1 });
outboxSchema.index(
  { completedAt: 1 },
  {
    expireAfterSeconds: FOURTEEN_DAYS_SECONDS,
    partialFilterExpression: { status: 'done' },
  }
);

const OutboxEvent =
  mongoose.models.OutboxEvent || mongoose.model('OutboxEvent', outboxSchema);

export default OutboxEvent;
