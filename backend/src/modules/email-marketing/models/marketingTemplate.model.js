const mongoose = require('mongoose');

const marketingTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    category: { type: String, default: 'Newsletter', trim: true, maxlength: 80, index: true },
    subject: { type: String, default: '', trim: true, maxlength: 240 },
    previewText: { type: String, default: '', trim: true, maxlength: 240 },
    scope: {
      type: String,
      enum: ['global', 'website', 'team', 'personal'],
      default: 'global',
      index: true,
    },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', default: null, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    theme: {
      backgroundColor: { type: String, default: '#f1f5f9' },
      contentBgColor: { type: String, default: '#ffffff' },
      accentColor: { type: String, default: '#4f46e5' },
      textColor: { type: String, default: '#1e293b' },
      fontFamily: { type: String, default: 'Arial, Helvetica, sans-serif' },
      maxWidth: { type: Number, default: 600 },
    },
    blocks: { type: [mongoose.Schema.Types.Mixed], default: [] },
    compiledHtml: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    usageCount: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'marketing_email_templates' }
);

marketingTemplateSchema.index({ isDeleted: 1, updatedAt: -1 });

module.exports = mongoose.model('MarketingEmailTemplate', marketingTemplateSchema);
