import mongoose from 'mongoose';
import {
  ANOMALY_TYPES_ARRAY,
  ANOMALY_SEVERITIES_ARRAY,
  ANOMALY_STATUSES_ARRAY,
  ANOMALY_STATUSES,
  ANOMALY_DETECTOR_THRESHOLDS,
} from '../config/constants.js';

const historyEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ANOMALY_STATUSES_ARRAY, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, maxlength: 300, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const anomalyAlertSchema = new mongoose.Schema(
  {
    alertCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    dedupKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ANOMALY_TYPES_ARRAY,
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ANOMALY_SEVERITIES_ARRAY,
      required: true,
      index: true,
    },
    metric: {
      type: String,
      required: true,
      trim: true,
    },
    value: {
      type: Number,
      required: true,
    },
    baseline: {
      type: Number,
      required: true,
    },
    threshold: {
      type: Number,
      required: true,
    },
    subjectRef: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    subjectLabel: {
      type: String,
      trim: true,
      default: null,
    },
    messageKey: {
      type: String,
      required: true,
      trim: true,
    },
    params: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: ANOMALY_STATUSES_ARRAY,
      default: ANOMALY_STATUSES.OPEN,
      index: true,
    },
    firstSeenAt: {
      type: Date,
      default: Date.now,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    acknowledgedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    history: {
      type: [historyEntrySchema],
      default: [],
    },
  },
  {
    collection: 'anomalyalerts',
    timestamps: true,
  }
);

anomalyAlertSchema.index({ status: 1, severity: 1, lastSeenAt: -1 });
anomalyAlertSchema.index(
  { resolvedAt: 1 },
  {
    expireAfterSeconds: ANOMALY_DETECTOR_THRESHOLDS.RESOLVED_TTL_SECONDS,
    partialFilterExpression: {
      status: { $in: [ANOMALY_STATUSES.RESOLVED, ANOMALY_STATUSES.AUTO_RESOLVED] },
    },
  }
);

const AnomalyAlert =
  mongoose.models.AnomalyAlert || mongoose.model('AnomalyAlert', anomalyAlertSchema);

export default AnomalyAlert;
