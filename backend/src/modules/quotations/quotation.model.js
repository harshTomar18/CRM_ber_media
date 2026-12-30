const mongoose = require('mongoose');

const QUOTATION_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'sent',
  'viewed',
  'accepted',
  'rejected',
  'expired',
  'withdrawn',
];

const quotationSchema = new mongoose.Schema(
  {
    quotationNumber: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null, index: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    convertedProposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', default: null },
    status: { type: String, enum: QUOTATION_STATUSES, default: 'draft', index: true },
    currentVersion: { type: Number, default: 1 },
    issueDate: { type: Date, default: Date.now },
    expiryDate: { type: Date, default: null, index: true },
    currency: { type: String, default: 'USD', uppercase: true, maxlength: 10 },
    precision: { type: Number, default: 2, min: 0, max: 4 },
    taxMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    documentDiscountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    documentDiscountValue: { type: Number, default: 0, min: 0 },
    documentDiscountAmount: { type: Number, default: 0, min: 0 },
    additionalCharges: { type: Number, default: 0, min: 0 },
    lineItems: { type: [mongoose.Schema.Types.Mixed], default: [] },
    subtotal: { type: Number, default: 0 },
    itemDiscountTotal: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    effectiveDiscountPercent: { type: Number, default: 0 },
    paymentTerms: { type: String, default: '' },
    termsAndConditions: { type: String, default: '' },
    additionalNotes: { type: String, default: '' },
    internalNotes: { type: String, default: '', select: false },
    sentAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Quotation', quotationSchema);
module.exports.QUOTATION_STATUSES = QUOTATION_STATUSES;
