const mongoose = require('mongoose');

const TRIGGERS = [
  'lead_created',
  'stage_contacted',
  'stage_qualified',
  'stage_meeting',
  'stage_proposal',
  'followup_due',
  'stage_won',
];

const communicationAutomationRuleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    trigger: { type: String, enum: TRIGGERS, required: true, index: true },
    channel: { type: String, enum: ['email'], default: 'email', required: true },
    websiteIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Website' }],
      default: [],
    },
    templateModel: { type: String, enum: ['EmailTemplate'], default: 'EmailTemplate', required: true },
    templateId: { type: mongoose.Schema.Types.ObjectId, required: true },
    isEnabled: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CommunicationAutomationRule', communicationAutomationRuleSchema);
module.exports.AUTOMATION_TRIGGERS = TRIGGERS;
