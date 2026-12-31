const mongoose = require('mongoose');

const emailCampaignRecipientSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailCampaign',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 180,
      index: true,
    },
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    fullName: { type: String, default: '' },
    company: { type: String, default: '' },
    city: { type: String, default: '' },
    source: { type: String, default: '' },
    crmLeadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
    crmClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    contactListId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailContactList', default: null },

    status: {
      type: String,
      enum: [
        'queued',
        'processing',
        'accepted',
        'delivered',
        'opened',
        'clicked',
        'bounced',
        'complained',
        'failed',
        'unsubscribed',
        'skipped',
        'cancelled',
      ],
      default: 'queued',
      index: true,
    },
    skipReason: { type: String, default: '' },
    provider: { type: String, default: '' },
    providerMessageId: { type: String, default: null, index: true },
    unsubscribeTokenHash: { type: String, default: null, index: true },
    unsubscribeTokenPrefix: { type: String, default: '' },
    idempotencyKey: { type: String, default: '' },

    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    nextAttemptAt: { type: Date, default: Date.now, index: true },
    lockedAt: { type: Date, default: null },

    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    openedAt: { type: Date, default: null },
    clickedAt: { type: Date, default: null },
    bouncedAt: { type: Date, default: null },
    unsubscribedAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: null },

    openCount: { type: Number, default: 0 },
    clickCount: { type: Number, default: 0 },
    failureReason: { type: String, default: '', maxlength: 500 },

    // Reply & Conversion tracking
    repliedAt: { type: Date, default: null, index: true },
    replySubject: { type: String, default: '', maxlength: 240 },
    replySnippet: { type: String, default: '', maxlength: 500 },
    replyMessageId: { type: String, default: '' },
    replySource: { type: String, enum: ['', 'imap', 'manual'], default: '' },
    convertedAt: { type: Date, default: null, index: true },
    conversionNote: { type: String, default: '', maxlength: 300 },
    conversionValue: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'email_campaign_recipients' }
);

emailCampaignRecipientSchema.index({ campaignId: 1, email: 1 }, { unique: true });
emailCampaignRecipientSchema.index({ status: 1, nextAttemptAt: 1 });
emailCampaignRecipientSchema.index({ campaignId: 1, status: 1 });

module.exports = mongoose.model('EmailCampaignRecipient', emailCampaignRecipientSchema);
