const express = require('express');
const controller = require('./report.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { PERMISSIONS } = require('../../constants/permissions');

const router = express.Router();

router.use(authenticate);

router.get('/dashboard', requirePermission(PERMISSIONS.REPORTS_READ), controller.getDashboard);
router.get('/activities', requirePermission(PERMISSIONS.LEADS_READ), controller.listActivities);

module.exports = router;
