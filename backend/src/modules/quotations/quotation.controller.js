const asyncHandler = require('../../utils/asyncHandler');
const service = require('./quotation.service');

const list = asyncHandler(async (req, res) => res.json({ success: true, data: await service.listQuotations(req.query, req.user) }));
const getOne = asyncHandler(async (req, res) => res.json({ success: true, data: await service.getQuotationById(req.params.id, req.user) }));
const create = asyncHandler(async (req, res) => res.status(201).json({ success: true, data: { quotation: await service.createQuotation(req.body, req.user) } }));
const update = asyncHandler(async (req, res) => res.json({ success: true, data: { quotation: await service.updateQuotation(req.params.id, req.body, req.user) } }));
const duplicate = asyncHandler(async (req, res) => res.status(201).json({ success: true, data: { quotation: await service.duplicateQuotation(req.params.id, req.user) } }));
const submitApproval = asyncHandler(async (req, res) => res.json({ success: true, data: { quotation: await service.submitApproval(req.params.id, req.user) } }));
const approve = asyncHandler(async (req, res) => res.json({ success: true, data: { quotation: await service.approveQuotation(req.params.id, req.user) } }));
const send = asyncHandler(async (req, res) => res.json({ success: true, data: await service.sendQuotation(req.params.id, req.body || {}, req.user) }));
const convertToProposal = asyncHandler(async (req, res) => res.status(201).json({ success: true, data: { proposal: await service.convertToProposal(req.params.id, req.user) } }));
const downloadPdf = asyncHandler(async (req, res) => {
  const { pdfBuffer, filename } = await service.downloadPdf(req.params.id, req.user);
  const disposition = req.query.inline === 'true' ? 'inline' : 'attachment';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
  res.send(pdfBuffer);
});

module.exports = { list, getOne, create, update, duplicate, submitApproval, approve, send, convertToProposal, downloadPdf };
