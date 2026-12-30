const mongoose = require('mongoose');

const lineItemSchema = new mongoose.Schema(
  {
    productServiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductService', default: null },
    sku: { type: String, default: '' },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 1000 },
    quantity: { type: Number, required: true, min: 0.0001 },
    unit: { type: String, default: 'unit' },
    unitPrice: { type: Number, required: true, min: 0 },
    discountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    discountValue: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    isCustom: { type: Boolean, default: false },
  },
  { _id: false }
);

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

const PROPOSAL_STATUSES = [
  'draft',
  'pending_approval',
  'changes_requested',
  'approved',
  'sent',
  'viewed',
  'accepted',
  'rejected',
  'expired',
  'withdrawn',
];

const proposalSchema = new mongoose.Schema(
  {
    proposalNumber: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, default: 'General', trim: true, maxlength: 80, index: true },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null, index: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sourceQuotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProposalTemplate', default: null },
    status: { type: String, enum: PROPOSAL_STATUSES, default: 'draft', index: true },
    currentVersion: { type: Number, default: 1 },
    acceptedVersion: { type: Number, default: null },
    requiresApproval: { type: Boolean, default: true },
    issueDate: { type: Date, default: Date.now },
    expiryDate: { type: Date, default: null, index: true },
    currency: { type: String, default: 'USD', uppercase: true, maxlength: 10 },
    precision: { type: Number, default: 2, min: 0, max: 4 },
    taxMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    documentDiscountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    documentDiscountValue: { type: Number, default: 0, min: 0 },
    documentDiscountAmount: { type: Number, default: 0, min: 0 },
    additionalCharges: { type: Number, default: 0, min: 0 },
    lineItems: { type: [lineItemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    itemDiscountTotal: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    effectiveDiscountPercent: { type: Number, default: 0 },
    sections: { type: [sectionSchema], default: [] },
    introduction: { type: String, default: '' },
    executiveSummary: { type: String, default: '' },
    scopeOfWork: { type: String, default: '' },
    deliverables: { type: String, default: '' },
    projectTimeline: { type: String, default: '' },
    paymentTerms: { type: String, default: '' },
    termsAndConditions: { type: String, default: '' },
    additionalNotes: { type: String, default: '' },
    // STRICT SECURITY: NEVER exposed in public portal or PDFs
    internalNotes: { type: String, default: '', select: false },
    branding: {
      brandColor: { type: String, default: '#4F46E5' },
      logoUrl: { type: String, default: '' },
      headerText: { type: String, default: '' },
      footerText: { type: String, default: '' },
      subtitle: { type: String, default: '' },
      preparedFor: { type: String, default: '' },
      contactPerson: { type: String, default: '' },
      contactInfo: { type: String, default: '' },
      businessName: { type: String, default: '' },
      acceptanceText: { type: String, default: '' },
    },
    publicTokenHash: { type: String, default: null, index: true, sparse: true, select: false },
    publicTokenPrefix: { type: String, default: null },
    publicTokenExpiresAt: { type: Date, default: null },
    publicAccessRevoked: { type: Boolean, default: false },
    publicPasswordHash: { type: String, default: null, select: false },
    viewCount: { type: Number, default: 0 },
    firstViewedAt: { type: Date, default: null },
    lastViewedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

proposalSchema.index({ websiteId: 1, status: 1, createdAt: -1 });
proposalSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Proposal', proposalSchema);
module.exports.PROPOSAL_STATUSES = PROPOSAL_STATUSES;
