const { z } = require('zod');

const updateSettingsSchema = z.object({
  duplicateWindowHours: z.coerce.number().min(0).max(8760).optional(),
  currencyCode: z.string().trim().min(3).max(10).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  leadNotAnsweredHours: z.coerce.number().min(1).max(720).optional(),
  allowSalespersonManualLeads: z.boolean().optional(),
  companyName: z.string().trim().max(160).optional(),
  companyEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
  companyPhone: z.string().trim().max(40).optional(),
  companyAddress: z.string().trim().max(500).optional(),
  companyWebsite: z.string().trim().max(180).optional(),
  bankBeneficiaryName: z.string().trim().max(180).optional(),
  bankName: z.string().trim().max(160).optional(),
  bankAccountNumber: z.string().trim().max(80).optional(),
  bankAccountType: z.string().trim().max(80).optional(),
  bankIfscCode: z.string().trim().max(40).optional(),
  bankSwiftCode: z.string().trim().max(40).optional(),
  billingEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
  gstin: z.string().trim().max(40).optional(),
  signatoryName: z.string().trim().max(120).optional(),
  signatoryDesignation: z.string().trim().max(120).optional(),
});

module.exports = { updateSettingsSchema };
