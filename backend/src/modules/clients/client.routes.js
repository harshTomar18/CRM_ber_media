const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const { authenticate } = require('../../middleware/auth.middleware');
const { requirePermission } = require('../../middleware/rbac.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { PERMISSIONS } = require('../../constants/permissions');
const { createClientSchema } = require('./client.validation');
const service = require('./client.service');

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.LEADS_READ),
  asyncHandler(async (req, res) => {
    const data = await service.listClients(req.query, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.LEADS_CREATE),
  validate(createClientSchema),
  asyncHandler(async (req, res) => {
    const client = await service.createManualClient(req.body, req.user);
    res.status(201).json({ success: true, data: { client } });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.LEADS_READ),
  asyncHandler(async (req, res) => {
    const data = await service.getClient360(req.params.id, req.user);
    res.json({ success: true, data });
  })
);

module.exports = router;
