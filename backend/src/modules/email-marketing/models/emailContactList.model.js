const mongoose = require('mongoose');

const emailContactListSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    sourceType: {
      type: String,
      enum: ['manual', 'csv_import', 'crm_segment', 'mixed'],
      default: 'manual',
    },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', default: null, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    savedFilters: { type: mongoose.Schema.Types.Mixed, default: null },
    totalContacts: { type: Number, default: 0 },
    subscribedContacts: { type: Number, default: 0 },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'email_contact_lists' }
);

module.exports = mongoose.model('EmailContactList', emailContactListSchema);
