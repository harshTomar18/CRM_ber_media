const mongoose = require('mongoose');

const proposalDocumentSchema = new mongoose.Schema(
  {
    docType: { type: String, enum: ['proposal', 'quotation'], required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    versionNumber: { type: Number, required: true },
    filename: { type: String, required: true },
    storedName: { type: String, required: true },
    size: { type: Number, default: 0 },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

proposalDocumentSchema.index({ docType: 1, documentId: 1, versionNumber: 1 });

module.exports = mongoose.model('ProposalDocument', proposalDocumentSchema);
