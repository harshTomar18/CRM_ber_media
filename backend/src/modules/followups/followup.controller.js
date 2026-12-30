const asyncHandler = require('../../utils/asyncHandler');
const followupService = require('./followup.service');

const listFollowUps = asyncHandler(async (req, res) => {
  const data = await followupService.listFollowUps(req.query, req.user);
  res.json({ success: true, data });
});

const createFollowUp = asyncHandler(async (req, res) => {
  const followUp = await followupService.createFollowUp(req.body, req.user);
  res.status(201).json({ success: true, data: { followUp } });
});

const updateFollowUp = asyncHandler(async (req, res) => {
  const followUp = await followupService.updateFollowUp(req.params.id, req.body, req.user);
  res.json({ success: true, data: { followUp } });
});

const deleteFollowUp = asyncHandler(async (req, res) => {
  const data = await followupService.deleteFollowUp(req.params.id, req.user);
  res.json({ success: true, data });
});

module.exports = { listFollowUps, createFollowUp, updateFollowUp, deleteFollowUp };
