const mongoose = require('mongoose');
const { EMAIL_CATEGORIES } = require('../../utils/templateEngine');

const versionSnapshotSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    subject: { type: String, default: '' },
    bodyHtml: { type: String, default: '' },
    bodyText: { type: String, default: '' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const emailTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, enum: EMAIL_CATEGORIES, default: 'Custom', index: true },
    scope: {
      type: String,
      enum: ['global', 'website', 'team', 'personal'],
      default: 'global',
      index: true,
    },
    websiteIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Website' }],
      default: [],
    },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    assignedUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    availableRoles: {
      type: [{ type: String, enum: ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'] }],
      default: ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'],
    },
    subject: { type: String, required: true, trim: true, maxlength: 240 },
    bodyHtml: { type: String, default: '' },
    bodyText: { type: String, default: '' },
    variables: { type: [String], default: [] },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    usageCount: { type: Number, default: 0 },
    lastUsedAt: { type: Date, default: null },
    version: { type: Number, default: 1 },
    versions: { type: [versionSnapshotSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

emailTemplateSchema.index({ scope: 1, isActive: 1, isDeleted: 1 });

module.exports = mongoose.model('EmailTemplate', emailTemplateSchema);
