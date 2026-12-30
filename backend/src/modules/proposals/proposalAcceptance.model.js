const mongoose = require('mongoose');

const proposalAcceptanceSchema = new mongoose.Schema(
  {
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', required: true, index: true },
    versionNumber: { type: Number, required: true },
    decision: { type: String, enum: ['accepted', 'rejected', 'changes_requested'], required: true },
    clientName: { type: String, default: '', maxlength: 180 },
    clientEmail: { type: String, default: '', maxlength: 180 },
    method: { type: String, enum: ['public_portal', 'internal_override'], default: 'public_portal' },
    notes: { type: String, default: '', maxlength: 2000 },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    idempotencyKey: { type: String, required: true, unique: true },
    convertedClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    acceptedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProposalAcceptance', proposalAcceptanceSchema);
