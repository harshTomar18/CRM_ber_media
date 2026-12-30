const express = require('express');
const controller = require('./invoice.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission, requireRole } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { ROLES } = require('../../constants/roles');
const {
  createInvoiceSchema,
  updateInvoiceSchema,
  cancelInvoiceSchema,
  creditNoteSchema,
  sendInvoiceSchema,
  invoiceSettingSchema,
} = require('./invoice.validation');

const router = express.Router();
router.use(authenticate);

router.get('/settings', requireRole(ROLES.ADMIN), controller.getSettings);
router.patch('/settings', requireRole(ROLES.ADMIN), validate(invoiceSettingSchema), controller.updateSettings);

router.get('/dashboard', requirePermission(PERMISSIONS.INVOICES_VIEW_REPORTS), controller.dashboard);

router.get('/', requirePermission(PERMISSIONS.INVOICES_VIEW), controller.list);
router.post('/', requirePermission(PERMISSIONS.INVOICES_CREATE), validate(createInvoiceSchema), controller.create);
router.get('/:id', requirePermission(PERMISSIONS.INVOICES_VIEW), controller.getOne);
router.patch('/:id', requirePermission(PERMISSIONS.INVOICES_EDIT), validate(updateInvoiceSchema), controller.update);
router.post('/:id/issue', requirePermission(PERMISSIONS.INVOICES_APPROVE), controller.issue);
router.post('/:id/cancel', requirePermission(PERMISSIONS.INVOICES_CANCEL), validate(cancelInvoiceSchema), controller.cancel);
router.post('/:id/credit-notes', requirePermission(PERMISSIONS.INVOICES_CREATE_CREDIT_NOTE), validate(creditNoteSchema), controller.createCreditNote);
router.get('/:id/pdf', requirePermission(PERMISSIONS.INVOICES_DOWNLOAD), controller.downloadPdf);
router.post('/:id/send', requirePermission(PERMISSIONS.INVOICES_SEND), validate(sendInvoiceSchema), controller.sendEmail);

module.exports = router;
