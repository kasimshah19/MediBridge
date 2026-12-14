import mongoose from 'mongoose';
import {
  INVENTORY_AGE_BANDS_ARRAY,
  INVENTORY_DISPENSE_PURPOSES_ARRAY,
  INVENTORY_MOVEMENT_TYPES_ARRAY,
  INVENTORY_WRITE_OFF_REASONS_ARRAY,
} from '../config/constants.js';

const inventoryMovementSchema = new mongoose.Schema(
  {
    lotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryLot',
      required: true,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: INVENTORY_MOVEMENT_TYPES_ARRAY,
      required: true,
      index: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    purpose: {
      type: String,
      enum: [...INVENTORY_DISPENSE_PURPOSES_ARRAY, null],
      default: null,
    },
    ageBand: {
      type: String,
      enum: [...INVENTORY_AGE_BANDS_ARRAY, null],
      default: null,
    },
    reasonCode: {
      type: String,
      enum: [...INVENTORY_WRITE_OFF_REASONS_ARRAY, null],
      default: null,
    },
    disposalRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    reversalOfId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryMovement',
      default: null,
    },
    note: {
      type: String,
      maxlength: 200,
      trim: true,
      default: '',
    },
    practitionerConfirmed: {
      type: Boolean,
      default: false,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    at: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
    collection: 'inventorymovements',
  }
);

inventoryMovementSchema.index({ lotId: 1, at: -1 });
inventoryMovementSchema.index({ organizationId: 1, at: -1 });
inventoryMovementSchema.index({ organizationId: 1, type: 1, at: -1 });
inventoryMovementSchema.index(
  { reversalOfId: 1 },
  {
    unique: true,
    partialFilterExpression: { reversalOfId: { $type: 'objectId' } },
  }
);

// Enforce strict append-only immutability at Mongoose schema level (matches CustodyEvent)
const throwImmutableError = function () {
  throw new Error(
    'SECURITY_VIOLATION: InventoryMovement ledger is strictly append-only. Modifications or deletions are forbidden; use a reversal entry instead.'
  );
};

inventoryMovementSchema.pre('updateOne', throwImmutableError);
inventoryMovementSchema.pre('updateMany', throwImmutableError);
inventoryMovementSchema.pre('findOneAndUpdate', throwImmutableError);
inventoryMovementSchema.pre('findOneAndReplace', throwImmutableError);
inventoryMovementSchema.pre('replaceOne', throwImmutableError);
inventoryMovementSchema.pre('deleteOne', throwImmutableError);
inventoryMovementSchema.pre('deleteMany', throwImmutableError);
inventoryMovementSchema.pre('findOneAndDelete', throwImmutableError);
inventoryMovementSchema.pre('findOneAndRemove', throwImmutableError);

const InventoryMovement = mongoose.model('InventoryMovement', inventoryMovementSchema);

export default InventoryMovement;
