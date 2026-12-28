import mongoose from 'mongoose';

const DEFAULT_OUTBOX_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const outboxEventSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      enum: ['notify', 'email'],
      required: true,
    },
    template: {
      type: String,
      default: null,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'sent', 'failed'],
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
    processedAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + DEFAULT_OUTBOX_TTL_MS),
    },
  },
  { timestamps: true }
);

outboxEventSchema.index({ status: 1, nextAttemptAt: 1 });
outboxEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const OutboxEvent =
  mongoose.models.OutboxEvent || mongoose.model('OutboxEvent', outboxEventSchema);

export default OutboxEvent;
