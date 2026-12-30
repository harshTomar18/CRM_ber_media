const { z } = require('zod');
const { PAYMENT_METHODS } = require('./payment.model');

const allocationSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.union([z.number(), z.string()]).refine((v) => Number(v) > 0, 'Allocation amount must be > 0'),
});

const recordPaymentSchema = z.object({
  invoiceId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  dealId: z.string().optional().nullable(),
  websiteId: z.string().optional().nullable(),
  amount: z.union([z.number(), z.string()]).refine((v) => Number(v) > 0, 'Payment amount must be greater than zero'),
  currency: z.string().trim().min(3).max(10).optional(),
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: z.string().max(160).optional(),
  paymentDate: z.string().optional(),
  notes: z.string().max(1500).optional(),
  allocations: z.array(allocationSchema).optional(),
  idempotencyKey: z.string().max(120).optional(),
  markCompleted: z.boolean().optional(),
});

const updatePaymentSchema = z.object({
  referenceNumber: z.string().max(160).optional(),
  paymentDate: z.string().optional(),
  notes: z.string().max(1500).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
});

const verifyPaymentSchema = z.object({
  action: z.enum(['complete', 'fail', 'reverse']),
  reason: z.string().max(500).optional(),
});

const allocatePaymentSchema = z.object({
  allocations: z.array(allocationSchema).min(1),
});

const refundPaymentSchema = z.object({
  amount: z.union([z.number(), z.string()]).refine((v) => Number(v) > 0, 'Refund amount must be greater than zero'),
  invoiceId: z.string().optional().nullable(),
  reason: z.string().trim().min(3, 'Refund reason is required').max(1000),
  idempotencyKey: z.string().max(120).optional(),
});

const paymentSettingSchema = z.object({
  requireVerification: z.boolean().optional(),
  enabledMethods: z.array(z.enum(PAYMENT_METHODS)).min(1).optional(),
  defaultReceiptNotes: z.string().max(1000).optional(),
});

const sendReceiptSchema = z.object({
  to: z.string().email().optional(),
  subject: z.string().max(240).optional(),
});

module.exports = {
  recordPaymentSchema,
  updatePaymentSchema,
  verifyPaymentSchema,
  allocatePaymentSchema,
  refundPaymentSchema,
  paymentSettingSchema,
  sendReceiptSchema,
};
