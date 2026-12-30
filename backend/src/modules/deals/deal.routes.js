const express = require('express');
const controller = require('./deal.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission, requireAnyPermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const {
  createDealSchema,
  updateDealSchema,
  changeStageSchema,
  reopenDealSchema,
  assignDealSchema,
  addDealNoteSchema,
  createStageSchema,
  updateStageSchema,
} = require('./deal.validation');

const router = express.Router();
router.use(authenticate);

// Stages
router.get('/stages', requireAnyPermission(PERMISSIONS.DEALS_VIEW, PERMISSIONS.DEALS_MANAGE_STAGES), controller.listStages);
router.post('/stages', requirePermission(PERMISSIONS.DEALS_MANAGE_STAGES), validate(createStageSchema), controller.createStage);
router.patch('/stages/:id', requirePermission(PERMISSIONS.DEALS_MANAGE_STAGES), validate(updateStageSchema), controller.updateStage);

// Dashboard
router.get('/dashboard', requirePermission(PERMISSIONS.DEALS_VIEW_REPORTS), controller.dashboard);

// Convert accepted proposal to deal (idempotent)
router.post('/from-proposal/:proposalId', requirePermission(PERMISSIONS.DEALS_CREATE), controller.createFromProposal);

// CRUD & actions
router.get('/', requirePermission(PERMISSIONS.DEALS_VIEW), controller.list);
router.post('/', requirePermission(PERMISSIONS.DEALS_CREATE), validate(createDealSchema), controller.create);
router.get('/:id', requirePermission(PERMISSIONS.DEALS_VIEW), controller.getOne);
router.patch('/:id', requirePermission(PERMISSIONS.DEALS_EDIT), validate(updateDealSchema), controller.update);
router.post(
  '/:id/stage',
  requireAnyPermission(PERMISSIONS.DEALS_CHANGE_STAGE, PERMISSIONS.DEALS_MARK_WON, PERMISSIONS.DEALS_MARK_LOST),
  validate(changeStageSchema),
  controller.changeStage
);
router.post('/:id/reopen', requirePermission(PERMISSIONS.DEALS_REOPEN), validate(reopenDealSchema), controller.reopen);
router.post('/:id/assign', requirePermission(PERMISSIONS.DEALS_ASSIGN), validate(assignDealSchema), controller.assign);
router.post('/:id/notes', requirePermission(PERMISSIONS.DEALS_EDIT), validate(addDealNoteSchema), controller.addNote);

module.exports = router;
