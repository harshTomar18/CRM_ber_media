const mongoose = require('mongoose');

const documentApprovalSchema = new mongoose.Schema(
  {
    docType: { type: String, enum: ['proposal', 'quotation'], required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    versionNumber: { type: Number, required: true },
    action: { type: String, enum: ['submitted', 'approved', 'rejected', 'changes_requested', 'override'], required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, required: true },
    comment: { type: String, default: '', maxlength: 1000 },
  },
  { timestamps: true }
);

documentApprovalSchema.index({ docType: 1, documentId: 1, createdAt: -1 });

module.exports = mongoose.model('DocumentApproval', documentApprovalSchema);
