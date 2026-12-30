const asyncHandler = require('../../utils/asyncHandler');
const service = require('./payment.service');

const getSettings = asyncHandler(async (_req, res) => {
  const settings = await service.getPaymentSettings();
  res.json({ success: true, data: { settings } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await service.updatePaymentSettings(req.body, req.user);
  res.json({ success: true, data: { settings } });
});

const dashboard = asyncHandler(async (req, res) => {
  const data = await service.getFinancialDashboard(req.query, req.user);
  res.json({ success: true, data });
});

const list = asyncHandler(async (req, res) => {
  const data = await service.listPayments(req.query, req.user);
  res.json({ success: true, data });
});

const getOne = asyncHandler(async (req, res) => {
  const data = await service.getPaymentById(req.params.id, req.user);
  res.json({ success: true, data });
});

const record = asyncHandler(async (req, res) => {
  const result = await service.recordPayment(req.body, req.user);
  res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
});

const update = asyncHandler(async (req, res) => {
  const payment = await service.updatePayment(req.params.id, req.body, req.user);
  res.json({ success: true, data: { payment } });
});

const verify = asyncHandler(async (req, res) => {
  const payment = await service.verifyPayment(req.params.id, req.body, req.user);
  res.json({ success: true, data: { payment } });
});

const allocate = asyncHandler(async (req, res) => {
  const data = await service.allocatePayment(req.params.id, req.body.allocations, req.user);
  res.json({ success: true, data });
});

const refund = asyncHandler(async (req, res) => {
  const result = await service.refundPayment(req.params.id, req.body, req.user);
  res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
});

const downloadReceipt = asyncHandler(async (req, res) => {
  const { pdfBuffer, filename } = await service.generateAndStoreReceiptPdf(req.params.id, req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(pdfBuffer);
});

const sendReceipt = asyncHandler(async (req, res) => {
  const result = await service.sendReceiptEmail(req.params.id, req.body, req.user);
  res.json({ success: true, data: result });
});

module.exports = {
  getSettings,
  updateSettings,
  dashboard,
  list,
  getOne,
  record,
  update,
  verify,
  allocate,
  refund,
  downloadReceipt,
  sendReceipt,
};
