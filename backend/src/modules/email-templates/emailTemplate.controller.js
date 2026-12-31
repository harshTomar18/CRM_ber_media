const asyncHandler = require('../../utils/asyncHandler');
const service = require('./emailTemplate.service');
const { loadDefaultTemplates } = require('./defaultEmailTemplates');

const list = asyncHandler(async (req, res) => {
  const data = await service.listTemplates(req.query, req.user);
  res.json({ success: true, data });
});

const getOne = asyncHandler(async (req, res) => {
  const template = await service.getTemplateById(req.params.id, req.user);
  res.json({ success: true, data: { template } });
});

const create = asyncHandler(async (req, res) => {
  const template = await service.createTemplate(req.body, req.user);
  res.status(201).json({ success: true, data: { template } });
});

const update = asyncHandler(async (req, res) => {
  const template = await service.updateTemplate(req.params.id, req.body, req.user);
  res.json({ success: true, data: { template } });
});

const duplicate = asyncHandler(async (req, res) => {
  const template = await service.duplicateTemplate(req.params.id, req.user);
  res.status(201).json({ success: true, data: { template } });
});

const remove = asyncHandler(async (req, res) => {
  const data = await service.deleteTemplate(req.params.id, req.user);
  res.json({ success: true, data });
});

const preview = asyncHandler(async (req, res) => {
  const data = await service.previewTemplate(req.params.id || null, req.body, req.user);
  res.json({ success: true, data });
});

const testSend = asyncHandler(async (req, res) => {
  const data = await service.sendTestEmail(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

const loadDefaults = asyncHandler(async (req, res) => {
  const data = await loadDefaultTemplates(req.user);
  res.status(201).json({ success: true, data });
});

module.exports = { list, getOne, create, update, duplicate, remove, preview, testSend, loadDefaults };
