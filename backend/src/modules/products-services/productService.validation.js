const { z } = require('zod');

const createProductSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(180),
  sku: z.string().trim().max(80).optional().default(''),
  type: z.enum(['product', 'service']).optional().default('service'),
  description: z.string().max(2000).optional().default(''),
  category: z.string().trim().max(100).optional().default(''),
  imageUrl: z.string().max(500).optional().default(''),
  unit: z.string().trim().max(40).optional().default('unit'),
  defaultPrice: z.coerce.number().min(0, 'Price cannot be negative'),
  currency: z.string().trim().min(3).max(10).optional().default('USD'),
  taxRate: z.coerce.number().min(0).max(100).optional().default(0),
  discountEligible: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

const updateProductSchema = createProductSchema.partial();

module.exports = { createProductSchema, updateProductSchema };
