const asyncHandler = require('../../utils/asyncHandler');
const service = require('./proposalTemplate.service');

const list = asyncHandler(async (req, res) => {
  const items = await service.listTemplates(req.query, req.user);
  res.json({ success: true, data: { items } });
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
const archive = asyncHandler(async (req, res) => {
  const data = await service.archiveTemplate(req.params.id, req.user);
  res.json({ success: true, data });
});

module.exports = { list, create, update, duplicate, archive };
