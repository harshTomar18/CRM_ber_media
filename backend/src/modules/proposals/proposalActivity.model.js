const mongoose = require('mongoose');

const proposalActivitySchema = new mongoose.Schema(
  {
    docType: { type: String, enum: ['proposal', 'quotation'], required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, default: '' },
    action: { type: String, required: true },
    summary: { type: String, default: '', maxlength: 500 },
    versionNumber: { type: Number, default: 1 },
  },
  { timestamps: true }
);

proposalActivitySchema.index({ documentId: 1, createdAt: -1 });

module.exports = mongoose.model('ProposalActivity', proposalActivitySchema);
