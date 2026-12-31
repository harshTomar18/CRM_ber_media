const asyncHandler = require('../../utils/asyncHandler');
const integrationService = require('./integration.service');
const adWebhookService = require('./adWebhook.service');

const receiveLead = asyncHandler(async (req, res) => {
  const headerKey = req.headers['idempotency-key'] || null;
  const result = await integrationService.ingestLead({
    website: req.website,
    payload: req.body,
    headerIdempotencyKey: typeof headerKey === 'string' ? headerKey : null,
    ipAddress: req.ip || '',
  });

  res.status(result.statusCode).json({
    success: true,
    duplicate: result.duplicate,
    idempotent: result.idempotent,
    data: {
      leadId: result.lead._id,
      websiteId: result.lead.websiteId,
      assignedTo: result.lead.assignedTo,
      assignmentSource: result.lead.assignmentSource,
      stageSlug: result.lead.stageSlug,
    },
  });
});

const listLogs = asyncHandler(async (req, res) => {
  const data = await integrationService.listIntegrationLogs(req.query);
  res.json({ success: true, data });
});

// Ad Webhook CRUD (Admin)
const listAdWebhooks = asyncHandler(async (_req, res) => {
  const data = await adWebhookService.listAdWebhooks();
  res.json({ success: true, data });
});

const createAdWebhook = asyncHandler(async (req, res) => {
  const item = await adWebhookService.createAdWebhook(req.body, req.user);
  res.status(201).json({ success: true, data: { item } });
});

const updateAdWebhook = asyncHandler(async (req, res) => {
  const item = await adWebhookService.updateAdWebhook(req.params.id, req.body);
  res.json({ success: true, data: { item } });
});

const deleteAdWebhook = asyncHandler(async (req, res) => {
  const data = await adWebhookService.deleteAdWebhook(req.params.id);
  res.json({ success: true, data });
});

const rotateAdWebhookKey = asyncHandler(async (req, res) => {
  const data = await adWebhookService.rotateAdWebhookKey(req.params.id);
  res.json({ success: true, data });
});

// Public Meta Lead Ads webhook handshake & event ingestion
const verifyMetaWebhook = asyncHandler(async (req, res) => {
  const challenge = await adWebhookService.verifyMetaWebhook(req.query);
  res.status(200).type('text/plain').send(challenge);
});

const receiveMetaWebhook = asyncHandler(async (req, res) => {
  const result = await adWebhookService.handleMetaWebhook({
    rawBody: req.rawBody,
    body: req.body,
    signatureHeader: req.headers['x-hub-signature-256'] || '',
    ipAddress: req.ip || '',
  });
  res.status(200).json({ success: true, ...result });
});

// Public Google Ads Lead Form webhook ingestion
const receiveGoogleWebhook = asyncHandler(async (req, res) => {
  const result = await adWebhookService.handleGoogleWebhook({
    webhookId: req.params.id || null,
    body: req.body,
    ipAddress: req.ip || '',
  });
  res.status(result.statusCode).json({ success: true, ...result });
});

module.exports = {
  receiveLead,
  listLogs,
  listAdWebhooks,
  createAdWebhook,
  updateAdWebhook,
  deleteAdWebhook,
  rotateAdWebhookKey,
  verifyMetaWebhook,
  receiveMetaWebhook,
  receiveGoogleWebhook,
};
