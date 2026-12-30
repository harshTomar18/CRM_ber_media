const mongoose = require('mongoose');

/**
 * Controlled Lead → Client conversion record (Phase 3 boundary).
 * Does NOT auto-activate onboarding or client portal login (reserved for Phase 5).
 */
const clientSchema = new mongoose.Schema(
  {
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', unique: true, sparse: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 180 },
    companyName: { type: String, default: '', trim: true, maxlength: 180 },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 180, index: true },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    status: { type: String, enum: ['converted', 'active', 'inactive'], default: 'converted', index: true },
    onboardingStatus: { type: String, enum: ['pending_phase5', 'not_started'], default: 'not_started' },
    acceptedProposalIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Proposal' }], default: [] },
    acceptedQuotationIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Quotation' }], default: [] },
    conversionSource: { type: String, enum: ['proposal_acceptance', 'quotation_acceptance', 'manual'], default: 'proposal_acceptance' },
    convertedAt: { type: Date, default: Date.now },
    convertedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Client', clientSchema);
