const express = require('express');
const controller = require('./setting.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { updateSettingsSchema } = require('./setting.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.SETTINGS_READ), controller.getSettings);
router.patch('/', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate(updateSettingsSchema), controller.updateSettings);

module.exports = router;
