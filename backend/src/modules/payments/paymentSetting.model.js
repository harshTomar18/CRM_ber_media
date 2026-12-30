const mongoose = require('mongoose');

const paymentSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    requireVerification: { type: Boolean, default: true },
    enabledMethods: {
      type: [String],
      default: ['bank_transfer', 'upi', 'cash', 'card', 'cheque', 'other'],
    },
    defaultReceiptNotes: { type: String, default: '', maxlength: 1000 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PaymentSetting', paymentSettingSchema);
