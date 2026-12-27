import mongoose from 'mongoose';
import {
  MEDICINE_STATUS,
  MEDICINE_STATUS_ARRAY,
  MEDICINE_TYPE,
  MEDICINE_TYPE_ARRAY,
  PACKAGING_CONDITION,
  PACKAGING_CONDITION_ARRAY,
  STORAGE_CONDITION,
  STORAGE_CONDITION_ARRAY,
  MEDICINE_UNIT,
  MEDICINE_UNIT_ARRAY,
  PRIORITY_LEVELS,
  PRIORITY_LEVELS_ARRAY,
  REJECTION_SOURCES_ARRAY,
  FIELD_SOURCES,
  FIELD_SOURCES_ARRAY,
  THERAPEUTIC_CATEGORY_ARRAY,
  CATEGORY_SOURCE_ARRAY,
} from '../config/constants.js';
import { normalizeMedicineName } from '../utils/geo.js';

const photoSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true, trim: true },
    storedName: { type: String, required: true, select: false },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedAt: { type: Date, default: Date.now },
    phash: { type: String, default: null, select: false },
    phashChunks: { type: [String], default: [], select: false },
    qualityFlags: { type: [String], default: [] },
  },
  { _id: true }
);

const screeningReasonSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    message: { type: String, required: true },
  },
  { _id: false }
);

const medicineSchema = new mongoose.Schema(
  {
    donationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Donation',
      required: true,
      index: true,
    },
    donorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    medicineId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    nameLower: {
      type: String,
      trim: true,
      index: true,
    },
    nameNormalized: {
      type: String,
      trim: true,
      index: true,
    },
    genericName: {
      type: String,
      trim: true,
      default: '',
    },
    medicineKey: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
      index: true,
    },
    genericKey: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
      index: true,
    },
    category: {
      type: String,
      enum: [...THERAPEUTIC_CATEGORY_ARRAY, null],
      default: null,
      index: true,
    },
    categorySource: {
      type: String,
      enum: [...CATEGORY_SOURCE_ARRAY, null],
      default: null,
    },
    manufacturer: {
      type: String,
      trim: true,
      default: '',
    },
    batchNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    manufacturingDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      required: true,
      index: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    unit: {
      type: String,
      enum: MEDICINE_UNIT_ARRAY,
      default: MEDICINE_UNIT.STRIP,
    },
    unitsPerPack: {
      type: Number,
      default: null,
    },
    medicineType: {
      type: String,
      enum: MEDICINE_TYPE_ARRAY,
      default: MEDICINE_TYPE.TABLET,
    },
    packagingCondition: {
      type: String,
      enum: PACKAGING_CONDITION_ARRAY,
      default: PACKAGING_CONDITION.SEALED,
    },
    storageCondition: {
      type: String,
      enum: STORAGE_CONDITION_ARRAY,
      default: STORAGE_CONDITION.ROOM_TEMPERATURE,
    },
    storageHistory: {
      type: String,
      maxlength: 300,
      trim: true,
      default: '',
    },
    isPrescriptionOnly: {
      type: Boolean,
      default: false,
    },
    fieldSources: {
      type: {
        name: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        genericName: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        manufacturer: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        medicineType: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        unitsPerPack: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        storageCondition: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        isPrescriptionOnly: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
        },
        expiry: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
          default: FIELD_SOURCES.MANUAL,
        },
        manufacturing: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
          default: FIELD_SOURCES.MANUAL,
        },
        batch: {
          type: String,
          enum: FIELD_SOURCES_ARRAY,
          default: FIELD_SOURCES.MANUAL,
        },
      },
      default: () => ({
        expiry: FIELD_SOURCES.MANUAL,
        manufacturing: FIELD_SOURCES.MANUAL,
        batch: FIELD_SOURCES.MANUAL,
      }),
      _id: false,
    },
    photos: [photoSchema],
    priority: {
      type: String,
      enum: PRIORITY_LEVELS_ARRAY,
      default: PRIORITY_LEVELS.NORMAL,
    },
    expiredAt: {
      type: Date,
      default: null,
    },
    expiryCheckedAt: {
      type: Date,
      default: null,
    },
    expiryAlerts: {
      d90At: { type: Date, default: null },
      d30At: { type: Date, default: null },
      d7At: { type: Date, default: null },
      expiredAt: { type: Date, default: null },
    },
    routingAlerts: {
      d45At: { type: Date, default: null },
      d15At: { type: Date, default: null },
      d7At: { type: Date, default: null },
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        note: { type: String, default: '' },
        at: { type: Date, default: Date.now },
        by: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          default: null,
        },
      },
    ],
    status: {
      type: String,
      enum: MEDICINE_STATUS_ARRAY,
      default: MEDICINE_STATUS.PENDING,
      index: true,
    },
    screening: {
      status: {
        type: String,
        enum: ['passed', 'rejected', 'not_checked'],
        default: 'not_checked',
      },
      reasons: [screeningReasonSchema],
      checkedAt: {
        type: Date,
        default: null,
      },
    },
    rejectionSource: {
      type: String,
      enum: [...REJECTION_SOURCES_ARRAY, null],
      default: null,
    },
    rejectionReasonText: {
      type: String,
      trim: true,
      default: null,
    },
    version: {
      type: Number,
      default: 0,
    },
    verificationState: {
      latestVerificationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Verification',
        default: null,
      },
      round: {
        type: Number,
        default: 0,
      },
      moreInfo: {
        question: { type: String, default: null },
        requestedTypes: [{ type: String }],
        requestedAt: { type: Date, default: null },
        requestedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          default: null,
        },
        donorResponse: {
          message: { type: String, default: null },
          respondedAt: { type: Date, default: null },
        },
      },
    },
    qrCode: {
      type: String,
      default: null,
    },
    qr: {
      identifier: {
        type: String,
        default: null,
        index: true,
      },
      issuedAt: {
        type: Date,
        default: null,
      },
    },
    reservation: {
      type: {
        claimId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Claim',
          default: null,
        },
        organizationId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Organization',
          default: null,
        },
        reservedAt: {
          type: Date,
          default: null,
        },
      },
      default: null,
    },
    disposedAt: {
      type: Date,
      default: null,
    },
    disposalReminderSentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Pre-save to ensure nameLower, nameNormalized, medicineKey & genericKey are synced
medicineSchema.pre('save', function () {
  if (this.name) {
    this.nameLower = this.name.toLowerCase().trim();
    const norm = normalizeMedicineName(this.name) || this.nameLower;
    this.nameNormalized = norm;
    if (!this.medicineKey) {
      this.medicineKey = norm;
    }
  }
  if (this.genericName && !this.genericKey) {
    const gNorm = normalizeMedicineName(this.genericName);
    if (gNorm) this.genericKey = gNorm;
  }
  if (this.batchNumber) {
    this.batchNumber = this.batchNumber.toUpperCase().trim();
  }
});

// Compound index for duplicate detection & risk lookups
medicineSchema.index({ donorId: 1, nameLower: 1, batchNumber: 1, expiryDate: 1 });
medicineSchema.index({ donorId: 1, createdAt: -1 });
medicineSchema.index({ status: 1, expiryDate: 1 });
medicineSchema.index({ donationId: 1, status: 1, expiryDate: 1 });
medicineSchema.index({ priority: 1, status: 1 });
medicineSchema.index({ 'photos.phashChunks': 1, donorId: 1 });
medicineSchema.index({ nameLower: 1, batchNumber: 1, expiryDate: 1, createdAt: -1 });
medicineSchema.index({ status: 1, updatedAt: 1, nameNormalized: 1 });
medicineSchema.index({ status: 1, medicineKey: 1 });
medicineSchema.index({ status: 1, genericKey: 1 });
medicineSchema.index({ status: 1, category: 1 });
medicineSchema.index({ status: 1, name: 1 });
medicineSchema.index({ status: 1, nameLower: 1 });
medicineSchema.index({ status: 1, disposalReminderSentAt: 1, updatedAt: 1 });

const Medicine = mongoose.models.Medicine || mongoose.model('Medicine', medicineSchema);

export default Medicine;
