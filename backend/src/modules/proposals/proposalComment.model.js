const mongoose = require('mongoose');

const proposalCommentSchema = new mongoose.Schema(
  {
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', required: true, index: true },
    versionNumber: { type: Number, default: 1 },
    authorType: { type: String, enum: ['client', 'internal'], required: true },
    authorName: { type: String, required: true, maxlength: 160 },
    authorUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    body: { type: String, required: true, maxlength: 3000 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProposalComment', proposalCommentSchema);
