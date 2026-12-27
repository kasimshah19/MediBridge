import mongoose from 'mongoose';
import {
  DONATION_STATUS,
  DONATION_STATUS_ARRAY,
  RISK_LEVELS_ARRAY,
  RISK_REVIEW_DECISIONS_ARRAY,
  VERIFICATION_SLA_STATES_ARRAY,
} from '../config/constants.js';

const riskSignalSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    points: { type: Number, required: true, min: 0 },
    message: { type: String, required: true },
    evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const riskAssessmentSchema = new mongoose.Schema(
  {
    score: { type: Number, required: true, min: 0, max: 100 },
    level: { type: String, enum: RISK_LEVELS_ARRAY, required: true },
    signals: { type: [riskSignalSchema], default: [] },
    computedAt: { type: Date, default: Date.now },
    modelVersion: { type: Number, default: 1 },
    insufficientData: { type: Boolean, default: false },
  },
  { _id: false }
);

const riskReviewEntrySchema = new mongoose.Schema(
  {
    decision: { type: String, enum: RISK_REVIEW_DECISIONS_ARRAY, required: true },
    note: { type: String, trim: true, maxlength: 500, required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const donationSchema = new mongoose.Schema(
  {
    donorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    donationCode: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      index: true,
    },
    items: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Medicine',
      },
    ],
    status: {
      type: String,
      enum: DONATION_STATUS_ARRAY,
      default: DONATION_STATUS.DRAFT,
      index: true,
    },
    statusHistory: [
      {
        status: {
          type: String,
          enum: DONATION_STATUS_ARRAY,
          required: true,
        },
        note: {
          type: String,
          trim: true,
        },
        at: {
          type: Date,
          default: Date.now,
        },
        by: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
      },
    ],
    pickupAddress: {
      line1: { type: String, trim: true },
      area: { type: String, trim: true, maxlength: 80 },
      city: { type: String, trim: true },
      district: { type: String, trim: true, maxlength: 80 },
      state: { type: String, trim: true },
      pincode: { type: String, trim: true },
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        default: [0, 0],
      },
    },
    contactPhone: {
      type: String,
      trim: true,
    },
    preferredTimeSlot: {
      type: String,
      trim: true,
    },
    notes: {
      type: String,
      maxlength: 300,
      trim: true,
      default: '',
    },
    declarations: {
      sealedAndUnused: { type: Boolean, default: false },
      storedProperly: { type: Boolean, default: false },
      notControlled: { type: Boolean, default: false },
      genuineInfo: { type: Boolean, default: false },
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelReason: {
      type: String,
      trim: true,
      default: null,
    },
    matchedOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    matchedOrganizationIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Organization',
      },
    ],
    review: {
      claimedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      claimedAt: {
        type: Date,
        default: null,
      },
      claimExpiresAt: {
        type: Date,
        default: null,
      },
    },
    slaPauseLog: [
      {
        pausedAt: { type: Date, required: true },
        resumedAt: { type: Date, default: null },
        reason: { type: String, trim: true, default: 'more_info_requested' },
      },
    ],
    slaPausedMs: {
      type: Number,
      default: 0,
    },
    slaDeadline: {
      type: Date,
      default: null,
    },
    slaState: {
      type: String,
      enum: [...VERIFICATION_SLA_STATES_ARRAY, null],
      default: null,
    },
    slaEscalations: {
      dueSoonNotifiedAt: { type: Date, default: null },
      overdueNotifiedAt: { type: Date, default: null },
    },
    // Internal heuristic risk assessment (NEVER serialized in donor/NGO/public responses)
    riskAssessment: {
      type: riskAssessmentSchema,
      default: null,
      select: false,
    },
    riskReview: {
      type: riskReviewEntrySchema,
      default: null,
      select: false,
    },
    riskReviewHistory: {
      type: [riskReviewEntrySchema],
      default: [],
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

donationSchema.index({ location: '2dsphere' });
donationSchema.index({ status: 1, submittedAt: 1 });
donationSchema.index({ status: 1, 'review.claimedBy': 1, 'review.claimExpiresAt': 1, submittedAt: 1 });
donationSchema.index({ status: 1, slaDeadline: 1 });
donationSchema.index({ 'riskAssessment.level': 1, submittedAt: -1 });
donationSchema.index({ 'riskReview.decision': 1 });
donationSchema.index({ donorId: 1, status: 1, submittedAt: -1 });
donationSchema.index({ createdAt: 1, status: 1 });

const Donation = mongoose.models.Donation || mongoose.model('Donation', donationSchema);

export default Donation;
