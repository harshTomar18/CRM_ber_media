const mongoose = require('mongoose');

const dealStageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 80 },
    order: { type: Number, default: 0 },
    probability: { type: Number, default: 10, min: 0, max: 100 },
    color: { type: String, default: '#6366F1' },
    isWon: { type: Boolean, default: false },
    isLost: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DealStage', dealStageSchema);
