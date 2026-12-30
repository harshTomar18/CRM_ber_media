const mongoose = require('mongoose');

const COMMUNICATION_STATUSES = [
  'queued',
  'processing',
  'accepted',
  'sent',
  'delivered',
  'read',
  'failed',
  'bounced',
  'rejected',
  'uncertain',
];

const communicationSchema = new mongoose.Schema(
  {
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    channel: { type: String, enum: ['email'], default: 'email', required: true, index: true },
    direction: { type: String, enum: ['outbound', 'inbound'], default: 'outbound' },
    recipient: { type: String, required: true, trim: true, maxlength: 200 },
    subject: { type: String, default: '', maxlength: 240 },
    bodyHtml: { type: String, default: '' },
    bodyText: { type: String, default: '' },
    previewText: { type: String, default: '', maxlength: 280 },
    templateModel: { type: String, enum: ['EmailTemplate', null], default: null },
    templateId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    templateName: { type: String, default: '' },
    status: { type: String, enum: COMMUNICATION_STATUSES, default: 'queued', index: true },
    deliveryStatus: { type: String, default: '' },
    provider: { type: String, default: '' },
    providerMessageId: { type: String, default: null, index: true, sparse: true },
    providerResponseSummary: { type: String, default: '' },
    failureReason: { type: String, default: '' },
    failureReasonPublic: { type: String, default: '' },
    idempotencyKey: { type: String, required: true, unique: true },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    retryCount: { type: Number, default: 0 },
    attachments: {
      type: [
        {
          filename: { type: String, required: true },
          storedPath: { type: String, default: '' },
          contentType: { type: String, default: 'application/pdf' },
          size: { type: Number, default: 0 },
        },
      ],
      default: [],
    },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

communicationSchema.index({ leadId: 1, createdAt: -1 });
communicationSchema.index({ websiteId: 1, channel: 1, createdAt: -1 });
communicationSchema.index({ senderId: 1, createdAt: -1 });

module.exports = mongoose.model('Communication', communicationSchema);
module.exports.COMMUNICATION_STATUSES = COMMUNICATION_STATUSES;
