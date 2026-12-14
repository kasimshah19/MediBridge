import mongoose from 'mongoose';

const dailyEmailQuotaSchema = new mongoose.Schema({
  dateIst: {
    type: String, // YYYY-MM-DD in Asia/Kolkata
    required: true,
    unique: true,
    index: true,
  },
  count: {
    type: Number,
    default: 0,
    min: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 14 * 24 * 60 * 60,
  },
});

const DailyEmailQuota = mongoose.model('DailyEmailQuota', dailyEmailQuotaSchema);

export default DailyEmailQuota;
