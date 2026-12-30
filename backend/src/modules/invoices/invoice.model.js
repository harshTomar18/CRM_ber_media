const mongoose = require('mongoose');

const invoiceLineItemSchema = new mongoose.Schema(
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

const INVOICE_STATUSES = [
  'draft',
  'pending_approval',
  'issued',
  'sent',
  'partially_paid',
  'paid',
  'overdue',
  'cancelled',
];

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null, index: true },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
    dealId: { type: mongoose.Schema.Types.ObjectId, ref: 'Deal', default: null, index: true },
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', default: null, index: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    status: { type: String, enum: INVOICE_STATUSES, default: 'draft', index: true },
    version: { type: Number, default: 1 },
    issueDate: { type: Date, default: Date.now },
    dueDate: { type: Date, required: true, index: true },
    billingAddress: { type: String, default: '', maxlength: 600 },
    clientContact: {
      name: { type: String, default: '', maxlength: 180 },
      companyName: { type: String, default: '', maxlength: 180 },
      email: { type: String, default: '', maxlength: 180 },
      phone: { type: String, default: '', maxlength: 40 },
    },
    currency: { type: String, default: 'USD', uppercase: true, maxlength: 10, index: true },
    precision: { type: Number, default: 2, min: 0, max: 4 },
    taxMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    documentDiscountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    documentDiscountValue: { type: Number, default: 0, min: 0 },
    documentDiscountAmount: { type: Number, default: 0, min: 0 },
    additionalCharges: { type: Number, default: 0, min: 0 },
    lineItems: { type: [invoiceLineItemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    itemDiscountTotal: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    creditTotal: { type: Number, default: 0, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    paymentInstructions: { type: String, default: '', maxlength: 2000 },
    notes: { type: String, default: '', maxlength: 2000 },
    termsAndConditions: { type: String, default: '', maxlength: 4000 },
    // STRICT SECURITY: NEVER exposed in PDFs or client emails
    internalNotes: { type: String, default: '', select: false },
    issuedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelReason: { type: String, default: '', maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    idempotencyKey: { type: String, default: undefined, unique: true, sparse: true },
  },
  { timestamps: true }
);

invoiceSchema.index({ websiteId: 1, status: 1, createdAt: -1 });
invoiceSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
module.exports.INVOICE_STATUSES = INVOICE_STATUSES;
