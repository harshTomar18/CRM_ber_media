const asyncHandler = require('../../utils/asyncHandler');
const userService = require('./user.service');
const { recordAudit } = require('../../services/audit.service');

const listUsers = asyncHandler(async (req, res) => {
  const data = await userService.listUsers(req.query, req.user);
  res.json({ success: true, data });
});

const listAssignable = asyncHandler(async (req, res) => {
  const items = await userService.listAssignableUsers(req.user);
  res.json({ success: true, data: { items } });
});

const getUser = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.params.id, req.user);
  res.json({ success: true, data: { user } });
});

const createUser = asyncHandler(async (req, res) => {
  const user = await userService.createUser(req.body);
  await recordAudit({
    actor: req.user,
    action: 'USER_CREATED',
    entityType: 'user',
    entityId: user._id,
    summary: `Created user ${user.email} (${user.role})`,
    ipAddress: req.ip || '',
  });
  res.status(201).json({ success: true, data: { user } });
});

const updateUser = asyncHandler(async (req, res) => {
  const { user, warning } = await userService.updateUser(req.params.id, req.body, req.user);
  await recordAudit({
    actor: req.user,
    action: req.body.isActive === false ? 'USER_DEACTIVATED' : 'USER_UPDATED',
    entityType: 'user',
    entityId: user._id,
    summary: `Updated user ${user.email}`,
    details: { fields: Object.keys(req.body) },
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data: { user, ...(warning ? { warning } : {}) } });
});

module.exports = {
  listUsers,
  listAssignable,
  getUser,
  createUser,
  updateUser,
};
