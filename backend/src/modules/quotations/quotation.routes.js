const express = require('express');
const controller = require('./quotation.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { PERMISSIONS } = require('../../constants/permissions');

const router = express.Router();
router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.list);
router.post('/', requirePermission(PERMISSIONS.PROPOSALS_CREATE), controller.create);
router.get('/:id', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.getOne);
router.patch('/:id', requirePermission(PERMISSIONS.PROPOSALS_UPDATE), controller.update);
router.post('/:id/duplicate', requirePermission(PERMISSIONS.PROPOSALS_CREATE), controller.duplicate);
router.post('/:id/submit-approval', requirePermission(PERMISSIONS.PROPOSALS_UPDATE), controller.submitApproval);
router.post('/:id/approve', requirePermission(PERMISSIONS.PROPOSALS_APPROVE), controller.approve);
router.post('/:id/send', requirePermission(PERMISSIONS.PROPOSALS_SEND), controller.send);
router.post('/:id/convert-to-proposal', requirePermission(PERMISSIONS.PROPOSALS_CREATE), controller.convertToProposal);
router.get('/:id/pdf', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.downloadPdf);

module.exports = router;
