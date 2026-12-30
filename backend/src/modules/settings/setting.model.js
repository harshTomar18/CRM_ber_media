const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global',
    },
    duplicateWindowHours: {
      type: Number,
      default: 24,
      min: 0,
      max: 8760,
    },
    currencyCode: {
      type: String,
      default: 'USD',
      maxlength: 10,
    },
    timezone: {
      type: String,
      default: 'UTC',
      maxlength: 80,
    },
    leadNotAnsweredHours: {
      type: Number,
      default: 24,
      min: 1,
      max: 720,
    },
    allowSalespersonManualLeads: {
      type: Boolean,
      default: true,
    },
    companyName: {
      type: String,
      default: '',
      maxlength: 160,
    },
    companyEmail: {
      type: String,
      default: '',
      maxlength: 180,
    },
    companyPhone: {
      type: String,
      default: '',
      maxlength: 40,
    },
    companyAddress: {
      type: String,
      default: '',
      maxlength: 500,
    },
    companyWebsite: {
      type: String,
      default: '',
      maxlength: 180,
    },
    bankBeneficiaryName: {
      type: String,
      default: '',
      maxlength: 180,
    },
    bankName: {
      type: String,
      default: '',
      maxlength: 160,
    },
    bankAccountNumber: {
      type: String,
      default: '',
      maxlength: 80,
    },
    bankAccountType: {
      type: String,
      default: '',
      maxlength: 80,
    },
    bankIfscCode: {
      type: String,
      default: '',
      maxlength: 40,
    },
    bankSwiftCode: {
      type: String,
      default: '',
      maxlength: 40,
    },
    billingEmail: {
      type: String,
      default: '',
      maxlength: 180,
    },
    gstin: {
      type: String,
      default: '',
      maxlength: 40,
    },
    signatoryName: {
      type: String,
      default: '',
      maxlength: 120,
    },
    signatoryDesignation: {
      type: String,
      default: '',
      maxlength: 120,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Setting', settingSchema);
