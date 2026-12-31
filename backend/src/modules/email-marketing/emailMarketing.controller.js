const asyncHandler = require('../../utils/asyncHandler');
const service = require('./emailMarketing.service');
const { testImapConnection, syncImapReplies } = require('./marketingImap.worker');

const TRANSPARENT_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

// Dashboard & Reports
const overview = asyncHandler(async (req, res) => {
  const data = await service.getOverviewDashboard(req.user);
  res.json({ success: true, data });
});

const campaignReport = asyncHandler(async (req, res) => {
  const data = await service.getCampaignReport(req.params.id, req.query, req.user);
  res.json({ success: true, data });
});

const recipientActivity = asyncHandler(async (req, res) => {
  const data = await service.getRecipientActivity(req.params.id, req.params.recipientId, req.user);
  res.json({ success: true, data });
});

const exportReport = asyncHandler(async (req, res) => {
  const { filename, csv } = await service.exportCampaignCsv(req.params.id, req.user);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

// Settings
const getSettings = asyncHandler(async (_req, res) => {
  const settings = await service.getSettings();
  res.json({ success: true, data: { settings } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await service.updateSettings(req.body, req.user);
  res.json({ success: true, data: { settings } });
});

const testSettings = asyncHandler(async (req, res) => {
  const result = await service.testProviderConnection({ testTo: req.body?.testTo || '' });
  res.json({ success: result.ok, data: result });
});

const testImap = asyncHandler(async (_req, res) => {
  const result = await testImapConnection();
  res.json({ success: result.ok, data: result });
});

const syncReplies = asyncHandler(async (_req, res) => {
  const result = await syncImapReplies({ force: true });
  res.json({ success: result.ok !== false, data: result });
});

const updateRecipientEngagement = asyncHandler(async (req, res) => {
  const recipient = await service.updateRecipientEngagement(req.params.id, req.params.recipientId, req.body, req.user);
  res.json({ success: true, data: { recipient } });
});

const createFollowUpList = asyncHandler(async (req, res) => {
  const result = await service.createFollowUpListFromNoReply(req.params.id, req.user);
  res.status(201).json({ success: true, data: result });
});

const createLeadFromRecipient = asyncHandler(async (req, res) => {
  const result = await service.createOrLinkLeadFromRecipient(req.params.id, req.params.recipientId, req.body || {}, req.user);
  res.status(result.created ? 201 : 200).json({ success: true, data: result });
});

// Multiple SMTP Sender Profiles
const listSenderProfiles = asyncHandler(async (_req, res) => {
  const data = await service.listSenderProfiles();
  res.json({ success: true, data });
});

const createSenderProfile = asyncHandler(async (req, res) => {
  const item = await service.createSenderProfile(req.body, req.user);
  res.status(201).json({ success: true, data: { item } });
});

const updateSenderProfile = asyncHandler(async (req, res) => {
  const item = await service.updateSenderProfile(req.params.id, req.body);
  res.json({ success: true, data: { item } });
});

const deleteSenderProfile = asyncHandler(async (req, res) => {
  const data = await service.deleteSenderProfile(req.params.id);
  res.json({ success: true, data });
});

const testSenderProfile = asyncHandler(async (req, res) => {
  const result = await service.testSenderProfile(req.params.id, { testTo: req.body?.testTo || '' });
  res.json({ success: result.ok, data: result });
});

// Templates
const listTemplates = asyncHandler(async (req, res) => {
  const data = await service.listTemplates(req.query, req.user);
  res.json({ success: true, data });
});

const getTemplate = asyncHandler(async (req, res) => {
  const template = await service.getTemplate(req.params.id, req.user);
  res.json({ success: true, data: { template } });
});

const createTemplate = asyncHandler(async (req, res) => {
  const template = await service.createTemplate(req.body, req.user);
  res.status(201).json({ success: true, data: { template } });
});

const updateTemplate = asyncHandler(async (req, res) => {
  const template = await service.updateTemplate(req.params.id, req.body, req.user);
  res.json({ success: true, data: { template } });
});

const duplicateTemplate = asyncHandler(async (req, res) => {
  const template = await service.duplicateTemplate(req.params.id, req.user);
  res.status(201).json({ success: true, data: { template } });
});

const deleteTemplate = asyncHandler(async (req, res) => {
  const data = await service.deleteTemplate(req.params.id, req.user);
  res.json({ success: true, data });
});

const loadDefaultTemplates = asyncHandler(async (req, res) => {
  const data = await service.loadDefaultMarketingTemplates(req.user);
  res.status(201).json({ success: true, data });
});

const uploadAsset = asyncHandler(async (req, res) => {
  const asset = service.saveUploadedMarketingImage(req.file);
  res.status(201).json({ success: true, data: asset });
});

const getAsset = asyncHandler(async (req, res) => {
  const filePath = service.getUploadedMarketingImagePath(req.params.filename);
  res.sendFile(filePath);
});

// Contact Lists
const listContactLists = asyncHandler(async (req, res) => {
  const data = await service.listContactLists(req.query, req.user);
  res.json({ success: true, data });
});

const listContactGroups = asyncHandler(async (req, res) => {
  const data = await service.listContactGroups(req.query, req.user);
  res.json({ success: true, data });
});

const createContactGroup = asyncHandler(async (req, res) => {
  const group = await service.createContactGroup(req.body, req.user);
  res.status(201).json({ success: true, data: { group } });
});

const updateContactGroup = asyncHandler(async (req, res) => {
  const group = await service.updateContactGroup(req.params.id, req.body, req.user);
  res.json({ success: true, data: { group } });
});

const deleteContactGroup = asyncHandler(async (req, res) => {
  const data = await service.deleteContactGroup(req.params.id, req.user);
  res.json({ success: true, data });
});

const getContactList = asyncHandler(async (req, res) => {
  const data = await service.getContactList(req.params.id, req.query, req.user);
  res.json({ success: true, data });
});

const createContactList = asyncHandler(async (req, res) => {
  const list = await service.createContactList(req.body, req.user);
  res.status(201).json({ success: true, data: { list } });
});

const deleteContactList = asyncHandler(async (req, res) => {
  const data = await service.deleteContactList(req.params.id, req.user);
  res.json({ success: true, data });
});

const addContact = asyncHandler(async (req, res) => {
  const contact = await service.addManualContact(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data: { contact } });
});

const importContacts = asyncHandler(async (req, res) => {
  const summary = await service.importCsvContacts(req.params.id, req.body, req.user);
  res.json({ success: true, data: summary });
});

const importContactsFile = asyncHandler(async (req, res) => {
  const markConsented = req.body?.markConsented === true || req.body?.markConsented === 'true';
  const summary = await service.importContactsFile(req.params.id, req.file, { markConsented }, req.user);
  res.json({ success: true, data: summary });
});

// Suppressions
const listSuppressions = asyncHandler(async (req, res) => {
  const data = await service.listSuppressions(req.query);
  res.json({ success: true, data });
});

const addSuppression = asyncHandler(async (req, res) => {
  const item = await service.addSuppression(req.body, req.user);
  res.status(201).json({ success: true, data: { item } });
});

const removeSuppression = asyncHandler(async (req, res) => {
  const data = await service.removeSuppression(req.params.id);
  res.json({ success: true, data });
});

// Audience check & Campaigns
const previewAudience = asyncHandler(async (req, res) => {
  const result = await service.resolveAudience(req.body, req.user);
  res.json({ success: true, data: result.summary });
});

const listCampaigns = asyncHandler(async (req, res) => {
  const data = await service.listCampaigns(req.query, req.user);
  res.json({ success: true, data });
});

const getCampaign = asyncHandler(async (req, res) => {
  const campaign = await service.getCampaign(req.params.id, req.user);
  res.json({ success: true, data: { campaign } });
});

const createCampaign = asyncHandler(async (req, res) => {
  const campaign = await service.createCampaign(req.body, req.user);
  res.status(201).json({ success: true, data: { campaign } });
});

const updateCampaign = asyncHandler(async (req, res) => {
  const campaign = await service.updateCampaign(req.params.id, req.body, req.user);
  res.json({ success: true, data: { campaign } });
});

const deleteCampaign = asyncHandler(async (req, res) => {
  const data = await service.deleteCampaign(req.params.id, req.user);
  res.json({ success: true, data });
});

const sendTest = asyncHandler(async (req, res) => {
  const data = await service.sendTestCampaignEmail(req.params.id, req.body?.to, req.user);
  res.json({ success: true, data });
});

const launch = asyncHandler(async (req, res) => {
  const data = await service.launchOrScheduleCampaign(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

const controlStatus = asyncHandler(async (req, res) => {
  const campaign = await service.controlCampaignStatus(req.params.id, req.params.action, req.user);
  res.json({ success: true, data: { campaign } });
});

// Public tracking, unsubscribe & webhooks
const unsubscribePage = asyncHandler(async (req, res) => {
  const result = await service.handleUnsubscribe(req.params.token);
  const html = result.ok
    ? `<!doctype html><html><body style="font-family:sans-serif;text-align:center;padding:60px 20px;background:#f8fafc;"><div style="max-width:440px;margin:auto;background:#fff;padding:36px;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.06);"><h2>You are unsubscribed</h2><p style="color:#475569;">${result.email} has been removed from future marketing emails.</p></div></body></html>`
    : `<!doctype html><html><body style="font-family:sans-serif;text-align:center;padding:60px 20px;"><h2>Invalid Link</h2><p>${result.message}</p></body></html>`;
  res.status(result.ok ? 200 : 404).type('text/html').send(html);
});

const trackOpen = asyncHandler(async (req, res) => {
  service.handleOpenPixel(req.params.token).catch(() => {});
  res.setHeader('Content-Type', 'image/gif');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.send(TRANSPARENT_GIF);
});

const trackClick = asyncHandler(async (req, res) => {
  const target = await service.handleClickRedirect(req.params.token, req.query.url);
  res.redirect(302, target);
});

const sendgridWebhook = asyncHandler(async (req, res) => {
  const result = await service.handleSendGridWebhook({
    rawBody: req.rawBody,
    events: req.body,
    signatureHeader: req.headers['x-sendgrid-signature'] || req.headers['x-hub-signature-256'] || '',
  });
  res.json({ success: true, ...result });
});

const sesWebhook = asyncHandler(async (req, res) => {
  const result = await service.handleSesWebhook({
    body: req.body,
    secretHeader: req.headers['x-webhook-secret'] || '',
  });
  res.json({ success: true, ...result });
});

module.exports = {
  overview,
  campaignReport,
  recipientActivity,
  exportReport,
  getSettings,
  updateSettings,
  testSettings,
  testImap,
  syncReplies,
  updateRecipientEngagement,
  createLeadFromRecipient,
  createFollowUpList,
  listSenderProfiles,
  createSenderProfile,
  updateSenderProfile,
  deleteSenderProfile,
  testSenderProfile,
  listTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  duplicateTemplate,
  deleteTemplate,
  loadDefaultTemplates,
  uploadAsset,
  getAsset,
  listContactLists,
  listContactGroups,
  createContactGroup,
  updateContactGroup,
  deleteContactGroup,
  getContactList,
  createContactList,
  deleteContactList,
  addContact,
  importContacts,
  importContactsFile,
  listSuppressions,
  addSuppression,
  removeSuppression,
  previewAudience,
  listCampaigns,
  getCampaign,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  sendTest,
  launch,
  controlStatus,
  unsubscribePage,
  trackOpen,
  trackClick,
  sendgridWebhook,
  sesWebhook,
};
