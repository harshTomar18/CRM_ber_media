const asyncHandler = require('../../utils/asyncHandler');
const service = require('./deal.service');

const listStages = asyncHandler(async (req, res) => {
  const items = await service.listStages(req.query.includeInactive === 'true');
  res.json({ success: true, data: { items } });
});

const createStage = asyncHandler(async (req, res) => {
  const stage = await service.createStage(req.body, req.user);
  res.status(201).json({ success: true, data: { stage } });
});

const updateStage = asyncHandler(async (req, res) => {
  const stage = await service.updateStage(req.params.id, req.body, req.user);
  res.json({ success: true, data: { stage } });
});

const dashboard = asyncHandler(async (req, res) => {
  const data = await service.getDealDashboard(req.query, req.user);
  res.json({ success: true, data });
});

const list = asyncHandler(async (req, res) => {
  const data = await service.listDeals(req.query, req.user);
  res.json({ success: true, data });
});

const getOne = asyncHandler(async (req, res) => {
  const data = await service.getDealById(req.params.id, req.user);
  res.json({ success: true, data });
});

const create = asyncHandler(async (req, res) => {
  const deal = await service.createDeal(req.body, req.user);
  res.status(201).json({ success: true, data: { deal } });
});

const createFromProposal = asyncHandler(async (req, res) => {
  const result = await service.createDealFromProposal(req.params.proposalId, req.user);
  res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
});

const update = asyncHandler(async (req, res) => {
  const deal = await service.updateDeal(req.params.id, req.body, req.user);
  res.json({ success: true, data: { deal } });
});

const changeStage = asyncHandler(async (req, res) => {
  const deal = await service.changeDealStage(req.params.id, req.body, req.user);
  res.json({ success: true, data: { deal } });
});

const reopen = asyncHandler(async (req, res) => {
  const deal = await service.reopenDeal(req.params.id, req.body, req.user);
  res.json({ success: true, data: { deal } });
});

const assign = asyncHandler(async (req, res) => {
  const deal = await service.assignDeal(req.params.id, req.body.ownerId, req.user);
  res.json({ success: true, data: { deal } });
});

const addNote = asyncHandler(async (req, res) => {
  const activity = await service.addDealNote(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data: { activity } });
});

module.exports = {
  listStages,
  createStage,
  updateStage,
  dashboard,
  list,
  getOne,
  create,
  createFromProposal,
  update,
  changeStage,
  reopen,
  assign,
  addNote,
};
