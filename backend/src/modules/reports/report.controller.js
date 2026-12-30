const asyncHandler = require('../../utils/asyncHandler');
const reportService = require('./report.service');

const getDashboard = asyncHandler(async (req, res) => {
  const data = await reportService.getDashboardSummary(req.query, req.user);
  res.json({ success: true, data });
});

const listActivities = asyncHandler(async (req, res) => {
  const data = await reportService.listMyActivities(req.query, req.user);
  res.json({ success: true, data });
});

module.exports = { getDashboard, listActivities };
