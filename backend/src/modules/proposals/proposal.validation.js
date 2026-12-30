const { z } = require('zod');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const lineItemSchema = z.object({
  productServiceId: objectId.nullable().optional(),
  sku: z.string().max(80).optional().default(''),
  name: z.string().trim().min(1, 'Item name is required').max(200),
  description: z.string().max(1000).optional().default(''),
  quantity: z.coerce.number().positive('Quantity must be > 0'),
  unit: z.string().max(40).optional().default('unit'),
  unitPrice: z.coerce.number().min(0, 'Unit price cannot be negative'),
  discountType: z.enum(['none', 'fixed', 'percentage']).optional().default('none'),
  discountValue: z.coerce.number().min(0).optional().default(0),
  taxRate: z.coerce.number().min(0).max(100).optional().default(0),
});

const sectionSchema = z.object({
  key: z.string().min(1).max(80),
  type: z.string().max(40).optional().default('custom'),
  title: z.string().min(1).max(160),
  content: z.string().max(30000).optional().default(''),
  order: z.number().int().min(0).optional().default(0),
});

const createProposalSchema = z.object({
  title: z.string().trim().min(2, 'Proposal title is required').max(200),
  category: z.string().trim().max(80).optional().default('General'),
  leadId: objectId,
  templateId: objectId.nullable().optional(),
  issueDate: z.string().optional(),
  expiryDate: z.string().nullable().optional(),
  currency: z.string().trim().min(3).max(10).optional().default('USD'),
  precision: z.coerce.number().int().min(0).max(4).optional().default(2),
  taxMode: z.enum(['exclusive', 'inclusive']).optional().default('exclusive'),
  documentDiscountType: z.enum(['none', 'fixed', 'percentage']).optional().default('none'),
  documentDiscountValue: z.coerce.number().min(0).optional().default(0),
  additionalCharges: z.coerce.number().min(0).optional().default(0),
  lineItems: z.array(lineItemSchema).optional().default([]),
  sections: z.array(sectionSchema).optional().default([]),
  introduction: z.string().max(10000).optional().default(''),
  executiveSummary: z.string().max(10000).optional().default(''),
  scopeOfWork: z.string().max(20000).optional().default(''),
  deliverables: z.string().max(15000).optional().default(''),
  projectTimeline: z.string().max(10000).optional().default(''),
  paymentTerms: z.string().max(5000).optional().default(''),
  termsAndConditions: z.string().max(15000).optional().default(''),
  additionalNotes: z.string().max(5000).optional().default(''),
  internalNotes: z.string().max(5000).optional().default(''),
  branding: z
    .object({
      brandColor: z.string().max(20).optional(),
      logoUrl: z.string().max(500).optional(),
      headerText: z.string().max(200).optional(),
      footerText: z.string().max(200).optional(),
      subtitle: z.string().max(120).optional(),
      preparedFor: z.string().max(200).optional(),
      contactPerson: z.string().max(200).optional(),
      contactInfo: z.string().max(240).optional(),
      businessName: z.string().max(200).optional(),
      acceptanceText: z.string().max(1000).optional(),
    })
    .optional(),
});

const updateProposalSchema = createProposalSchema.omit({ leadId: true }).partial().extend({
  changeSummary: z.string().max(300).optional(),
});

const decisionSchema = z.object({
  comment: z.string().trim().max(1000).optional().default(''),
});

const rejectSchema = z.object({
  comment: z.string().trim().min(2, 'Rejection reason is required').max(1000),
});

const sendProposalSchema = z.object({
  to: z.string().trim().email('Valid email required').optional(),
  emailTemplateId: objectId.nullable().optional(),
  subject: z.string().trim().max(240).optional(),
  bodyHtml: z.string().max(50000).optional(),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional().default(30),
  portalBaseUrl: z.string().max(300).optional(),
});

const publicResponseSchema = z.object({
  clientName: z.string().trim().max(180).optional().default(''),
  clientEmail: z.string().trim().email().max(180).optional().or(z.literal('')).default(''),
  notes: z.string().trim().max(2000).optional().default(''),
  idempotencyKey: z.string().trim().max(200).optional(),
});

const publicCommentSchema = z.object({
  authorName: z.string().trim().min(1, 'Name is required').max(160),
  body: z.string().trim().min(1, 'Comment cannot be empty').max(3000),
});

const approvalPolicySchema = z.object({
  alwaysRequireApproval: z.boolean().optional(),
  discountThresholdPercent: z.coerce.number().min(0).max(100).optional(),
  valueThresholdAmount: z.coerce.number().min(0).optional(),
  allowManagerSelfApprove: z.boolean().optional(),
});

module.exports = {
  createProposalSchema,
  updateProposalSchema,
  decisionSchema,
  rejectSchema,
  sendProposalSchema,
  publicResponseSchema,
  publicCommentSchema,
  approvalPolicySchema,
};
