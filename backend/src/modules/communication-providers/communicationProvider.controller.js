const asyncHandler = require('../../utils/asyncHandler');
const providerService = require('./communicationProvider.service');
const CommunicationAuditLog = require('../communications/communicationAuditLog.model');
const { VARIABLE_CATALOG, EMAIL_CATEGORIES } = require('../../utils/templateEngine');

const getStatus = asyncHandler(async (_req, res) => {
  const status = await providerService.getChannelStatus();
  res.json({
    success: true,
    data: {
      status,
      variables: VARIABLE_CATALOG,
      emailCategories: EMAIL_CATEGORIES,
    },
  });
});

const getSettings = asyncHandler(async (_req, res) => {
  const settings = await providerService.getProviderSettings();
  res.json({ success: true, data: { settings } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await providerService.updateProviderSettings(req.body, req.user);
  await CommunicationAuditLog.create({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'PROVIDER_SETTINGS_UPDATED',
    channel: 'system',
    entityType: 'communication_provider',
    summary: 'Updated email provider settings',
    details: { sections: Object.keys(req.body) },
  });
  res.json({ success: true, data: { settings } });
});

const testEmail = asyncHandler(async (req, res) => {
  const result = await providerService.testEmailProvider({ testTo: req.body.testTo || '' });
  await CommunicationAuditLog.create({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'EMAIL_PROVIDER_TESTED',
    channel: 'email',
    entityType: 'communication_provider',
    summary: result.ok ? 'SMTP connection test passed' : 'SMTP connection test failed',
  });
  res.status(result.ok ? 200 : 400).json({ success: result.ok, data: result, message: result.message });
});

module.exports = { getStatus, getSettings, updateSettings, testEmail };
