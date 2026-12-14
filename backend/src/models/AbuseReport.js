import mongoose from 'mongoose';
import {
  ABUSE_REPORT_CATEGORIES_ARRAY,
  ABUSE_REPORT_STATUSES,
  ABUSE_REPORT_STATUSES_ARRAY,
  ABUSE_REPORT_TARGET_TYPES_ARRAY,
} from '../config/constants.js';

const abuseInternalNoteSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    note: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const abuseHistoryEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ABUSE_REPORT_STATUSES_ARRAY,
      required: true,
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const abuseReportSchema = new mongoose.Schema(
  {
    reportCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ABUSE_REPORT_TARGET_TYPES_ARRAY,
      required: true,
      index: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    targetSummary: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
    targetOwnerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    targetOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    category: {
      type: String,
      enum: ABUSE_REPORT_CATEGORIES_ARRAY,
      required: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ABUSE_REPORT_STATUSES_ARRAY,
      default: ABUSE_REPORT_STATUSES.OPEN,
      required: true,
      index: true,
    },
    internalNotes: {
      type: [abuseInternalNoteSchema],
      default: [],
    },
    history: {
      type: [abuseHistoryEntrySchema],
      default: [],
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'abusereports',
  }
);

abuseReportSchema.index({ reporterId: 1, createdAt: -1 });
abuseReportSchema.index({ reporterId: 1, targetType: 1, targetId: 1, status: 1 });
abuseReportSchema.index({ status: 1, category: 1, createdAt: -1 });

const AbuseReport = mongoose.model('AbuseReport', abuseReportSchema);

export default AbuseReport;
