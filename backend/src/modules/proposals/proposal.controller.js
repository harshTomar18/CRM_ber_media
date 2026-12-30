const asyncHandler = require('../../utils/asyncHandler');
const service = require('./proposal.service');
const ApiError = require('../../utils/ApiError');

const list = asyncHandler(async (req, res) => {
  const data = await service.listProposals(req.query, req.user);
  res.json({ success: true, data });
});

const analytics = asyncHandler(async (req, res) => {
  const data = await service.getProposalAnalytics(req.query, req.user);
  res.json({ success: true, data });
});

const getPolicy = asyncHandler(async (_req, res) => {
  const policy = await service.getApprovalPolicy();
  res.json({ success: true, data: { policy } });
});

const updatePolicy = asyncHandler(async (req, res) => {
  const policy = await service.updateApprovalPolicy(req.body, req.user);
  res.json({ success: true, data: { policy } });
});

const getOne = asyncHandler(async (req, res) => {
  const data = await service.getProposalById(req.params.id, req.user);
  res.json({ success: true, data });
});

const create = asyncHandler(async (req, res) => {
  const proposal = await service.createProposal(req.body, req.user);
  res.status(201).json({ success: true, data: { proposal } });
});

const update = asyncHandler(async (req, res) => {
  const proposal = await service.updateProposal(req.params.id, req.body, req.user);
  res.json({ success: true, data: { proposal } });
});

const remove = asyncHandler(async (req, res) => {
  const data = await service.deleteDraftProposal(req.params.id, req.user);
  res.json({ success: true, data });
});

const duplicate = asyncHandler(async (req, res) => {
  const proposal = await service.duplicateProposal(req.params.id, req.user);
  res.status(201).json({ success: true, data: { proposal } });
});

const createVersion = asyncHandler(async (req, res) => {
  const proposal = await service.createNewVersion(req.params.id, req.user, req.body?.changeSummary || 'Revised version');
  res.status(201).json({ success: true, data: { proposal } });
});

const submitApproval = asyncHandler(async (req, res) => {
  const proposal = await service.submitForApproval(req.params.id, req.user, req.body?.comment || '');
  res.json({ success: true, data: { proposal } });
});

const approve = asyncHandler(async (req, res) => {
  const proposal = await service.approveProposal(req.params.id, req.user, req.body?.comment || '');
  res.json({ success: true, data: { proposal } });
});

const reject = asyncHandler(async (req, res) => {
  const proposal = await service.rejectProposal(req.params.id, req.user, req.body.comment);
  res.json({ success: true, data: { proposal } });
});

const requestChanges = asyncHandler(async (req, res) => {
  const proposal = await service.requestChanges(req.params.id, req.user, req.body.comment);
  res.json({ success: true, data: { proposal } });
});

const send = asyncHandler(async (req, res) => {
  const data = await service.sendProposal(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

const revokeLink = asyncHandler(async (req, res) => {
  const data = await service.revokePublicLink(req.params.id, req.user);
  res.json({ success: true, data });
});

const downloadPdf = asyncHandler(async (req, res) => {
  const detail = await service.getProposalById(req.params.id, req.user);
  const ver = req.query.version ? Number(req.query.version) : detail.proposal.currentVersion;
  const { pdfBuffer, filename } = await service.generateAndStorePdf(detail.proposal._id, req.user, ver);
  const disposition = req.query.inline === 'true' ? 'inline' : 'attachment';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
  res.send(pdfBuffer);
});

// Public Client Portal Controllers
const publicView = asyncHandler(async (req, res) => {
  const data = await service.viewPublicProposal(req.params.token);
  res.json({ success: true, data });
});

const publicAccept = asyncHandler(async (req, res) => {
  const data = await service.respondPublicProposal(req.params.token, 'accepted', req.body, {
    ipAddress: req.ip || '',
    userAgent: req.headers['user-agent'] || '',
  });
  res.json({ success: true, data });
});

const publicReject = asyncHandler(async (req, res) => {
  const data = await service.respondPublicProposal(req.params.token, 'rejected', req.body, {
    ipAddress: req.ip || '',
    userAgent: req.headers['user-agent'] || '',
  });
  res.json({ success: true, data });
});

const publicRequestChanges = asyncHandler(async (req, res) => {
  if (!req.body.notes?.trim()) throw new ApiError(400, 'Please describe the requested changes');
  const data = await service.respondPublicProposal(req.params.token, 'changes_requested', req.body, {
    ipAddress: req.ip || '',
    userAgent: req.headers['user-agent'] || '',
  });
  res.json({ success: true, data });
});

const publicComment = asyncHandler(async (req, res) => {
  const comment = await service.addPublicComment(req.params.token, req.body);
  res.status(201).json({ success: true, data: { comment } });
});

const publicPdf = asyncHandler(async (req, res) => {
  const doc = await service.findPublicProposal(req.params.token);
  const { pdfBuffer, filename } = await service.generateAndStorePdf(doc._id, null, doc.currentVersion);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.send(pdfBuffer);
});

module.exports = {
  list,
  analytics,
  getPolicy,
  updatePolicy,
  getOne,
  create,
  update,
  remove,
  duplicate,
  createVersion,
  submitApproval,
  approve,
  reject,
  requestChanges,
  send,
  revokeLink,
  downloadPdf,
  publicView,
  publicAccept,
  publicReject,
  publicRequestChanges,
  publicComment,
  publicPdf,
};
