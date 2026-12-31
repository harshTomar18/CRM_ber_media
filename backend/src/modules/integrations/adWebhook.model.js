const mongoose = require('mongoose');

const adWebhookSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    platform: {
      type: String,
      enum: ['meta', 'google'],
      required: true,
      index: true,
    },
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    // Meta Lead Ads fields (credentials encrypted at rest via AES-256-GCM)
    metaPageId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
      index: true,
    },
    metaVerifyTokenEncrypted: {
      type: String,
      default: '',
      select: false,
    },
    metaAppSecretEncrypted: {
      type: String,
      default: '',
      select: false,
    },
    metaPageAccessTokenEncrypted: {
      type: String,
      default: '',
      select: false,
    },
    metaGraphVersion: {
      type: String,
      default: 'v21.0',
      trim: true,
      maxlength: 20,
    },

    // Google Ads Lead Form Webhook fields
    googleKeyEncrypted: {
      type: String,
      default: '',
      select: false,
    },
    googleCampaignId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },

    // Health & counters
    leadsReceivedCount: {
      type: Number,
      default: 0,
    },
    lastEventAt: {
      type: Date,
      default: null,
    },
    lastLeadAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: '',
      maxlength: 500,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AdWebhook', adWebhookSchema);
