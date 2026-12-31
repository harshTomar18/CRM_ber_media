const mongoose = require('mongoose');

const emailCampaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    subject: { type: String, default: '', trim: true, maxlength: 240 },
    previewText: { type: String, default: '', trim: true, maxlength: 240 },
    senderName: { type: String, default: '', trim: true, maxlength: 140 },
    senderEmail: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
    replyToEmail: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
    senderProfileId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketingSenderProfile', default: null },

    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketingEmailTemplate', default: null },
    templateName: { type: String, default: '' },
    compiledHtml: { type: String, default: '' },
    compiledText: { type: String, default: '' },

    // Audience configuration
    listIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EmailContactList' }], default: [] },
    groupIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EmailContactGroup' }], default: [] },
    includeCrmLeads: { type: Boolean, default: false },
    includeCrmCustomers: { type: Boolean, default: false },
    audienceFilters: {
      websiteId: { type: String, default: '' },
      assignedTo: { type: String, default: '' },
      stageSlug: { type: String, default: '' },
      city: { type: String, default: '' },
      company: { type: String, default: '' },
      search: { type: String, default: '' },
      dateFrom: { type: String, default: '' },
      dateTo: { type: String, default: '' },
    },

    // Lifecycle
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled', 'failed'],
      default: 'draft',
      index: true,
    },
    provider: { type: String, default: '' },
    scheduledAt: { type: Date, default: null, index: true },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    submissionKey: { type: String, default: undefined },

    // Cached real counters (always derived/incremented from actual EmailCampaignRecipient records)
    stats: {
      totalRecipients: { type: Number, default: 0 },
      eligible: { type: Number, default: 0 },
      skippedDuplicates: { type: Number, default: 0 },
      skippedInvalid: { type: Number, default: 0 },
      skippedUnsubscribed: { type: Number, default: 0 },
      skippedSuppressed: { type: Number, default: 0 },
      skippedNoConsent: { type: Number, default: 0 },
      queued: { type: Number, default: 0 },
      sent: { type: Number, default: 0 },
      accepted: { type: Number, default: 0 },
      delivered: { type: Number, default: 0 },
      opened: { type: Number, default: 0 },
      clicked: { type: Number, default: 0 },
      bounced: { type: Number, default: 0 },
      complained: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      unsubscribed: { type: Number, default: 0 },
      replied: { type: Number, default: 0 },
      converted: { type: Number, default: 0 },
      conversionRevenue: { type: Number, default: 0 },
    },

    // Scope & ownership
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', default: null, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'email_campaigns' }
);

emailCampaignSchema.index(
  { submissionKey: 1 },
  { unique: true, partialFilterExpression: { submissionKey: { $type: 'string' } } }
);
emailCampaignSchema.index({ status: 1, scheduledAt: 1 });
emailCampaignSchema.index({ isDeleted: 1, createdAt: -1 });

module.exports = mongoose.model('EmailCampaign', emailCampaignSchema);
