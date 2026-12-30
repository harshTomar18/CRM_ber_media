const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid ID format');

const createLeadSchema = z.object({
  websiteId: objectIdSchema,
  name: z.string().trim().min(1, 'Name is required').max(160),
  email: z.string().trim().email('Invalid email').max(180).optional().or(z.literal('')).default(''),
  phone: z.string().trim().max(40).optional().default(''),
  message: z.string().max(5000).optional().default(''),
  source: z.string().trim().max(100).optional().default('manual'),
  dealValue: z.coerce.number().min(0).optional().default(0),
  assignedTo: objectIdSchema.nullable().optional(),
  stageId: objectIdSchema.optional(),
});

const updateLeadSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  email: z.string().trim().email().max(180).optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional(),
  message: z.string().max(5000).optional(),
  source: z.string().trim().max(100).optional(),
  dealValue: z.coerce.number().min(0).optional(),
});

const assignLeadSchema = z.object({
  assignedTo: objectIdSchema.nullable(),
  reason: z.string().trim().max(300).optional().default(''),
});

const bulkAssignSchema = z.object({
  leadIds: z.array(objectIdSchema).min(1, 'Select at least one lead'),
  assignedTo: objectIdSchema.nullable(),
  reason: z.string().trim().max(300).optional().default(''),
});

const updateStageSchema = z.object({
  stageId: objectIdSchema,
  lostReason: z.string().trim().max(500).optional().default(''),
});

const addActivitySchema = z.object({
  type: z.enum(['note', 'call', 'email', 'meeting']).default('note'),
  title: z.string().trim().max(200).optional().default(''),
  content: z.string().trim().min(1, 'Content is required').max(5000),
});

module.exports = {
  createLeadSchema,
  updateLeadSchema,
  assignLeadSchema,
  bulkAssignSchema,
  updateStageSchema,
  addActivitySchema,
};
