const { z } = require('zod');

const ingestLeadSchema = z.object({
  name: z.string().trim().min(1, 'Lead name is required').max(160),
  email: z.string().trim().email('Invalid email address').max(180).optional().or(z.literal('')).default(''),
  phone: z.string().trim().max(40).optional().default(''),
  message: z.string().max(5000).optional().default(''),
  source: z.string().trim().max(100).optional().default('website_form'),
  formName: z.string().trim().max(120).optional().default(''),
  pageUrl: z.string().trim().max(1000).optional().default(''),
  externalLeadId: z.string().trim().max(160).nullable().optional(),
  idempotencyKey: z.string().trim().max(200).nullable().optional(),
  campaign: z
    .object({
      name: z.string().max(160).optional().default(''),
      id: z.string().max(160).optional().default(''),
      adSet: z.string().max(160).optional().default(''),
      adName: z.string().max(160).optional().default(''),
    })
    .optional()
    .default({}),
  utm: z
    .object({
      source: z.string().max(120).optional().default(''),
      medium: z.string().max(120).optional().default(''),
      campaign: z.string().max(160).optional().default(''),
      term: z.string().max(160).optional().default(''),
      content: z.string().max(160).optional().default(''),
    })
    .optional()
    .default({}),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

module.exports = { ingestLeadSchema };
