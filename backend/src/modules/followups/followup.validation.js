const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid ID format');

const createFollowUpSchema = z.object({
  leadId: objectIdSchema,
  type: z.enum(['call', 'meeting', 'task', 'email']).default('call'),
  title: z.string().trim().min(2, 'Title is required').max(180),
  notes: z.string().max(2000).optional().default(''),
  dueAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Valid date/time is required'),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  assignedTo: objectIdSchema.optional(),
});

const updateFollowUpSchema = z.object({
  type: z.enum(['call', 'meeting', 'task', 'email']).optional(),
  title: z.string().trim().min(2).max(180).optional(),
  notes: z.string().max(2000).optional(),
  dueAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Valid date/time is required').optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  status: z.enum(['pending', 'completed', 'cancelled']).optional(),
});

module.exports = { createFollowUpSchema, updateFollowUpSchema };
