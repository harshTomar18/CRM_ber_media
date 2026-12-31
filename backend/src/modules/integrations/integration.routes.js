const express = require('express');
const controller = require('./integration.controller');
const IntegrationLog = require('./integrationLog.model');
const { authenticateWebsite } = require('../../middleware/websiteAuth.middleware');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission, requireRole } = require('../../middleware/rbac.middleware');
const { integrationLimiter, apiLimiter } = require('../../middleware/rateLimit.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { ROLES } = require('../../constants/roles');
const { ingestLeadSchema } = require('./integration.validation');
const { createAdWebhookSchema, updateAdWebhookSchema } = require('./adWebhook.validation');

const router = express.Router();

const logValidationError = async (req, message) => {
  await IntegrationLog.create({
    websiteId: req.website?._id || null,
    status: 'validation_error',
    statusCode: 400,
    externalLeadId: String(req.body?.externalLeadId || '').slice(0, 160),
    idempotencyKey: String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').slice(0, 200),
    message: String(message || 'Validation failed').slice(0, 500),
    ipAddress: req.ip || '',
  });
};

// Public server-to-server endpoint secured by per-website API credential
router.post(
  '/leads',
  integrationLimiter,
  authenticateWebsite,
  validate(ingestLeadSchema, 'body', logValidationError),
  controller.receiveLead
);

// Public Meta Lead Ads webhooks (verified via verify_token + X-Hub-Signature-256 HMAC)
router.get('/meta/webhook', integrationLimiter, controller.verifyMetaWebhook);
router.post('/meta/webhook', integrationLimiter, controller.receiveMetaWebhook);

// Public Google Ads Lead Form webhooks (verified via google_key timing-safe compare)
router.post('/google/webhook', integrationLimiter, controller.receiveGoogleWebhook);
router.post('/google/webhook/:id', integrationLimiter, controller.receiveGoogleWebhook);

// Admin Ad Webhook management
router.get(
  '/ad-webhooks',
  apiLimiter,
  authenticate,
  requireRole(ROLES.ADMIN),
  controller.listAdWebhooks
);
router.post(
  '/ad-webhooks',
  apiLimiter,
  authenticate,
  requireRole(ROLES.ADMIN),
  validate(createAdWebhookSchema),
  controller.createAdWebhook
);
router.patch(
  '/ad-webhooks/:id',
  apiLimiter,
  authenticate,
  requireRole(ROLES.ADMIN),
  validate(updateAdWebhookSchema),
  controller.updateAdWebhook
);
router.delete(
  '/ad-webhooks/:id',
  apiLimiter,
  authenticate,
  requireRole(ROLES.ADMIN),
  controller.deleteAdWebhook
);
router.post(
  '/ad-webhooks/:id/rotate-key',
  apiLimiter,
  authenticate,
  requireRole(ROLES.ADMIN),
  controller.rotateAdWebhookKey
);

// Admin integration logs endpoint
router.get(
  '/logs',
  apiLimiter,
  authenticate,
  requirePermission(PERMISSIONS.INTEGRATIONS_READ),
  controller.listLogs
);

module.exports = router;
