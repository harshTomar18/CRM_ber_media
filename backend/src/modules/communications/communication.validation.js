const { z } = require('zod');
const { AUTOMATION_TRIGGERS } = require('./communicationAutomationRule.model');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const sendEmailSchema = z.object({
  leadId: objectId,
  templateId: objectId.nullable().optional(),
  to: z.string().trim().email('Valid recipient email required').optional(),
  subject: z.string().trim().min(1, 'Subject is required').max(240),
  bodyHtml: z.string().max(50000).optional().default(''),
  bodyText: z.string().max(50000).optional().default(''),
  idempotencyKey: z.string().trim().max(200).optional(),
});

const createAutomationRuleSchema = z.object({
  name: z.string().trim().min(2).max(140),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  channel: z.enum(['email']).optional().default('email'),
  websiteIds: z.array(objectId).optional().default([]),
  templateModel: z.enum(['EmailTemplate']).optional().default('EmailTemplate'),
  templateId: objectId,
  isEnabled: z.boolean().optional().default(false),
});

const updateAutomationRuleSchema = createAutomationRuleSchema.partial();

module.exports = {
  sendEmailSchema,
  createAutomationRuleSchema,
  updateAutomationRuleSchema,
};
