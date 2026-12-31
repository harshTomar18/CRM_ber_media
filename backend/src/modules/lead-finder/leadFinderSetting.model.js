const mongoose = require('mongoose');

const leadFinderSettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'global', unique: true, index: true },
    geminiApiKeyEncrypted: { type: String, default: '', select: false },
    geminiModel: { type: String, default: 'gemini-2.5-flash', trim: true, maxlength: 80 },
    serperApiKeyEncrypted: { type: String, default: '', select: false },
    lastTestedAt: { type: Date, default: null },
    lastTestStatus: { type: String, enum: ['untested', 'ok', 'error'], default: 'untested' },
    lastTestMessage: { type: String, default: '', maxlength: 400 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'lead_finder_settings' }
);

module.exports = mongoose.model('LeadFinderSetting', leadFinderSettingSchema);
