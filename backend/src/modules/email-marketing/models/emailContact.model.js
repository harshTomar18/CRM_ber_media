const mongoose = require('mongoose');

const emailContactSchema = new mongoose.Schema(
  {
    listId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailContactList',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 180,
      index: true,
    },
    firstName: { type: String, default: '', trim: true, maxlength: 100 },
    lastName: { type: String, default: '', trim: true, maxlength: 100 },
    fullName: { type: String, default: '', trim: true, maxlength: 180 },
    company: { type: String, default: '', trim: true, maxlength: 160 },
    city: { type: String, default: '', trim: true, maxlength: 100 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    source: {
      type: String,
      enum: ['manual', 'csv_import', 'crm_lead', 'crm_customer'],
      default: 'manual',
    },
    crmLeadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
    crmClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', default: null },
    consentStatus: {
      type: String,
      enum: ['pending', 'opted_in', 'opted_out'],
      default: 'pending',
      index: true,
    },
    consentSource: { type: String, default: '', trim: true, maxlength: 120 },
    consentedAt: { type: Date, default: null },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'email_contacts' }
);

emailContactSchema.index({ listId: 1, email: 1 }, { unique: true });

module.exports = mongoose.model('EmailContact', emailContactSchema);
