const express = require('express');
const controller = require('./communication.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const {
  sendEmailSchema,
  createAutomationRuleSchema,
  updateAutomationRuleSchema,
} = require('./communication.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.COMM_READ), controller.list);
router.get('/reports', requirePermission(PERMISSIONS.COMM_REPORTS_READ), controller.reports);
router.get('/audit-logs', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), controller.auditLogs);
router.get('/lead/:leadId', requirePermission(PERMISSIONS.COMM_READ), controller.leadTimeline);
router.post('/email/send', requirePermission(PERMISSIONS.COMM_SEND), validate(sendEmailSchema), controller.sendEmail);
router.post('/:id/retry', requirePermission(PERMISSIONS.COMM_RETRY), controller.retry);

router.get('/automation-rules', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), controller.listRules);
router.post('/automation-rules', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), validate(createAutomationRuleSchema), controller.createRule);
router.patch('/automation-rules/:id', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), validate(updateAutomationRuleSchema), controller.updateRule);
router.delete('/automation-rules/:id', requirePermission(PERMISSIONS.COMM_PROVIDERS_MANAGE), controller.deleteRule);

module.exports = router;
