const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        'new_lead',
        'lead_assigned',
        'followup_reminder',
        'lead_not_answered',
        'stage_changed',
        'quote_accepted',
        'invoice_paid',
        'invoice_overdue',
        'onboarding_task',
        'email_reply',
        'system',
      ],
      default: 'system',
    },
    title: {
      type: String,
      required: true,
      maxlength: 180,
    },
    message: {
      type: String,
      default: '',
      maxlength: 600,
    },
    entityType: {
      type: String,
      default: '',
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
