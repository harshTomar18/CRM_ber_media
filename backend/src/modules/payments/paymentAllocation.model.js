const mongoose = require('mongoose');

const paymentAllocationSchema = new mongoose.Schema(
  {
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, required: true, uppercase: true, maxlength: 10 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

paymentAllocationSchema.index({ paymentId: 1, invoiceId: 1 }, { unique: true });

module.exports = mongoose.model('PaymentAllocation', paymentAllocationSchema);
