const asyncHandler = require('../../utils/asyncHandler');
const service = require('./communication.service');

const sendEmail = asyncHandler(async (req, res) => {
  const data = await service.enqueueEmail(req.body, req.user);
  res.status(data.duplicate ? 200 : 201).json({ success: true, data });
});

const list = asyncHandler(async (req, res) => {
  const data = await service.listCommunications(req.query, req.user);
  res.json({ success: true, data });
});

const leadTimeline = asyncHandler(async (req, res) => {
  const items = await service.getLeadTimeline(req.params.leadId, req.user);
  res.json({ success: true, data: { items } });
});

const retry = asyncHandler(async (req, res) => {
  const communication = await service.retryCommunication(req.params.id, req.user);
  res.json({ success: true, data: { communication } });
});

const reports = asyncHandler(async (req, res) => {
  const data = await service.getReports(req.query, req.user);
  res.json({ success: true, data });
});

const auditLogs = asyncHandler(async (req, res) => {
  const data = await service.listAuditLogs(req.query);
  res.json({ success: true, data });
});

const listRules = asyncHandler(async (_req, res) => {
  const items = await service.listAutomationRules();
  res.json({ success: true, data: { items } });
});

const createRule = asyncHandler(async (req, res) => {
  const rule = await service.createAutomationRule(req.body, req.user);
  res.status(201).json({ success: true, data: { rule } });
});

const updateRule = asyncHandler(async (req, res) => {
  const rule = await service.updateAutomationRule(req.params.id, req.body, req.user);
  res.json({ success: true, data: { rule } });
});

const deleteRule = asyncHandler(async (req, res) => {
  const data = await service.deleteAutomationRule(req.params.id);
  res.json({ success: true, data });
});

module.exports = {
  sendEmail,
  list,
  leadTimeline,
  retry,
  reports,
  auditLogs,
  listRules,
  createRule,
  updateRule,
  deleteRule,
};
