const { z } = require('zod');
const { ROLE_LIST } = require('../../constants/roles');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid ID format');

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  phone: z.string().trim().max(40).optional().default(''),
  role: z.enum(ROLE_LIST),
  managerId: objectIdSchema.nullable().optional(),
  managedWebsiteIds: z.array(objectIdSchema).optional().default([]),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  role: z.enum(ROLE_LIST).optional(),
  managerId: objectIdSchema.nullable().optional(),
  managedWebsiteIds: z.array(objectIdSchema).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(128).optional(),
});

module.exports = { createUserSchema, updateUserSchema };
