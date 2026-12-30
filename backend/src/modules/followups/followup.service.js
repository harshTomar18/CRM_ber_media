const mongoose = require('mongoose');
const FollowUp = require('./followup.model');
const Lead = require('../leads/lead.model');
const Activity = require('../leads/activity.model');
const { ROLES } = require('../../constants/roles');
const { buildFollowUpScopeFilter, canAccessLead, toObjectId } = require('../../services/scope.service');
const { validateEligibleAssignee } = require('../../services/assignment.service');
const { createNotification } = require('../../services/notification.service');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

async function listFollowUps(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scopeFilter = await buildFollowUpScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scopeFilter).length > 0) andConditions.push(scopeFilter);

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  if (query.status) andConditions.push({ status: query.status });
  if (query.type) andConditions.push({ type: query.type });
  if (query.leadId) andConditions.push({ leadId: query.leadId });
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.assignedTo && mongoose.Types.ObjectId.isValid(String(query.assignedTo))) {
    andConditions.push({ assignedTo: toObjectId(query.assignedTo) });
  }
  if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) {
      const from = new Date(query.dateFrom);
      if (!Number.isNaN(from.getTime())) range.$gte = from;
    }
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (!Number.isNaN(end.getTime())) {
        if (String(query.dateTo).length === 10) end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
    }
    if (Object.keys(range).length > 0) andConditions.push({ dueAt: range });
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ title: rx }, { notes: rx }] });
  }

  if (query.bucket === 'overdue') {
    andConditions.push({ status: 'pending', dueAt: { $lt: now } });
  } else if (query.bucket === 'today') {
    andConditions.push({ status: 'pending', dueAt: { $gte: startOfToday, $lte: endOfToday } });
  } else if (query.bucket === 'upcoming') {
    andConditions.push({ status: 'pending', dueAt: { $gt: endOfToday } });
  } else if (query.bucket === 'completed') {
    andConditions.push({ status: 'completed' });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};

  const [items, total, overdueCount, todayCount, upcomingCount] = await Promise.all([
    FollowUp.find(filter)
      .populate('leadId', 'name email phone stageSlug websiteId')
      .populate('websiteId', 'name domain')
      .populate('assignedTo', 'name email role')
      .sort({ dueAt: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FollowUp.countDocuments(filter),
    FollowUp.countDocuments({ ...scopeFilter, status: 'pending', dueAt: { $lt: now } }),
    FollowUp.countDocuments({ ...scopeFilter, status: 'pending', dueAt: { $gte: startOfToday, $lte: endOfToday } }),
    FollowUp.countDocuments({ ...scopeFilter, status: 'pending', dueAt: { $gt: endOfToday } }),
  ]);

  return {
    items,
    summary: { overdueCount, todayCount, upcomingCount },
    pagination: buildPaginationMeta(total, page, limit),
  };
}

async function createFollowUp(payload, actor) {
  const lead = await Lead.findById(payload.leadId);
  if (!lead) throw new ApiError(404, 'Lead not found');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have access to this lead');

  let assignedTo = lead.assignedTo || actor._id;
  if (actor.role === ROLES.SALESPERSON) {
    assignedTo = actor._id;
  } else if (payload.assignedTo) {
    const target = await validateEligibleAssignee(payload.assignedTo);
    if (actor.role === ROLES.SALES_MANAGER) {
      const inTeam =
        String(target._id) === String(actor._id) ||
        String(target.managerId || '') === String(actor._id);
      if (!inTeam) {
        throw new ApiError(403, 'Sales Managers can only assign follow-ups within their team');
      }
    }
    assignedTo = target._id;
  }

  const followUp = await FollowUp.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    assignedTo,
    createdBy: actor._id,
    type: payload.type,
    title: payload.title,
    notes: payload.notes || '',
    dueAt: new Date(payload.dueAt),
    priority: payload.priority || 'medium',
    status: 'pending',
  });

  await Activity.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    userId: actor._id,
    type: 'followup',
    title: `Scheduled ${payload.type}: ${payload.title}`,
    content: `Due: ${new Date(payload.dueAt).toLocaleString()}`,
  });

  lead.lastActivityAt = new Date();
  await lead.save();

  if (String(assignedTo) !== String(actor._id)) {
    await createNotification({
      userId: assignedTo,
      type: 'followup_reminder',
      title: 'Follow-up assigned',
      message: `${payload.title} for ${lead.name}`,
      entityType: 'lead',
      entityId: lead._id,
    });
  }

  return FollowUp.findById(followUp._id)
    .populate('leadId', 'name email phone stageSlug')
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email role')
    .lean();
}

async function updateFollowUp(id, payload, actor) {
  const followUp = await FollowUp.findById(id);
  if (!followUp) throw new ApiError(404, 'Follow-up not found');

  const lead = await Lead.findById(followUp.leadId);
  if (!lead || !(await canAccessLead(actor, lead))) {
    throw new ApiError(403, 'Access denied');
  }

  if (payload.type !== undefined) followUp.type = payload.type;
  if (payload.title !== undefined) followUp.title = payload.title;
  if (payload.notes !== undefined) followUp.notes = payload.notes;
  if (payload.dueAt !== undefined) followUp.dueAt = new Date(payload.dueAt);
  if (payload.priority !== undefined) followUp.priority = payload.priority;
  if (payload.status !== undefined) {
    followUp.status = payload.status;
    followUp.completedAt = payload.status === 'completed' ? new Date() : null;
  }

  await followUp.save();
  return FollowUp.findById(followUp._id)
    .populate('leadId', 'name email phone stageSlug')
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email role')
    .lean();
}

async function deleteFollowUp(id, actor) {
  const followUp = await FollowUp.findById(id);
  if (!followUp) throw new ApiError(404, 'Follow-up not found');
  const lead = await Lead.findById(followUp.leadId);
  if (!lead || !(await canAccessLead(actor, lead))) {
    throw new ApiError(403, 'Access denied');
  }
  await followUp.deleteOne();
  return { deleted: true };
}

module.exports = { listFollowUps, createFollowUp, updateFollowUp, deleteFollowUp };
