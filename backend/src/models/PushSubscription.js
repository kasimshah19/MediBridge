import mongoose from 'mongoose';
import { SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE } from '../config/constants.js';

const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    endpointHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
      select: false,
    },
    keys: {
      type: new mongoose.Schema(
        {
          p256dh: { type: String, required: true },
          auth: { type: String, required: true },
        },
        { _id: false }
      ),
      required: true,
      select: false,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Browser device',
    },
    language: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      default: DEFAULT_LANGUAGE,
    },
    lastSuccessAt: {
      type: Date,
      default: null,
    },
    failureCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);

export default PushSubscription;
