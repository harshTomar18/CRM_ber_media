const mongoose = require('mongoose');

const communicationProviderSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    email: {
      enabled: { type: Boolean, default: false },
      provider: { type: String, enum: ['smtp', 'resend', 'sendgrid'], default: 'smtp' },
      smtpHost: { type: String, default: '' },
      smtpPort: { type: Number, default: 587 },
      smtpSecure: { type: Boolean, default: false },
      smtpUser: { type: String, default: '' },
      smtpPassEncrypted: { type: String, default: '', select: false },
      senderEmail: { type: String, default: '' },
      senderName: { type: String, default: '' },
      replyToEmail: { type: String, default: '' },
      lastTestedAt: { type: Date, default: null },
      lastTestStatus: { type: String, enum: ['untested', 'ok', 'error'], default: 'untested' },
      lastTestMessage: { type: String, default: '' },
    },
    permissions: {
      allowManagerTeamTemplates: { type: Boolean, default: true },
      allowManagerTestEmail: { type: Boolean, default: true },
      allowManagerCustomMessage: { type: Boolean, default: true },
      allowSalespersonPersonalTemplates: { type: Boolean, default: true },
      allowSalespersonCustomEmail: { type: Boolean, default: true },
    },
    retry: {
      maxAttempts: { type: Number, default: 3, min: 1, max: 10 },
      baseDelaySeconds: { type: Number, default: 30, min: 5, max: 3600 },
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CommunicationProvider', communicationProviderSchema);
