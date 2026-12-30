const asyncHandler = require('../../utils/asyncHandler');
const websiteService = require('./website.service');
const { recordAudit } = require('../../services/audit.service');

const listWebsites = asyncHandler(async (req, res) => {
  const data = await websiteService.listWebsites(req.query, req.user);
  res.json({ success: true, data });
});

const listOptions = asyncHandler(async (req, res) => {
  const items = await websiteService.listWebsiteOptions(req.user);
  res.json({ success: true, data: { items } });
});

const getWebsite = asyncHandler(async (req, res) => {
  const website = await websiteService.getWebsiteById(req.params.id, req.user);
  res.json({ success: true, data: { website } });
});

const createWebsite = asyncHandler(async (req, res) => {
  const { website, apiKey } = await websiteService.createWebsite(req.body);
  await recordAudit({
    actor: req.user,
    action: 'WEBSITE_CREATED',
    entityType: 'website',
    entityId: website._id,
    summary: `Registered website ${website.name} (${website.domain})`,
    ipAddress: req.ip || '',
  });
  res.status(201).json({
    success: true,
    data: {
      website,
      apiKey,
      notice: 'Save this API key securely now. It will not be shown again.',
    },
  });
});

const updateWebsite = asyncHandler(async (req, res) => {
  const website = await websiteService.updateWebsite(req.params.id, req.body);
  await recordAudit({
    actor: req.user,
    action: 'WEBSITE_UPDATED',
    entityType: 'website',
    entityId: website._id,
    summary: `Updated website ${website.name}`,
    details: { fields: Object.keys(req.body) },
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data: { website } });
});

const rotateKey = asyncHandler(async (req, res) => {
  const { website, apiKey } = await websiteService.rotateApiKey(req.params.id);
  await recordAudit({
    actor: req.user,
    action: 'WEBSITE_API_KEY_ROTATED',
    entityType: 'website',
    entityId: website._id,
    summary: `Regenerated API credential for ${website.name}`,
    ipAddress: req.ip || '',
  });
  res.json({
    success: true,
    data: {
      website,
      apiKey,
      notice: 'New API key generated. Previous key is immediately invalid.',
    },
  });
});

const revokeKey = asyncHandler(async (req, res) => {
  const website = await websiteService.revokeApiKey(req.params.id);
  await recordAudit({
    actor: req.user,
    action: 'WEBSITE_API_KEY_REVOKED',
    entityType: 'website',
    entityId: website._id,
    summary: `Revoked API credential for ${website.name}`,
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data: { website } });
});

const archiveWebsite = asyncHandler(async (req, res) => {
  const result = await websiteService.archiveWebsite(req.params.id);
  await recordAudit({
    actor: req.user,
    action: 'WEBSITE_ARCHIVED',
    entityType: 'website',
    entityId: result.website._id,
    summary: `Archived website ${result.website.name} (${result.preservedLeadCount} leads preserved)`,
    ipAddress: req.ip || '',
  });
  res.json({ success: true, data: result });
});

module.exports = {
  listWebsites,
  listOptions,
  getWebsite,
  createWebsite,
  updateWebsite,
  rotateKey,
  revokeKey,
  archiveWebsite,
};
