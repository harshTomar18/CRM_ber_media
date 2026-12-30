const express = require('express');
const controller = require('./proposalTemplate.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { createProposalTemplateSchema, updateProposalTemplateSchema } = require('./proposalTemplate.validation');

const router = express.Router();
router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.PROPOSAL_TEMPLATES_READ), controller.list);
router.post('/', requirePermission(PERMISSIONS.PROPOSAL_TEMPLATES_READ), validate(createProposalTemplateSchema), controller.create);
router.patch('/:id', requirePermission(PERMISSIONS.PROPOSAL_TEMPLATES_READ), validate(updateProposalTemplateSchema), controller.update);
router.post('/:id/duplicate', requirePermission(PERMISSIONS.PROPOSAL_TEMPLATES_READ), controller.duplicate);
router.delete('/:id', requirePermission(PERMISSIONS.PROPOSAL_TEMPLATES_READ), controller.archive);

module.exports = router;
