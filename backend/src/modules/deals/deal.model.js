const mongoose = require('mongoose');

const dealSchema = new mongoose.Schema(
  {
    dealNumber: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null, index: true },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', default: null, index: true },
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    stageId: { type: mongoose.Schema.Types.ObjectId, ref: 'DealStage', required: true, index: true },
    stageSlug: { type: String, required: true, index: true },
    value: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD', uppercase: true, trim: true, maxlength: 10 },
    probability: { type: Number, default: 10, min: 0, max: 100 },
    weightedValue: { type: Number, default: 0, min: 0 },
    expectedCloseDate: { type: Date, default: null, index: true },
    competitor: { type: String, default: '', maxlength: 300 },
    negotiationNotes: { type: String, default: '', maxlength: 5000 },
    source: { type: String, default: 'manual', maxlength: 80 },
    lostReason: { type: String, default: '', maxlength: 1000 },
    wonAt: { type: Date, default: null },
    lostAt: { type: Date, default: null },
    reopenedAt: { type: Date, default: null },
    sourceIdempotencyKey: { type: String, default: undefined, unique: true, sparse: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

dealSchema.index({ websiteId: 1, stageSlug: 1, createdAt: -1 });
dealSchema.index({ ownerId: 1, stageSlug: 1, createdAt: -1 });
dealSchema.index({ currency: 1, stageSlug: 1 });

module.exports = mongoose.model('Deal', dealSchema);
