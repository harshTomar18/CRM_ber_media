const express = require('express');
const controller = require('./communicationProvider.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { updateProviderSchema, testEmailSchema } = require('./communicationProvider.validation');

const router = express.Router();

router.use(authenticate);

// Non-sensitive status & variable catalog readable by all authenticated roles
router.get('/status', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), controller.getStatus);

// Full provider settings & credential updates strictly ADMIN only
router.get('/settings', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), controller.getSettings);
router.patch('/settings', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), validate(updateProviderSchema), controller.updateSettings);
router.post('/test-email', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), validate(testEmailSchema), controller.testEmail);

module.exports = router;
