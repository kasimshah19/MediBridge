import mongoose from 'mongoose';
import { ROLES_ARRAY } from '../config/constants.js';
import env from '../config/env.js';

/**
 * Counts-only telemetry for the rule-based Help Assistant.
 * Intentionally stores NO userId, NO message text, NO query snippets, and NO PII.
 */
const helpStatSchema = new mongoose.Schema(
  {
    intentId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    role: {
      type: String,
      required: true,
      enum: ROLES_ARRAY,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 16,
    },
    askCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    helpfulYes: {
      type: Number,
      default: 0,
      min: 0,
    },
    helpfulNo: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastAskedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

helpStatSchema.index({ intentId: 1, role: 1, dateKey: 1 }, { unique: true });
helpStatSchema.index({ dateKey: -1, askCount: -1 });
helpStatSchema.index(
  { createdAt: 1 },
  {
    name: 'helpstats_ttl',
    expireAfterSeconds: Math.max(30, env.HELPSTAT_RETENTION_DAYS || 400) * 24 * 60 * 60,
  }
);

const HelpStat = mongoose.models.HelpStat || mongoose.model('HelpStat', helpStatSchema);

export default HelpStat;
