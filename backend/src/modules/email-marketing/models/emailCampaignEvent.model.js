const mongoose = require('mongoose');

const emailCampaignEventSchema = new mongoose.Schema(
  {
    eventKey: { type: String, required: true, unique: true, index: true },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailCampaign', required: true, index: true },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailCampaignRecipient', default: null, index: true },
    email: { type: String, default: '', lowercase: true, trim: true },
    type: {
      type: String,
      enum: ['queued', 'accepted', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'failed', 'unsubscribed', 'skipped', 'replied', 'converted'],
      required: true,
      index: true,
    },
    provider: { type: String, default: '' },
    url: { type: String, default: '', maxlength: 1000 },
    detail: { type: String, default: '', maxlength: 500 },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true, collection: 'email_campaign_events' }
);

emailCampaignEventSchema.index({ campaignId: 1, occurredAt: -1 });

module.exports = mongoose.model('EmailCampaignEvent', emailCampaignEventSchema);
