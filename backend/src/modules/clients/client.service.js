const mongoose = require('mongoose');
const Client = require('./client.model');
const Lead = require('../leads/lead.model');
const Website = require('../websites/website.model');
const Activity = require('../leads/activity.model');
const Proposal = require('../proposals/proposal.model');
const Quotation = require('../quotations/quotation.model');
const ProposalActivity = require('../proposals/proposalActivity.model');
const Deal = require('../deals/deal.model');
const DealActivity = require('../deals/dealActivity.model');
const Invoice = require('../invoices/invoice.model');
const Payment = require('../payments/payment.model');
const Communication = require('../communications/communication.model');
const { ROLES } = require('../../constants/roles');
const { PERMISSIONS } = require('../../constants/permissions');
const { hasEffectivePermission } = require('../roles-permissions/rolePermission.service');
const { canAccessLead, getManagerTeamIds, toObjectId } = require('../../services/scope.service');
const { validateEligibleAssignee } = require('../../services/assignment.service');
const { recordAudit } = require('../../services/audit.service');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

async function buildClientScopeFilter(actor) {
  if (!actor) return { _id: null };
  if (actor.role === ROLES.ADMIN) return {};
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return {
      $or: [
        { ownerId: { $in: teamIds } },
        ...(managed.length ? [{ websiteId: { $in: managed } }] : []),
      ],
    };
  }
  return { ownerId: toObjectId(actor._id) };
}

async function canAccessClient(actor, client) {
  if (!actor || !client) return false;
  if (actor.role === ROLES.ADMIN) return true;
  const ownerId = String(client.ownerId?._id || client.ownerId || '');
  if (actor.role === ROLES.SALESPERSON) return ownerId === String(actor._id);
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (managed.includes(String(client.websiteId?._id || client.websiteId))) return true;
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    return teamIds.includes(ownerId);
  }
  return false;
}

async function listClients(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scope = await buildClientScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scope).length > 0) andConditions.push(scope);

  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.ownerId && mongoose.Types.ObjectId.isValid(String(query.ownerId))) {
    andConditions.push({ ownerId: toObjectId(query.ownerId) });
  }
  if (query.status) {
    andConditions.push({ status: query.status });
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
    if (Object.keys(range).length > 0) andConditions.push({ convertedAt: range });
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ name: rx }, { companyName: rx }, { email: rx }, { phone: rx }] });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};
  const [items, total] = await Promise.all([
    Client.find(filter)
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email role')
      .populate('leadId', 'name stageSlug')
      .sort({ convertedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Client.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

/**
 * Customer 360 View — aggregates real DB records across Leads, Proposals, Quotations,
 * Sales, Invoices, Payments, Communications, and Activity Timeline.
 * Strictly honors user scope AND dynamic role permissions for every section.
 */
async function getClient360(id, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid customer ID');
  const client = await Client.findById(id)
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role')
    .populate('leadId', 'name email phone stageSlug source')
    .lean();

  if (!client) throw new ApiError(404, 'Customer not found');
  if (!(await canAccessClient(actor, client))) {
    throw new ApiError(403, 'You do not have permission to view this customer');
  }

  const [canViewDeals, canViewInvoices, canViewPayments, canViewComm] = await Promise.all([
    hasEffectivePermission(actor.role, PERMISSIONS.DEALS_VIEW),
    hasEffectivePermission(actor.role, PERMISSIONS.INVOICES_VIEW),
    hasEffectivePermission(actor.role, PERMISSIONS.PAYMENTS_VIEW),
    hasEffectivePermission(actor.role, PERMISSIONS.COMM_READ),
  ]);

  const leadFilter = client.leadId
    ? { _id: client.leadId._id || client.leadId }
    : client.email
    ? { email: client.email, websiteId: client.websiteId._id || client.websiteId }
    : null;

  const leads = leadFilter
    ? await Lead.find(leadFilter)
        .populate('websiteId', 'name domain')
        .populate('stageId', 'name slug color')
        .populate('assignedTo', 'name email')
        .lean()
    : [];
  const leadIds = leads.map((l) => l._id);

  const [proposals, quotations, deals, invoices, payments, communications] = await Promise.all([
    Proposal.find({
      isDeleted: false,
      $or: [
        { clientId: client._id },
        ...(leadIds.length ? [{ leadId: { $in: leadIds } }] : []),
      ],
    })
      .populate('ownerId', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    Quotation.find({
      isDeleted: false,
      $or: [
        { clientId: client._id },
        ...(leadIds.length ? [{ leadId: { $in: leadIds } }] : []),
      ],
    })
      .populate('ownerId', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    canViewDeals
      ? Deal.find({
          isDeleted: false,
          $or: [
            { clientId: client._id },
            ...(leadIds.length ? [{ leadId: { $in: leadIds } }] : []),
          ],
        })
          .populate('stageId', 'name slug color isWon isLost')
          .populate('ownerId', 'name')
          .sort({ createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    canViewInvoices
      ? Invoice.find({
          $or: [
            { clientId: client._id },
            ...(leadIds.length ? [{ leadId: { $in: leadIds } }] : []),
          ],
        })
          .populate('dealId', 'dealNumber title')
          .sort({ createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    canViewPayments
      ? Payment.find({
          $or: [
            { clientId: client._id },
          ],
        })
          .populate('invoiceId', 'invoiceNumber')
          .sort({ paymentDate: -1, createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    canViewComm
      ? Communication.find({
          channel: 'email',
          $or: [
            ...(leadIds.length ? [{ leadId: { $in: leadIds } }] : []),
            ...(client.email ? [{ recipient: client.email }] : []),
          ],
        })
          .populate('senderId', 'name email')
          .sort({ createdAt: -1 })
          .limit(50)
          .lean()
      : Promise.resolve([]),
  ]);

  // Unified chronological Activity Timeline
  const proposalIds = proposals.map((p) => p._id);
  const dealIds = deals.map((d) => d._id);
  const [leadActs, propActs, dealActs] = await Promise.all([
    leadIds.length
      ? Activity.find({ leadId: { $in: leadIds } }).populate('userId', 'name').sort({ createdAt: -1 }).limit(30).lean()
      : Promise.resolve([]),
    proposalIds.length
      ? ProposalActivity.find({ documentId: { $in: proposalIds } }).sort({ createdAt: -1 }).limit(30).lean()
      : Promise.resolve([]),
    dealIds.length
      ? DealActivity.find({ dealId: { $in: dealIds } }).sort({ createdAt: -1 }).limit(30).lean()
      : Promise.resolve([]),
  ]);

  const timeline = [
    ...leadActs.map((a) => ({
      id: `lead:${a._id}`,
      type: 'lead',
      title: a.title || a.type,
      detail: a.content || '',
      actor: a.userId?.name || 'System',
      createdAt: a.createdAt,
    })),
    ...propActs.map((a) => ({
      id: `prop:${a._id}`,
      type: 'proposal',
      title: a.summary,
      detail: '',
      actor: a.actorName || 'System',
      createdAt: a.createdAt,
    })),
    ...dealActs.map((a) => ({
      id: `deal:${a._id}`,
      type: 'sale',
      title: a.summary,
      detail: '',
      actor: a.actorName || 'System',
      createdAt: a.createdAt,
    })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 60);

  return {
    customer: client,
    permissions: {
      canViewDeals,
      canViewInvoices,
      canViewPayments,
      canViewComm,
    },
    leads,
    proposals,
    quotations,
    deals,
    invoices,
    payments,
    communications: communications.map((c) => ({
      ...c,
      failureReason: actor.role === ROLES.ADMIN ? c.failureReason : c.failureReasonPublic || '',
    })),
    timeline,
  };
}

async function createManualClient(payload, actor) {
  const website = await Website.findById(payload.websiteId).lean();
  if (!website) throw new ApiError(404, 'Selected website not found');

  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (!managed.includes(String(website._id))) {
      throw new ApiError(403, 'You do not have access to create customers for this website');
    }
  }

  let linkedLead = null;
  if (payload.leadId) {
    linkedLead = await Lead.findById(payload.leadId).lean();
    if (!linkedLead) throw new ApiError(404, 'Selected lead not found');
    if (!(await canAccessLead(actor, linkedLead))) {
      throw new ApiError(403, 'You do not have access to link this lead');
    }
    const existingForLead = await Client.findOne({ leadId: linkedLead._id }).lean();
    if (existingForLead) {
      throw new ApiError(409, 'A customer already exists for this lead', null, 'DUPLICATE_CLIENT');
    }
  }

  const email = String(payload.email || linkedLead?.email || '').trim().toLowerCase();
  if (email && !linkedLead) {
    const dup = await Client.findOne({ websiteId: website._id, email }).lean();
    if (dup) {
      throw new ApiError(409, 'A customer with this email already exists for this website', null, 'DUPLICATE_CLIENT');
    }
  }

  let ownerId = actor._id;
  if (actor.role !== ROLES.SALESPERSON) {
    if (payload.ownerId) {
      const assignee = await validateEligibleAssignee(payload.ownerId);
      if (actor.role === ROLES.SALES_MANAGER) {
        const teamIds = (await getManagerTeamIds(actor._id)).map(String);
        if (!teamIds.includes(String(assignee._id))) {
          throw new ApiError(403, 'Managers can only assign customers to their team members');
        }
      }
      ownerId = assignee._id;
    } else if (linkedLead?.assignedTo) {
      ownerId = linkedLead.assignedTo;
    } else if (website.assignedSalespersonId) {
      ownerId = website.assignedSalespersonId;
    }
  }

  // IMPORTANT: omit `leadId` (keep undefined, NOT null) when unlinked so sparse unique index allows multiple manual customers
  const docData = {
    websiteId: website._id,
    ownerId,
    name: String(payload.name).trim(),
    companyName: String(payload.companyName || '').trim(),
    email,
    phone: String(payload.phone || linkedLead?.phone || '').trim(),
    status: payload.status || 'active',
    conversionSource: 'manual',
    convertedAt: new Date(),
    convertedBy: actor._id,
  };
  if (linkedLead) {
    docData.leadId = linkedLead._id;
  }

  const created = await Client.create(docData);

  await recordAudit({
    actor,
    action: 'CLIENT_CREATED',
    entityType: 'client',
    entityId: created._id,
    summary: `Manually created customer ${created.name}${created.companyName ? ` (${created.companyName})` : ''}`,
  });

  return Client.findById(created._id)
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role')
    .populate('leadId', 'name stageSlug')
    .lean();
}

module.exports = {
  buildClientScopeFilter,
  canAccessClient,
  listClients,
  getClient360,
  createManualClient,
};
