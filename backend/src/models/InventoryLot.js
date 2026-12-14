import mongoose from 'mongoose';
import {
  INVENTORY_LOT_STATUS,
  INVENTORY_LOT_STATUS_ARRAY,
  MEDICINE_UNIT_ARRAY,
} from '../config/constants.js';

const inventoryLotSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    transferId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transfer',
      required: true,
      index: true,
    },
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      default: null,
      index: true,
    },
    medicineCode: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    nameNormalized: {
      type: String,
      trim: true,
      default: '',
    },
    genericName: {
      type: String,
      trim: true,
      default: '',
    },
    manufacturer: {
      type: String,
      trim: true,
      default: '',
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    expiryDate: {
      type: Date,
      required: true,
      index: true,
    },
    unit: {
      type: String,
      enum: MEDICINE_UNIT_ARRAY,
      required: true,
    },
    qtyReceived: {
      type: Number,
      required: true,
      min: 1,
    },
    qtyRemaining: {
      type: Number,
      required: true,
      min: 0,
    },
    receivedAt: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: INVENTORY_LOT_STATUS_ARRAY,
      default: INVENTORY_LOT_STATUS.IN_STOCK,
      required: true,
      index: true,
    },
    alertsSent: {
      d30At: { type: Date, default: null },
      d7At: { type: Date, default: null },
      expiredAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    collection: 'inventorylots',
  }
);

inventoryLotSchema.index({ organizationId: 1, medicineCode: 1 }, { unique: true });
inventoryLotSchema.index({ organizationId: 1, status: 1, expiryDate: 1 });
inventoryLotSchema.index({ organizationId: 1, receivedAt: -1 });
inventoryLotSchema.index({ status: 1, expiryDate: 1 });

const InventoryLot = mongoose.model('InventoryLot', inventoryLotSchema);

export default InventoryLot;
