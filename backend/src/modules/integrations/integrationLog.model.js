const mongoose = require('mongoose');

const integrationLogSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      default: null,
      index: true,
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    endpoint: {
      type: String,
      default: '/api/integrations/leads',
    },
    status: {
      type: String,
      enum: ['success', 'duplicate', 'idempotent', 'validation_error', 'auth_error', 'error'],
      required: true,
      index: true,
    },
    statusCode: {
      type: Number,
      default: 200,
    },
    externalLeadId: {
      type: String,
      default: '',
    },
    idempotencyKey: {
      type: String,
      default: '',
    },
    message: {
      type: String,
      default: '',
      maxlength: 500,
    },
    ipAddress: {
      type: String,
      default: '',
    },
    durationMs: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

integrationLogSchema.index({ websiteId: 1, createdAt: -1 });

module.exports = mongoose.model('IntegrationLog', integrationLogSchema);
