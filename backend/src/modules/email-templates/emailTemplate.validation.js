const { z } = require('zod');
const { EMAIL_CATEGORIES } = require('../../utils/templateEngine');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const createEmailTemplateSchema = z.object({
  name: z.string().trim().min(2, 'Template name is required').max(160),
  category: z.enum(EMAIL_CATEGORIES).optional().default('Custom'),
  scope: z.enum(['global', 'website', 'team', 'personal']).optional().default('global'),
  websiteIds: z.array(objectId).optional().default([]),
  teamManagerId: objectId.nullable().optional(),
  assignedUserIds: z.array(objectId).optional().default([]),
  availableRoles: z.array(z.enum(['ADMIN', 'SALES_MANAGER', 'SALESPERSON'])).optional().default(['ADMIN', 'SALES_MANAGER', 'SALESPERSON']),
  subject: z.string().trim().min(1, 'Subject is required').max(240),
  bodyHtml: z.string().max(50000).optional().default(''),
  bodyText: z.string().max(50000).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

const updateEmailTemplateSchema = createEmailTemplateSchema.partial();

const previewEmailSchema = z.object({
  leadId: objectId.optional(),
  subject: z.string().max(240).optional(),
  bodyHtml: z.string().max(50000).optional(),
  bodyText: z.string().max(50000).optional(),
});

const testSendEmailSchema = z.object({
  to: z.string().trim().email('Valid test email address required'),
  leadId: objectId.optional(),
});

module.exports = {
  createEmailTemplateSchema,
  updateEmailTemplateSchema,
  previewEmailSchema,
  testSendEmailSchema,
};
