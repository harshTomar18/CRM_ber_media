const mongoose = require('mongoose');

const stageHistorySchema = new mongoose.Schema(
  {
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      required: true,
      index: true,
    },
    fromStageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PipelineStage',
      default: null,
    },
    fromStageName: {
      type: String,
      default: '',
    },
    toStageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PipelineStage',
      default: null,
    },
    toStageName: {
      type: String,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lostReason: {
      type: String,
      default: '',
      maxlength: 500,
    },
  },
  { timestamps: true }
);

stageHistorySchema.index({ leadId: 1, createdAt: -1 });

module.exports = mongoose.model('StageHistory', stageHistorySchema);
