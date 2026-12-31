const mongoose = require('mongoose');
const Deal = require('./deal.model');
const DealStage = require('./dealStage.model');
const DealActivity = require('./dealActivity.model');
const Proposal = require('../proposals/proposal.model');
const Lead = require('../leads/lead.model');
const Client = require('../clients/client.model');
const User = require('../users/user.model');
const Website = require('../websites/website.model');
const { ROLES } = require('../../constants/roles');
const { PERMISSIONS } = require('../../constants/permissions');
const { hasEffectivePermission } = require('../roles-permissions/rolePermission.service');
const { getManagerTeamIds, toObjectId, canAccessLead } = require('../../services/scope.service');
const { recordAudit } = require('../../services/audit.service');
const { createNotification, notifyAdmins } = require('../../services/notification.service');
const { nextSequenceNumber } = require('../../utils/counter');
const { toScaled, fromScaled } = require('../../utils/money');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

const DEFAULT_DEAL_STAGES = [
  { name: 'New', slug: 'new', order: 0, probability: 10, color: '#6366F1', isWon: false, isLost: false },
  { name: 'Qualified', slug: 'qualified', order: 1, probability: 25, color: '#3B82F6', isWon: false, isLost: false },
  { name: 'Proposal Sent', slug: 'proposal-sent', order: 2, probability: 50, color: '#8B5CF6', isWon: false, isLost: false },
  { name: 'Negotiation', slug: 'negotiation', order: 3, probability: 75, color: '#F59E0B', isWon: false, isLost: false },
  { name: 'Follow-up', slug: 'follow-up', order: 4, probability: 60, color: '#06B6D4', isWon: false, isLost: false },
  { name: 'Won', slug: 'won', order: 5, probability: 100, color: '#10B981', isWon: true, isLost: false },
  { name: 'Lost', slug: 'lost', order: 6, probability: 0, color: '#EF4444', isWon: false, isLost: true },
];

function computeWeightedValue(value, probability) {
  const valScaled = toScaled(value ?? 0, 'value');
  const probScaled = toScaled(probability ?? 0, 'probability');
  const raw = (valScaled * probScaled) / 1000000n;
  return fromScaled(raw, 2);
}

function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'stage';
}

async function ensureDefaultDealStages() {
  const count = await DealStage.countDocuments();
  if (count === 0) {
    try {
      await DealStage.insertMany(DEFAULT_DEAL_STAGES, { ordered: false });
    } catch {
      // ignore concurrent duplicate insert
    }
  }
  return DealStage.find({ isActive: true }).sort({ order: 1, createdAt: 1 }).lean();
}

async function listStages(includeInactive = false) {
  await ensureDefaultDealStages();
  const filter = includeInactive ? {} : { isActive: true };
  return DealStage.find(filter).sort({ order: 1, createdAt: 1 }).lean();
}

async function createStage(payload, actor) {
  const slug = slugify(payload.name);
  const exists = await DealStage.findOne({ slug }).lean();
  if (exists) throw new ApiError(409, `A deal stage named "${payload.name}" already exists`);
  const maxStage = await DealStage.findOne().sort({ order: -1 }).lean();
  const stage = await DealStage.create({
    name: payload.name,
    slug,
    order: payload.order ?? ((maxStage?.order ?? 0) + 1),
    probability: payload.isWon ? 100 : payload.isLost ? 0 : (payload.probability ?? 20),
    color: payload.color || '#6366F1',
    isWon: Boolean(payload.isWon),
    isLost: Boolean(payload.isLost),
    isActive: true,
  });
  await recordAudit({ actor, action: 'DEAL_STAGE_CREATED', entityType: 'deal_stage', entityId: stage._id, summary: `Created deal stage: ${stage.name}` });
  return stage.toJSON();
}

async function updateStage(id, payload, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid stage ID');
  const stage = await DealStage.findById(id);
  if (!stage) throw new ApiError(404, 'Deal stage not found');
  if (payload.name !== undefined) stage.name = payload.name;
  if (payload.probability !== undefined) stage.probability = stage.isWon ? 100 : stage.isLost ? 0 : payload.probability;
  if (payload.color !== undefined) stage.color = payload.color;
  if (payload.order !== undefined) stage.order = payload.order;
  if (payload.isActive !== undefined && !stage.isWon && !stage.isLost) stage.isActive = payload.isActive;
  await stage.save();
  await recordAudit({ actor, action: 'DEAL_STAGE_UPDATED', entityType: 'deal_stage', entityId: stage._id, summary: `Updated deal stage: ${stage.name}` });
  return stage.toJSON();
}

async function buildDealScopeFilter(actor) {
  if (!actor) return { _id: null };
  if (actor.role === ROLES.ADMIN) return { isDeleted: false };
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return {
      isDeleted: false,
      $or: [
        { ownerId: { $in: teamIds } },
        { teamManagerId: toObjectId(actor._id) },
        ...(managed.length ? [{ websiteId: { $in: managed } }] : []),
      ],
    };
  }
  return { isDeleted: false, ownerId: toObjectId(actor._id) };
}

async function canAccessDeal(actor, deal) {
  if (!actor || !deal) return false;
  if (actor.role === ROLES.ADMIN) return true;
  const ownerId = String(deal.ownerId?._id || deal.ownerId || '');
  if (actor.role === ROLES.SALESPERSON) return ownerId === String(actor._id);
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (managed.includes(String(deal.websiteId?._id || deal.websiteId))) return true;
    if (deal.teamManagerId && String(deal.teamManagerId._id || deal.teamManagerId) === String(actor._id)) return true;
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    return teamIds.includes(ownerId);
  }
  return false;
}

async function logDealActivity({ dealId, websiteId, actor = null, action, summary, metadata = {} }) {
  await DealActivity.create({
    dealId,
    websiteId,
    actorId: actor?._id || null,
    actorName: actor?.name || 'System',
    action,
    summary,
    metadata,
  });
}

async function listDeals(query, actor) {
  await ensureDefaultDealStages();
  const { page, limit, skip } = parsePagination(query);
  const scope = await buildDealScopeFilter(actor);
  const andConditions = [scope];

  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.ownerId && mongoose.Types.ObjectId.isValid(String(query.ownerId))) {
    andConditions.push({ ownerId: toObjectId(query.ownerId) });
  }
  if (query.stageSlug) andConditions.push({ stageSlug: String(query.stageSlug).toLowerCase() });
  if (query.currency) andConditions.push({ currency: String(query.currency).toUpperCase() });
  if (query.clientId && mongoose.Types.ObjectId.isValid(String(query.clientId))) {
    andConditions.push({ clientId: toObjectId(query.clientId) });
  }
  if (query.teamManagerId && mongoose.Types.ObjectId.isValid(String(query.teamManagerId))) {
    andConditions.push({ teamManagerId: toObjectId(query.teamManagerId) });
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
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    const matchingClients = await Client.find({ name: rx }).select('_id').lean();
    andConditions.push({
      $or: [
        { title: rx },
        { dealNumber: rx },
        ...(matchingClients.length ? [{ clientId: { $in: matchingClients.map((c) => c._id) } }] : []),
      ],
    });
  }

  const filter = andConditions.length > 1 ? { $and: andConditions } : scope;
  const sortMap = {
    newest: { createdAt: -1 },
    value_desc: { value: -1 },
    value_asc: { value: 1 },
    close_asc: { expectedCloseDate: 1 },
  };
  const sort = sortMap[query.sort] || { createdAt: -1 };

  const [items, total] = await Promise.all([
    Deal.find(filter)
      .populate('clientId', 'name companyName email status')
      .populate('leadId', 'name email phone')
      .populate('proposalId', 'proposalNumber title status grandTotal currency')
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email role')
      .populate('stageId', 'name slug color probability isWon isLost')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Deal.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getDealById(id, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid deal ID');
  const deal = await Deal.findOne({ _id: id, isDeleted: false })
    .populate('clientId', 'name companyName email phone status onboardingStatus')
    .populate('leadId', 'name email phone stageSlug')
    .populate('proposalId', 'proposalNumber title status grandTotal currency acceptedVersion')
    .populate('quotationId', 'quotationNumber title status grandTotal currency')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role managerId')
    .populate('stageId', 'name slug color probability isWon isLost')
    .lean();
  if (!deal) throw new ApiError(404, 'Deal not found');
  if (!(await canAccessDeal(actor, deal))) throw new ApiError(403, 'Access denied to this deal');

  const activities = await DealActivity.find({ dealId: deal._id })
    .populate('actorId', 'name role')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  // Compute linked invoice summary when user has invoices.view permission
  let invoiceSummary = null;
  const canViewInvoices = await hasEffectivePermission(actor.role, PERMISSIONS.INVOICES_VIEW);
  if (canViewInvoices) {
    const Invoice = require('../invoices/invoice.model');
    const invoices = await Invoice.find({ dealId: deal._id })
      .select('invoiceNumber status grandTotal amountPaid balanceDue creditTotal currency issueDate dueDate')
      .sort({ createdAt: -1 })
      .lean();
    let invoicedScaled = 0n;
    for (const inv of invoices) {
      if (inv.status !== 'cancelled' && inv.currency === deal.currency) {
        invoicedScaled += toScaled(inv.grandTotal, 'grandTotal');
      }
    }
    const saleScaled = toScaled(deal.value || 0, 'value');
    const remScaled = saleScaled > invoicedScaled ? saleScaled - invoicedScaled : 0n;
    invoiceSummary = {
      saleValue: fromScaled(saleScaled, 2),
      currency: deal.currency,
      totalInvoiced: fromScaled(invoicedScaled, 2),
      remainingUninvoiced: fromScaled(remScaled, 2),
      invoiceCount: invoices.filter((i) => i.status !== 'cancelled').length,
      invoices,
    };
  }

  return { deal, activities, invoiceSummary };
}

async function createDeal(payload, actor) {
  const stages = await ensureDefaultDealStages();
  let stage = payload.stageId
    ? await DealStage.findById(payload.stageId).lean()
    : stages.find((s) => !s.isWon && !s.isLost) || stages[0];
  if (!stage) throw new ApiError(400, 'Invalid deal stage');
  if (stage.isWon || stage.isLost) {
    throw new ApiError(400, 'New deals cannot start directly in a terminal Won/Lost stage');
  }

  let websiteId = payload.websiteId || null;
  let ownerId = payload.ownerId || actor._id;
  let clientId = payload.clientId || null;
  let leadId = payload.leadId || null;
  let proposalId = payload.proposalId || null;
  let quotationId = payload.quotationId || null;

  if (proposalId) {
    const prop = await Proposal.findOne({ _id: proposalId, isDeleted: false }).lean();
    if (!prop) throw new ApiError(404, 'Related proposal not found');
    if (actor.role === ROLES.SALESPERSON && String(prop.ownerId) !== String(actor._id)) {
      throw new ApiError(403, 'You do not have access to this proposal');
    }
    if (actor.role === ROLES.SALES_MANAGER) {
      const managed = (actor.managedWebsiteIds || []).map(String);
      const teamIds = (await getManagerTeamIds(actor._id)).map(String);
      if (!managed.includes(String(prop.websiteId)) && !teamIds.includes(String(prop.ownerId))) {
        throw new ApiError(403, 'Proposal is outside your authorized team/website scope');
      }
    }
    websiteId = prop.websiteId;
    leadId = leadId || prop.leadId;
    clientId = clientId || prop.clientId;
    quotationId = quotationId || prop.sourceQuotationId;
    if (!payload.ownerId && actor.role !== ROLES.SALESPERSON) ownerId = prop.ownerId;
  } else if (clientId) {
    const client = await Client.findById(clientId).lean();
    if (!client) throw new ApiError(404, 'Related client not found');
    if (actor.role === ROLES.SALESPERSON && String(client.ownerId) !== String(actor._id)) {
      throw new ApiError(403, 'You do not have access to this client');
    }
    if (actor.role === ROLES.SALES_MANAGER) {
      const managed = (actor.managedWebsiteIds || []).map(String);
      const teamIds = (await getManagerTeamIds(actor._id)).map(String);
      if (!managed.includes(String(client.websiteId)) && !teamIds.includes(String(client.ownerId))) {
        throw new ApiError(403, 'Client is outside your authorized team/website scope');
      }
    }
    websiteId = client.websiteId;
    leadId = leadId || client.leadId;
    if (!payload.ownerId && actor.role !== ROLES.SALESPERSON && client.ownerId) ownerId = client.ownerId;
  } else if (leadId) {
    const lead = await Lead.findById(leadId).lean();
    if (!lead) throw new ApiError(404, 'Related lead not found');
    if (!(await canAccessLead(actor, lead))) throw new ApiError(403, 'Access denied to related lead');
    websiteId = lead.websiteId;
    if (!payload.ownerId && actor.role !== ROLES.SALESPERSON && lead.assignedTo) ownerId = lead.assignedTo;
  }

  if (!websiteId) throw new ApiError(400, 'A website, client, lead, or proposal is required to create a deal');
  const website = await Website.findById(websiteId).lean();
  if (!website) throw new ApiError(404, 'Website not found');

  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    if (!managed.includes(String(websiteId)) && !teamIds.includes(String(ownerId))) {
      throw new ApiError(403, 'You can only create deals inside your authorized team/website scope');
    }
  } else if (actor.role === ROLES.SALESPERSON) {
    ownerId = actor._id;
  }

  const owner = await User.findById(ownerId).select('_id managerId isActive').lean();
  if (!owner || !owner.isActive) throw new ApiError(400, 'Assigned deal owner must be an active user');

  const numericValue = fromScaled(toScaled(payload.value, 'value'), 2);
  const probability = payload.probability ?? stage.probability;
  const weightedValue = computeWeightedValue(numericValue, probability);
  const dealNumber = await nextSequenceNumber('DEAL', { pad: 4 });

  const deal = await Deal.create({
    dealNumber,
    title: payload.title,
    clientId,
    leadId,
    proposalId,
    quotationId,
    websiteId,
    ownerId: owner._id,
    teamManagerId: owner.managerId || null,
    stageId: stage._id,
    stageSlug: stage.slug,
    value: numericValue,
    currency: String(payload.currency || 'USD').toUpperCase(),
    probability,
    weightedValue,
    expectedCloseDate: payload.expectedCloseDate ? new Date(payload.expectedCloseDate) : null,
    competitor: payload.competitor || '',
    negotiationNotes: payload.negotiationNotes || '',
    source: payload.source || (proposalId ? 'accepted_proposal' : 'manual'),
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  await Promise.all([
    logDealActivity({
      dealId: deal._id,
      websiteId: deal.websiteId,
      actor,
      action: 'deal_created',
      summary: `Deal ${dealNumber} created (${deal.currency} ${deal.value})`,
      metadata: { proposalId, clientId, leadId },
    }),
    recordAudit({
      actor,
      action: 'DEAL_CREATED',
      entityType: 'deal',
      entityId: deal._id,
      summary: `Created deal ${dealNumber}: ${deal.title}`,
    }),
  ]);

  return deal.toJSON();
}

/**
 * Controlled Phase 3 -> Phase 4 integration:
 * Creates a deal from an ACCEPTED proposal idempotently.
 * - Does NOT auto-close the deal as Won.
 * - Does NOT modify Phase 3 proposal acceptance or client conversion logic.
 * - Does NOT activate client onboarding.
 */
async function createDealFromProposal(proposalId, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(proposalId))) throw new ApiError(400, 'Invalid proposal ID');
  const proposal = await Proposal.findOne({ _id: proposalId, isDeleted: false }).lean();
  if (!proposal) throw new ApiError(404, 'Proposal not found');

  if (proposal.status !== 'accepted') {
    throw new ApiError(400, 'Only accepted proposals can be converted into a deal', null, 'PROPOSAL_NOT_ACCEPTED');
  }

  // Scope verification
  if (actor.role === ROLES.SALESPERSON && String(proposal.ownerId) !== String(actor._id)) {
    throw new ApiError(403, 'You do not have access to convert this proposal');
  }
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    if (!managed.includes(String(proposal.websiteId)) && !teamIds.includes(String(proposal.ownerId))) {
      throw new ApiError(403, 'Proposal is outside your authorized scope');
    }
  }

  const idemKey = `proposal:${proposal._id}`;
  const existing = await Deal.findOne({ sourceIdempotencyKey: idemKey, isDeleted: false }).lean();
  if (existing) {
    return { deal: existing, duplicate: true };
  }

  const stages = await ensureDefaultDealStages();
  const initialStage =
    stages.find((s) => s.slug === 'negotiation') ||
    stages.find((s) => !s.isWon && !s.isLost) ||
    stages[0];

  const owner = await User.findById(proposal.ownerId).select('_id managerId isActive').lean();
  const ownerId = owner?.isActive ? owner._id : actor._id;
  const dealNumber = await nextSequenceNumber('DEAL', { pad: 4 });
  const numericValue = fromScaled(toScaled(proposal.grandTotal, 'value'), 2);
  const probability = initialStage.probability;
  const weightedValue = computeWeightedValue(numericValue, probability);

  try {
    const deal = await Deal.create({
      dealNumber,
      title: proposal.title,
      clientId: proposal.clientId || null,
      leadId: proposal.leadId || null,
      proposalId: proposal._id,
      quotationId: proposal.sourceQuotationId || null,
      websiteId: proposal.websiteId,
      ownerId,
      teamManagerId: owner?.managerId || null,
      stageId: initialStage._id,
      stageSlug: initialStage.slug,
      value: numericValue,
      currency: proposal.currency || 'USD',
      probability,
      weightedValue,
      source: 'accepted_proposal',
      sourceIdempotencyKey: idemKey,
      createdBy: actor._id,
      updatedBy: actor._id,
    });

    await Promise.all([
      logDealActivity({
        dealId: deal._id,
        websiteId: deal.websiteId,
        actor,
        action: 'proposal_linked',
        summary: `Deal created from accepted proposal ${proposal.proposalNumber} (v${proposal.acceptedVersion || proposal.currentVersion})`,
        metadata: { proposalId: proposal._id, proposalNumber: proposal.proposalNumber },
      }),
      recordAudit({
        actor,
        action: 'DEAL_CREATED_FROM_PROPOSAL',
        entityType: 'deal',
        entityId: deal._id,
        summary: `Converted accepted proposal ${proposal.proposalNumber} into deal ${dealNumber}`,
      }),
    ]);

    return { deal: deal.toJSON(), duplicate: false };
  } catch (err) {
    if (err?.code === 11000) {
      const raceExisting = await Deal.findOne({ sourceIdempotencyKey: idemKey, isDeleted: false }).lean();
      if (raceExisting) return { deal: raceExisting, duplicate: true };
    }
    throw err;
  }
}

async function updateDeal(id, payload, actor) {
  const deal = await Deal.findOne({ _id: id, isDeleted: false });
  if (!deal) throw new ApiError(404, 'Deal not found');
  if (!(await canAccessDeal(actor, deal))) throw new ApiError(403, 'Access denied');

  const changes = [];
  if (payload.title !== undefined && payload.title !== deal.title) {
    deal.title = payload.title;
    changes.push('title');
  }
  if (payload.value !== undefined) {
    deal.value = fromScaled(toScaled(payload.value, 'value'), 2);
    changes.push('value');
  }
  if (payload.currency !== undefined) deal.currency = String(payload.currency).toUpperCase();
  if (payload.probability !== undefined) deal.probability = payload.probability;
  if (payload.expectedCloseDate !== undefined) {
    const oldStr = deal.expectedCloseDate ? new Date(deal.expectedCloseDate).toISOString().slice(0, 10) : '';
    const newStr = payload.expectedCloseDate ? String(payload.expectedCloseDate).slice(0, 10) : '';
    deal.expectedCloseDate = payload.expectedCloseDate ? new Date(payload.expectedCloseDate) : null;
    if (oldStr !== newStr) {
      await logDealActivity({
        dealId: deal._id,
        websiteId: deal.websiteId,
        actor,
        action: 'close_date_changed',
        summary: `Expected close date updated: ${oldStr || 'none'} → ${newStr || 'none'}`,
      });
    }
  }
  if (payload.competitor !== undefined) deal.competitor = payload.competitor;
  if (payload.negotiationNotes !== undefined) deal.negotiationNotes = payload.negotiationNotes;
  if (payload.source !== undefined) deal.source = payload.source;

  deal.weightedValue = computeWeightedValue(deal.value, deal.probability);
  deal.updatedBy = actor._id;
  await deal.save();

  if (changes.length > 0) {
    await logDealActivity({
      dealId: deal._id,
      websiteId: deal.websiteId,
      actor,
      action: 'deal_updated',
      summary: `Updated deal fields: ${changes.join(', ')}`,
    });
  }

  return deal.toJSON();
}

async function changeDealStage(id, payload, actor) {
  const deal = await Deal.findOne({ _id: id, isDeleted: false }).populate('stageId');
  if (!deal) throw new ApiError(404, 'Deal not found');
  if (!(await canAccessDeal(actor, deal))) throw new ApiError(403, 'Access denied');

  const currentStage = deal.stageId;
  if (currentStage?.isWon || currentStage?.isLost) {
    throw new ApiError(
      400,
      `Deal is in terminal stage "${currentStage.name}". Use the controlled reopen workflow to move it back.`,
      null,
      'TERMINAL_STAGE_LOCKED'
    );
  }

  const targetStage = await DealStage.findById(payload.stageId);
  if (!targetStage || !targetStage.isActive) throw new ApiError(404, 'Target deal stage not found');

  if (targetStage.isWon) {
    if (!(await hasEffectivePermission(actor.role, PERMISSIONS.DEALS_MARK_WON))) {
      throw new ApiError(403, 'You do not have permission to mark deals as Won');
    }
    deal.wonAt = new Date();
    deal.lostAt = null;
    deal.lostReason = '';
  } else if (targetStage.isLost) {
    if (!(await hasEffectivePermission(actor.role, PERMISSIONS.DEALS_MARK_LOST))) {
      throw new ApiError(403, 'You do not have permission to mark deals as Lost');
    }
    if (!String(payload.lostReason || '').trim()) {
      throw new ApiError(400, 'A lost reason is mandatory when marking a deal as Lost', null, 'LOST_REASON_REQUIRED');
    }
    deal.lostAt = new Date();
    deal.wonAt = null;
    deal.lostReason = String(payload.lostReason).trim();
  } else {
    if (!(await hasEffectivePermission(actor.role, PERMISSIONS.DEALS_CHANGE_STAGE))) {
      throw new ApiError(403, 'You do not have permission to change deal stages');
    }
  }

  const prevName = currentStage?.name || deal.stageSlug;
  deal.stageId = targetStage._id;
  deal.stageSlug = targetStage.slug;
  deal.probability = targetStage.probability;
  deal.weightedValue = computeWeightedValue(deal.value, targetStage.probability);
  deal.updatedBy = actor._id;
  await deal.save();

  const action = targetStage.isWon ? 'deal_won' : targetStage.isLost ? 'deal_lost' : 'stage_changed';
  await Promise.all([
    logDealActivity({
      dealId: deal._id,
      websiteId: deal.websiteId,
      actor,
      action,
      summary: `Stage changed: ${prevName} → ${targetStage.name}${deal.lostReason ? ` (${deal.lostReason})` : ''}`,
      metadata: { from: prevName, to: targetStage.name, note: payload.note || '' },
    }),
    recordAudit({
      actor,
      action: action.toUpperCase(),
      entityType: 'deal',
      entityId: deal._id,
      summary: `${deal.dealNumber}: ${prevName} → ${targetStage.name}`,
    }),
    notifyAdmins({
      type: 'stage_changed',
      title: targetStage.isWon ? `Deal Won: ${deal.dealNumber}` : targetStage.isLost ? `Deal Lost: ${deal.dealNumber}` : `Deal stage: ${targetStage.name}`,
      message: `${deal.title} (${deal.currency || 'INR'} ${deal.value || 0}) moved to ${targetStage.name} by ${actor.name || 'team member'}`,
      entityType: 'deal',
      entityId: deal._id,
      excludeUserIds: [actor._id],
    }),
  ]);

  return deal.toJSON();
}

async function reopenDeal(id, payload, actor) {
  const deal = await Deal.findOne({ _id: id, isDeleted: false }).populate('stageId');
  if (!deal) throw new ApiError(404, 'Deal not found');
  if (!(await canAccessDeal(actor, deal))) throw new ApiError(403, 'Access denied');

  if (!deal.stageId?.isWon && !deal.stageId?.isLost) {
    throw new ApiError(400, 'Only Won or Lost deals can be reopened');
  }
  const targetStage = await DealStage.findById(payload.stageId);
  if (!targetStage || !targetStage.isActive || targetStage.isWon || targetStage.isLost) {
    throw new ApiError(400, 'Target stage must be an active non-terminal stage');
  }

  const prevName = deal.stageId.name;
  deal.stageId = targetStage._id;
  deal.stageSlug = targetStage.slug;
  deal.probability = targetStage.probability;
  deal.weightedValue = computeWeightedValue(deal.value, targetStage.probability);
  deal.wonAt = null;
  deal.lostAt = null;
  deal.reopenedAt = new Date();
  deal.updatedBy = actor._id;
  await deal.save();

  await Promise.all([
    logDealActivity({
      dealId: deal._id,
      websiteId: deal.websiteId,
      actor,
      action: 'deal_reopened',
      summary: `Reopened from ${prevName} to ${targetStage.name}: ${payload.reason}`,
    }),
    recordAudit({
      actor,
      action: 'DEAL_REOPENED',
      entityType: 'deal',
      entityId: deal._id,
      summary: `Reopened ${deal.dealNumber}: ${payload.reason}`,
    }),
  ]);

  return deal.toJSON();
}

async function assignDeal(id, ownerId, actor) {
  const deal = await Deal.findOne({ _id: id, isDeleted: false });
  if (!deal) throw new ApiError(404, 'Deal not found');
  if (!(await canAccessDeal(actor, deal))) throw new ApiError(403, 'Access denied');

  const newOwner = await User.findById(ownerId).select('_id name role managerId isActive').lean();
  if (!newOwner || !newOwner.isActive) throw new ApiError(400, 'Target owner must be an active user');

  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    if (!teamIds.includes(String(newOwner._id))) {
      throw new ApiError(403, 'Managers can only assign deals within their own team');
    }
  }

  deal.ownerId = newOwner._id;
  deal.teamManagerId = newOwner.managerId || null;
  deal.updatedBy = actor._id;
  await deal.save();

  await Promise.all([
    logDealActivity({
      dealId: deal._id,
      websiteId: deal.websiteId,
      actor,
      action: 'owner_reassigned',
      summary: `Deal reassigned to ${newOwner.name}`,
    }),
    createNotification({
      userId: newOwner._id,
      type: 'lead_assigned',
      title: 'Deal assigned to you',
      message: `${deal.dealNumber} — ${deal.title}`,
      entityType: 'deal',
      entityId: deal._id,
    }),
    recordAudit({
      actor,
      action: 'DEAL_REASSIGNED',
      entityType: 'deal',
      entityId: deal._id,
      summary: `Reassigned ${deal.dealNumber} to ${newOwner.name}`,
    }),
  ]);

  return deal.toJSON();
}

async function addDealNote(id, payload, actor) {
  const deal = await Deal.findOne({ _id: id, isDeleted: false });
  if (!deal) throw new ApiError(404, 'Deal not found');
  if (!(await canAccessDeal(actor, deal))) throw new ApiError(403, 'Access denied');

  const act = await DealActivity.create({
    dealId: deal._id,
    websiteId: deal.websiteId,
    actorId: actor._id,
    actorName: actor.name,
    action: payload.action || 'negotiation_note',
    summary: payload.summary,
  });
  return act.toJSON();
}

async function getDealDashboard(query, actor) {
  await ensureDefaultDealStages();
  const scope = await buildDealScopeFilter(actor);
  const andConditions = [scope];
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.currency) {
    andConditions.push({ currency: String(query.currency).toUpperCase() });
  }
  const match = andConditions.length > 1 ? { $and: andConditions } : scope;

  const stages = await DealStage.find().lean();
  const wonSlugs = stages.filter((s) => s.isWon).map((s) => s.slug);
  const lostSlugs = stages.filter((s) => s.isLost).map((s) => s.slug);
  const closedSlugs = [...wonSlugs, ...lostSlugs];

  const [countsAgg, currencyTotals, byOwner, byWebsite] = await Promise.all([
    Deal.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          won: { $sum: { $cond: [{ $in: ['$stageSlug', wonSlugs] }, 1, 0] } },
          lost: { $sum: { $cond: [{ $in: ['$stageSlug', lostSlugs] }, 1, 0] } },
          active: { $sum: { $cond: [{ $not: [{ $in: ['$stageSlug', closedSlugs] }] }, 1, 0] } },
        },
      },
    ]),
    // Strictly separated by currency — NEVER combine different currencies!
    Deal.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$currency',
          pipelineValue: { $sum: { $cond: [{ $not: [{ $in: ['$stageSlug', closedSlugs] }] }, '$value', 0] } },
          weightedValue: { $sum: { $cond: [{ $not: [{ $in: ['$stageSlug', closedSlugs] }] }, '$weightedValue', 0] } },
          wonValue: { $sum: { $cond: [{ $in: ['$stageSlug', wonSlugs] }, '$value', 0] } },
          expectedClosingValue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $not: [{ $in: ['$stageSlug', closedSlugs] }] },
                    { $ne: ['$expectedCloseDate', null] },
                  ],
                },
                '$value',
                0,
              ],
            },
          },
          activeCount: { $sum: { $cond: [{ $not: [{ $in: ['$stageSlug', closedSlugs] }] }, 1, 0] } },
          wonCount: { $sum: { $cond: [{ $in: ['$stageSlug', wonSlugs] }, 1, 0] } },
        },
      },
      { $project: { _id: 0, currency: '$_id', pipelineValue: 1, weightedValue: 1, wonValue: 1, expectedClosingValue: 1, activeCount: 1, wonCount: 1 } },
      { $sort: { currency: 1 } },
    ]),
    Deal.aggregate([
      { $match: match },
      {
        $group: {
          _id: { ownerId: '$ownerId', currency: '$currency' },
          totalDeals: { $sum: 1 },
          wonDeals: { $sum: { $cond: [{ $in: ['$stageSlug', wonSlugs] }, 1, 0] } },
          wonValue: { $sum: { $cond: [{ $in: ['$stageSlug', wonSlugs] }, '$value', 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id.ownerId', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          ownerId: '$_id.ownerId',
          name: { $ifNull: ['$user.name', 'Unknown'] },
          currency: '$_id.currency',
          totalDeals: 1,
          wonDeals: 1,
          wonValue: 1,
        },
      },
      { $sort: { wonValue: -1 } },
    ]),
    Deal.aggregate([
      { $match: match },
      {
        $group: {
          _id: { websiteId: '$websiteId', currency: '$currency' },
          totalDeals: { $sum: 1 },
          wonDeals: { $sum: { $cond: [{ $in: ['$stageSlug', wonSlugs] }, 1, 0] } },
          pipelineValue: { $sum: { $cond: [{ $not: [{ $in: ['$stageSlug', closedSlugs] }] }, '$value', 0] } },
        },
      },
      { $lookup: { from: 'websites', localField: '_id.websiteId', foreignField: '_id', as: 'website' } },
      { $unwind: { path: '$website', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          websiteId: '$_id.websiteId',
          name: { $ifNull: ['$website.name', 'Unknown'] },
          currency: '$_id.currency',
          totalDeals: 1,
          wonDeals: 1,
          pipelineValue: 1,
        },
      },
      { $sort: { pipelineValue: -1 } },
    ]),
  ]);

  const counts = countsAgg[0] || { total: 0, won: 0, lost: 0, active: 0 };
  const closedTotal = counts.won + counts.lost;
  const conversionRate = closedTotal > 0 ? Number(((counts.won / closedTotal) * 100).toFixed(1)) : 0;

  return {
    summary: { ...counts, conversionRate },
    currencyTotals,
    byOwner,
    byWebsite,
  };
}

module.exports = {
  ensureDefaultDealStages,
  listStages,
  createStage,
  updateStage,
  buildDealScopeFilter,
  canAccessDeal,
  logDealActivity,
  listDeals,
  getDealById,
  createDeal,
  createDealFromProposal,
  updateDeal,
  changeDealStage,
  reopenDeal,
  assignDeal,
  addDealNote,
  getDealDashboard,
};
