const express = require('express');
const controller = require('./user.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requireRole, requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { ROLES } = require('../../constants/roles');
const { PERMISSIONS } = require('../../constants/permissions');
const { createUserSchema, updateUserSchema } = require('./user.validation');

const router = express.Router();

router.use(authenticate);

router.get('/assignable', requireRole(ROLES.ADMIN, ROLES.SALES_MANAGER), controller.listAssignable);
router.get('/', requirePermission(PERMISSIONS.USERS_READ), controller.listUsers);
router.get('/:id', requirePermission(PERMISSIONS.USERS_READ), controller.getUser);
router.post('/', requirePermission(PERMISSIONS.USERS_MANAGE), validate(createUserSchema), controller.createUser);
router.patch('/:id', requirePermission(PERMISSIONS.USERS_MANAGE), validate(updateUserSchema), controller.updateUser);

module.exports = router;
