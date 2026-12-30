const { z } = require('zod');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const createClientSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(180),
  companyName: z.string().trim().max(180).optional().default(''),
  email: z.string().trim().email('Enter a valid email address').max(180).optional().or(z.literal('')).default(''),
  phone: z.string().trim().max(40).optional().default(''),
  websiteId: objectId,
  ownerId: objectId.nullable().optional(),
  leadId: objectId.nullable().optional(),
  status: z.enum(['active', 'converted', 'inactive']).optional().default('active'),
});

module.exports = { createClientSchema };
