const mongoose = require('mongoose');
const { ROLES } = require('../constants/roles');
const User = require('../modules/users/user.model');

function toObjectId(id) {
  if (!id) return null;
  return id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id));
}

async function getManagerTeamIds(managerId) {
  const team = await User.find({ managerId }).select('_id').lean();
  const ids = team.map((u) => u._id);
  ids.push(toObjectId(managerId));
  return ids;
}

/**
 * Returns a MongoDB query filter restricting leads strictly to the authenticated user's scope.
 */
async function buildLeadScopeFilter(user) {
  if (!user) return { _id: null };
  if (user.role === ROLES.ADMIN) {
    return {};
  }
  if (user.role === ROLES.SALES_MANAGER) {
    const managedWebsites = (user.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    const teamIds = await getManagerTeamIds(user._id);
    if (managedWebsites.length === 0) {
      return { assignedTo: { $in: teamIds } };
    }
    return {
      $or: [
        { websiteId: { $in: managedWebsites } },
        { assignedTo: { $in: teamIds } },
      ],
    };
  }
  // SALESPERSON: strictly own assigned leads
  return { assignedTo: toObjectId(user._id) };
}

async function canAccessLead(user, lead) {
  if (!user || !lead) return false;
  if (user.role === ROLES.ADMIN) return true;
  if (user.role === ROLES.SALESPERSON) {
    return Boolean(lead.assignedTo && String(lead.assignedTo._id || lead.assignedTo) === String(user._id));
  }
  if (user.role === ROLES.SALES_MANAGER) {
    const managed = (user.managedWebsiteIds || []).map(String);
    if (lead.websiteId && managed.includes(String(lead.websiteId._id || lead.websiteId))) {
      return true;
    }
    const teamIds = (await getManagerTeamIds(user._id)).map(String);
    if (lead.assignedTo && teamIds.includes(String(lead.assignedTo._id || lead.assignedTo))) {
      return true;
    }
    return false;
  }
  return false;
}

function buildWebsiteScopeFilter(user) {
  if (!user) return { _id: null };
  if (user.role === ROLES.ADMIN) return { isArchived: false };
  if (user.role === ROLES.SALES_MANAGER) {
    const ids = (user.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return { _id: { $in: ids }, isArchived: false };
  }
  // Salesperson can see active websites they are default-assigned to
  return { assignedSalespersonId: toObjectId(user._id), isArchived: false, isActive: true };
}

async function buildFollowUpScopeFilter(user) {
  if (!user) return { _id: null };
  if (user.role === ROLES.ADMIN) return {};
  if (user.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(user._id);
    const managedWebsites = (user.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return managedWebsites.length
      ? { $or: [{ assignedTo: { $in: teamIds } }, { websiteId: { $in: managedWebsites } }] }
      : { assignedTo: { $in: teamIds } };
  }
  return { assignedTo: toObjectId(user._id) };
}

module.exports = {
  toObjectId,
  getManagerTeamIds,
  buildLeadScopeFilter,
  canAccessLead,
  buildWebsiteScopeFilter,
  buildFollowUpScopeFilter,
};
