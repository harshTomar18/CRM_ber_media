const mongoose = require('mongoose');

const leadFileSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    mimeType: { type: String, default: '' },
    size: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const leadSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
      maxlength: 180,
      index: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 40,
    },
    normalizedPhone: {
      type: String,
      default: '',
      index: true,
    },
    message: {
      type: String,
      default: '',
      maxlength: 5000,
    },
    source: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
      index: true,
    },
    formName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    pageUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    externalLeadId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 160,
    },
    idempotencyKey: {
      type: String,
      default: null,
      trim: true,
      maxlength: 200,
    },
    campaign: {
      name: { type: String, default: '' },
      id: { type: String, default: '' },
      adSet: { type: String, default: '' },
      adName: { type: String, default: '' },
    },
    utm: {
      source: { type: String, default: '' },
      medium: { type: String, default: '' },
      campaign: { type: String, default: '' },
      term: { type: String, default: '' },
      content: { type: String, default: '' },
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    assignmentSource: {
      type: String,
      enum: ['website_default', 'manual', 'unassigned', 'import'],
      default: 'unassigned',
    },
    stageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PipelineStage',
      default: null,
      index: true,
    },
    stageSlug: {
      type: String,
      default: 'new',
      index: true,
    },
    dealValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    lostReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    files: {
      type: [leadFileSchema],
      default: [],
    },
    isDuplicate: {
      type: Boolean,
      default: false,
    },
    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    origin: {
      type: String,
      enum: ['integration', 'manual', 'import'],
      default: 'manual',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
    wonAt: {
      type: Date,
      default: null,
    },
    lostAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

leadSchema.index({ websiteId: 1, createdAt: -1 });
leadSchema.index({ assignedTo: 1, stageSlug: 1 });
leadSchema.index(
  { websiteId: 1, externalLeadId: 1 },
  { unique: true, partialFilterExpression: { externalLeadId: { $type: 'string' } } }
);
leadSchema.index(
  { websiteId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Lead', leadSchema);
