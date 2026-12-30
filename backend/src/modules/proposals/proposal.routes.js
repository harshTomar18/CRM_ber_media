const express = require('express');
const controller = require('./proposal.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const {
  createProposalSchema,
  updateProposalSchema,
  decisionSchema,
  rejectSchema,
  sendProposalSchema,
  approvalPolicySchema,
} = require('./proposal.validation');

const router = express.Router();
router.use(authenticate);

router.get('/analytics', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.analytics);
router.get('/approval-policy', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.getPolicy);
router.patch('/approval-policy', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate(approvalPolicySchema), controller.updatePolicy);

router.get('/', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.list);
router.post('/', requirePermission(PERMISSIONS.PROPOSALS_CREATE), validate(createProposalSchema), controller.create);
router.get('/:id', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.getOne);
router.patch('/:id', requirePermission(PERMISSIONS.PROPOSALS_UPDATE), validate(updateProposalSchema), controller.update);
router.delete('/:id', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.remove);
router.post('/:id/duplicate', requirePermission(PERMISSIONS.PROPOSALS_CREATE), controller.duplicate);
router.get('/:id/versions', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.getOne);
router.post('/:id/versions', requirePermission(PERMISSIONS.PROPOSALS_UPDATE), controller.createVersion);
router.post('/:id/submit-approval', requirePermission(PERMISSIONS.PROPOSALS_UPDATE), validate(decisionSchema), controller.submitApproval);
router.post('/:id/approve', requirePermission(PERMISSIONS.PROPOSALS_APPROVE), validate(decisionSchema), controller.approve);
router.post('/:id/reject', requirePermission(PERMISSIONS.PROPOSALS_APPROVE), validate(rejectSchema), controller.reject);
router.post('/:id/request-changes', requirePermission(PERMISSIONS.PROPOSALS_APPROVE), validate(rejectSchema), controller.requestChanges);
router.post('/:id/send', requirePermission(PERMISSIONS.PROPOSALS_SEND), validate(sendProposalSchema), controller.send);
router.post('/:id/revoke-link', requirePermission(PERMISSIONS.PROPOSALS_UPDATE), controller.revokeLink);
router.get('/:id/pdf', requirePermission(PERMISSIONS.PROPOSALS_READ), controller.downloadPdf);

module.exports = router;
