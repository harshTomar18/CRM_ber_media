const express = require('express');
const controller = require('./emailTemplate.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission, requireRole } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { ROLES } = require('../../constants/roles');
const {
  createEmailTemplateSchema,
  updateEmailTemplateSchema,
  previewEmailSchema,
  testSendEmailSchema,
} = require('./emailTemplate.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), controller.list);
router.post('/load-defaults', requireRole(ROLES.ADMIN), controller.loadDefaults);
router.post('/preview', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), validate(previewEmailSchema), controller.preview);
router.get('/:id', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), controller.getOne);
router.post('/', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), validate(createEmailTemplateSchema), controller.create);
router.patch('/:id', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), validate(updateEmailTemplateSchema), controller.update);
router.post('/:id/duplicate', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), controller.duplicate);
router.delete('/:id', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), controller.remove);
router.post('/:id/preview', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), validate(previewEmailSchema), controller.preview);
router.post('/:id/test-send', requirePermission(PERMISSIONS.COMM_TEMPLATES_READ), validate(testSendEmailSchema), controller.testSend);

module.exports = router;
