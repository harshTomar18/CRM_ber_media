const asyncHandler = require('../../utils/asyncHandler');
const leadService = require('./lead.service');
const { recordAudit } = require('../../services/audit.service');

const listLeads = asyncHandler(async (req, res) => {
  const data = await leadService.listLeads(req.query, req.user);
  res.json({ success: true, data });
});

const getPipeline = asyncHandler(async (req, res) => {
  const data = await leadService.getPipelineBoard(req.query, req.user);
  res.json({ success: true, data });
});

const listSources = asyncHandler(async (req, res) => {
  const items = await leadService.listSources(req.user);
  res.json({ success: true, data: { items } });
});

const getLead = asyncHandler(async (req, res) => {
  const data = await leadService.getLeadById(req.params.id, req.user);
  res.json({ success: true, data });
});

const createLead = asyncHandler(async (req, res) => {
  const lead = await leadService.createLead(req.body, req.user);
  await recordAudit({
    actor: req.user,
    action: 'LEAD_CREATED',
    entityType: 'lead',
    entityId: lead._id,
    summary: `Created manual lead ${lead.name}`,
    ipAddress: req.ip || '',
  });
  res.status(201).json({ success: true, data: { lead } });
});

const updateLead = asyncHandler(async (req, res) => {
  const lead = await leadService.updateLead(req.params.id, req.body, req.user);
  res.json({ success: true, data: { lead } });
});

const assignLead = asyncHandler(async (req, res) => {
  const lead = await leadService.assignLead(req.params.id, req.body, req.user);
  await recordAudit({
    actor: req.user,
    action: 'LEAD_ASSIGNED',
    entityType: 'lead',
    entityId: lead._id,
    summary: `Reassigned lead ${lead.name}`,
    details: { assignedTo: req.body.assignedTo },
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data: { lead } });
});

const bulkAssign = asyncHandler(async (req, res) => {
  const data = await leadService.bulkAssign(req.body, req.user);
  await recordAudit({
    actor: req.user,
    action: 'LEADS_BULK_ASSIGNED',
    entityType: 'lead',
    summary: `Bulk assigned ${data.updatedCount} lead(s)`,
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data });
});

const updateStage = asyncHandler(async (req, res) => {
  const lead = await leadService.updateLeadStage(req.params.id, req.body, req.user);
  res.json({ success: true, data: { lead } });
});

const addActivity = asyncHandler(async (req, res) => {
  const activity = await leadService.addLeadActivity(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data: { activity } });
});

const uploadFile = asyncHandler(async (req, res) => {
  const file = await leadService.addLeadFile(req.params.id, req.file, req.user);
  res.status(201).json({ success: true, data: { file } });
});

const downloadFile = asyncHandler(async (req, res) => {
  const { fullPath, originalName } = await leadService.getLeadFilePath(req.params.id, req.params.fileId, req.user);
  res.download(fullPath, originalName);
});

const importCsv = asyncHandler(async (req, res) => {
  const result = await leadService.importLeadsCsv(req.file?.buffer, req.body.websiteId, req.user);
  await recordAudit({
    actor: req.user,
    action: 'LEADS_IMPORTED',
    entityType: 'lead',
    summary: `Imported ${result.created} leads from CSV (${result.skipped} skipped)`,
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data: result });
});

const exportCsv = asyncHandler(async (req, res) => {
  const csv = await leadService.exportLeadsCsv(req.query, req.user);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="leads-export.csv"');
  res.send(csv);
});

const deleteLead = asyncHandler(async (req, res) => {
  const data = await leadService.deleteLead(req.params.id);
  await recordAudit({
    actor: req.user,
    action: 'LEAD_DELETED',
    entityType: 'lead',
    summary: `Deleted lead ${req.params.id}`,
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data });
});

module.exports = {
  listLeads,
  getPipeline,
  listSources,
  getLead,
  createLead,
  updateLead,
  assignLead,
  bulkAssign,
  updateStage,
  addActivity,
  uploadFile,
  downloadFile,
  importCsv,
  exportCsv,
  deleteLead,
};
