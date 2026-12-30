const mongoose = require('mongoose');

const invoiceSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    numberPrefix: { type: String, default: 'INV', uppercase: true, trim: true, maxlength: 12 },
    requireApprovalBeforeIssue: { type: Boolean, default: false },
    defaultDueDays: { type: Number, default: 15, min: 0, max: 365 },
    defaultTaxMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    defaultPaymentInstructions: { type: String, default: '', maxlength: 2000 },
    defaultTermsAndConditions: { type: String, default: '', maxlength: 4000 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('InvoiceSetting', invoiceSettingSchema);
