const express = require('express');
const controller = require('./productService.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { csvUpload } = require('../../middleware/upload.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { createProductSchema, updateProductSchema } = require('./productService.validation');

const router = express.Router();

router.use(authenticate);

router.get('/export', requirePermission(PERMISSIONS.CATALOG_MANAGE), controller.exportCsv);
router.post('/import', requirePermission(PERMISSIONS.CATALOG_MANAGE), csvUpload.single('file'), controller.importCsv);
router.get('/', requirePermission(PERMISSIONS.CATALOG_READ), controller.list);
router.get('/:id', requirePermission(PERMISSIONS.CATALOG_READ), controller.getOne);
router.post('/', requirePermission(PERMISSIONS.CATALOG_MANAGE), validate(createProductSchema), controller.create);
router.patch('/:id', requirePermission(PERMISSIONS.CATALOG_MANAGE), validate(updateProductSchema), controller.update);
router.delete('/:id', requirePermission(PERMISSIONS.CATALOG_MANAGE), controller.archive);

module.exports = router;
