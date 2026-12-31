const mongoose = require('mongoose');

const emailSuppressionSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 180,
      index: true,
    },
    reason: {
      type: String,
      enum: ['unsubscribe', 'hard_bounce', 'soft_bounce', 'complaint', 'manual'],
      required: true,
      index: true,
    },
    provider: { type: String, default: '' },
    eventId: { type: String, default: '' },
    detail: { type: String, default: '', maxlength: 500 },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailCampaign', default: null },
    suppressedAt: { type: Date, default: Date.now },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'email_suppressions' }
);

module.exports = mongoose.model('EmailSuppression', emailSuppressionSchema);
