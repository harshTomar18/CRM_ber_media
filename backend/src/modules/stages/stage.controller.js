const asyncHandler = require('../../utils/asyncHandler');
const stageService = require('./stage.service');

const listStages = asyncHandler(async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true' && req.user?.role === 'ADMIN';
  const items = await stageService.listStages({ includeInactive });
  res.json({ success: true, data: { items } });
});

const createStage = asyncHandler(async (req, res) => {
  const stage = await stageService.createStage(req.body);
  res.status(201).json({ success: true, data: { stage } });
});

const updateStage = asyncHandler(async (req, res) => {
  const stage = await stageService.updateStage(req.params.id, req.body);
  res.json({ success: true, data: { stage } });
});

const reorderStages = asyncHandler(async (req, res) => {
  const items = await stageService.reorderStages(req.body.stageIds);
  res.json({ success: true, data: { items } });
});

const deleteStage = asyncHandler(async (req, res) => {
  const data = await stageService.deleteStage(req.params.id);
  res.json({ success: true, data });
});

module.exports = { listStages, createStage, updateStage, reorderStages, deleteStage };
