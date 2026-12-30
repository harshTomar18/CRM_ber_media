const mongoose = require('mongoose');

const PAYMENT_METHODS = ['bank_transfer', 'upi', 'cash', 'card', 'cheque', 'other'];
const PAYMENT_STATUSES = ['pending_verification', 'completed', 'failed', 'reversed', 'refunded'];

const paymentSchema = new mongoose.Schema(
  {
    paymentNumber: { type: String, required: true, unique: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null, index: true },
    dealId: { type: mongoose.Schema.Types.ObjectId, ref: 'Deal', default: null, index: true },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    allocatedAmount: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    currency: { type: String, required: true, uppercase: true, maxlength: 10, index: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    referenceNumber: { type: String, default: '', trim: true, maxlength: 160, index: true },
    paymentDate: { type: Date, default: Date.now, index: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'pending_verification', index: true },
    notes: { type: String, default: '', maxlength: 1500 },
    failureReason: { type: String, default: '', maxlength: 500 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    idempotencyKey: { type: String, default: undefined, unique: true, sparse: true },
  },
  { timestamps: true }
);

paymentSchema.index({ websiteId: 1, status: 1, paymentDate: -1 });
paymentSchema.index({ ownerId: 1, status: 1, paymentDate: -1 });

module.exports = mongoose.model('Payment', paymentSchema);
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
