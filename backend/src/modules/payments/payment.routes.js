const express = require('express');
const controller = require('./payment.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission, requireRole } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { ROLES } = require('../../constants/roles');
const {
  recordPaymentSchema,
  updatePaymentSchema,
  verifyPaymentSchema,
  allocatePaymentSchema,
  refundPaymentSchema,
  paymentSettingSchema,
  sendReceiptSchema,
} = require('./payment.validation');

const router = express.Router();
router.use(authenticate);

router.get('/settings', requireRole(ROLES.ADMIN), controller.getSettings);
router.patch('/settings', requireRole(ROLES.ADMIN), validate(paymentSettingSchema), controller.updateSettings);

router.get('/dashboard', requirePermission(PERMISSIONS.PAYMENTS_VIEW_REPORTS), controller.dashboard);

router.get('/', requirePermission(PERMISSIONS.PAYMENTS_VIEW), controller.list);
router.post('/', requirePermission(PERMISSIONS.PAYMENTS_RECORD), validate(recordPaymentSchema), controller.record);
router.get('/:id', requirePermission(PERMISSIONS.PAYMENTS_VIEW), controller.getOne);
router.patch('/:id', requirePermission(PERMISSIONS.PAYMENTS_EDIT), validate(updatePaymentSchema), controller.update);
router.post('/:id/verify', requirePermission(PERMISSIONS.PAYMENTS_VERIFY), validate(verifyPaymentSchema), controller.verify);
router.post('/:id/allocate', requirePermission(PERMISSIONS.PAYMENTS_RECORD), validate(allocatePaymentSchema), controller.allocate);
router.post('/:id/refund', requirePermission(PERMISSIONS.PAYMENTS_REFUND), validate(refundPaymentSchema), controller.refund);
router.get('/:id/receipt', requirePermission(PERMISSIONS.PAYMENTS_DOWNLOAD_RECEIPT), controller.downloadReceipt);
router.post('/:id/receipt/send', requirePermission(PERMISSIONS.PAYMENTS_DOWNLOAD_RECEIPT), validate(sendReceiptSchema), controller.sendReceipt);

module.exports = router;
