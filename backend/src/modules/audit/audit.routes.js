const express = require('express');
const controller = require('./audit.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { PERMISSIONS } = require('../../constants/permissions');

const router = express.Router();

router.use(authenticate);
router.get('/', requirePermission(PERMISSIONS.AUDIT_READ), controller.listAuditLogs);

module.exports = router;
