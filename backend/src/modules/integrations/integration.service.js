const Lead = require('../leads/lead.model');
const Activity = require('../leads/activity.model');
const StageHistory = require('../leads/stageHistory.model');
const PipelineStage = require('../stages/stage.model');
const Website = require('../websites/website.model');
const Setting = require('../settings/setting.model');
const IntegrationLog = require('./integrationLog.model');
const {
  resolveWebsiteDefaultAssignee,
  recordInitialAssignment,
} = require('../../services/assignment.service');
const { notifyWebsiteManagers } = require('../../services/notification.service');
const { sendNewLeadAlert } = require('../../services/alertMailer.service');
const { normalizePhone } = require('../../utils/crypto');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');

async function getDefaultStage() {
  let stage = await PipelineStage.findOne({ isDefault: true, isActive: true }).sort({ order: 1 }).lean();
  if (!stage) {
    stage = await PipelineStage.findOne({ isActive: true }).sort({ order: 1 }).lean();
  }
  return stage;
}

async function getDuplicateWindowHours(website) {
  if (typeof website.settings?.duplicateWindowHours === 'number') {
    return website.settings.duplicateWindowHours;
  }
  const setting = await Setting.findOne({ key: 'global' }).lean();
  return typeof setting?.duplicateWindowHours === 'number' ? setting.duplicateWindowHours : 24;
}

async function ingestLead({ website, payload, headerIdempotencyKey = null, ipAddress = '' }) {
  const startedAt = Date.now();
  const idempotencyKey = (headerIdempotencyKey || payload.idempotencyKey || '').trim() || null;
  const externalLeadId = (payload.externalLeadId || '').trim() || null;
  const email = (payload.email || '').trim().toLowerCase();
  const normalizedPhone = normalizePhone(payload.phone);

  // 1. Idempotency check (strict retry-safety)
  if (idempotencyKey) {
    const existingByKey = await Lead.findOne({ websiteId: website._id, idempotencyKey }).lean();
    if (existingByKey) {
      await IntegrationLog.create({
        websiteId: website._id,
        leadId: existingByKey._id,
        status: 'idempotent',
        statusCode: 200,
        externalLeadId: externalLeadId || '',
        idempotencyKey,
        message: 'Idempotent retry returned existing lead',
        ipAddress,
        durationMs: Date.now() - startedAt,
      });
      return { statusCode: 200, idempotent: true, duplicate: true, lead: existingByKey };
    }
  }

  // 2. External lead ID check scoped strictly to authenticated website
  if (externalLeadId) {
    const existingByExt = await Lead.findOne({ websiteId: website._id, externalLeadId }).lean();
    if (existingByExt) {
      await IntegrationLog.create({
        websiteId: website._id,
        leadId: existingByExt._id,
        status: 'idempotent',
        statusCode: 200,
        externalLeadId,
        idempotencyKey: idempotencyKey || '',
        message: 'External lead ID already ingested for this website',
        ipAddress,
        durationMs: Date.now() - startedAt,
      });
      return { statusCode: 200, idempotent: true, duplicate: true, lead: existingByExt };
    }
  }

  // 3. Duplicate submission detection (same email or phone on same website within configured window)
  const windowHours = await getDuplicateWindowHours(website);
  if (windowHours > 0 && (email || normalizedPhone)) {
    const since = new Date(Date.now() - windowHours * 60 * 60 * 1000);
    const contactMatch = [];
    if (email) contactMatch.push({ email });
    if (normalizedPhone) contactMatch.push({ normalizedPhone });

    const duplicateLead = await Lead.findOne({
      websiteId: website._id,
      createdAt: { $gte: since },
      $or: contactMatch,
    })
      .sort({ createdAt: -1 })
      .lean();

    if (duplicateLead) {
      await IntegrationLog.create({
        websiteId: website._id,
        leadId: duplicateLead._id,
        status: 'duplicate',
        statusCode: 200,
        externalLeadId: externalLeadId || '',
        idempotencyKey: idempotencyKey || '',
        message: `Duplicate submission detected within ${windowHours}h window`,
        ipAddress,
        durationMs: Date.now() - startedAt,
      });
      return { statusCode: 200, idempotent: false, duplicate: true, lead: duplicateLead };
    }
  }

  // 4. Resolve default salesperson (NO round-robin; deactivated/missing -> unassigned)
  const assignedUser = await resolveWebsiteDefaultAssignee(website);
  const defaultStage = await getDefaultStage();

  // 5. Persist lead strictly under the authenticated website._id (never trusting body websiteId)
  // Catch concurrent duplicate-key race on idempotencyKey / externalLeadId and return idempotent 200.
  let lead;
  try {
    lead = await Lead.create({
      websiteId: website._id,
      name: payload.name,
      email,
      phone: payload.phone || '',
      normalizedPhone,
      message: payload.message || '',
      source: payload.source || 'website_form',
      formName: payload.formName || '',
      pageUrl: payload.pageUrl || '',
      externalLeadId,
      idempotencyKey,
      campaign: {
        name: payload.campaign?.name || '',
        id: payload.campaign?.id || '',
        adSet: payload.campaign?.adSet || '',
        adName: payload.campaign?.adName || '',
      },
      utm: {
        source: payload.utm?.source || '',
        medium: payload.utm?.medium || '',
        campaign: payload.utm?.campaign || '',
        term: payload.utm?.term || '',
        content: payload.utm?.content || '',
      },
      metadata: payload.metadata || {},
      assignedTo: assignedUser?._id || null,
      assignmentSource: assignedUser ? 'website_default' : 'unassigned',
      stageId: defaultStage?._id || null,
      stageSlug: defaultStage?.slug || 'new',
      origin: 'integration',
      lastActivityAt: new Date(),
    });
  } catch (err) {
    if (err.code === 11000 && (idempotencyKey || externalLeadId)) {
      const or = [];
      if (idempotencyKey) or.push({ idempotencyKey });
      if (externalLeadId) or.push({ externalLeadId });
      const raced = await Lead.findOne({ websiteId: website._id, $or: or }).lean();
      if (raced) {
        await IntegrationLog.create({
          websiteId: website._id,
          leadId: raced._id,
          status: 'idempotent',
          statusCode: 200,
          externalLeadId: externalLeadId || '',
          idempotencyKey: idempotencyKey || '',
          message: 'Concurrent idempotent retry resolved to existing lead',
          ipAddress,
          durationMs: Date.now() - startedAt,
        });
        return { statusCode: 200, idempotent: true, duplicate: true, lead: raced };
      }
    }
    throw err;
  }

  // 6. Update website health status
  await Website.updateOne(
    { _id: website._id },
    { $set: { integrationStatus: 'connected', lastLeadReceivedAt: new Date() } }
  );

  // 7. History, activity, notifications, integration log
  await Promise.all([
    recordInitialAssignment({
      lead,
      assignedUser,
      assignmentType: 'website_default',
      assignedBy: null,
      reason: assignedUser
        ? `Auto-assigned to ${assignedUser.name} via website default configuration`
        : `No active default salesperson configured for ${website.name}`,
    }),
    StageHistory.create({
      leadId: lead._id,
      fromStageId: null,
      fromStageName: '',
      toStageId: defaultStage?._id || null,
      toStageName: defaultStage?.name || 'New',
      changedBy: null,
    }),
    Activity.create({
      leadId: lead._id,
      websiteId: website._id,
      userId: null,
      type: 'lead_created',
      title: `Lead received from ${website.name}`,
      content: payload.message || `Source: ${payload.source || 'website_form'}`,
      metadata: { origin: 'integration', formName: payload.formName || '' },
    }),
    notifyWebsiteManagers({
      websiteId: website._id,
      type: 'new_lead',
      title: `New lead on ${website.name}`,
      message: `${lead.name} submitted an inquiry.`,
      entityType: 'lead',
      entityId: lead._id,
    }),
    IntegrationLog.create({
      websiteId: website._id,
      leadId: lead._id,
      status: 'success',
      statusCode: 201,
      externalLeadId: externalLeadId || '',
      idempotencyKey: idempotencyKey || '',
      message: assignedUser
        ? `Lead captured and assigned to ${assignedUser.name}`
        : 'Lead captured as unassigned',
      ipAddress,
      durationMs: Date.now() - startedAt,
    }),
  ]);

  sendNewLeadAlert({
    lead,
    websiteName: website.name,
    assignedUserName: assignedUser?.name || '',
    origin: 'integration',
  });

  return { statusCode: 201, idempotent: false, duplicate: false, lead: lead.toJSON() };
}

async function listIntegrationLogs(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.websiteId) filter.websiteId = query.websiteId;
  if (query.status) filter.status = query.status;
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
    if (Object.keys(range).length > 0) filter.createdAt = range;
  }
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ message: rx }, { externalLeadId: rx }, { ipAddress: rx }];
  }

  const [items, total] = await Promise.all([
    IntegrationLog.find(filter)
      .populate('websiteId', 'name domain')
      .populate('leadId', 'name email stageSlug')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    IntegrationLog.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

module.exports = { ingestLead, listIntegrationLogs };
