const mongoose = require('mongoose');

const productServiceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 180 },
    sku: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 80 },
    type: { type: String, enum: ['product', 'service'], default: 'service', index: true },
    description: { type: String, default: '', maxlength: 2000 },
    category: { type: String, default: '', trim: true, maxlength: 100, index: true },
    imageUrl: { type: String, default: '' },
    unit: { type: String, default: 'unit', trim: true, maxlength: 40 },
    defaultPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD', uppercase: true, trim: true, maxlength: 10 },
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    discountEligible: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date, default: null },
    usageCount: { type: Number, default: 0 },
    lastUsedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProductService', productServiceSchema);
