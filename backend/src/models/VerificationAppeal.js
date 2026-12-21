import mongoose from 'mongoose';
import { APPEAL_STATUSES, APPEAL_STATUSES_ARRAY } from '../config/constants.js';

const appealHistoryEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: APPEAL_STATUSES_ARRAY,
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const verificationAppealSchema = new mongoose.Schema(
  {
    donationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Donation',
      required: true,
      index: true,
    },
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: true,
      unique: true,
    },
    donorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: APPEAL_STATUSES_ARRAY,
      default: APPEAL_STATUSES.REQUESTED,
      index: true,
    },
    rejectionCodeSnapshot: {
      type: String,
      trim: true,
      default: null,
    },
    decidedAtSnapshot: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    history: {
      type: [appealHistoryEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

verificationAppealSchema.index({ status: 1, createdAt: -1 });

// Protect append-only history[] against deletes and direct history tampering
function blockAppealDelete() {
  throw new Error('VerificationAppeal records cannot be deleted.');
}

verificationAppealSchema.pre('deleteOne', blockAppealDelete);
verificationAppealSchema.pre('deleteMany', blockAppealDelete);
verificationAppealSchema.pre('findOneAndDelete', blockAppealDelete);
verificationAppealSchema.pre('findByIdAndDelete', blockAppealDelete);

const VerificationAppeal =
  mongoose.models.VerificationAppeal ||
  mongoose.model('VerificationAppeal', verificationAppealSchema);

export default VerificationAppeal;
