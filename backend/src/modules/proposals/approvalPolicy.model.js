const mongoose = require('mongoose');

const approvalPolicySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    alwaysRequireApproval: { type: Boolean, default: true },
    discountThresholdPercent: { type: Number, default: 10, min: 0, max: 100 },
    valueThresholdAmount: { type: Number, default: 0, min: 0 },
    allowManagerSelfApprove: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ApprovalPolicy', approvalPolicySchema);
