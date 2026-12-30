const express = require('express');
const controller = require('./stage.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { createStageSchema, updateStageSchema, reorderStagesSchema } = require('./stage.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.STAGES_READ), controller.listStages);
router.post('/', requirePermission(PERMISSIONS.STAGES_MANAGE), validate(createStageSchema), controller.createStage);
router.patch('/reorder', requirePermission(PERMISSIONS.STAGES_MANAGE), validate(reorderStagesSchema), controller.reorderStages);
router.patch('/:id', requirePermission(PERMISSIONS.STAGES_MANAGE), validate(updateStageSchema), controller.updateStage);
router.delete('/:id', requirePermission(PERMISSIONS.STAGES_MANAGE), controller.deleteStage);

module.exports = router;
