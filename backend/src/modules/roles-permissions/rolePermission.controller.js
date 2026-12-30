const asyncHandler = require('../../utils/asyncHandler');
const service = require('./rolePermission.service');

const getMatrix = asyncHandler(async (_req, res) => {
  const data = await service.getPermissionMatrix();
  res.json({ success: true, data });
});

const updateRole = asyncHandler(async (req, res) => {
  const data = await service.updateRolePermissions(
    req.params.role,
    req.body?.permissions,
    req.user,
    req.ip || ''
  );
  res.json({ success: true, data });
});

const reset = asyncHandler(async (req, res) => {
  const data = await service.resetRolePermissions(req.user, req.body?.role || null, req.ip || '');
  res.json({ success: true, data });
});

module.exports = { getMatrix, updateRole, reset };
