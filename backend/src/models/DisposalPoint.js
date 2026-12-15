import mongoose from 'mongoose';
import {
  DISPOSAL_POINT_TYPES_ARRAY,
  DISPOSAL_POINT_STATUSES,
  DISPOSAL_POINT_STATUSES_ARRAY,
} from '../config/constants.js';

const disposalPointSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    type: {
      type: String,
      enum: DISPOSAL_POINT_TYPES_ARRAY,
      required: true,
      index: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    district: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    state: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    pincode: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{6}$/, 'Pincode must be a 6-digit Indian postal code'],
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [lng, lat]
        required: true,
        validate: {
          validator: (coords) =>
            Array.isArray(coords) &&
            coords.length === 2 &&
            coords[0] >= -180 &&
            coords[0] <= 180 &&
            coords[1] >= -90 &&
            coords[1] <= 90,
          message: 'Location coordinates must be [longitude, latitude].',
        },
      },
    },
    openingHours: {
      type: String,
      trim: true,
      maxlength: 140,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    contact: {
      type: String,
      trim: true,
      maxlength: 30,
      default: '',
    },
    status: {
      type: String,
      enum: DISPOSAL_POINT_STATUSES_ARRAY,
      default: DISPOSAL_POINT_STATUSES.ACTIVE,
      index: true,
    },
    verificationNotes: {
      type: String,
      trim: true,
      maxlength: 400,
      required: true,
      select: false,
    },
    optedInOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    lastVerifiedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      select: false,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    collection: 'disposalpoints',
  }
);

disposalPointSchema.index({ location: '2dsphere' });
disposalPointSchema.index({ status: 1, type: 1, state: 1, city: 1 });

const DisposalPoint = mongoose.model('DisposalPoint', disposalPointSchema);
export default DisposalPoint;
