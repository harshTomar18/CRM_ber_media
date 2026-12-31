const mongoose = require('mongoose');

const emailContactGroupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 400 },
    color: { type: String, default: '#4f46e5', trim: true, maxlength: 20 },
    listIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EmailContactList' }],
      default: [],
    },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', default: null, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'email_contact_groups' }
);

module.exports = mongoose.model('EmailContactGroup', emailContactGroupSchema);
