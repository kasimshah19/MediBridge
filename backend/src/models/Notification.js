import mongoose from 'mongoose';
import { NOTIFICATION_TYPES_ARRAY, NOTIFICATION_TYPES } from '../config/constants.js';
import env from '../config/env.js';

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      default: NOTIFICATION_TYPES.SYSTEM,
      enum: NOTIFICATION_TYPES_ARRAY,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    link: {
      type: String,
      default: null,
    },
    dedupKey: {
      type: String,
      trim: true,
      default: null,
    },
    i18n: {
      key: {
        type: String,
        trim: true,
        default: null,
      },
      params: {
        type: mongoose.Schema.Types.Mixed,
        default: null,
      },
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for high-performance notification querying
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index(
  { userId: 1, dedupKey: 1 },
  { unique: true, partialFilterExpression: { dedupKey: { $type: 'string' } } }
);
notificationSchema.index(
  { updatedAt: 1 },
  {
    name: 'notifications_read_ttl',
    expireAfterSeconds: Math.max(1, env.NOTIFICATION_RETENTION_DAYS || 90) * 24 * 60 * 60,
    partialFilterExpression: { isRead: true },
  }
);

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
