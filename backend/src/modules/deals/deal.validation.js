const { z } = require('zod');

const createDealSchema = z.object({
  title: z.string().trim().min(2).max(200),
  clientId: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  proposalId: z.string().optional().nullable(),
  quotationId: z.string().optional().nullable(),
  websiteId: z.string().optional().nullable(),
  ownerId: z.string().optional().nullable(),
  stageId: z.string().optional().nullable(),
  value: z.union([z.number(), z.string()]).refine((v) => Number(v) >= 0 && !Number.isNaN(Number(v)), 'Value must be >= 0'),
  currency: z.string().trim().min(3).max(10).optional(),
  probability: z.number().min(0).max(100).optional(),
  expectedCloseDate: z.string().optional().nullable(),
  competitor: z.string().max(300).optional(),
  negotiationNotes: z.string().max(5000).optional(),
  source: z.string().max(80).optional(),
});

const updateDealSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  value: z.union([z.number(), z.string()]).refine((v) => Number(v) >= 0 && !Number.isNaN(Number(v)), 'Value must be >= 0').optional(),
  currency: z.string().trim().min(3).max(10).optional(),
  probability: z.number().min(0).max(100).optional(),
  expectedCloseDate: z.string().optional().nullable(),
  competitor: z.string().max(300).optional(),
  negotiationNotes: z.string().max(5000).optional(),
  source: z.string().max(80).optional(),
});

const changeStageSchema = z.object({
  stageId: z.string().min(1),
  lostReason: z.string().max(1000).optional(),
  note: z.string().max(500).optional(),
});

const reopenDealSchema = z.object({
  stageId: z.string().min(1),
  reason: z.string().trim().min(3, 'Reason is required to reopen a closed deal').max(500),
});

const assignDealSchema = z.object({
  ownerId: z.string().min(1),
});

const addDealNoteSchema = z.object({
  summary: z.string().trim().min(1).max(500),
  action: z.enum(['negotiation_note', 'follow_up_update']).optional(),
});

const createStageSchema = z.object({
  name: z.string().trim().min(2).max(80),
  probability: z.number().min(0).max(100).optional(),
  color: z.string().max(20).optional(),
  order: z.number().int().min(0).optional(),
  isWon: z.boolean().optional(),
  isLost: z.boolean().optional(),
});

const updateStageSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  probability: z.number().min(0).max(100).optional(),
  color: z.string().max(20).optional(),
  order: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

module.exports = {
  createDealSchema,
  updateDealSchema,
  changeStageSchema,
  reopenDealSchema,
  assignDealSchema,
  addDealNoteSchema,
  createStageSchema,
  updateStageSchema,
};
