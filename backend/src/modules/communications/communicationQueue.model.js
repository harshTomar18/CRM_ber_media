const mongoose = require('mongoose');

const communicationQueueSchema = new mongoose.Schema(
  {
    communicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Communication',
      required: true,
      unique: true,
    },
    channel: { type: String, enum: ['email'], default: 'email', required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed', 'uncertain'],
      default: 'pending',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    nextAttemptAt: { type: Date, default: Date.now, index: true },
    lastError: { type: String, default: '' },
    lockedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

communicationQueueSchema.index({ status: 1, nextAttemptAt: 1 });

module.exports = mongoose.model('CommunicationQueue', communicationQueueSchema);
