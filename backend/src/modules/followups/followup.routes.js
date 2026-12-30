const express = require('express');
const controller = require('./followup.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { createFollowUpSchema, updateFollowUpSchema } = require('./followup.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.FOLLOWUPS_READ), controller.listFollowUps);
router.post('/', requirePermission(PERMISSIONS.FOLLOWUPS_MANAGE), validate(createFollowUpSchema), controller.createFollowUp);
router.patch('/:id', requirePermission(PERMISSIONS.FOLLOWUPS_MANAGE), validate(updateFollowUpSchema), controller.updateFollowUp);
router.delete('/:id', requirePermission(PERMISSIONS.FOLLOWUPS_MANAGE), controller.deleteFollowUp);

module.exports = router;
