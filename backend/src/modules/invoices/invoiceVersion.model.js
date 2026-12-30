const mongoose = require('mongoose');

const invoiceVersionSchema = new mongoose.Schema(
  {
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    versionNumber: { type: Number, required: true },
    changeSummary: { type: String, default: '' },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

invoiceVersionSchema.index({ invoiceId: 1, versionNumber: 1 }, { unique: true });

module.exports = mongoose.model('InvoiceVersion', invoiceVersionSchema);
