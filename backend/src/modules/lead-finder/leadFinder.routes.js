const express = require('express');
const controller = require('./leadFinder.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requireRole } = require('../../middleware/rbac.middleware');
const { ROLES } = require('../../constants/roles');

const router = express.Router();

router.use(authenticate);
router.use(requireRole(ROLES.ADMIN));

router.get('/settings', controller.getSettings);
router.patch('/settings', controller.updateSettings);
router.post('/settings/test', controller.testKeys);

router.post('/search', controller.search);
router.post('/extract-urls', controller.extractUrls);
router.post('/save-to-list', controller.saveToList);
router.post('/save-to-leads', controller.saveToLeads);

module.exports = router;
