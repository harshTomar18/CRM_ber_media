const asyncHandler = require('../../utils/asyncHandler');
const service = require('./invoice.service');

const getSettings = asyncHandler(async (_req, res) => {
  const settings = await service.getInvoiceSettings();
  res.json({ success: true, data: { settings } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await service.updateInvoiceSettings(req.body, req.user);
  res.json({ success: true, data: { settings } });
});

const dashboard = asyncHandler(async (req, res) => {
  const data = await service.getInvoiceDashboard(req.query, req.user);
  res.json({ success: true, data });
});

const list = asyncHandler(async (req, res) => {
  const data = await service.listInvoices(req.query, req.user);
  res.json({ success: true, data });
});

const getOne = asyncHandler(async (req, res) => {
  const data = await service.getInvoiceById(req.params.id, req.user);
  res.json({ success: true, data });
});

const create = asyncHandler(async (req, res) => {
  const invoice = await service.createInvoice(req.body, req.user);
  res.status(201).json({ success: true, data: { invoice } });
});

const update = asyncHandler(async (req, res) => {
  const invoice = await service.updateDraftInvoice(req.params.id, req.body, req.user);
  res.json({ success: true, data: { invoice } });
});

const issue = asyncHandler(async (req, res) => {
  const invoice = await service.issueInvoice(req.params.id, req.user);
  res.json({ success: true, data: { invoice } });
});

const cancel = asyncHandler(async (req, res) => {
  const invoice = await service.cancelInvoice(req.params.id, req.body.reason, req.user);
  res.json({ success: true, data: { invoice } });
});

const createCreditNote = asyncHandler(async (req, res) => {
  const result = await service.createCreditNote(req.params.id, req.body, req.user);
  res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
});

const downloadPdf = asyncHandler(async (req, res) => {
  const { pdfBuffer, filename } = await service.generateAndStoreInvoicePdf(req.params.id, req.user);
  const disposition = req.query.inline === 'true' ? 'inline' : 'attachment';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
  res.send(pdfBuffer);
});

const sendEmail = asyncHandler(async (req, res) => {
  const result = await service.sendInvoiceEmail(req.params.id, req.body, req.user);
  res.json({ success: true, data: result });
});

module.exports = {
  getSettings,
  updateSettings,
  dashboard,
  list,
  getOne,
  create,
  update,
  issue,
  cancel,
  createCreditNote,
  downloadPdf,
  sendEmail,
};
