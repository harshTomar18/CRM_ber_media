const express = require('express');
const controller = require('./website.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { createWebsiteSchema, updateWebsiteSchema } = require('./website.validation');

const router = express.Router();

router.use(authenticate);

router.get('/options', requirePermission(PERMISSIONS.WEBSITES_READ), controller.listOptions);
router.get('/', requirePermission(PERMISSIONS.WEBSITES_READ), controller.listWebsites);
router.get('/:id', requirePermission(PERMISSIONS.WEBSITES_READ), controller.getWebsite);
router.post('/', requirePermission(PERMISSIONS.WEBSITES_MANAGE), validate(createWebsiteSchema), controller.createWebsite);
router.patch('/:id', requirePermission(PERMISSIONS.WEBSITES_MANAGE), validate(updateWebsiteSchema), controller.updateWebsite);
router.post('/:id/api-key/rotate', requirePermission(PERMISSIONS.WEBSITES_MANAGE), controller.rotateKey);
router.post('/:id/api-key/revoke', requirePermission(PERMISSIONS.WEBSITES_MANAGE), controller.revokeKey);
router.delete('/:id', requirePermission(PERMISSIONS.WEBSITES_MANAGE), controller.archiveWebsite);

module.exports = router;
