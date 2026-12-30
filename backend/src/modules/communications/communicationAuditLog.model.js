const mongoose = require('mongoose');

const communicationAuditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: '' },
    action: { type: String, required: true, index: true },
    channel: { type: String, enum: ['email', 'system', ''], default: '' },
    entityType: { type: String, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    summary: { type: String, default: '', maxlength: 500 },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

communicationAuditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('CommunicationAuditLog', communicationAuditLogSchema);
