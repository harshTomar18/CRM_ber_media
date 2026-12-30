const { z } = require('zod');

const lineItemSchema = z.object({
  productServiceId: z.string().optional().nullable(),
  sku: z.string().optional(),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(1000).optional(),
  quantity: z.union([z.number(), z.string()]),
  unit: z.string().max(40).optional(),
  unitPrice: z.union([z.number(), z.string()]),
  discountType: z.enum(['none', 'fixed', 'percentage']).optional(),
  discountValue: z.union([z.number(), z.string()]).optional(),
  taxRate: z.union([z.number(), z.string()]).optional(),
});

const contactSchema = z.object({
  name: z.string().max(180).optional(),
  companyName: z.string().max(180).optional(),
  email: z.string().max(180).optional(),
  phone: z.string().max(40).optional(),
});

const createInvoiceSchema = z.object({
  clientId: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  dealId: z.string().optional().nullable(),
  proposalId: z.string().optional().nullable(),
  websiteId: z.string().optional().nullable(),
  ownerId: z.string().optional().nullable(),
  issueDate: z.string().optional(),
  dueDate: z.string().optional(),
  billingAddress: z.string().max(600).optional(),
  clientContact: contactSchema.optional(),
  currency: z.string().trim().min(3).max(10).optional(),
  precision: z.number().int().min(0).max(4).optional(),
  taxMode: z.enum(['exclusive', 'inclusive']).optional(),
  documentDiscountType: z.enum(['none', 'fixed', 'percentage']).optional(),
  documentDiscountValue: z.union([z.number(), z.string()]).optional(),
  additionalCharges: z.union([z.number(), z.string()]).optional(),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
  paymentInstructions: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
  termsAndConditions: z.string().max(4000).optional(),
  internalNotes: z.string().max(4000).optional(),
  idempotencyKey: z.string().max(120).optional(),
  allowExceedSaleValue: z.boolean().optional(),
});

const updateInvoiceSchema = createInvoiceSchema.partial().extend({
  lineItems: z.array(lineItemSchema).min(1).optional(),
});

const cancelInvoiceSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(500),
});

const creditNoteSchema = z.object({
  amount: z.union([z.number(), z.string()]).refine((v) => Number(v) > 0, 'Credit note amount must be greater than zero'),
  reason: z.string().trim().min(3, 'Reason is required').max(1000),
  idempotencyKey: z.string().max(120).optional(),
});

const sendInvoiceSchema = z.object({
  to: z.string().email().optional(),
  subject: z.string().max(240).optional(),
  bodyHtml: z.string().max(20000).optional(),
  templateId: z.string().optional().nullable(),
  idempotencyKey: z.string().max(120).optional(),
});

const invoiceSettingSchema = z.object({
  numberPrefix: z.string().trim().min(2).max(12).optional(),
  requireApprovalBeforeIssue: z.boolean().optional(),
  defaultDueDays: z.number().int().min(0).max(365).optional(),
  defaultTaxMode: z.enum(['exclusive', 'inclusive']).optional(),
  defaultPaymentInstructions: z.string().max(2000).optional(),
  defaultTermsAndConditions: z.string().max(4000).optional(),
});

module.exports = {
  createInvoiceSchema,
  updateInvoiceSchema,
  cancelInvoiceSchema,
  creditNoteSchema,
  sendInvoiceSchema,
  invoiceSettingSchema,
};
