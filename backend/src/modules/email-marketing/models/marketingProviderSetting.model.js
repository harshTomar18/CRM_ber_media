const mongoose = require('mongoose');

const marketingProviderSettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'global', unique: true, index: true },
    activeProvider: {
      type: String,
      enum: ['smtp', 'sendgrid', 'ses'],
      default: 'smtp',
    },
    senderName: { type: String, default: '', trim: true, maxlength: 140 },
    senderEmail: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
    replyToEmail: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
    sendingDomain: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
    publicBaseUrl: { type: String, default: '', trim: true, maxlength: 300 },
    companyFooterAddress: { type: String, default: '', trim: true, maxlength: 500 },

    // Bulk sending controls
    batchSize: { type: Number, default: 25, min: 1, max: 200 },
    ratePerMinute: { type: Number, default: 60, min: 1, max: 10000 },
    dailyQuota: { type: Number, default: 10000, min: 1, max: 1000000 },
    maxRetries: { type: Number, default: 3, min: 0, max: 10 },
    baseRetryDelaySeconds: { type: Number, default: 60, min: 10, max: 3600 },

    // Tracking & compliance
    trackOpens: { type: Boolean, default: true },
    trackClicks: { type: Boolean, default: true },
    autoAppendUtm: { type: Boolean, default: true },
    requireExplicitConsent: { type: Boolean, default: true },

    // Reply Tracking via IMAP (reads inbox read-only; falls back to SMTP credentials if blank)
    imapEnabled: { type: Boolean, default: false },
    imapHost: { type: String, default: '', trim: true, maxlength: 180 },
    imapPort: { type: Number, default: 993 },
    imapSecure: { type: Boolean, default: true },
    imapUser: { type: String, default: '', trim: true, maxlength: 180 },
    imapPassEncrypted: { type: String, default: '', select: false },
    imapLastCheckedAt: { type: Date, default: null },
    imapLastStatus: { type: String, enum: ['untested', 'ok', 'error'], default: 'untested' },
    imapLastMessage: { type: String, default: '', maxlength: 400 },

    // SendGrid credentials (encrypted)
    sendgridApiKeyEncrypted: { type: String, default: '', select: false },
    sendgridWebhookPublicKey: { type: String, default: '' },
    sendgridWebhookSecretEncrypted: { type: String, default: '', select: false },

    // Amazon SES credentials (encrypted)
    sesRegion: { type: String, default: 'us-east-1', trim: true, maxlength: 40 },
    sesAccessKeyIdEncrypted: { type: String, default: '', select: false },
    sesSecretAccessKeyEncrypted: { type: String, default: '', select: false },
    sesConfigurationSet: { type: String, default: '', trim: true, maxlength: 140 },
    sesWebhookSecretEncrypted: { type: String, default: '', select: false },

    // Dedicated Marketing SMTP override (if blank, falls back to existing CRM SMTP settings)
    smtpHost: { type: String, default: '', trim: true, maxlength: 180 },
    smtpPort: { type: Number, default: 587 },
    smtpSecure: { type: Boolean, default: false },
    smtpUser: { type: String, default: '', trim: true, maxlength: 180 },
    smtpPassEncrypted: { type: String, default: '', select: false },

    // Connection health
    lastTestedAt: { type: Date, default: null },
    lastTestStatus: { type: String, enum: ['untested', 'ok', 'error'], default: 'untested' },
    lastTestMessage: { type: String, default: '', maxlength: 400 },
    sentTodayDate: { type: String, default: '' },
    sentTodayCount: { type: Number, default: 0 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'marketing_provider_settings' }
);

module.exports = mongoose.model('MarketingProviderSetting', marketingProviderSettingSchema);
