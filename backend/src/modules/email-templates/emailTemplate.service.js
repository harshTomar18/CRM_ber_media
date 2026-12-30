const EmailTemplate = require('./emailTemplate.model');
const Lead = require('../leads/lead.model');
const Setting = require('../settings/setting.model');
const CommunicationAuditLog = require('../communications/communicationAuditLog.model');
const { getRawProviderDoc, getDecryptedEmailConfig } = require('../communication-providers/communicationProvider.service');
const { sendSmtpEmail } = require('../communication-providers/providers/smtp.provider');
const { ROLES } = require('../../constants/roles');
const { canAccessLead, toObjectId } = require('../../services/scope.service');
const {
  sanitizeEmailHtml,
  htmlToPlainText,
  extractVariables,
  buildVariableContext,
  renderEmailDocument,
} = require('../../utils/templateEngine');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

function buildVisibilityFilter(actor) {
  if (actor.role === ROLES.ADMIN) return { isDeleted: false };

  const userId = toObjectId(actor._id);
  const managedWebsites = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);

  if (actor.role === ROLES.SALES_MANAGER) {
    return {
      isDeleted: false,
      $or: [
        { createdBy: userId },
        { teamManagerId: userId },
        { assignedUserIds: userId },
        { scope: 'global', isActive: true, availableRoles: ROLES.SALES_MANAGER },
        ...(managedWebsites.length ? [{ scope: 'website', isActive: true, websiteIds: { $in: managedWebsites } }] : []),
      ],
    };
  }

  // SALESPERSON: global active templates available to role, directly assigned, own personal, or manager's team templates
  const or = [
    { scope: 'global', isActive: true, availableRoles: ROLES.SALESPERSON },
    { scope: 'personal', createdBy: userId },
    { assignedUserIds: userId, isActive: true },
  ];
  if (actor.managerId) {
    or.push({ scope: 'team', teamManagerId: toObjectId(actor.managerId), isActive: true, availableRoles: ROLES.SALESPERSON });
  }
  return { isDeleted: false, $or: or };
}

function canEditTemplate(actor, tpl) {
  if (actor.role === ROLES.ADMIN) return true;
  if (actor.role === ROLES.SALES_MANAGER) {
    return tpl.scope === 'team' && (String(tpl.teamManagerId || '') === String(actor._id) || String(tpl.createdBy) === String(actor._id));
  }
  return tpl.scope === 'personal' && String(tpl.createdBy) === String(actor._id);
}

async function listTemplates(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const visibility = buildVisibilityFilter(actor);
  const andConditions = [visibility];

  if (query.category) andConditions.push({ category: query.category });
  if (query.scope) andConditions.push({ scope: query.scope });
  if (query.isActive === 'true') andConditions.push({ isActive: true });
  if (query.isActive === 'false') andConditions.push({ isActive: false });
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ name: rx }, { subject: rx }, { category: rx }] });
  }

  const filter = andConditions.length > 1 ? { $and: andConditions } : visibility;
  const [items, total] = await Promise.all([
    EmailTemplate.find(filter)
      .populate('websiteIds', 'name domain')
      .populate('createdBy', 'name role')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    EmailTemplate.countDocuments(filter),
  ]);

  return {
    items: items.map((t) => ({ ...t, canEdit: canEditTemplate(actor, t) })),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

async function getTemplateById(id, actor) {
  const visibility = buildVisibilityFilter(actor);
  const tpl = await EmailTemplate.findOne({ $and: [{ _id: id }, visibility] })
    .populate('websiteIds', 'name domain')
    .populate('assignedUserIds', 'name email role')
    .populate('createdBy', 'name email role')
    .lean();
  if (!tpl) throw new ApiError(404, 'Email template not found or access denied', null, 'TEMPLATE_NOT_FOUND');
  return { ...tpl, canEdit: canEditTemplate(actor, tpl) };
}

async function createTemplate(payload, actor) {
  const providerDoc = await getRawProviderDoc();
  let scope = payload.scope || 'global';
  let teamManagerId = payload.teamManagerId || null;
  let availableRoles = payload.availableRoles || ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'];
  let websiteIds = payload.websiteIds || [];

  if (actor.role === ROLES.SALES_MANAGER) {
    if (!providerDoc.permissions?.allowManagerTeamTemplates) {
      throw new ApiError(403, 'Admin has disabled team template creation for Sales Managers');
    }
    scope = 'team';
    teamManagerId = actor._id;
    availableRoles = ['SALES_MANAGER', 'SALESPERSON'];
    const allowed = new Set((actor.managedWebsiteIds || []).map(String));
    websiteIds = websiteIds.filter((id) => allowed.has(String(id)));
  } else if (actor.role === ROLES.SALESPERSON) {
    if (!providerDoc.permissions?.allowSalespersonPersonalTemplates) {
      throw new ApiError(403, 'Admin has disabled personal template creation for Salespeople');
    }
    scope = 'personal';
    teamManagerId = null;
    availableRoles = ['SALESPERSON'];
    websiteIds = [];
  }

  const safeHtml = sanitizeEmailHtml(payload.bodyHtml || '');
  const plainText = (payload.bodyText || htmlToPlainText(safeHtml)).trim();
  const variables = extractVariables(`${payload.subject} ${plainText}`);

  const tpl = await EmailTemplate.create({
    name: payload.name,
    category: payload.category || 'Custom',
    scope,
    websiteIds,
    teamManagerId,
    assignedUserIds: actor.role === ROLES.ADMIN ? payload.assignedUserIds || [] : [],
    availableRoles,
    subject: payload.subject,
    bodyHtml: safeHtml,
    bodyText: plainText,
    variables,
    isActive: payload.isActive !== undefined ? payload.isActive : true,
    version: 1,
    versions: [{ version: 1, subject: payload.subject, bodyHtml: safeHtml, bodyText: plainText, updatedBy: actor._id }],
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  await CommunicationAuditLog.create({
    actorId: actor._id,
    actorRole: actor.role,
    action: 'EMAIL_TEMPLATE_CREATED',
    channel: 'email',
    entityType: 'email_template',
    entityId: tpl._id,
    summary: `Created email template "${tpl.name}" (${tpl.scope})`,
  });

  return tpl.toJSON();
}

async function updateTemplate(id, payload, actor) {
  const tpl = await EmailTemplate.findOne({ _id: id, isDeleted: false });
  if (!tpl) throw new ApiError(404, 'Email template not found');
  if (!canEditTemplate(actor, tpl)) {
    throw new ApiError(403, 'You do not have permission to edit this template');
  }

  if (payload.name !== undefined) tpl.name = payload.name;
  if (payload.category !== undefined) tpl.category = payload.category;
  if (payload.isActive !== undefined) tpl.isActive = payload.isActive;
  if (actor.role === ROLES.ADMIN) {
    if (payload.scope !== undefined) tpl.scope = payload.scope;
    if (payload.websiteIds !== undefined) tpl.websiteIds = payload.websiteIds;
    if (payload.teamManagerId !== undefined) tpl.teamManagerId = payload.teamManagerId || null;
    if (payload.assignedUserIds !== undefined) tpl.assignedUserIds = payload.assignedUserIds;
    if (payload.availableRoles !== undefined) tpl.availableRoles = payload.availableRoles;
  }

  let contentChanged = false;
  if (payload.subject !== undefined && payload.subject !== tpl.subject) {
    tpl.subject = payload.subject;
    contentChanged = true;
  }
  if (payload.bodyHtml !== undefined || payload.bodyText !== undefined) {
    const safeHtml = payload.bodyHtml !== undefined ? sanitizeEmailHtml(payload.bodyHtml) : tpl.bodyHtml;
    const plainText = payload.bodyText !== undefined ? payload.bodyText : htmlToPlainText(safeHtml);
    if (safeHtml !== tpl.bodyHtml || plainText !== tpl.bodyText) {
      tpl.bodyHtml = safeHtml;
      tpl.bodyText = plainText;
      contentChanged = true;
    }
  }

  tpl.variables = extractVariables(`${tpl.subject} ${tpl.bodyText}`);
  if (contentChanged) {
    tpl.version = (tpl.version || 1) + 1;
    tpl.versions.push({
      version: tpl.version,
      subject: tpl.subject,
      bodyHtml: tpl.bodyHtml,
      bodyText: tpl.bodyText,
      updatedBy: actor._id,
      updatedAt: new Date(),
    });
    if (tpl.versions.length > 20) tpl.versions = tpl.versions.slice(-20);
  }
  tpl.updatedBy = actor._id;
  await tpl.save();

  await CommunicationAuditLog.create({
    actorId: actor._id,
    actorRole: actor.role,
    action: 'EMAIL_TEMPLATE_UPDATED',
    channel: 'email',
    entityType: 'email_template',
    entityId: tpl._id,
    summary: `Updated email template "${tpl.name}" (v${tpl.version})`,
  });

  return tpl.toJSON();
}

async function duplicateTemplate(id, actor) {
  const source = await getTemplateById(id, actor);
  return createTemplate(
    {
      name: `${source.name} (Copy)`,
      category: source.category,
      scope: actor.role === ROLES.ADMIN ? source.scope : actor.role === ROLES.SALES_MANAGER ? 'team' : 'personal',
      websiteIds: (source.websiteIds || []).map((w) => w._id || w),
      subject: source.subject,
      bodyHtml: source.bodyHtml,
      bodyText: source.bodyText,
      isActive: true,
    },
    actor
  );
}

async function deleteTemplate(id, actor) {
  const tpl = await EmailTemplate.findOne({ _id: id, isDeleted: false });
  if (!tpl) throw new ApiError(404, 'Email template not found');
  if (!canEditTemplate(actor, tpl)) {
    throw new ApiError(403, 'You do not have permission to delete this template');
  }
  tpl.isDeleted = true;
  tpl.isActive = false;
  tpl.deletedAt = new Date();
  await tpl.save();

  await CommunicationAuditLog.create({
    actorId: actor._id,
    actorRole: actor.role,
    action: 'EMAIL_TEMPLATE_DELETED',
    channel: 'email',
    entityType: 'email_template',
    entityId: tpl._id,
    summary: `Archived email template "${tpl.name}"`,
  });
  return { deleted: true };
}

async function previewTemplate(id, body, actor) {
  let subject = body.subject || '';
  let bodyHtml = body.bodyHtml || '';
  let bodyText = body.bodyText || '';
  if (id) {
    const tpl = await getTemplateById(id, actor);
    subject = body.subject ?? tpl.subject;
    bodyHtml = body.bodyHtml ?? tpl.bodyHtml;
    bodyText = body.bodyText ?? tpl.bodyText;
  }

  let lead = null;
  if (body.leadId) {
    lead = await Lead.findById(body.leadId).populate('websiteId').populate('assignedTo', 'name email phone').populate('stageId', 'name').lean();
    if (!lead || !(await canAccessLead(actor, lead))) {
      throw new ApiError(403, 'Access denied to lead');
    }
  }
  const company = await Setting.findOne({ key: 'global' }).lean();
  const context = buildVariableContext({ lead, salesperson: actor, website: lead?.websiteId, company });
  return renderEmailDocument({ subject, bodyHtml, bodyText, context });
}

async function sendTestEmail(id, { to, leadId }, actor) {
  const providerDoc = await getRawProviderDoc();
  if (actor.role === ROLES.SALES_MANAGER && !providerDoc.permissions?.allowManagerTestEmail) {
    throw new ApiError(403, 'Test email sending is disabled for Sales Managers');
  }
  if (actor.role === ROLES.SALESPERSON) {
    throw new ApiError(403, 'Only Admins or permitted Sales Managers can send test emails');
  }

  const emailConfig = await getDecryptedEmailConfig();
  if (!emailConfig.enabled || !emailConfig.smtpHost) {
    throw new ApiError(400, 'Email provider is not enabled or configured yet');
  }

  const rendered = await previewTemplate(id, { leadId }, actor);
  const info = await sendSmtpEmail(emailConfig, {
    to,
    subject: `[TEST] ${rendered.subject}`,
    html: rendered.html,
    text: rendered.text,
  });
  return info;
}

module.exports = {
  buildVisibilityFilter,
  listTemplates,
  getTemplateById,
  createTemplate,
  updateTemplate,
  duplicateTemplate,
  deleteTemplate,
  previewTemplate,
  sendTestEmail,
};
