const { z } = require('zod');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const sectionSchema = z.object({
  key: z.string().min(1).max(80),
  type: z.string().max(40).optional().default('custom'),
  title: z.string().min(1).max(160),
  content: z.string().max(30000).optional().default(''),
  order: z.number().int().min(0).optional().default(0),
});

const createProposalTemplateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().max(80).optional().default('General'),
  scope: z.enum(['global', 'website', 'team', 'personal']).optional().default('global'),
  websiteIds: z.array(objectId).optional().default([]),
  sections: z.array(sectionSchema).optional().default([]),
  paymentTerms: z.string().max(5000).optional().default(''),
  termsAndConditions: z.string().max(10000).optional().default(''),
  branding: z
    .object({
      brandColor: z.string().max(20).optional(),
      headerText: z.string().max(200).optional(),
      footerText: z.string().max(200).optional(),
    })
    .optional(),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

const updateProposalTemplateSchema = createProposalTemplateSchema.partial();

module.exports = { createProposalTemplateSchema, updateProposalTemplateSchema };
