const express = require('express');
const { z } = require('zod');
const controller = require('./rolePermission.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requireRole } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { ROLES } = require('../../constants/roles');

const updateSchema = z.object({
  permissions: z.array(z.string().min(1)).max(100),
});

const resetSchema = z.object({
  role: z.enum(Object.values(ROLES)).optional().nullable(),
});

const router = express.Router();
router.use(authenticate);
// Strictly Admin-only for viewing/modifying role permission matrix
router.use(requireRole(ROLES.ADMIN));

router.get('/', controller.getMatrix);
router.patch('/:role', validate(updateSchema), controller.updateRole);
router.post('/reset', validate(resetSchema), controller.reset);

module.exports = router;
