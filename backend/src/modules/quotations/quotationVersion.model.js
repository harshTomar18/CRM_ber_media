const mongoose = require('mongoose');

const quotationVersionSchema = new mongoose.Schema(
  {
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', required: true, index: true },
    versionNumber: { type: Number, required: true },
    changeSummary: { type: String, default: '' },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

quotationVersionSchema.index({ quotationId: 1, versionNumber: 1 }, { unique: true });

module.exports = mongoose.model('QuotationVersion', quotationVersionSchema);
