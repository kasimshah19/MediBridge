import mongoose from 'mongoose';

const revokedTokenSchema = new mongoose.Schema(
  {
    jti: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    expireAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'revokedtokens',
    timestamps: { createdAt: true, updatedAt: false },
  }
);

// Automatically purge expired revoked JTIs from MongoDB
revokedTokenSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

const RevokedToken = mongoose.model('RevokedToken', revokedTokenSchema);

export default RevokedToken;
