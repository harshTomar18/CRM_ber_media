const mongoose = require('mongoose');

const assignmentHistorySchema = new mongoose.Schema(
  {
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      required: true,
      index: true,
    },
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
      index: true,
    },
    fromUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    toUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignmentType: {
      type: String,
      enum: ['website_default', 'manual', 'bulk_manual', 'unassigned', 'import'],
      required: true,
    },
    reason: {
      type: String,
      default: '',
      maxlength: 300,
    },
  },
  { timestamps: true }
);

assignmentHistorySchema.index({ leadId: 1, createdAt: -1 });

module.exports = mongoose.model('AssignmentHistory', assignmentHistorySchema);
