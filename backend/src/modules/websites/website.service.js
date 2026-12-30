const Website = require('./website.model');
const User = require('../users/user.model');
const Lead = require('../leads/lead.model');
const PipelineStage = require('../stages/stage.model');
const { ASSIGNABLE_ROLES } = require('../../constants/roles');
const { validateEligibleAssignee } = require('../../services/assignment.service');
const { buildWebsiteScopeFilter } = require('../../services/scope.service');
const { generateApiKey, normalizeDomain } = require('../../utils/crypto');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

async function listWebsites(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scope = buildWebsiteScopeFilter(actor);

  if (query.includeArchived === 'true' && actor.role === 'ADMIN') {
    delete scope.isArchived;
  }
  const andConditions = [scope];
  if (query.isActive === 'true') andConditions.push({ isActive: true });
  if (query.isActive === 'false') andConditions.push({ isActive: false });
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ name: rx }, { domain: rx }] });
  }
  const filter = andConditions.length > 1 ? { $and: andConditions } : scope;

  const [items, total, wonStages] = await Promise.all([
    Website.find(filter)
      .populate('assignedSalespersonId', 'name email role isActive')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Website.countDocuments(filter),
    PipelineStage.find({ isWon: true }).select('_id').lean(),
  ]);

  const websiteIds = items.map((w) => w._id);
  const wonStageIds = wonStages.map((s) => s._id);

  const statsAgg = await Lead.aggregate([
    { $match: { websiteId: { $in: websiteIds } } },
    {
      $group: {
        _id: '$websiteId',
        totalLeads: { $sum: 1 },
        unassignedLeads: { $sum: { $cond: [{ $eq: ['$assignedTo', null] }, 1, 0] } },
        wonLeads: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, 1, 0] } },
        wonRevenue: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, '$dealValue', 0] } },
      },
    },
  ]);

  const statMap = new Map(statsAgg.map((s) => [String(s._id), s]));

  const enriched = items.map((w) => {
    const st = statMap.get(String(w._id)) || {
      totalLeads: 0,
      unassignedLeads: 0,
      wonLeads: 0,
      wonRevenue: 0,
    };
    const conversionRate = st.totalLeads > 0 ? Number(((st.wonLeads / st.totalLeads) * 100).toFixed(1)) : 0;
    return {
      ...w,
      stats: { ...st, conversionRate },
    };
  });

  return { items: enriched, pagination: buildPaginationMeta(total, page, limit) };
}

async function listWebsiteOptions(actor) {
  const filter = buildWebsiteScopeFilter(actor);
  return Website.find(filter)
    .select('_id name domain isActive assignedSalespersonId allowedSources')
    .sort({ name: 1 })
    .lean();
}

async function getWebsiteById(id, actor) {
  const scope = buildWebsiteScopeFilter(actor);
  const website = await Website.findOne({ $and: [{ _id: id }, scope] })
    .populate('assignedSalespersonId', 'name email role isActive')
    .lean();
  if (!website) {
    throw new ApiError(404, 'Website not found or access denied', null, 'WEBSITE_NOT_FOUND');
  }
  return website;
}

async function createWebsite(payload) {
  // Enforce workflow prerequisite: at least one active salesperson/manager must exist first
  const eligibleCount = await User.countDocuments({
    isActive: true,
    role: { $in: ASSIGNABLE_ROLES },
  });
  if (eligibleCount === 0) {
    throw new ApiError(
      400,
      'Please create at least one active salesperson before registering a website.',
      null,
      'PREREQUISITE_SALESPERSON_REQUIRED'
    );
  }

  const domain = normalizeDomain(payload.domain);
  if (!domain) {
    throw new ApiError(400, 'A valid domain is required');
  }

  const existing = await Website.findOne({ domain });
  if (existing) {
    throw new ApiError(409, 'A website with this domain is already registered', null, 'DOMAIN_EXISTS');
  }

  if (payload.assignedSalespersonId) {
    await validateEligibleAssignee(payload.assignedSalespersonId);
  }

  const { rawKey, prefix, hash } = generateApiKey();

  const website = await Website.create({
    name: payload.name,
    domain,
    description: payload.description || '',
    assignedSalespersonId: payload.assignedSalespersonId || null,
    allowedSources: payload.allowedSources || [],
    settings: {
      duplicateWindowHours: payload.settings?.duplicateWindowHours ?? null,
      webhookEndpointNote: payload.settings?.webhookEndpointNote || '',
    },
    apiKeyPrefix: prefix,
    apiKeyHash: hash,
    apiKeyCreatedAt: new Date(),
    apiKeyRevokedAt: null,
    isActive: payload.isActive !== undefined ? payload.isActive : true,
    integrationStatus: 'pending',
  });

  const populated = await Website.findById(website._id)
    .populate('assignedSalespersonId', 'name email role isActive')
    .lean();

  // Raw API key is returned ONLY once on creation
  return { website: populated, apiKey: rawKey };
}

async function updateWebsite(id, payload) {
  const website = await Website.findOne({ _id: id, isArchived: false });
  if (!website) {
    throw new ApiError(404, 'Website not found', null, 'WEBSITE_NOT_FOUND');
  }

  if (payload.domain !== undefined) {
    const domain = normalizeDomain(payload.domain);
    const conflict = await Website.findOne({ domain, _id: { $ne: website._id } });
    if (conflict) {
      throw new ApiError(409, 'Another website already uses this domain', null, 'DOMAIN_EXISTS');
    }
    website.domain = domain;
  }

  if (payload.assignedSalespersonId !== undefined) {
    if (payload.assignedSalespersonId) {
      await validateEligibleAssignee(payload.assignedSalespersonId);
    }
    // NOTE: Updating default salesperson affects FUTURE leads only; existing leads are untouched.
    website.assignedSalespersonId = payload.assignedSalespersonId || null;
  }

  if (payload.name !== undefined) website.name = payload.name;
  if (payload.description !== undefined) website.description = payload.description;
  if (payload.allowedSources !== undefined) website.allowedSources = payload.allowedSources;
  if (payload.isActive !== undefined) website.isActive = payload.isActive;
  if (payload.settings !== undefined) {
    website.settings = {
      duplicateWindowHours: payload.settings.duplicateWindowHours ?? website.settings?.duplicateWindowHours ?? null,
      webhookEndpointNote: payload.settings.webhookEndpointNote ?? website.settings?.webhookEndpointNote ?? '',
    };
  }

  await website.save();
  return Website.findById(website._id)
    .populate('assignedSalespersonId', 'name email role isActive')
    .lean();
}

async function rotateApiKey(id) {
  const website = await Website.findOne({ _id: id, isArchived: false }).select('+apiKeyHash');
  if (!website) {
    throw new ApiError(404, 'Website not found', null, 'WEBSITE_NOT_FOUND');
  }

  const { rawKey, prefix, hash } = generateApiKey();
  website.apiKeyPrefix = prefix;
  website.apiKeyHash = hash;
  website.apiKeyCreatedAt = new Date();
  website.apiKeyRevokedAt = null;
  website.integrationStatus = 'pending';
  await website.save();

  const populated = await Website.findById(website._id)
    .populate('assignedSalespersonId', 'name email role isActive')
    .lean();

  return { website: populated, apiKey: rawKey };
}

async function revokeApiKey(id) {
  const website = await Website.findOne({ _id: id, isArchived: false }).select('+apiKeyHash');
  if (!website) {
    throw new ApiError(404, 'Website not found', null, 'WEBSITE_NOT_FOUND');
  }

  website.apiKeyPrefix = null;
  website.apiKeyHash = null;
  website.apiKeyRevokedAt = new Date();
  website.integrationStatus = 'revoked';
  await website.save();

  return Website.findById(website._id)
    .populate('assignedSalespersonId', 'name email role isActive')
    .lean();
}

async function archiveWebsite(id) {
  const website = await Website.findById(id).select('+apiKeyHash');
  if (!website) {
    throw new ApiError(404, 'Website not found', null, 'WEBSITE_NOT_FOUND');
  }

  website.isArchived = true;
  website.isActive = false;
  website.archivedAt = new Date();
  website.apiKeyPrefix = null;
  website.apiKeyHash = null;
  website.apiKeyRevokedAt = new Date();
  website.integrationStatus = 'revoked';
  await website.save();

  const leadCount = await Lead.countDocuments({ websiteId: website._id });
  return { website: website.toJSON(), preservedLeadCount: leadCount };
}

module.exports = {
  listWebsites,
  listWebsiteOptions,
  getWebsiteById,
  createWebsite,
  updateWebsite,
  rotateApiKey,
  revokeApiKey,
  archiveWebsite,
};
