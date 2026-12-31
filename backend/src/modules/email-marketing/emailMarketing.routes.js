const express = require('express');
const multer = require('multer');
const path = require('path');
const ApiError = require('../../utils/ApiError');
const controller = require('./emailMarketing.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { integrationLimiter } = require('../../middleware/rateLimit.middleware');
const { PERMISSIONS } = require('../../constants/permissions');

const router = express.Router();

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.mimetype || '')) cb(null, true);
    else cb(new ApiError(400, 'Only PNG, JPG, WEBP, or GIF images are allowed'));
  },
});

const contactFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    if (['.csv', '.txt', '.xlsx', '.xls', '.pdf'].includes(ext)) cb(null, true);
    else cb(new ApiError(400, 'Only CSV, Excel (.xlsx, .xls), or PDF files are allowed'));
  },
});

/* Public endpoints (no CRM JWT required) */
router.get('/unsubscribe/:token', controller.unsubscribePage);
router.post('/unsubscribe/:token', controller.unsubscribePage);
router.get('/track/open/:token', controller.trackOpen);
router.get('/track/click/:token', controller.trackClick);
router.get('/assets/:filename', controller.getAsset);
router.post('/webhooks/sendgrid', integrationLimiter, controller.sendgridWebhook);
router.post('/webhooks/ses', integrationLimiter, controller.sesWebhook);

/* Authenticated CRM endpoints with dynamic RBAC */
router.use(authenticate);

// Overview & Reports
router.get('/overview', requirePermission(PERMISSIONS.EM_VIEW), controller.overview);
router.get('/campaigns/:id/report', requirePermission(PERMISSIONS.EM_VIEW_REPORTS), controller.campaignReport);
router.get('/campaigns/:id/recipients/:recipientId/events', requirePermission(PERMISSIONS.EM_VIEW_REPORTS), controller.recipientActivity);
router.post('/campaigns/:id/recipients/:recipientId/status', requirePermission(PERMISSIONS.EM_VIEW_REPORTS), controller.updateRecipientEngagement);
router.post('/campaigns/:id/recipients/:recipientId/create-lead', requirePermission(PERMISSIONS.EM_VIEW_REPORTS), controller.createLeadFromRecipient);
router.post('/campaigns/:id/follow-up-list', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.createFollowUpList);
router.get('/campaigns/:id/export', requirePermission(PERMISSIONS.EM_VIEW_REPORTS), controller.exportReport);

// Sending Settings (Admin or explicitly granted)
router.get('/settings', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.getSettings);
router.patch('/settings', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.updateSettings);
router.post('/settings/test', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.testSettings);
router.post('/settings/imap/test', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.testImap);
router.post('/settings/imap/sync', requirePermission(PERMISSIONS.EM_VIEW_REPORTS), controller.syncReplies);

// Multiple SMTP Sender Accounts (choose per campaign)
router.get('/sender-profiles', requirePermission(PERMISSIONS.EM_VIEW), controller.listSenderProfiles);
router.post('/sender-profiles', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.createSenderProfile);
router.patch('/sender-profiles/:id', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.updateSenderProfile);
router.delete('/sender-profiles/:id', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.deleteSenderProfile);
router.post('/sender-profiles/:id/test', requirePermission(PERMISSIONS.EM_MANAGE_SETTINGS), controller.testSenderProfile);

// Visual Email Templates
router.get('/templates', requirePermission(PERMISSIONS.EM_VIEW), controller.listTemplates);
router.post('/templates/load-defaults', requirePermission(PERMISSIONS.EM_MANAGE_TEMPLATES), controller.loadDefaultTemplates);
router.get('/templates/:id', requirePermission(PERMISSIONS.EM_VIEW), controller.getTemplate);
router.post('/templates', requirePermission(PERMISSIONS.EM_MANAGE_TEMPLATES), controller.createTemplate);
router.patch('/templates/:id', requirePermission(PERMISSIONS.EM_MANAGE_TEMPLATES), controller.updateTemplate);
router.post('/templates/:id/duplicate', requirePermission(PERMISSIONS.EM_MANAGE_TEMPLATES), controller.duplicateTemplate);
router.delete('/templates/:id', requirePermission(PERMISSIONS.EM_MANAGE_TEMPLATES), controller.deleteTemplate);
router.post('/assets', requirePermission(PERMISSIONS.EM_MANAGE_TEMPLATES), imageUpload.single('file'), controller.uploadAsset);

// Contact Groups (bundle multiple lists for 1-click campaign targeting)
router.get('/groups', requirePermission(PERMISSIONS.EM_VIEW), controller.listContactGroups);
router.post('/groups', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.createContactGroup);
router.patch('/groups/:id', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.updateContactGroup);
router.delete('/groups/:id', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.deleteContactGroup);

// Contact Lists & CSV Import
router.get('/lists', requirePermission(PERMISSIONS.EM_VIEW), controller.listContactLists);
router.get('/lists/:id', requirePermission(PERMISSIONS.EM_VIEW), controller.getContactList);
router.post('/lists', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.createContactList);
router.delete('/lists/:id', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.deleteContactList);
router.post('/lists/:id/contacts', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.addContact);
router.post('/lists/:id/import', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.importContacts);
router.post('/lists/:id/import-file', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), contactFileUpload.single('file'), controller.importContactsFile);

// Suppressions
router.get('/suppressions', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.listSuppressions);
router.post('/suppressions', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.addSuppression);
router.delete('/suppressions/:id', requirePermission(PERMISSIONS.EM_MANAGE_LISTS), controller.removeSuppression);

// Audience Preview & Campaigns
router.post('/audience/preview', requirePermission(PERMISSIONS.EM_VIEW), controller.previewAudience);
router.get('/campaigns', requirePermission(PERMISSIONS.EM_VIEW), controller.listCampaigns);
router.get('/campaigns/:id', requirePermission(PERMISSIONS.EM_VIEW), controller.getCampaign);
router.post('/campaigns', requirePermission(PERMISSIONS.EM_CREATE), controller.createCampaign);
router.patch('/campaigns/:id', requirePermission(PERMISSIONS.EM_EDIT), controller.updateCampaign);
router.delete('/campaigns/:id', requirePermission(PERMISSIONS.EM_DELETE), controller.deleteCampaign);
router.post('/campaigns/:id/test', requirePermission(PERMISSIONS.EM_CREATE), controller.sendTest);
router.post('/campaigns/:id/launch', requirePermission(PERMISSIONS.EM_SEND), controller.launch);
router.post('/campaigns/:id/schedule', requirePermission(PERMISSIONS.EM_SCHEDULE), controller.launch);
router.post('/campaigns/:id/:action', requirePermission(PERMISSIONS.EM_PAUSE), controller.controlStatus);

module.exports = router;
