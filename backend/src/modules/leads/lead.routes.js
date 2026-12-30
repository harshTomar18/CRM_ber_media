const express = require('express');
const controller = require('./lead.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { leadFileUpload, csvUpload } = require('../../middleware/upload.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const {
  createLeadSchema,
  updateLeadSchema,
  assignLeadSchema,
  bulkAssignSchema,
  updateStageSchema,
  addActivitySchema,
} = require('./lead.validation');

const router = express.Router();

router.use(authenticate);

router.get('/pipeline', requirePermission(PERMISSIONS.LEADS_READ), controller.getPipeline);
router.get('/sources', requirePermission(PERMISSIONS.LEADS_READ), controller.listSources);
router.get('/export', requirePermission(PERMISSIONS.LEADS_EXPORT), controller.exportCsv);
router.post('/import', requirePermission(PERMISSIONS.LEADS_IMPORT), csvUpload.single('file'), controller.importCsv);
router.post('/bulk-assign', requirePermission(PERMISSIONS.LEADS_ASSIGN), validate(bulkAssignSchema), controller.bulkAssign);

router.get('/', requirePermission(PERMISSIONS.LEADS_READ), controller.listLeads);
router.post('/', requirePermission(PERMISSIONS.LEADS_CREATE), validate(createLeadSchema), controller.createLead);
router.get('/:id', requirePermission(PERMISSIONS.LEADS_READ), controller.getLead);
router.patch('/:id', requirePermission(PERMISSIONS.LEADS_UPDATE), validate(updateLeadSchema), controller.updateLead);
router.delete('/:id', requirePermission(PERMISSIONS.LEADS_DELETE), controller.deleteLead);
router.patch('/:id/assign', requirePermission(PERMISSIONS.LEADS_ASSIGN), validate(assignLeadSchema), controller.assignLead);
router.patch('/:id/stage', requirePermission(PERMISSIONS.LEADS_UPDATE), validate(updateStageSchema), controller.updateStage);
router.post('/:id/activities', requirePermission(PERMISSIONS.LEADS_UPDATE), validate(addActivitySchema), controller.addActivity);
router.post('/:id/files', requirePermission(PERMISSIONS.LEADS_UPDATE), leadFileUpload.single('file'), controller.uploadFile);
router.get('/:id/files/:fileId', requirePermission(PERMISSIONS.LEADS_READ), controller.downloadFile);

module.exports = router;
