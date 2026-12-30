const mongoose = require('mongoose');
const Lead = require('../leads/lead.model');
const User = require('../users/user.model');
const FollowUp = require('../followups/followup.model');
const Website = require('../websites/website.model');
const PipelineStage = require('../stages/stage.model');
const Activity = require('../leads/activity.model');
const { ROLES, ASSIGNABLE_ROLES } = require('../../constants/roles');
const ApiError = require('../../utils/ApiError');
const {
  buildLeadScopeFilter,
  buildFollowUpScopeFilter,
  buildWebsiteScopeFilter,
  toObjectId,
} = require('../../services/scope.service');

async function buildDateMatch(query) {
  if (!query.dateFrom && !query.dateTo) return {};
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
  return { createdAt: range };
}

async function getDashboardSummary(query, actor) {
  const scopeFilter = await buildLeadScopeFilter(actor);
  const followUpScope = await buildFollowUpScopeFilter(actor);
  const websiteScope = buildWebsiteScopeFilter(actor);
  const dateMatch = await buildDateMatch(query);

  const andConditions = [];
  if (Object.keys(scopeFilter).length > 0) andConditions.push(scopeFilter);
  if (Object.keys(dateMatch).length > 0) andConditions.push(dateMatch);
  if (query.websiteId) {
    if (!mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
      throw new ApiError(400, 'Invalid websiteId', null, 'INVALID_ID');
    }
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  const leadMatch = andConditions.length > 0 ? { $and: andConditions } : {};

  const trendConditions = [];
  if (Object.keys(scopeFilter).length > 0) trendConditions.push(scopeFilter);
  if (query.websiteId) trendConditions.push({ websiteId: toObjectId(query.websiteId) });
  if (Object.keys(dateMatch).length > 0) {
    trendConditions.push(dateMatch);
  } else {
    trendConditions.push({ createdAt: { $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) } });
  }
  const trendMatch = trendConditions.length > 0 ? { $and: trendConditions } : {};

  const stages = await PipelineStage.find({ isActive: true }).sort({ order: 1 }).lean();
  const wonStageIds = stages.filter((s) => s.isWon).map((s) => s._id);
  const lostStageIds = stages.filter((s) => s.isLost).map((s) => s._id);
  const defaultStageIds = stages.filter((s) => s.isDefault).map((s) => s._id);

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const [
    totalsAgg,
    byWebsiteAgg,
    bySalespersonAgg,
    bySourceAgg,
    byStageAgg,
    trendAgg,
    followUpsDueToday,
    followUpsOverdue,
    websiteCount,
    assignableUserCount,
    assignableUsersList,
    recentLeads,
  ] = await Promise.all([
    Lead.aggregate([
      { $match: leadMatch },
      {
        $group: {
          _id: null,
          totalLeads: { $sum: 1 },
          unassignedLeads: { $sum: { $cond: [{ $eq: ['$assignedTo', null] }, 1, 0] } },
          newLeads: { $sum: { $cond: [{ $in: ['$stageId', defaultStageIds] }, 1, 0] } },
          wonLeads: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, 1, 0] } },
          lostLeads: { $sum: { $cond: [{ $in: ['$stageId', lostStageIds] }, 1, 0] } },
          revenue: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, '$dealValue', 0] } },
          pipelineValue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $not: [{ $in: ['$stageId', wonStageIds] }] },
                    { $not: [{ $in: ['$stageId', lostStageIds] }] },
                  ],
                },
                '$dealValue',
                0,
              ],
            },
          },
        },
      },
    ]),
    Lead.aggregate([
      { $match: leadMatch },
      {
        $group: {
          _id: '$websiteId',
          count: { $sum: 1 },
          wonCount: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, 1, 0] } },
          revenue: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, '$dealValue', 0] } },
          unassignedCount: { $sum: { $cond: [{ $eq: ['$assignedTo', null] }, 1, 0] } },
        },
      },
      {
        $lookup: {
          from: 'websites',
          localField: '_id',
          foreignField: '_id',
          as: 'website',
        },
      },
      { $unwind: { path: '$website', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          websiteId: '$_id',
          name: { $ifNull: ['$website.name', 'Unknown'] },
          domain: { $ifNull: ['$website.domain', ''] },
          count: 1,
          wonCount: 1,
          revenue: 1,
          unassignedCount: 1,
        },
      },
      { $sort: { count: -1 } },
    ]),
    actor.role === ROLES.SALESPERSON
      ? Promise.resolve([])
      : Lead.aggregate([
          { $match: leadMatch },
          {
            $group: {
              _id: '$assignedTo',
              count: { $sum: 1 },
              wonCount: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, 1, 0] } },
              lostCount: { $sum: { $cond: [{ $in: ['$stageId', lostStageIds] }, 1, 0] } },
              activeCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $not: [{ $in: ['$stageId', wonStageIds] }] },
                        { $not: [{ $in: ['$stageId', lostStageIds] }] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              pipelineValue: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $not: [{ $in: ['$stageId', wonStageIds] }] },
                        { $not: [{ $in: ['$stageId', lostStageIds] }] },
                      ],
                    },
                    '$dealValue',
                    0,
                  ],
                },
              },
              revenue: { $sum: { $cond: [{ $in: ['$stageId', wonStageIds] }, '$dealValue', 0] } },
            },
          },
          {
            $lookup: {
              from: 'users',
              localField: '_id',
              foreignField: '_id',
              as: 'user',
            },
          },
          { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              userId: '$_id',
              name: { $ifNull: ['$user.name', 'Unassigned'] },
              email: { $ifNull: ['$user.email', ''] },
              role: { $ifNull: ['$user.role', ''] },
              isActive: { $ifNull: ['$user.isActive', null] },
              count: 1,
              activeCount: 1,
              wonCount: 1,
              lostCount: 1,
              pipelineValue: 1,
              revenue: 1,
            },
          },
          { $sort: { count: -1 } },
        ]),
    Lead.aggregate([
      { $match: leadMatch },
      {
        $group: {
          _id: { $cond: [{ $eq: ['$source', ''] }, 'unspecified', '$source'] },
          count: { $sum: 1 },
        },
      },
      { $project: { _id: 0, source: '$_id', count: 1 } },
      { $sort: { count: -1 } },
      { $limit: 12 },
    ]),
    Lead.aggregate([
      { $match: leadMatch },
      {
        $group: {
          _id: '$stageId',
          count: { $sum: 1 },
          totalValue: { $sum: '$dealValue' },
        },
      },
    ]),
    Lead.aggregate([
      { $match: trendMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, date: '$_id', count: 1 } },
    ]),
    FollowUp.countDocuments({
      ...followUpScope,
      status: 'pending',
      dueAt: { $gte: startOfToday, $lte: endOfToday },
    }),
    FollowUp.countDocuments({
      ...followUpScope,
      status: 'pending',
      dueAt: { $lt: now },
    }),
    Website.countDocuments(websiteScope),
    actor.role === ROLES.ADMIN
      ? User.countDocuments({ isActive: true, role: { $in: ASSIGNABLE_ROLES } })
      : Promise.resolve(0),
    actor.role === ROLES.ADMIN
      ? User.find({ isActive: true, role: { $in: ASSIGNABLE_ROLES } })
          .select('name email role isActive')
          .lean()
      : Promise.resolve([]),
    Lead.find(leadMatch)
      .populate('websiteId', 'name domain')
      .populate('assignedTo', 'name email')
      .populate('stageId', 'name slug color')
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
  ]);

  const rawTotals = totalsAgg[0] || {
    totalLeads: 0,
    unassignedLeads: 0,
    newLeads: 0,
    wonLeads: 0,
    lostLeads: 0,
    revenue: 0,
    pipelineValue: 0,
  };

  const conversionRate =
    rawTotals.totalLeads > 0
      ? Number(((rawTotals.wonLeads / rawTotals.totalLeads) * 100).toFixed(1))
      : 0;

  const stageCountMap = new Map(byStageAgg.map((s) => [String(s._id), s]));
  const byStage = stages.map((stage) => {
    const entry = stageCountMap.get(String(stage._id)) || { count: 0, totalValue: 0 };
    return {
      stageId: stage._id,
      name: stage.name,
      slug: stage.slug,
      color: stage.color,
      count: entry.count,
      totalValue: entry.totalValue,
    };
  });

  const salespersonRows = bySalespersonAgg.map((u) => ({
    ...u,
    rowKey: u.userId ? String(u.userId) : 'unassigned',
    conversionRate: u.count > 0 ? Number(((u.wonCount / u.count) * 100).toFixed(1)) : 0,
  }));

  if (actor.role === ROLES.ADMIN && assignableUsersList.length > 0) {
    const seen = new Set(salespersonRows.map((r) => r.rowKey));
    for (const u of assignableUsersList) {
      const key = String(u._id);
      if (!seen.has(key)) {
        salespersonRows.push({
          userId: u._id,
          rowKey: key,
          name: u.name,
          email: u.email || '',
          role: u.role || '',
          isActive: u.isActive,
          count: 0,
          activeCount: 0,
          wonCount: 0,
          lostCount: 0,
          pipelineValue: 0,
          revenue: 0,
          conversionRate: 0,
        });
      }
    }
  }

  return {
    metrics: {
      totalLeads: rawTotals.totalLeads,
      newLeads: rawTotals.newLeads,
      wonLeads: rawTotals.wonLeads,
      lostLeads: rawTotals.lostLeads,
      unassignedLeads: rawTotals.unassignedLeads,
      revenue: rawTotals.revenue,
      pipelineValue: rawTotals.pipelineValue,
      conversionRate,
      followUpsDueToday,
      followUpsOverdue,
      followUpsDue: followUpsDueToday + followUpsOverdue,
      websiteCount,
      assignableUserCount,
    },
    charts: {
      byWebsite: byWebsiteAgg.map((w) => ({
        ...w,
        conversionRate: w.count > 0 ? Number(((w.wonCount / w.count) * 100).toFixed(1)) : 0,
      })),
      bySalesperson: salespersonRows,
      bySource: bySourceAgg,
      byStage,
      dailyTrend: trendAgg,
    },
    recentLeads,
  };
}

async function listMyActivities(query, actor) {
  const leadScope = await buildLeadScopeFilter(actor);
  const matchingLeadIds = await Lead.find(leadScope).distinct('_id');
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 40));

  const filter = { leadId: { $in: matchingLeadIds } };
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    filter.websiteId = toObjectId(query.websiteId);
  }
  if (query.type) filter.type = query.type;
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

  const items = await Activity.find(filter)
    .populate('userId', 'name email role')
    .populate('leadId', 'name email stageSlug')
    .populate('websiteId', 'name domain')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return { items };
}

module.exports = { getDashboardSummary, listMyActivities };
