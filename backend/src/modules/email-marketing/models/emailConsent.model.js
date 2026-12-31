const mongoose = require('mongoose');

const emailConsentSchema = new mongoose.Schema(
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
    status: {
      type: String,
      enum: ['pending', 'opted_in', 'opted_out'],
      default: 'pending',
      index: true,
    },
    source: { type: String, default: '', trim: true, maxlength: 140 },
    note: { type: String, default: '', trim: true, maxlength: 400 },
    consentedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'email_consents' }
);

module.exports = mongoose.model('EmailConsent', emailConsentSchema);
