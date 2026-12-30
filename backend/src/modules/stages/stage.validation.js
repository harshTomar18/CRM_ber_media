const { z } = require('zod');

const createStageSchema = z.object({
  name: z.string().trim().min(1, 'Stage name is required').max(60),
  color: z.string().trim().max(20).optional().default('#64748B'),
  order: z.number().int().min(0).optional(),
  isDefault: z.boolean().optional().default(false),
  isWon: z.boolean().optional().default(false),
  isLost: z.boolean().optional().default(false),
});

const updateStageSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z.string().trim().max(20).optional(),
  order: z.number().int().min(0).optional(),
  isDefault: z.boolean().optional(),
  isWon: z.boolean().optional(),
  isLost: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const reorderStagesSchema = z.object({
  stageIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).min(1),
});

module.exports = { createStageSchema, updateStageSchema, reorderStagesSchema };
