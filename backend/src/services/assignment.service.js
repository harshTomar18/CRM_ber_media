const User = require('../modules/users/user.model');
const Lead = require('../modules/leads/lead.model');
const AssignmentHistory = require('../modules/leads/assignmentHistory.model');
const Activity = require('../modules/leads/activity.model');
const { ASSIGNABLE_ROLES } = require('../constants/roles');
const { createNotification, notifyAdmins } = require('./notification.service');
const ApiError = require('../utils/ApiError');

/**
 * Resolve the default salesperson for a newly captured website lead.
 * STRICT BUSINESS RULES (NO round-robin):
 *  - Uses only website.assignedSalespersonId.
 *  - If user does not exist, is deactivated, or has an ineligible role -> returns null (unassigned).
 */
async function resolveWebsiteDefaultAssignee(website) {
  if (!website || !website.assignedSalespersonId) {
    return null;
  }

  const user = await User.findOne({
    _id: website.assignedSalespersonId,
    isActive: true,
    role: { $in: ASSIGNABLE_ROLES },
  })
    .select('_id name role isActive')
    .lean();

  return user || null;
}

/**
 * Validate that a target user is eligible to receive lead assignments.
 */
async function validateEligibleAssignee(userId) {
  if (!userId) return null;
  const user = await User.findById(userId).select('_id name email role isActive managerId').lean();
  if (!user) {
    throw new ApiError(404, 'Target salesperson not found', null, 'USER_NOT_FOUND');
  }
  if (!user.isActive) {
    throw new ApiError(400, 'Cannot assign leads to a deactivated user', null, 'USER_DEACTIVATED');
  }
  if (!ASSIGNABLE_ROLES.includes(user.role)) {
    throw new ApiError(400, 'Selected user role cannot be assigned leads', null, 'INELIGIBLE_ASSIGNEE');
  }
  return user;
}

/**
 * Record initial assignment history for a newly created lead.
 */
async function recordInitialAssignment({ lead, assignedUser, assignmentType, assignedBy = null, reason = '' }) {
  await AssignmentHistory.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    fromUserId: null,
    toUserId: assignedUser?._id || null,
    assignedBy,
    assignmentType: assignedUser ? assignmentType : 'unassigned',
    reason: reason || (assignedUser ? 'Assigned via website default rule' : 'No active default salesperson configured'),
  });

  if (assignedUser?._id) {
    await createNotification({
      userId: assignedUser._id,
      type: 'new_lead',
      title: 'New lead assigned',
      message: `${lead.name} has been assigned to you.`,
      entityType: 'lead',
      entityId: lead._id,
    });
    await notifyAdmins({
      type: 'new_lead',
      title: 'New lead received',
      message: `${lead.name}${lead.source ? ` (${lead.source})` : ''} — assigned to ${assignedUser.name || 'salesperson'}.`,
      entityType: 'lead',
      entityId: lead._id,
      excludeUserIds: [assignedUser._id],
    });
  } else {
    await notifyAdmins({
      type: 'new_lead',
      title: 'Unassigned lead received',
      message: `${lead.name}${lead.source ? ` (${lead.source})` : ''} was received without an active default salesperson.`,
      entityType: 'lead',
      entityId: lead._id,
    });
  }
}

/**
 * Manually assign or reassign a single lead. Overrides website default assignment
 * without modifying the website configuration or any other leads.
 */
async function assignLeadManually({ lead, toUserId, actor, reason = '', assignmentType = 'manual' }) {
  const targetUser = toUserId ? await validateEligibleAssignee(toUserId) : null;
  const previousOwnerId = lead.assignedTo ? String(lead.assignedTo) : null;
  const nextOwnerId = targetUser ? String(targetUser._id) : null;

  if (previousOwnerId === nextOwnerId) {
    return lead;
  }

  const prevUser = lead.assignedTo
    ? await User.findById(lead.assignedTo).select('_id name').lean()
    : null;

  lead.assignedTo = targetUser ? targetUser._id : null;
  lead.assignmentSource = targetUser ? 'manual' : 'unassigned';
  lead.lastActivityAt = new Date();
  await lead.save();

  await AssignmentHistory.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    fromUserId: prevUser?._id || null,
    toUserId: targetUser?._id || null,
    assignedBy: actor?._id || null,
    assignmentType: targetUser ? assignmentType : 'unassigned',
    reason: reason || (targetUser ? `Manually assigned to ${targetUser.name}` : 'Unassigned manually'),
  });

  await Activity.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    userId: actor?._id || null,
    type: 'assignment',
    title: targetUser ? `Assigned to ${targetUser.name}` : 'Lead unassigned',
    content: reason || (prevUser ? `Reassigned from ${prevUser.name}` : 'Owner updated'),
    metadata: {
      fromUserId: prevUser?._id || null,
      toUserId: targetUser?._id || null,
    },
  });

  if (targetUser) {
    await createNotification({
      userId: targetUser._id,
      type: 'lead_assigned',
      title: 'Lead assigned to you',
      message: `${lead.name} was assigned to you by ${actor?.name || 'Administrator'}.`,
      entityType: 'lead',
      entityId: lead._id,
    });
  }

  return lead;
}

/**
 * Bulk assign leads explicitly selected by ID.
 */
async function bulkAssignLeads({ leadIds, toUserId, actor, reason = '', scopeFilter = {} }) {
  const targetUser = toUserId ? await validateEligibleAssignee(toUserId) : null;
  const query = Object.keys(scopeFilter).length > 0
    ? { $and: [{ _id: { $in: leadIds } }, scopeFilter] }
    : { _id: { $in: leadIds } };
  const leads = await Lead.find(query);

  let updatedCount = 0;
  for (const lead of leads) {
    const prevId = lead.assignedTo ? String(lead.assignedTo) : null;
    const nextId = targetUser ? String(targetUser._id) : null;
    if (prevId === nextId) continue;
    await assignLeadManually({
      lead,
      toUserId,
      actor,
      reason: reason || 'Bulk assignment',
      assignmentType: 'bulk_manual',
    });
    updatedCount += 1;
  }

  return { matchedCount: leads.length, updatedCount, assignedTo: targetUser };
}

module.exports = {
  resolveWebsiteDefaultAssignee,
  validateEligibleAssignee,
  recordInitialAssignment,
  assignLeadManually,
  bulkAssignLeads,
};
