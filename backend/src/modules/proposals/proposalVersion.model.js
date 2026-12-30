const mongoose = require('mongoose');

const proposalVersionSchema = new mongoose.Schema(
  {
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', required: true, index: true },
    versionNumber: { type: Number, required: true },
    changeSummary: { type: String, default: '' },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

proposalVersionSchema.index({ proposalId: 1, versionNumber: 1 }, { unique: true });

module.exports = mongoose.model('ProposalVersion', proposalVersionSchema);
