const { z } = require('zod');

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const createAdWebhookSchema = z.object({
  name: z.string().trim().min(1, 'Connection name is required').max(140),
  platform: z.enum(['meta', 'google']),
  websiteId: objectIdString,
  isActive: z.boolean().optional().default(true),

  // Meta
  metaPageId: z.string().trim().max(80).optional().default(''),
  metaVerifyToken: z.string().trim().max(300).optional().default(''),
  metaAppSecret: z.string().trim().max(300).optional().default(''),
  metaPageAccessToken: z.string().trim().max(1000).optional().default(''),
  metaGraphVersion: z.string().trim().regex(/^v\d+\.\d+$/, 'Use format like v21.0').optional().default('v21.0'),

  // Google
  googleKey: z.string().trim().max(300).optional().default(''),
  googleCampaignId: z.string().trim().max(80).optional().default(''),
});

const updateAdWebhookSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  websiteId: objectIdString.optional(),
  isActive: z.boolean().optional(),

  metaPageId: z.string().trim().max(80).optional(),
  metaVerifyToken: z.string().trim().max(300).optional(),
  metaAppSecret: z.string().trim().max(300).optional(),
  metaPageAccessToken: z.string().trim().max(1000).optional(),
  metaGraphVersion: z.string().trim().regex(/^v\d+\.\d+$/, 'Use format like v21.0').optional(),

  googleKey: z.string().trim().max(300).optional(),
  googleCampaignId: z.string().trim().max(80).optional(),
});

module.exports = { createAdWebhookSchema, updateAdWebhookSchema };
