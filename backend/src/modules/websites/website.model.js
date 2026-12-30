const mongoose = require('mongoose');

const websiteSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    domain: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 255,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    apiKeyPrefix: {
      type: String,
      default: null,
      index: true,
      sparse: true,
    },
    apiKeyHash: {
      type: String,
      default: null,
      select: false,
    },
    apiKeyCreatedAt: {
      type: Date,
      default: null,
    },
    apiKeyRevokedAt: {
      type: Date,
      default: null,
    },
    assignedSalespersonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    allowedSources: {
      type: [String],
      default: [],
    },
    settings: {
      duplicateWindowHours: { type: Number, default: null },
      webhookEndpointNote: { type: String, default: '' },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    integrationStatus: {
      type: String,
      enum: ['not_configured', 'pending', 'connected', 'revoked', 'error'],
      default: 'pending',
    },
    lastLeadReceivedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

websiteSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.apiKeyHash;
    return ret;
  },
});

module.exports = mongoose.model('Website', websiteSchema);
