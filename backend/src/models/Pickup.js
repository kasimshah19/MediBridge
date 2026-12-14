import mongoose from 'mongoose';
import {
  PICKUP_STATUS,
  PICKUP_STATUS_ARRAY,
  PICKUP_PROPOSED_BY_ARRAY,
  PICKUP_NO_SHOW_REASONS_ARRAY,
} from '../config/constants.js';

const proposalSlotSchema = new mongoose.Schema(
  {
    proposedBy: {
      type: String,
      enum: PICKUP_PROPOSED_BY_ARRAY,
      required: true,
    },
    startAt: {
      type: Date,
      required: true,
    },
    endAt: {
      type: Date,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const historyEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: PICKUP_STATUS_ARRAY,
      required: true,
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    role: {
      type: String,
      trim: true,
      default: 'system',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const pickupSchema = new mongoose.Schema(
  {
    pickupCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    transferId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transfer',
      required: true,
      unique: true,
      index: true,
    },
    claimId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Claim',
      required: true,
      index: true,
    },
    donationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Donation',
      required: true,
    },
    donorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    status: {
      type: String,
      enum: PICKUP_STATUS_ARRAY,
      default: PICKUP_STATUS.PROPOSED,
      required: true,
      index: true,
    },
    proposals: {
      type: [proposalSlotSchema],
      default: [],
    },
    activeRoundBy: {
      type: String,
      enum: [...PICKUP_PROPOSED_BY_ARRAY, null],
      default: null,
    },
    proposalRounds: {
      type: Number,
      default: 0,
      min: 0,
    },
    confirmedSlot: {
      startAt: { type: Date, default: null },
      endAt: { type: Date, default: null },
      confirmedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      confirmedAt: { type: Date, default: null },
    },
    rescheduleCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    history: {
      type: [historyEntrySchema],
      default: [],
    },
    remindersSent: {
      h24At: { type: Date, default: null },
      h2At: { type: Date, default: null },
    },
    promptSentAt: {
      type: Date,
      default: null,
    },
    noShow: {
      reportedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      role: {
        type: String,
        enum: [...PICKUP_PROPOSED_BY_ARRAY, null],
        default: null,
      },
      reasonCode: {
        type: String,
        enum: [...PICKUP_NO_SHOW_REASONS_ARRAY, null],
        default: null,
      },
      note: {
        type: String,
        trim: true,
        maxlength: 400,
        default: null,
      },
      at: { type: Date, default: null },
      flagNotifiedAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    collection: 'pickups',
  }
);

pickupSchema.index({ donorId: 1, status: 1 });
pickupSchema.index({ organizationId: 1, status: 1 });
pickupSchema.index({ status: 1, 'confirmedSlot.startAt': 1 });
pickupSchema.index({ status: 1, 'confirmedSlot.endAt': 1 });
pickupSchema.index({ donorId: 1, 'noShow.at': -1 });
pickupSchema.index({ organizationId: 1, 'noShow.at': -1 });

const Pickup = mongoose.models.Pickup || mongoose.model('Pickup', pickupSchema);

export default Pickup;
