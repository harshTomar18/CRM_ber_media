const fs = require('fs');
const path = require('path');
const Lead = require('./lead.model');
const AssignmentHistory = require('./assignmentHistory.model');
const StageHistory = require('./stageHistory.model');
const Activity = require('./activity.model');
const Website = require('../websites/website.model');
const PipelineStage = require('../stages/stage.model');
const FollowUp = require('../followups/followup.model');
const { ROLES } = require('../../constants/roles');
const { env } = require('../../config/env');
const {
  resolveWebsiteDefaultAssignee,
  recordInitialAssignment,
  assignLeadManually,
  bulkAssignLeads,
  validateEligibleAssignee,
} = require('../../services/assignment.service');
const { buildLeadScopeFilter, canAccessLead, toObjectId } = require('../../services/scope.service');
const { sendNewLeadAlert } = require('../../services/alertMailer.service');
const { notifyAdmins } = require('../../services/notification.service');
const mongoose = require('mongoose');
const { normalizePhone } = require('../../utils/crypto');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const { parseCsvBuffer, toCsv } = require('../../utils/csv');
const ApiError = require('../../utils/ApiError');

function assertValidObjectId(value, label = 'ID') {
  if (!mongoose.Types.ObjectId.isValid(String(value))) {
    throw new ApiError(400, `Invalid ${label}`, null, 'INVALID_ID');
  }
  return toObjectId(value);
}

async function buildLeadFilter(query, actor) {
  const scopeFilter = await buildLeadScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scopeFilter).length > 0) andConditions.push(scopeFilter);

  if (query.websiteId) andConditions.push({ websiteId: assertValidObjectId(query.websiteId, 'websiteId') });
  if (query.assignedTo === 'unassigned') {
    andConditions.push({ assignedTo: null });
  } else if (query.assignedTo) {
    andConditions.push({ assignedTo: assertValidObjectId(query.assignedTo, 'assignedTo') });
  }
  if (query.source) andConditions.push({ source: query.source });
  if (query.stageId) andConditions.push({ stageId: assertValidObjectId(query.stageId, 'stageId') });
  if (query.stageSlug) andConditions.push({ stageSlug: query.stageSlug });

  if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) {
      const from = new Date(query.dateFrom);
      if (Number.isNaN(from.getTime())) throw new ApiError(400, 'Invalid dateFrom value');
      range.$gte = from;
    }
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (Number.isNaN(end.getTime())) throw new ApiError(400, 'Invalid dateTo value');
      if (query.dateTo.length === 10) end.setHours(23, 59, 59, 999);
      range.$lte = end;
    }
    andConditions.push({ createdAt: range });
  }

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({
      $or: [{ name: rx }, { email: rx }, { phone: rx }, { message: rx }, { source: rx }],
    });
  }

  return andConditions.length > 0 ? { $and: andConditions } : {};
}

async function listLeads(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const filter = await buildLeadFilter(query, actor);

  const [items, total] = await Promise.all([
    Lead.find(filter)
      .populate('websiteId', 'name domain isActive')
      .populate('assignedTo', 'name email role isActive')
      .populate('stageId', 'name slug color isWon isLost order')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Lead.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getPipelineBoard(query, actor) {
  const stages = await PipelineStage.find({ isActive: true }).sort({ order: 1 }).lean();
  const filter = await buildLeadFilter(query, actor);

  const leads = await Lead.find(filter)
    .populate('websiteId', 'name domain')
      .populate('assignedTo', 'name email role')
      .populate('stageId', 'name slug color isWon isLost order')
      .sort({ lastActivityAt: -1, createdAt: -1 })
      .limit(500)
      .lean();

  const columns = stages.map((stage) => {
    const stageLeads = leads.filter(
      (l) => String(l.stageId?._id || l.stageId) === String(stage._id)
    );
    const totalValue = stageLeads.reduce((sum, l) => sum + (Number(l.dealValue) || 0), 0);
    return {
      stage,
      count: stageLeads.length,
      totalValue,
      leads: stageLeads,
    };
  });

  return { stages, columns };
}

async function getLeadById(id, actor) {
  const lead = await Lead.findById(id)
    .populate('websiteId', 'name domain isActive assignedSalespersonId')
    .populate('assignedTo', 'name email role isActive')
    .populate('stageId', 'name slug color isWon isLost order')
    .populate('createdBy', 'name email role')
    .lean();

  if (!lead) throw new ApiError(404, 'Lead not found', null, 'LEAD_NOT_FOUND');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have access to this lead', null, 'FORBIDDEN');

  const [activities, assignmentHistory, stageHistory, followUps] = await Promise.all([
    Activity.find({ leadId: lead._id })
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .lean(),
    AssignmentHistory.find({ leadId: lead._id })
      .populate('fromUserId', 'name email')
      .populate('toUserId', 'name email')
      .populate('assignedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    StageHistory.find({ leadId: lead._id })
      .populate('changedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    FollowUp.find({ leadId: lead._id })
      .populate('assignedTo', 'name email')
      .sort({ dueAt: 1 })
      .lean(),
  ]);

  return { lead, activities, assignmentHistory, stageHistory, followUps };
}

async function createLead(payload, actor) {
  const website = await Website.findOne({ _id: payload.websiteId, isArchived: false });
  if (!website) {
    throw new ApiError(404, 'Selected website not found', null, 'WEBSITE_NOT_FOUND');
  }

  // Scope check for Sales Manager & Salesperson
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (!managed.includes(String(website._id))) {
      throw new ApiError(403, 'You are not authorized to add leads to this website');
    }
  } else if (actor.role === ROLES.SALESPERSON) {
    if (String(website.assignedSalespersonId || '') !== String(actor._id)) {
      throw new ApiError(403, 'You can only add manual leads for websites assigned to you');
    }
  }

  let stage = null;
  if (payload.stageId) {
    stage = await PipelineStage.findOne({ _id: payload.stageId, isActive: true }).lean();
  }
  if (!stage) {
    stage = await PipelineStage.findOne({ isDefault: true, isActive: true }).sort({ order: 1 }).lean();
  }
  if (!stage) {
    stage = await PipelineStage.findOne({ isActive: true }).sort({ order: 1 }).lean();
  }
  if (!stage) {
    throw new ApiError(
      400,
      'Please configure at least one active pipeline stage in Settings before creating leads.',
      null,
      'PREREQUISITE_STAGE_REQUIRED'
    );
  }

  // Assignment decision
  let assignedUser = null;
  let assignmentType = 'website_default';

  if (actor.role === ROLES.SALESPERSON) {
    assignedUser = actor;
    assignmentType = 'manual';
  } else if (payload.assignedTo !== undefined && payload.assignedTo !== null) {
    assignedUser = await validateEligibleAssignee(payload.assignedTo);
    if (actor.role === ROLES.SALES_MANAGER) {
      const inTeam =
        String(assignedUser._id) === String(actor._id) ||
        String(assignedUser.managerId || '') === String(actor._id);
      if (!inTeam) {
        throw new ApiError(403, 'Sales Managers can only assign leads to themselves or their team members');
      }
    }
    assignmentType = 'manual';
  } else if (payload.assignedTo === null) {
    assignedUser = null;
    assignmentType = 'unassigned';
  } else {
    assignedUser = await resolveWebsiteDefaultAssignee(website);
    assignmentType = 'website_default';
  }

  const lead = await Lead.create({
    websiteId: website._id,
    name: payload.name,
    email: (payload.email || '').toLowerCase().trim(),
    phone: payload.phone || '',
    normalizedPhone: normalizePhone(payload.phone),
    message: payload.message || '',
    source: payload.source || 'manual',
    dealValue: Number(payload.dealValue) || 0,
    assignedTo: assignedUser?._id || null,
    assignmentSource: assignedUser ? assignmentType : 'unassigned',
    stageId: stage?._id || null,
    stageSlug: stage?.slug || 'new',
    origin: 'manual',
    createdBy: actor._id,
    lastActivityAt: new Date(),
  });

  await Promise.all([
    recordInitialAssignment({
      lead,
      assignedUser,
      assignmentType,
      assignedBy: actor._id,
      reason:
        assignmentType === 'manual'
          ? `Manually created by ${actor.name}`
          : undefined,
    }),
    StageHistory.create({
      leadId: lead._id,
      fromStageId: null,
      fromStageName: '',
      toStageId: stage?._id || null,
      toStageName: stage?.name || 'New',
      changedBy: actor._id,
    }),
    Activity.create({
      leadId: lead._id,
      websiteId: website._id,
      userId: actor._id,
      type: 'lead_created',
      title: 'Lead created manually',
      content: payload.message || `Added by ${actor.name}`,
    }),
  ]);

  sendNewLeadAlert({
    lead,
    websiteName: website.name,
    assignedUserName: assignedUser?.name || '',
    origin: 'manual',
  });

  return Lead.findById(lead._id)
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email role')
    .populate('stageId', 'name slug color isWon isLost')
    .lean();
}

async function updateLead(id, payload, actor) {
  const lead = await Lead.findById(id);
  if (!lead) throw new ApiError(404, 'Lead not found');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have access to this lead');

  if (payload.name !== undefined) lead.name = payload.name;
  if (payload.email !== undefined) lead.email = payload.email.toLowerCase().trim();
  if (payload.phone !== undefined) {
    lead.phone = payload.phone;
    lead.normalizedPhone = normalizePhone(payload.phone);
  }
  if (payload.message !== undefined) lead.message = payload.message;
  if (payload.source !== undefined) lead.source = payload.source;
  if (payload.dealValue !== undefined) lead.dealValue = Number(payload.dealValue) || 0;
  lead.lastActivityAt = new Date();
  await lead.save();

  await Activity.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    userId: actor._id,
    type: 'lead_updated',
    title: 'Lead details updated',
    content: `Updated fields: ${Object.keys(payload).join(', ')}`,
  });

  return Lead.findById(lead._id)
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email role')
    .populate('stageId', 'name slug color isWon isLost')
    .lean();
}

async function assignLead(id, payload, actor) {
  const lead = await Lead.findById(id);
  if (!lead) throw new ApiError(404, 'Lead not found');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have permission to assign this lead');

  // If Sales Manager, ensure target assignee is within team scope
  if (actor.role === ROLES.SALES_MANAGER && payload.assignedTo) {
    const target = await validateEligibleAssignee(payload.assignedTo);
    const inTeam =
      String(target._id) === String(actor._id) ||
      String(target.managerId || '') === String(actor._id);
    if (!inTeam) {
      throw new ApiError(403, 'Sales Managers can only assign leads to themselves or their team members');
    }
  }

  await assignLeadManually({
    lead,
    toUserId: payload.assignedTo,
    actor,
    reason: payload.reason || '',
  });

  return Lead.findById(lead._id)
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email role')
    .populate('stageId', 'name slug color isWon isLost')
    .lean();
}

async function bulkAssign(payload, actor) {
  const scopeFilter = await buildLeadScopeFilter(actor);
  if (actor.role === ROLES.SALES_MANAGER && payload.assignedTo) {
    const target = await validateEligibleAssignee(payload.assignedTo);
    const inTeam =
      String(target._id) === String(actor._id) ||
      String(target.managerId || '') === String(actor._id);
    if (!inTeam) {
      throw new ApiError(403, 'Sales Managers can only assign leads within their team');
    }
  }
  return bulkAssignLeads({
    leadIds: payload.leadIds,
    toUserId: payload.assignedTo,
    actor,
    reason: payload.reason || '',
    scopeFilter,
  });
}

async function updateLeadStage(id, payload, actor) {
  const lead = await Lead.findById(id);
  if (!lead) throw new ApiError(404, 'Lead not found');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have access to this lead');

  const nextStage = await PipelineStage.findOne({ _id: payload.stageId, isActive: true }).lean();
  if (!nextStage) throw new ApiError(404, 'Pipeline stage not found');

  if (nextStage.isLost && !(payload.lostReason || '').trim()) {
    throw new ApiError(400, 'A lost reason is required when marking a lead as Lost', null, 'LOST_REASON_REQUIRED');
  }

  const prevStage = lead.stageId ? await PipelineStage.findById(lead.stageId).lean() : null;
  if (prevStage && String(prevStage._id) === String(nextStage._id)) {
    return Lead.findById(lead._id)
      .populate('websiteId', 'name domain')
      .populate('assignedTo', 'name email role')
      .populate('stageId', 'name slug color isWon isLost')
      .lean();
  }

  lead.stageId = nextStage._id;
  lead.stageSlug = nextStage.slug;
  lead.lastActivityAt = new Date();
  if (nextStage.isWon) {
    lead.wonAt = new Date();
    lead.lostAt = null;
    lead.lostReason = '';
  } else if (nextStage.isLost) {
    lead.lostAt = new Date();
    lead.wonAt = null;
    lead.lostReason = payload.lostReason.trim();
  } else {
    lead.wonAt = null;
    lead.lostAt = null;
  }
  await lead.save();

  await Promise.all([
    StageHistory.create({
      leadId: lead._id,
      fromStageId: prevStage?._id || null,
      fromStageName: prevStage?.name || '',
      toStageId: nextStage._id,
      toStageName: nextStage.name,
      changedBy: actor._id,
      lostReason: nextStage.isLost ? payload.lostReason.trim() : '',
    }),
    Activity.create({
      leadId: lead._id,
      websiteId: lead.websiteId,
      userId: actor._id,
      type: 'stage_change',
      title: `Stage changed to ${nextStage.name}`,
      content: nextStage.isLost
        ? `Lost reason: ${payload.lostReason.trim()}`
        : `Moved from ${prevStage?.name || 'None'} to ${nextStage.name}`,
    }),
    notifyAdmins({
      type: 'stage_changed',
      title: nextStage.isWon ? `Lead Won: ${lead.name}` : nextStage.isLost ? `Lead Lost: ${lead.name}` : `Lead stage: ${nextStage.name}`,
      message: `${lead.name} moved from ${prevStage?.name || 'None'} to ${nextStage.name} by ${actor.name || 'team member'}`,
      entityType: 'lead',
      entityId: lead._id,
      excludeUserIds: [actor._id],
    }),
  ]);

  return Lead.findById(lead._id)
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email role')
    .populate('stageId', 'name slug color isWon isLost')
    .lean();
}

async function addLeadActivity(id, payload, actor) {
  const lead = await Lead.findById(id);
  if (!lead) throw new ApiError(404, 'Lead not found');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have access to this lead');

  const activity = await Activity.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    userId: actor._id,
    type: payload.type || 'note',
    title: payload.title || `${(payload.type || 'note').toUpperCase()} logged`,
    content: payload.content,
  });

  lead.lastActivityAt = new Date();
  await lead.save();

  return Activity.findById(activity._id).populate('userId', 'name email role').lean();
}

async function addLeadFile(id, file, actor) {
  if (!file) throw new ApiError(400, 'File is required');
  const lead = await Lead.findById(id);
  if (!lead) {
    fs.unlink(file.path, () => {});
    throw new ApiError(404, 'Lead not found');
  }
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) {
    fs.unlink(file.path, () => {});
    throw new ApiError(403, 'You do not have access to this lead');
  }

  try {
    lead.files.push({
      originalName: String(file.originalname || 'file').replace(/[\r\n]/g, ' ').slice(0, 200),
      storedName: file.filename,
      mimeType: file.mimetype || '',
      size: file.size || 0,
      uploadedBy: actor._id,
      uploadedAt: new Date(),
    });
    lead.lastActivityAt = new Date();
    await lead.save();
  } catch (err) {
    fs.unlink(file.path, () => {});
    throw err;
  }

  await Activity.create({
    leadId: lead._id,
    websiteId: lead.websiteId,
    userId: actor._id,
    type: 'file_upload',
    title: 'File attached',
    content: file.originalname,
  });

  return lead.files[lead.files.length - 1];
}

async function getLeadFilePath(leadId, fileId, actor) {
  const lead = await Lead.findById(leadId);
  if (!lead) throw new ApiError(404, 'Lead not found');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'Access denied');

  const fileRecord = lead.files.id(fileId);
  if (!fileRecord) throw new ApiError(404, 'File not found');

  const fullPath = path.resolve(env.uploadDir, path.basename(fileRecord.storedName));
  if (!fs.existsSync(fullPath)) throw new ApiError(404, 'File missing on disk');
  const safeName = String(fileRecord.originalName || 'download').replace(/[\r\n"]/g, '_');
  return { fullPath, originalName: safeName };
}

async function importLeadsCsv(buffer, websiteId, actor) {
  if (!buffer) throw new ApiError(400, 'CSV file is required');
  assertValidObjectId(websiteId, 'websiteId');
  const website = await Website.findOne({ _id: websiteId, isArchived: false });
  if (!website) throw new ApiError(404, 'Target website not found');

  let rows;
  try {
    rows = parseCsvBuffer(buffer);
  } catch {
    throw new ApiError(400, 'Unable to parse CSV file. Verify column headers and formatting.');
  }

  const defaultAssignee = await resolveWebsiteDefaultAssignee(website);
  const defaultStage =
    (await PipelineStage.findOne({ isDefault: true, isActive: true }).sort({ order: 1 }).lean()) ||
    (await PipelineStage.findOne({ isActive: true }).sort({ order: 1 }).lean());

  let created = 0;
  let skipped = 0;
  const errors = [];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const name = (row.name || row.Name || row.full_name || '').trim();
    const email = (row.email || row.Email || '').trim().toLowerCase();
    const phone = (row.phone || row.Phone || '').trim();
    const normalized = normalizePhone(phone);
    if (!name) {
      skipped += 1;
      errors.push({ row: i + 2, message: 'Missing lead name' });
      continue;
    }
    // Skip duplicates already present on the same website
    if (email || normalized) {
      const or = [];
      if (email) or.push({ email });
      if (normalized) or.push({ normalizedPhone: normalized });
      const exists = await Lead.exists({ websiteId: website._id, $or: or });
      if (exists) {
        skipped += 1;
        errors.push({ row: i + 2, message: 'Duplicate email or phone for this website' });
        continue;
      }
    }
    const rawValue = Number(row.dealValue || row.deal_value || row.value || 0);
    const dealValue = Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : 0;

    const lead = await Lead.create({
      websiteId: website._id,
      name,
      email,
      phone,
      normalizedPhone: normalized,
      message: (row.message || row.Message || row.notes || '').trim(),
      source: (row.source || row.Source || 'csv_import').trim(),
      dealValue,
      assignedTo: defaultAssignee?._id || null,
      assignmentSource: defaultAssignee ? 'website_default' : 'unassigned',
      stageId: defaultStage?._id || null,
      stageSlug: defaultStage?.slug || 'new',
      origin: 'import',
      createdBy: actor._id,
      lastActivityAt: new Date(),
    });
    await Promise.all([
      AssignmentHistory.create({
        leadId: lead._id,
        websiteId: website._id,
        fromUserId: null,
        toUserId: defaultAssignee?._id || null,
        assignedBy: actor._id,
        assignmentType: defaultAssignee ? 'import' : 'unassigned',
        reason: 'CSV import',
      }),
      StageHistory.create({
        leadId: lead._id,
        fromStageId: null,
        fromStageName: '',
        toStageId: defaultStage?._id || null,
        toStageName: defaultStage?.name || 'New',
        changedBy: actor._id,
      }),
      Activity.create({
        leadId: lead._id,
        websiteId: website._id,
        userId: actor._id,
        type: 'lead_created',
        title: 'Lead imported from CSV',
        content: `Source: ${(row.source || row.Source || 'csv_import').trim()}`,
      }),
    ]);
    created += 1;
  }

  return { totalRows: rows.length, created, skipped, errors: errors.slice(0, 20) };
}

async function exportLeadsCsv(query, actor) {
  const filter = await buildLeadFilter(query, actor);
  const leads = await Lead.find(filter)
    .populate('websiteId', 'name domain')
    .populate('assignedTo', 'name email')
    .populate('stageId', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const headers = [
    { label: 'Name', key: 'name' },
    { label: 'Email', key: 'email' },
    { label: 'Phone', key: 'phone' },
    { label: 'Website', value: (l) => l.websiteId?.name || '' },
    { label: 'Domain', value: (l) => l.websiteId?.domain || '' },
    { label: 'Source', key: 'source' },
    { label: 'Owner', value: (l) => l.assignedTo?.name || 'Unassigned' },
    { label: 'Stage', value: (l) => l.stageId?.name || l.stageSlug },
    { label: 'Deal Value', key: 'dealValue' },
    { label: 'Origin', key: 'origin' },
    { label: 'Lost Reason', key: 'lostReason' },
    { label: 'Created At', value: (l) => (l.createdAt ? new Date(l.createdAt).toISOString() : '') },
  ];

  return toCsv(headers, leads);
}

async function deleteLead(id) {
  const lead = await Lead.findById(id);
  if (!lead) throw new ApiError(404, 'Lead not found');
  await Promise.all([
    Activity.deleteMany({ leadId: lead._id }),
    AssignmentHistory.deleteMany({ leadId: lead._id }),
    StageHistory.deleteMany({ leadId: lead._id }),
    FollowUp.deleteMany({ leadId: lead._id }),
    lead.deleteOne(),
  ]);
  return { deleted: true };
}

async function listSources(actor) {
  const scopeFilter = await buildLeadScopeFilter(actor);
  const sources = await Lead.distinct('source', scopeFilter);
  return sources.filter(Boolean).sort();
}

module.exports = {
  listLeads,
  getPipelineBoard,
  getLeadById,
  createLead,
  updateLead,
  assignLead,
  bulkAssign,
  updateLeadStage,
  addLeadActivity,
  addLeadFile,
  getLeadFilePath,
  importLeadsCsv,
  exportLeadsCsv,
  deleteLead,
  listSources,
};
