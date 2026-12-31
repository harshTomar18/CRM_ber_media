const mongoose = require('mongoose');

const marketingSenderProfileSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 140 },
    senderName: { type: String, default: '', trim: true, maxlength: 140 },
    senderEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
    replyToEmail: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
    smtpHost: { type: String, required: true, trim: true, maxlength: 180 },
    smtpPort: { type: Number, default: 465 },
    smtpSecure: { type: Boolean, default: true },
    smtpUser: { type: String, default: '', trim: true, maxlength: 180 },
    smtpPassEncrypted: { type: String, default: '', select: false },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    lastTestedAt: { type: Date, default: null },
    lastTestStatus: { type: String, enum: ['untested', 'ok', 'error'], default: 'untested' },
    lastTestMessage: { type: String, default: '', maxlength: 400 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'marketing_sender_profiles' }
);

module.exports = mongoose.model('MarketingSenderProfile', marketingSenderProfileSchema);
