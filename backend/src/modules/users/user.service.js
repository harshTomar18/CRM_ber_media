const bcrypt = require('bcryptjs');
const User = require('./user.model');
const Lead = require('../leads/lead.model');
const Website = require('../websites/website.model');
const { ROLES, ASSIGNABLE_ROLES } = require('../../constants/roles');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const { revokeAllUserSessions } = require('../auth/auth.service');
const ApiError = require('../../utils/ApiError');

async function listUsers(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (actor.role === ROLES.SALES_MANAGER) {
    filter.$or = [{ managerId: actor._id }, { _id: actor._id }];
  }

  if (query.role) filter.role = query.role;
  if (query.isActive === 'true') filter.isActive = true;
  if (query.isActive === 'false') filter.isActive = false;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = filter.$and || [];
    filter.$and.push({ $or: [{ name: rx }, { email: rx }, { phone: rx }] });
  }

  const [items, total] = await Promise.all([
    User.find(filter)
      .populate('managerId', 'name email role')
      .populate('managedWebsiteIds', 'name domain isActive')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  // Attach live counts from MongoDB
  const userIds = items.map((u) => u._id);
  const [leadCounts, websiteCounts] = await Promise.all([
    Lead.aggregate([
      { $match: { assignedTo: { $in: userIds } } },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } },
    ]),
    Website.aggregate([
      { $match: { assignedSalespersonId: { $in: userIds }, isArchived: false } },
      { $group: { _id: '$assignedSalespersonId', count: { $sum: 1 } } },
    ]),
  ]);

  const leadMap = new Map(leadCounts.map((r) => [String(r._id), r.count]));
  const webMap = new Map(websiteCounts.map((r) => [String(r._id), r.count]));

  const enriched = items.map((u) => ({
    ...u,
    assignedLeadCount: leadMap.get(String(u._id)) || 0,
    assignedWebsiteCount: webMap.get(String(u._id)) || 0,
  }));

  return { items: enriched, pagination: buildPaginationMeta(total, page, limit) };
}

async function listAssignableUsers(actor) {
  const filter = {
    isActive: true,
    role: { $in: ASSIGNABLE_ROLES },
  };
  if (actor.role === ROLES.SALES_MANAGER) {
    filter.$or = [{ managerId: actor._id }, { _id: actor._id }];
  }
  return User.find(filter)
    .select('_id name email role isActive managerId')
    .sort({ name: 1 })
    .lean();
}

async function createUser(payload) {
  const email = payload.email.toLowerCase().trim();
  const exists = await User.findOne({ email });
  if (exists) {
    throw new ApiError(409, 'A user with this email already exists', null, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(payload.password, 12);
  const user = await User.create({
    name: payload.name,
    email,
    passwordHash,
    phone: payload.phone || '',
    role: payload.role,
    managerId: payload.managerId || null,
    managedWebsiteIds: payload.managedWebsiteIds || [],
    isActive: true,
  });

  return User.findById(user._id)
    .populate('managerId', 'name email role')
    .populate('managedWebsiteIds', 'name domain isActive')
    .lean();
}

async function updateUser(id, payload, actor) {
  const user = await User.findById(id).select('+passwordHash');
  if (!user) {
    throw new ApiError(404, 'User not found', null, 'USER_NOT_FOUND');
  }

  if (String(user._id) === String(actor._id) && payload.isActive === false) {
    throw new ApiError(400, 'You cannot deactivate your own account', null, 'CANNOT_SELF_DEACTIVATE');
  }

  if (payload.name !== undefined) user.name = payload.name;
  if (payload.phone !== undefined) user.phone = payload.phone;
  let invalidateSessions = false;
  if (payload.role !== undefined && payload.role !== user.role) {
    user.role = payload.role;
    invalidateSessions = true;
  }
  if (payload.managerId !== undefined) user.managerId = payload.managerId || null;
  if (payload.managedWebsiteIds !== undefined) user.managedWebsiteIds = payload.managedWebsiteIds;
  if (payload.password) {
    user.passwordHash = await bcrypt.hash(payload.password, 12);
    invalidateSessions = true;
  }

  let deactivated = false;
  if (payload.isActive !== undefined && payload.isActive !== user.isActive) {
    user.isActive = payload.isActive;
    user.deactivatedAt = payload.isActive ? null : new Date();
    if (!payload.isActive) {
      deactivated = true;
      invalidateSessions = true;
    }
  }

  await user.save();

  if (invalidateSessions) {
    await revokeAllUserSessions(user._id);
  }

  const [populated, openLeadCount] = await Promise.all([
    User.findById(user._id)
      .populate('managerId', 'name email role')
      .populate('managedWebsiteIds', 'name domain isActive')
      .lean(),
    Lead.countDocuments({ assignedTo: user._id }),
  ]);

  return {
    user: populated,
    warning: deactivated && openLeadCount > 0
      ? `This user will no longer receive new leads. ${openLeadCount} existing lead(s) remain assigned until reassigned.`
      : null,
  };
}

async function getUserById(id, actor) {
  const user = await User.findById(id)
    .populate('managerId', 'name email role')
    .populate('managedWebsiteIds', 'name domain isActive')
    .lean();
  if (!user) throw new ApiError(404, 'User not found');

  if (actor && actor.role === ROLES.SALES_MANAGER) {
    const isSelf = String(user._id) === String(actor._id);
    const isDirectReport = user.managerId && String(user.managerId._id || user.managerId) === String(actor._id);
    if (!isSelf && !isDirectReport) {
      throw new ApiError(403, 'You can only view users within your team scope', null, 'FORBIDDEN');
    }
  }
  return user;
}

module.exports = {
  listUsers,
  listAssignableUsers,
  createUser,
  updateUser,
  getUserById,
};
