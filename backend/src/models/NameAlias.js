import mongoose from 'mongoose';

export const NAME_ALIAS_SOURCES = ['curated_file', 'admin', 'learned_approved'];
export const NAME_ALIAS_STATUSES = ['active', 'inactive'];

const nameAliasSchema = new mongoose.Schema(
  {
    aliasKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    canonicalKey: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    genericKey: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
      index: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    source: {
      type: String,
      enum: NAME_ALIAS_SOURCES,
      default: 'admin',
      required: true,
    },
    status: {
      type: String,
      enum: NAME_ALIAS_STATUSES,
      default: 'active',
      required: true,
      index: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

nameAliasSchema.index({ status: 1, genericKey: 1 });
nameAliasSchema.index({ canonicalKey: 1, status: 1 });

const NameAlias = mongoose.models.NameAlias || mongoose.model('NameAlias', nameAliasSchema);

export default NameAlias;
