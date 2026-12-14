import mongoose from 'mongoose';
import {
  RATING_DIRECTIONS_ARRAY,
  RATING_TAGS_ARRAY,
} from '../config/constants.js';

const ratingSchema = new mongoose.Schema(
  {
    transferId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transfer',
      required: true,
      index: true,
    },
    claimId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Claim',
      default: null,
    },
    donationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Donation',
      default: null,
    },
    direction: {
      type: String,
      enum: RATING_DIRECTIONS_ARRAY,
      required: true,
      index: true,
    },
    raterUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    targetOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    stars: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    tags: {
      type: [
        {
          type: String,
          enum: RATING_TAGS_ARRAY,
        },
      ],
      default: [],
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    editedAt: {
      type: Date,
      default: null,
    },
    isHidden: {
      type: Boolean,
      default: false,
      index: true,
    },
    hiddenReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null,
    },
    hiddenBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    hiddenAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'ratings',
  }
);

ratingSchema.index({ transferId: 1, raterUserId: 1 }, { unique: true });
ratingSchema.index({ targetOrganizationId: 1, direction: 1, isHidden: 1, createdAt: -1 });
ratingSchema.index({ targetUserId: 1, direction: 1, isHidden: 1 });

const Rating = mongoose.model('Rating', ratingSchema);

export default Rating;
