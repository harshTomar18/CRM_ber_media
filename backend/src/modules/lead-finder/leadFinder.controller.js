const asyncHandler = require('../../utils/asyncHandler');
const service = require('./leadFinder.service');

const getSettings = asyncHandler(async (_req, res) => {
  const settings = await service.getSettings();
  res.json({ success: true, data: { settings } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await service.updateSettings(req.body || {}, req.user);
  res.json({ success: true, data: { settings } });
});

const testKeys = asyncHandler(async (_req, res) => {
  const result = await service.testKeys();
  res.json({ success: result.ok, data: result });
});

const search = asyncHandler(async (req, res) => {
  const result = await service.searchBusinesses(req.body || {});
  res.json({ success: true, data: result });
});

const extractUrls = asyncHandler(async (req, res) => {
  const result = await service.extractFromUrls(req.body || {});
  res.json({ success: true, data: result });
});

const saveToList = asyncHandler(async (req, res) => {
  const result = await service.saveToContactList(req.body || {}, req.user);
  res.status(201).json({ success: true, data: result });
});

const saveToLeads = asyncHandler(async (req, res) => {
  const result = await service.saveToCrmLeads(req.body || {}, req.user);
  res.status(201).json({ success: true, data: result });
});

module.exports = {
  getSettings,
  updateSettings,
  testKeys,
  search,
  extractUrls,
  saveToList,
  saveToLeads,
};
