const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid ID format');

const createWebsiteSchema = z.object({
  name: z.string().trim().min(2, 'Website name is required').max(140),
  domain: z.string().trim().min(3, 'Domain is required').max(255),
  description: z.string().trim().max(500).optional().default(''),
  assignedSalespersonId: objectIdSchema.nullable().optional(),
  allowedSources: z.array(z.string().trim().min(1).max(80)).optional().default([]),
  settings: z
    .object({
      duplicateWindowHours: z.number().min(0).max(8760).nullable().optional(),
      webhookEndpointNote: z.string().max(300).optional(),
    })
    .optional(),
  isActive: z.boolean().optional().default(true),
});

const updateWebsiteSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  domain: z.string().trim().min(3).max(255).optional(),
  description: z.string().trim().max(500).optional(),
  assignedSalespersonId: objectIdSchema.nullable().optional(),
  allowedSources: z.array(z.string().trim().min(1).max(80)).optional(),
  settings: z
    .object({
      duplicateWindowHours: z.number().min(0).max(8760).nullable().optional(),
      webhookEndpointNote: z.string().max(300).optional(),
    })
    .optional(),
  isActive: z.boolean().optional(),
});

module.exports = { createWebsiteSchema, updateWebsiteSchema };
