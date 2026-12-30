const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    type: { type: String, default: 'custom' },
    title: { type: String, required: true, maxlength: 160 },
    content: { type: String, default: '', maxlength: 30000 },
    order: { type: Number, default: 0 },
  },
  { _id: false }
);

const proposalTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, default: 'General', trim: true, maxlength: 80, index: true },
    scope: { type: String, enum: ['global', 'website', 'team', 'personal'], default: 'global', index: true },
    websiteIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Website' }], default: [] },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    sections: { type: [sectionSchema], default: [] },
    paymentTerms: { type: String, default: '' },
    termsAndConditions: { type: String, default: '' },
    branding: {
      brandColor: { type: String, default: '#4F46E5' },
      headerText: { type: String, default: '' },
      footerText: { type: String, default: '' },
    },
    variables: { type: [String], default: [] },
    isDefault: { type: Boolean, default: false },
    version: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProposalTemplate', proposalTemplateSchema);
