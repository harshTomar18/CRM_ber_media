const express = require('express');
const controller = require('./integration.controller');
const IntegrationLog = require('./integrationLog.model');
const { authenticateWebsite } = require('../../middleware/websiteAuth.middleware');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { integrationLimiter, apiLimiter } = require('../../middleware/rateLimit.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { ingestLeadSchema } = require('./integration.validation');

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

// Admin integration logs endpoint
router.get(
  '/logs',
  apiLimiter,
  authenticate,
  requirePermission(PERMISSIONS.INTEGRATIONS_READ),
  controller.listLogs
);

module.exports = router;
