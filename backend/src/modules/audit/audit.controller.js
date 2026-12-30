const AuditLog = require('./auditLog.model');
const asyncHandler = require('../../utils/asyncHandler');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');

const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.entityType) filter.entityType = req.query.entityType;
  if (req.query.action) filter.action = req.query.action;
  if (req.query.dateFrom || req.query.dateTo) {
    const range = {};
    if (req.query.dateFrom) {
      const from = new Date(req.query.dateFrom);
      if (!Number.isNaN(from.getTime())) range.$gte = from;
    }
    if (req.query.dateTo) {
      const end = new Date(req.query.dateTo);
      if (!Number.isNaN(end.getTime())) {
        if (String(req.query.dateTo).length === 10) end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
    }
    if (Object.keys(range).length > 0) filter.createdAt = range;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ summary: rx }, { action: rx }, { entityType: rx }];
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  res.json({ success: true, data: { items, pagination: buildPaginationMeta(total, page, limit) } });
});

module.exports = { listAuditLogs };
