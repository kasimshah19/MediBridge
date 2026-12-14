import mongoose from 'mongoose';
import { NOTIFICATION_CATEGORIES_ARRAY } from '../config/constants.js';

const deliverySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    channel: {
      type: String,
      enum: ['push'],
      default: 'push',
    },
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null,
    },
    category: {
      type: String,
      enum: NOTIFICATION_CATEGORIES_ARRAY,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    tag: {
      type: String,
      trim: true,
      maxlength: 64,
      default: 'mb-update',
    },
    url: {
      type: String,
      trim: true,
      default: '/notifications',
    },
    urgent: {
      type: Boolean,
      default: false,
    },
    lastError: {
      type: String,
      trim: true,
      maxlength: 250,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 14 * 24 * 60 * 60, // TTL 14 days
    },
  },
  {
    collection: 'deliveries',
  }
);

deliverySchema.index({ status: 1, nextAttemptAt: 1 });

const Delivery = mongoose.model('Delivery', deliverySchema);

export default Delivery;
