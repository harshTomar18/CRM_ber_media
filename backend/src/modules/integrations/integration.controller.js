const asyncHandler = require('../../utils/asyncHandler');
const integrationService = require('./integration.service');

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

module.exports = { receiveLead, listLogs };
