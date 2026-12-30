const { z } = require('zod');

const updateProviderSchema = z.object({
  email: z
    .object({
      enabled: z.boolean().optional(),
      provider: z.enum(['smtp', 'resend', 'sendgrid']).optional(),
      smtpHost: z.string().trim().max(200).optional(),
      smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
      smtpSecure: z.boolean().optional(),
      smtpUser: z.string().trim().max(200).optional(),
      smtpPass: z.string().max(400).optional(),
      clearSmtpPass: z.boolean().optional(),
      senderEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
      senderName: z.string().trim().max(120).optional(),
      replyToEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
    })
    .optional(),
  permissions: z
    .object({
      allowManagerTeamTemplates: z.boolean().optional(),
      allowManagerTestEmail: z.boolean().optional(),
      allowManagerCustomMessage: z.boolean().optional(),
      allowSalespersonPersonalTemplates: z.boolean().optional(),
      allowSalespersonCustomEmail: z.boolean().optional(),
    })
    .optional(),
  retry: z
    .object({
      maxAttempts: z.coerce.number().int().min(1).max(10).optional(),
      baseDelaySeconds: z.coerce.number().int().min(5).max(3600).optional(),
    })
    .optional(),
});

const testEmailSchema = z.object({
  testTo: z.string().trim().email().optional().or(z.literal('')),
});

module.exports = { updateProviderSchema, testEmailSchema };
