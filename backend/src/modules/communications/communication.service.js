const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Communication = require('./communication.model');
const CommunicationQueue = require('./communicationQueue.model');
const CommunicationAuditLog = require('./communicationAuditLog.model');
const CommunicationAutomationRule = require('./communicationAutomationRule.model');
const EmailTemplate = require('../email-templates/emailTemplate.model');
const Lead = require('../leads/lead.model');
const Activity = require('../leads/activity.model');
const Setting = require('../settings/setting.model');
const FollowUp = require('../followups/followup.model');
const {
  getRawProviderDoc,
  getDecryptedEmailConfig,
} = require('../communication-providers/communicationProvider.service');
const { sendSmtpEmail } = require('../communication-providers/providers/smtp.provider');
const { buildVisibilityFilter: buildEmailTplFilter } = require('../email-templates/emailTemplate.service');
const { ROLES } = require('../../constants/roles');
const {
  canAccessLead,
  getManagerTeamIds,
  toObjectId,
} = require('../../services/scope.service');
const {
  buildVariableContext,
  renderEmailDocument,
} = require('../../utils/templateEngine');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

function sanitizeCommForRole(comm, role) {
  if (!comm) return comm;
  if (role === ROLES.ADMIN) return comm;
  return {
    ...comm,
    failureReason: comm.failureReasonPublic || (comm.status === 'failed' ? 'Delivery failed. Contact your administrator if this persists.' : ''),
    providerResponseSummary: '',
  };
}

async function buildCommScopeFilter(actor) {
  if (actor.role === ROLES.ADMIN) return {};
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managedWebsites = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return managedWebsites.length
      ? { $or: [{ senderId: { $in: teamIds } }, { websiteId: { $in: managedWebsites } }] }
      : { senderId: { $in: teamIds } };
  }
  return { senderId: toObjectId(actor._id) };
}

async function getLeadWithContext(leadId, actor) {
  const lead = await Lead.findById(leadId)
    .populate('websiteId', 'name domain isActive')
    .populate('assignedTo', 'name email phone role')
    .populate('stageId', 'name slug color')
    .lean();
  if (!lead) throw new ApiError(404, 'Lead not found', null, 'LEAD_NOT_FOUND');
  const allowed = await canAccessLead(actor, lead);
  if (!allowed) throw new ApiError(403, 'You do not have permission to message this lead', null, 'FORBIDDEN');

  const [company, followUp] = await Promise.all([
    Setting.findOne({ key: 'global' }).lean(),
    FollowUp.findOne({ leadId: lead._id, status: 'pending' }).sort({ dueAt: 1 }).lean(),
  ]);

  const context = buildVariableContext({
    lead,
    salesperson: actor,
    website: lead.websiteId,
    company,
    followUp,
  });

  return { lead, context };
}

async function enqueueEmail(payload, actor) {
  const [providerDoc, emailConfig] = await Promise.all([
    getRawProviderDoc(),
    getDecryptedEmailConfig(),
  ]);
  if (!emailConfig.enabled || !emailConfig.smtpHost || !emailConfig.senderEmail) {
    throw new ApiError(
      400,
      'Email provider is not connected yet. Configure SMTP in Admin → Communication Center → Provider Settings.',
      null,
      'EMAIL_NOT_CONFIGURED'
    );
  }

  const { lead, context } = await getLeadWithContext(payload.leadId, actor);
  const recipient = (payload.to || lead.email || '').trim().toLowerCase();
  if (!recipient) {
    throw new ApiError(400, 'This lead does not have a valid email address.', null, 'MISSING_RECIPIENT');
  }

  let template = null;
  if (payload.templateId) {
    const tplFilter = buildEmailTplFilter(actor);
    template = await EmailTemplate.findOne({ $and: [{ _id: payload.templateId }, tplFilter] }).lean();
    if (!template) {
      throw new ApiError(403, 'Selected email template is not available to you.', null, 'TEMPLATE_FORBIDDEN');
    }
  } else {
    if (actor.role === ROLES.SALES_MANAGER && !providerDoc.permissions?.allowManagerCustomMessage) {
      throw new ApiError(403, 'Custom email sending is disabled for Sales Managers.');
    }
    if (actor.role === ROLES.SALESPERSON && !providerDoc.permissions?.allowSalespersonCustomEmail) {
      throw new ApiError(403, 'Custom email sending is disabled. Please select an assigned template.');
    }
  }

  const idempotencyKey =
    (payload.idempotencyKey || '').trim() ||
    `email:${actor._id}:${lead._id}:${crypto.randomUUID()}`;

  const existing = await Communication.findOne({ idempotencyKey }).lean();
  if (existing) {
    return { communication: sanitizeCommForRole(existing, actor.role), duplicate: true };
  }

  const mergedContext =
    payload.extraContext && typeof payload.extraContext === 'object'
      ? { ...context, ...payload.extraContext }
      : context;

  const rendered = renderEmailDocument({
    subject: payload.subject || template?.subject || '',
    bodyHtml: payload.bodyHtml || template?.bodyHtml || '',
    bodyText: payload.bodyText || template?.bodyText || '',
    context: mergedContext,
  });

  if (!rendered.subject) {
    throw new ApiError(400, 'Email subject cannot be empty');
  }

  const comm = await Communication.create({
    leadId: lead._id,
    websiteId: lead.websiteId?._id || lead.websiteId,
    senderId: actor._id,
    channel: 'email',
    direction: 'outbound',
    recipient,
    subject: rendered.subject,
    bodyHtml: rendered.html,
    bodyText: rendered.text,
    previewText: rendered.text.slice(0, 240),
    templateModel: template ? 'EmailTemplate' : null,
    templateId: template?._id || null,
    templateName: template?.name || '',
    status: 'queued',
    provider: providerDoc.email?.provider || 'smtp',
    idempotencyKey,
    attachments: Array.isArray(payload.attachments)
      ? payload.attachments
          .filter((a) => a && a.filename && a.storedPath)
          .map((a) => ({
            filename: a.filename,
            storedPath: a.storedPath,
            contentType: a.contentType || 'application/pdf',
            size: Number(a.size) || 0,
          }))
      : [],
    metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
  });

  await CommunicationQueue.create({
    communicationId: comm._id,
    channel: 'email',
    status: 'pending',
    maxAttempts: providerDoc.retry?.maxAttempts || 3,
    nextAttemptAt: new Date(),
  });

  if (template) {
    await EmailTemplate.updateOne(
      { _id: template._id },
      { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } }
    );
  }

  await Promise.all([
    lead
      ? Activity.create({
          leadId: lead._id,
          websiteId: lead.websiteId?._id || lead.websiteId,
          userId: actor._id,
          type: 'email',
          title: `Email queued: ${rendered.subject}`,
          content: `To: ${recipient}${template ? ` · Template: ${template.name}` : ''}`,
          metadata: { communicationId: comm._id, channel: 'email' },
        })
      : Promise.resolve(),
    CommunicationAuditLog.create({
      actorId: actor._id,
      actorRole: actor.role,
      action: 'EMAIL_QUEUED',
      channel: 'email',
      entityType: 'communication',
      entityId: comm._id,
      summary: `Queued email to ${recipient}`,
    }),
  ]);

  await processQueueItemByCommId(comm._id);
  const fresh = await Communication.findById(comm._id)
    .populate('senderId', 'name email role')
    .populate('leadId', 'name email phone')
    .populate('websiteId', 'name domain')
    .lean();

  return { communication: sanitizeCommForRole(fresh, actor.role), duplicate: false };
}

async function executeQueueJob(job) {
  const comm = await Communication.findById(job.communicationId);
  if (!comm) {
    job.status = 'failed';
    job.lastError = 'Communication record missing';
    await job.save();
    return;
  }

  comm.status = 'processing';
  await comm.save();

  const providerDoc = await getRawProviderDoc();
  const baseDelayMs = (providerDoc.retry?.baseDelaySeconds || 30) * 1000;

  try {
    const emailConfig = await getDecryptedEmailConfig();
    const emailAttachments = [];
    for (const att of comm.attachments || []) {
      if (att.storedPath && fs.existsSync(att.storedPath)) {
        emailAttachments.push({
          filename: att.filename,
          path: path.resolve(att.storedPath),
          contentType: att.contentType || 'application/pdf',
        });
      }
    }
    const result = await sendSmtpEmail(emailConfig, {
      to: comm.recipient,
      subject: comm.subject,
      html: comm.bodyHtml,
      text: comm.bodyText,
      attachments: emailAttachments,
    });

    comm.status = result.status || 'accepted';
    comm.provider = result.provider || comm.provider;
    comm.providerMessageId = result.providerMessageId || null;
    comm.providerResponseSummary = result.summary || '';
    comm.sentAt = new Date();
    comm.failureReason = '';
    comm.failureReasonPublic = '';
    await comm.save();

    job.status = 'completed';
    job.lastError = '';
    await job.save();
  } catch (err) {
    const rawMsg = String(err?.message || 'Send failed').slice(0, 500);
    const pubMsg = String(err?.publicMessage || 'Email failed to send.').slice(0, 300);

    if (err?.uncertain) {
      comm.status = 'uncertain';
      comm.failureReason = rawMsg;
      comm.failureReasonPublic = 'Send outcome is uncertain due to a timeout. Reconcile before retrying to avoid duplicate emails.';
      await comm.save();

      job.status = 'uncertain';
      job.lastError = rawMsg;
      await job.save();
      return;
    }

    comm.retryCount = job.attempts;
    comm.failureReason = rawMsg;
    comm.failureReasonPublic = pubMsg;

    if (err?.retryable && job.attempts < job.maxAttempts) {
      const delay = baseDelayMs * Math.pow(2, Math.max(0, job.attempts - 1));
      comm.status = 'queued';
      await comm.save();

      job.status = 'pending';
      job.lastError = rawMsg;
      job.nextAttemptAt = new Date(Date.now() + delay);
      await job.save();
    } else {
      comm.status = 'failed';
      comm.failedAt = new Date();
      await comm.save();

      job.status = 'failed';
      job.lastError = rawMsg;
      await job.save();
    }
  }
}

async function processQueueItemByCommId(communicationId) {
  const job = await CommunicationQueue.findOneAndUpdate(
    { communicationId, status: 'pending' },
    { $set: { status: 'processing', lockedAt: new Date() }, $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!job) return null;
  await executeQueueJob(job);
  return job;
}

async function processPendingQueue(batchSize = 15) {
  let processed = 0;
  for (let i = 0; i < batchSize; i += 1) {
    const job = await CommunicationQueue.findOneAndUpdate(
      { status: 'pending', nextAttemptAt: { $lte: new Date() } },
      { $set: { status: 'processing', lockedAt: new Date() }, $inc: { attempts: 1 } },
      { returnDocument: 'after', sort: { nextAttemptAt: 1, createdAt: 1 } }
    );
    if (!job) break;
    processed += 1;
    await executeQueueJob(job);
  }
  return { processed };
}

async function enqueueDirectEmail(payload, actor) {
  const [providerDoc, emailConfig] = await Promise.all([
    getRawProviderDoc(),
    getDecryptedEmailConfig(),
  ]);
  if (!emailConfig.enabled || !emailConfig.smtpHost || !emailConfig.senderEmail) {
    throw new ApiError(
      400,
      'Email provider is not connected yet. Configure SMTP in Admin → Communication Center → Provider Settings.',
      null,
      'EMAIL_NOT_CONFIGURED'
    );
  }

  const recipient = String(payload.to || '').trim().toLowerCase();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw new ApiError(400, 'A valid recipient email address is required.', null, 'MISSING_RECIPIENT');
  }
  if (!payload.websiteId) {
    throw new ApiError(400, 'Website scope is required to send a direct email.');
  }

  const idempotencyKey =
    (payload.idempotencyKey || '').trim() ||
    `direct_email:${actor._id}:${crypto.randomUUID()}`;

  const existing = await Communication.findOne({ idempotencyKey }).lean();
  if (existing) {
    return { communication: sanitizeCommForRole(existing, actor.role), duplicate: true };
  }

  const subject = String(payload.subject || '').trim();
  if (!subject) throw new ApiError(400, 'Email subject cannot be empty');

  const bodyHtml = String(payload.bodyHtml || '');
  const bodyText = bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  const comm = await Communication.create({
    leadId: payload.leadId || null,
    websiteId: payload.websiteId,
    senderId: actor._id,
    channel: 'email',
    direction: 'outbound',
    recipient,
    subject,
    bodyHtml,
    bodyText,
    previewText: bodyText.slice(0, 240),
    templateModel: null,
    templateId: null,
    templateName: '',
    status: 'queued',
    provider: providerDoc.email?.provider || 'smtp',
    idempotencyKey,
    attachments: Array.isArray(payload.attachments)
      ? payload.attachments
          .filter((a) => a && a.filename && a.storedPath)
          .map((a) => ({
            filename: a.filename,
            storedPath: a.storedPath,
            contentType: a.contentType || 'application/pdf',
            size: Number(a.size) || 0,
          }))
      : [],
    metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
  });

  await CommunicationQueue.create({
    communicationId: comm._id,
    channel: 'email',
    status: 'pending',
    maxAttempts: providerDoc.retry?.maxAttempts || 3,
    nextAttemptAt: new Date(),
  });

  await CommunicationAuditLog.create({
    actorId: actor._id,
    actorRole: actor.role,
    action: 'DIRECT_EMAIL_QUEUED',
    channel: 'email',
    entityType: 'communication',
    entityId: comm._id,
    summary: `Queued direct client email to ${recipient}`,
  });

  await processQueueItemByCommId(comm._id);
  const fresh = await Communication.findById(comm._id)
    .populate('senderId', 'name email role')
    .populate('websiteId', 'name domain')
    .lean();

  return { communication: sanitizeCommForRole(fresh, actor.role), duplicate: false };
}

async function retryCommunication(id, actor) {
  const comm = await Communication.findById(id);
  if (!comm) throw new ApiError(404, 'Communication record not found');

  if (comm.leadId) {
    const lead = await Lead.findById(comm.leadId);
    if (!lead || !(await canAccessLead(actor, lead))) {
      throw new ApiError(403, 'You do not have permission to retry this email');
    }
  } else if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (!managed.includes(String(comm.websiteId)) && String(comm.senderId) !== String(actor._id)) {
      throw new ApiError(403, 'You do not have permission to retry this email');
    }
  }
  if (actor.role === ROLES.SALESPERSON) {
    throw new ApiError(403, 'Only Admins or Sales Managers can retry failed emails');
  }
  if (comm.status !== 'failed') {
    throw new ApiError(400, `Only failed emails can be retried automatically (current status: ${comm.status}).`);
  }

  comm.status = 'queued';
  comm.failureReason = '';
  comm.failureReasonPublic = '';
  await comm.save();

  await CommunicationQueue.findOneAndUpdate(
    { communicationId: comm._id },
    {
      $set: { status: 'pending', nextAttemptAt: new Date(), lastError: '' },
      $inc: { maxAttempts: 1 },
    },
    { upsert: true, returnDocument: 'after' }
  );

  await processQueueItemByCommId(comm._id);
  const fresh = await Communication.findById(comm._id)
    .populate('senderId', 'name email role')
    .populate('leadId', 'name email phone')
    .populate('websiteId', 'name domain')
    .lean();

  await CommunicationAuditLog.create({
    actorId: actor._id,
    actorRole: actor.role,
    action: 'COMMUNICATION_RETRIED',
    channel: 'email',
    entityType: 'communication',
    entityId: comm._id,
    summary: `Retried failed email to ${comm.recipient}`,
  });

  return sanitizeCommForRole(fresh, actor.role);
}

async function listCommunications(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scopeFilter = await buildCommScopeFilter(actor);
  const andConditions = [{ channel: 'email' }];
  if (Object.keys(scopeFilter).length > 0) andConditions.push(scopeFilter);

  if (query.status) andConditions.push({ status: query.status });
  if (query.websiteId) {
    if (!mongoose.Types.ObjectId.isValid(String(query.websiteId))) throw new ApiError(400, 'Invalid websiteId');
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.senderId) {
    if (!mongoose.Types.ObjectId.isValid(String(query.senderId))) throw new ApiError(400, 'Invalid senderId');
    andConditions.push({ senderId: toObjectId(query.senderId) });
  }
  if (query.leadId) {
    if (!mongoose.Types.ObjectId.isValid(String(query.leadId))) throw new ApiError(400, 'Invalid leadId');
    andConditions.push({ leadId: toObjectId(query.leadId) });
  }
  if (query.templateId) {
    if (!mongoose.Types.ObjectId.isValid(String(query.templateId))) throw new ApiError(400, 'Invalid templateId');
    andConditions.push({ templateId: toObjectId(query.templateId) });
  }
  if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) range.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (query.dateTo.length === 10) end.setHours(23, 59, 59, 999);
      range.$lte = end;
    }
    andConditions.push({ createdAt: range });
  }

  const filter = { $and: andConditions };

  const [items, total] = await Promise.all([
    Communication.find(filter)
      .populate('leadId', 'name email phone stageSlug')
      .populate('websiteId', 'name domain')
      .populate('senderId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Communication.countDocuments(filter),
  ]);

  return {
    items: items.map((c) => sanitizeCommForRole(c, actor.role)),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

async function getLeadTimeline(leadId, actor) {
  const lead = await Lead.findById(leadId);
  if (!lead) throw new ApiError(404, 'Lead not found');
  if (!(await canAccessLead(actor, lead))) {
    throw new ApiError(403, 'Access denied to lead email history');
  }
  const items = await Communication.find({ leadId: lead._id, channel: 'email' })
    .populate('senderId', 'name email role')
    .sort({ createdAt: -1 })
    .lean();
  return items.map((c) => sanitizeCommForRole(c, actor.role));
}

async function getReports(query, actor) {
  const scopeFilter = await buildCommScopeFilter(actor);
  const andConditions = [{ channel: 'email' }];
  if (Object.keys(scopeFilter).length > 0) andConditions.push(scopeFilter);
  if (query.status) andConditions.push({ status: query.status });
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.senderId && mongoose.Types.ObjectId.isValid(String(query.senderId))) {
    andConditions.push({ senderId: toObjectId(query.senderId) });
  }
  if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) range.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (query.dateTo.length === 10) end.setHours(23, 59, 59, 999);
      range.$lte = end;
    }
    andConditions.push({ createdAt: range });
  }
  const match = { $and: andConditions };

  const [totalsAgg, bySender, byWebsite, byTemplate] = await Promise.all([
    Communication.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          acceptedOrSent: { $sum: { $cond: [{ $in: ['$status', ['accepted', 'sent', 'delivered', 'read']] }, 1, 0] } },
          deliveredCount: { $sum: { $cond: [{ $in: ['$status', ['delivered', 'read']] }, 1, 0] } },
          readCount: { $sum: { $cond: [{ $eq: ['$status', 'read'] }, 1, 0] } },
          failedCount: { $sum: { $cond: [{ $in: ['$status', ['failed', 'bounced', 'rejected']] }, 1, 0] } },
          uncertainCount: { $sum: { $cond: [{ $eq: ['$status', 'uncertain'] }, 1, 0] } },
        },
      },
    ]),
    Communication.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$senderId',
          count: { $sum: 1 },
          failedCount: { $sum: { $cond: [{ $in: ['$status', ['failed', 'bounced', 'rejected']] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          userId: '$_id',
          name: { $ifNull: ['$user.name', 'Unknown'] },
          count: 1,
          failedCount: 1,
        },
      },
      { $sort: { count: -1 } },
    ]),
    Communication.aggregate([
      { $match: match },
      { $group: { _id: '$websiteId', count: { $sum: 1 } } },
      { $lookup: { from: 'websites', localField: '_id', foreignField: '_id', as: 'website' } },
      { $unwind: { path: '$website', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, websiteId: '$_id', name: { $ifNull: ['$website.name', 'Unknown'] }, count: 1 } },
      { $sort: { count: -1 } },
    ]),
    Communication.aggregate([
      { $match: { ...match, templateName: { $ne: '' } } },
      { $group: { _id: '$templateName', count: { $sum: 1 } } },
      { $project: { _id: 0, name: '$_id', count: 1 } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
  ]);

  const summary = totalsAgg[0] || {
    total: 0,
    acceptedOrSent: 0,
    deliveredCount: 0,
    readCount: 0,
    failedCount: 0,
    uncertainCount: 0,
  };

  return { summary, bySender, byWebsite, byTemplate };
}

async function listAutomationRules() {
  return CommunicationAutomationRule.find()
    .populate('websiteIds', 'name domain')
    .populate('createdBy', 'name')
    .sort({ createdAt: -1 })
    .lean();
}

async function createAutomationRule(payload, actor) {
  const rule = await CommunicationAutomationRule.create({
    ...payload,
    channel: 'email',
    templateModel: 'EmailTemplate',
    isEnabled: Boolean(payload.isEnabled),
    createdBy: actor._id,
    updatedBy: actor._id,
  });
  return rule.toJSON();
}

async function updateAutomationRule(id, payload, actor) {
  const rule = await CommunicationAutomationRule.findByIdAndUpdate(
    id,
    { $set: { ...payload, updatedBy: actor._id } },
    { returnDocument: 'after' }
  ).lean();
  if (!rule) throw new ApiError(404, 'Automation rule not found');
  return rule;
}

async function deleteAutomationRule(id) {
  await CommunicationAutomationRule.deleteOne({ _id: id });
  return { deleted: true };
}

async function listAuditLogs(query) {
  const { page, limit, skip } = parsePagination(query);
  const [items, total] = await Promise.all([
    CommunicationAuditLog.find()
      .populate('actorId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    CommunicationAuditLog.countDocuments(),
  ]);
  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

module.exports = {
  buildCommScopeFilter,
  enqueueEmail,
  enqueueDirectEmail,
  processQueueItemByCommId,
  processPendingQueue,
  retryCommunication,
  listCommunications,
  getLeadTimeline,
  getReports,
  listAutomationRules,
  createAutomationRule,
  updateAutomationRule,
  deleteAutomationRule,
  listAuditLogs,
};
