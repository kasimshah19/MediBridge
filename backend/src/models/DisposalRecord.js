import mongoose from 'mongoose';
import {
  DISPOSAL_ACTOR_TYPES_ARRAY,
  DISPOSAL_METHODS_ARRAY,
} from '../config/constants.js';

const disposalRecordSchema = new mongoose.Schema(
  {
    recordCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    actorType: {
      type: String,
      enum: DISPOSAL_ACTOR_TYPES_ARRAY,
      required: true,
      index: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    donorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    donationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Donation',
      default: null,
    },
    inventoryLotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryLot',
      default: null,
    },
    medicineIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Medicine',
      },
    ],
    medicineCodes: [
      {
        type: String,
        trim: true,
      },
    ],
    quantitySummary: {
      type: Number,
      default: null,
      min: 0,
    },
    method: {
      type: String,
      enum: DISPOSAL_METHODS_ARRAY,
      required: true,
    },
    disposalPointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DisposalPoint',
      default: null,
    },
    disposalPointName: {
      type: String,
      trim: true,
      default: null,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    declaredAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    selfDeclared: {
      type: Boolean,
      required: true,
      default: true,
      immutable: true,
    },
  },
  {
    timestamps: false,
    collection: 'disposalrecords',
  }
);

disposalRecordSchema.index({ medicineIds: 1 });
disposalRecordSchema.index({ donorId: 1, declaredAt: -1 });
disposalRecordSchema.index({ organizationId: 1, declaredAt: -1 });

// Enforce strict append-only immutability at Mongoose schema level
const throwImmutableError = function () {
  throw new Error(
    'SECURITY_VIOLATION: Disposal records are strictly append-only. Modifications or deletions are forbidden.'
  );
};

disposalRecordSchema.pre('updateOne', throwImmutableError);
disposalRecordSchema.pre('updateMany', throwImmutableError);
disposalRecordSchema.pre('findOneAndUpdate', throwImmutableError);
disposalRecordSchema.pre('findOneAndReplace', throwImmutableError);
disposalRecordSchema.pre('replaceOne', throwImmutableError);
disposalRecordSchema.pre('deleteOne', throwImmutableError);
disposalRecordSchema.pre('deleteMany', throwImmutableError);
disposalRecordSchema.pre('findOneAndDelete', throwImmutableError);
disposalRecordSchema.pre('findOneAndRemove', throwImmutableError);

const DisposalRecord = mongoose.model('DisposalRecord', disposalRecordSchema);
export default DisposalRecord;
