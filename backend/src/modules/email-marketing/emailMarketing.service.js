const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');
const { PDFParse } = require('pdf-parse');
const mongoose = require('mongoose');
const EmailCampaign = require('./models/emailCampaign.model');
const MarketingEmailTemplate = require('./models/marketingTemplate.model');
const EmailContactList = require('./models/emailContactList.model');
const EmailContactGroup = require('./models/emailContactGroup.model');
const EmailContact = require('./models/emailContact.model');
const EmailConsent = require('./models/emailConsent.model');
const EmailSuppression = require('./models/emailSuppression.model');
const EmailCampaignRecipient = require('./models/emailCampaignRecipient.model');
const EmailCampaignEvent = require('./models/emailCampaignEvent.model');
const MarketingProviderSetting = require('./models/marketingProviderSetting.model');
const MarketingSenderProfile = require('./models/marketingSenderProfile.model');
const Lead = require('../leads/lead.model');
const Activity = require('../leads/activity.model');
const Website = require('../websites/website.model');
const PipelineStage = require('../stages/stage.model');
const Client = require('../clients/client.model');
const { ROLES } = require('../../constants/roles');
const { env } = require('../../config/env');
const { getManagerTeamIds, toObjectId } = require('../../services/scope.service');
const { encryptSecret, verifyHmacSha256Signature } = require('../../utils/encryption');
const { sha256 } = require('../../utils/crypto');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');
const { sendMarketingEmail, verifyMarketingProvider } = require('./marketingProvider.adapter');
const {
  compileEmailTemplate,
  personalizeContent,
  ensureUnsubscribeLink,
} = require('./marketingTemplateCompiler');
const {
  getDecryptedMarketingConfig,
  resolveConfigForCampaign,
  recalculateCampaignStats,
} = require('./marketingQueue.worker');
const { getDefaultMarketingTemplates } = require('./defaultMarketingTemplates');

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidEmail(email) {
  return EMAIL_RX.test(String(email || '').trim().toLowerCase());
}

function normEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function splitName(fullName = '') {
  const clean = String(fullName || '').trim();
  if (!clean) return { firstName: '', lastName: '', fullName: '' };
  const parts = clean.split(/\s+/);
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' '), fullName: clean };
}

/* =========================================================================
   SCOPE HELPERS
   ========================================================================= */

async function buildScopeFilter(actor, ownerField = 'ownerId') {
  if (actor.role === ROLES.ADMIN) return { isDeleted: false };
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return {
      isDeleted: false,
      $or: [
        { [ownerField]: { $in: teamIds } },
        ...(managed.length ? [{ websiteId: { $in: managed } }] : []),
      ],
    };
  }
  return { isDeleted: false, [ownerField]: toObjectId(actor._id) };
}

async function canAccessDoc(actor, doc, ownerField = 'ownerId') {
  if (!doc) return false;
  if (actor.role === ROLES.ADMIN) return true;
  if (String(doc[ownerField] || '') === String(actor._id)) return true;
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    if (teamIds.includes(String(doc[ownerField] || ''))) return true;
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (doc.websiteId && managed.includes(String(doc.websiteId?._id || doc.websiteId))) return true;
  }
  return false;
}

/* =========================================================================
   1. PROVIDER SETTINGS & DNS GUIDE
   ========================================================================= */

function buildDnsRecords(domain = '') {
  const clean = String(domain || '').trim().toLowerCase() || 'yourdomain.com';
  return [
    {
      type: 'TXT (SPF)',
      host: '@',
      value: 'v=spf1 include:_spf.google.com include:amazonses.com include:sendgrid.net ~all',
      note: 'Keep only the providers you actually send from.',
    },
    {
      type: 'CNAME / TXT (DKIM)',
      host: 'selector._domainkey',
      value: `Copy the exact DKIM record(s) provided by SendGrid or Amazon SES for ${clean}.`,
      note: 'Required for inbox deliverability and Gmail/Yahoo sender compliance.',
    },
    {
      type: 'TXT (DMARC)',
      host: `_dmarc.${clean}`,
      value: `v=DMARC1; p=none; rua=mailto:dmarc@${clean}; fo=1`,
      note: 'Start with p=none to monitor reports, then tighten to p=quarantine or p=reject.',
    },
  ];
}

function toPublicProviderView(doc) {
  const domain = doc.sendingDomain || (doc.senderEmail ? doc.senderEmail.split('@')[1] || '' : '');
  const baseUrl = (doc.publicBaseUrl || env.clientOrigins?.[0] || '').replace(/\/+$/, '');
  return {
    activeProvider: doc.activeProvider || 'smtp',
    senderName: doc.senderName || '',
    senderEmail: doc.senderEmail || '',
    replyToEmail: doc.replyToEmail || '',
    sendingDomain: doc.sendingDomain || '',
    publicBaseUrl: doc.publicBaseUrl || '',
    companyFooterAddress: doc.companyFooterAddress || '',
    batchSize: doc.batchSize || 25,
    ratePerMinute: doc.ratePerMinute || 60,
    dailyQuota: doc.dailyQuota || 10000,
    maxRetries: doc.maxRetries ?? 3,
    baseRetryDelaySeconds: doc.baseRetryDelaySeconds || 60,
    trackOpens: doc.trackOpens !== false,
    trackClicks: doc.trackClicks !== false,
    autoAppendUtm: doc.autoAppendUtm !== false,
    requireExplicitConsent: doc.requireExplicitConsent !== false,
    imapEnabled: Boolean(doc.imapEnabled),
    imapHost: doc.imapHost || '',
    imapPort: doc.imapPort || 993,
    imapSecure: doc.imapSecure !== false,
    imapUser: doc.imapUser || '',
    hasImapPass: Boolean(doc.imapPassEncrypted),
    imapLastCheckedAt: doc.imapLastCheckedAt || null,
    imapLastStatus: doc.imapLastStatus || 'untested',
    imapLastMessage: doc.imapLastMessage || '',
    hasSendgridApiKey: Boolean(doc.sendgridApiKeyEncrypted),
    hasSendgridWebhookSecret: Boolean(doc.sendgridWebhookSecretEncrypted),
    sendgridWebhookPublicKey: doc.sendgridWebhookPublicKey || '',
    sesRegion: doc.sesRegion || 'us-east-1',
    sesConfigurationSet: doc.sesConfigurationSet || '',
    hasSesAccessKeyId: Boolean(doc.sesAccessKeyIdEncrypted),
    hasSesSecretAccessKey: Boolean(doc.sesSecretAccessKeyEncrypted),
    hasSesWebhookSecret: Boolean(doc.sesWebhookSecretEncrypted),
    smtpHost: doc.smtpHost || '',
    smtpPort: doc.smtpPort || 587,
    smtpSecure: Boolean(doc.smtpSecure),
    smtpUser: doc.smtpUser || '',
    hasSmtpPass: Boolean(doc.smtpPassEncrypted),
    lastTestedAt: doc.lastTestedAt || null,
    lastTestStatus: doc.lastTestStatus || 'untested',
    lastTestMessage: doc.lastTestMessage || '',
    sentTodayDate: doc.sentTodayDate || '',
    sentTodayCount: doc.sentTodayCount || 0,
    webhookUrls: {
      sendgrid: `${baseUrl}/api/v1/email-marketing/webhooks/sendgrid`,
      ses: `${baseUrl}/api/v1/email-marketing/webhooks/ses`,
    },
    dnsRecords: buildDnsRecords(domain),
  };
}

async function getSettings() {
  let doc = await MarketingProviderSetting.findOne({ key: 'global' })
    .select('+sendgridApiKeyEncrypted +sendgridWebhookSecretEncrypted +sesAccessKeyIdEncrypted +sesSecretAccessKeyEncrypted +sesWebhookSecretEncrypted +smtpPassEncrypted +imapPassEncrypted')
    .lean();
  if (!doc) {
    const created = await MarketingProviderSetting.create({ key: 'global' });
    doc = await MarketingProviderSetting.findById(created._id)
      .select('+sendgridApiKeyEncrypted +sendgridWebhookSecretEncrypted +sesAccessKeyIdEncrypted +sesSecretAccessKeyEncrypted +sesWebhookSecretEncrypted +smtpPassEncrypted +imapPassEncrypted')
      .lean();
  }
  return toPublicProviderView(doc);
}

async function updateSettings(payload, actor) {
  const doc = await MarketingProviderSetting.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { upsert: true, returnDocument: 'after' }
  );

  const direct = [
    'activeProvider', 'senderName', 'senderEmail', 'replyToEmail', 'sendingDomain',
    'publicBaseUrl', 'companyFooterAddress', 'batchSize', 'ratePerMinute', 'dailyQuota',
    'maxRetries', 'baseRetryDelaySeconds', 'trackOpens', 'trackClicks', 'autoAppendUtm',
    'requireExplicitConsent', 'sendgridWebhookPublicKey', 'sesRegion', 'sesConfigurationSet',
    'smtpHost', 'smtpPort', 'smtpSecure', 'smtpUser',
    'imapEnabled', 'imapHost', 'imapPort', 'imapSecure', 'imapUser',
  ];
  for (const f of direct) {
    if (payload[f] !== undefined) doc[f] = payload[f];
  }
  if (payload.sendgridApiKey) doc.sendgridApiKeyEncrypted = encryptSecret(payload.sendgridApiKey);
  if (payload.sendgridWebhookSecret) doc.sendgridWebhookSecretEncrypted = encryptSecret(payload.sendgridWebhookSecret);
  if (payload.sesAccessKeyId) doc.sesAccessKeyIdEncrypted = encryptSecret(payload.sesAccessKeyId);
  if (payload.sesSecretAccessKey) doc.sesSecretAccessKeyEncrypted = encryptSecret(payload.sesSecretAccessKey);
  if (payload.sesWebhookSecret) doc.sesWebhookSecretEncrypted = encryptSecret(payload.sesWebhookSecret);
  if (payload.smtpPass) doc.smtpPassEncrypted = encryptSecret(payload.smtpPass);
  if (payload.imapPass) doc.imapPassEncrypted = encryptSecret(payload.imapPass);
  doc.updatedBy = actor._id;
  await doc.save();

  return getSettings();
}

async function testProviderConnection({ testTo = '' } = {}) {
  const cfg = await getDecryptedMarketingConfig();
  try {
    const verified = await verifyMarketingProvider(cfg);
    let message = verified.message;
    if (testTo && isValidEmail(testTo)) {
      const res = await sendMarketingEmail(cfg, {
        to: normEmail(testTo),
        fromEmail: cfg.senderEmail,
        fromName: cfg.senderName,
        replyTo: cfg.replyToEmail,
        subject: 'BER CRM — Email Marketing Provider Test',
        html: '<p>Your Email Marketing bulk sending provider is connected and accepted this test email.</p>',
        text: 'Your Email Marketing bulk sending provider is connected and accepted this test email.',
      });
      message = `${verified.message} · Test email accepted (${res.providerMessageId || 'OK'})`;
    }
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { lastTestedAt: new Date(), lastTestStatus: 'ok', lastTestMessage: message.slice(0, 380) } }
    );
    return { ok: true, message };
  } catch (err) {
    const msg = String(err.message || 'Provider connection failed').slice(0, 380);
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { lastTestedAt: new Date(), lastTestStatus: 'error', lastTestMessage: msg } }
    );
    return { ok: false, message: msg };
  }
}

/* =========================================================================
   1B. MULTIPLE SMTP SENDER PROFILES (Per-Campaign SMTP Selection)
   ========================================================================= */

function toPublicSenderProfile(doc) {
  if (!doc) return doc;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    _id: o._id,
    label: o.label,
    senderName: o.senderName || '',
    senderEmail: o.senderEmail,
    replyToEmail: o.replyToEmail || '',
    smtpHost: o.smtpHost,
    smtpPort: o.smtpPort || 465,
    smtpSecure: Boolean(o.smtpSecure),
    smtpUser: o.smtpUser || '',
    hasSmtpPass: Boolean(o.smtpPassEncrypted),
    isDefault: Boolean(o.isDefault),
    isActive: o.isActive !== false,
    lastTestedAt: o.lastTestedAt || null,
    lastTestStatus: o.lastTestStatus || 'untested',
    lastTestMessage: o.lastTestMessage || '',
    createdAt: o.createdAt,
  };
}

async function listSenderProfiles() {
  const docs = await MarketingSenderProfile.find({})
    .select('+smtpPassEncrypted')
    .sort({ isDefault: -1, createdAt: -1 })
    .lean();
  return { items: docs.map(toPublicSenderProfile) };
}

async function createSenderProfile(payload, actor) {
  if (!payload.label?.trim()) throw new ApiError(400, 'Account label is required');
  if (!isValidEmail(payload.senderEmail)) throw new ApiError(400, 'Valid sender email is required');
  if (!payload.smtpHost?.trim()) throw new ApiError(400, 'SMTP host is required');
  if (payload.isDefault) {
    await MarketingSenderProfile.updateMany({}, { $set: { isDefault: false } });
  }
  const doc = await MarketingSenderProfile.create({
    label: payload.label.trim(),
    senderName: payload.senderName || '',
    senderEmail: normEmail(payload.senderEmail),
    replyToEmail: payload.replyToEmail ? normEmail(payload.replyToEmail) : '',
    smtpHost: payload.smtpHost.trim(),
    smtpPort: Number(payload.smtpPort) || 465,
    smtpSecure: payload.smtpSecure !== undefined ? Boolean(payload.smtpSecure) : Number(payload.smtpPort) === 465,
    smtpUser: payload.smtpUser || normEmail(payload.senderEmail),
    smtpPassEncrypted: payload.smtpPass ? encryptSecret(payload.smtpPass) : '',
    isDefault: Boolean(payload.isDefault),
    isActive: payload.isActive !== false,
    createdBy: actor._id,
  });
  const fresh = await MarketingSenderProfile.findById(doc._id).select('+smtpPassEncrypted').lean();
  return toPublicSenderProfile(fresh);
}

async function updateSenderProfile(id, payload) {
  const doc = await MarketingSenderProfile.findById(id).select('+smtpPassEncrypted');
  if (!doc) throw new ApiError(404, 'SMTP sender account not found');
  if (payload.isDefault) {
    await MarketingSenderProfile.updateMany({ _id: { $ne: doc._id } }, { $set: { isDefault: false } });
  }
  for (const f of ['label', 'senderName', 'senderEmail', 'replyToEmail', 'smtpHost', 'smtpPort', 'smtpSecure', 'smtpUser', 'isDefault', 'isActive']) {
    if (payload[f] !== undefined) doc[f] = f === 'senderEmail' || f === 'replyToEmail' ? (payload[f] ? normEmail(payload[f]) : '') : payload[f];
  }
  if (payload.smtpPass) doc.smtpPassEncrypted = encryptSecret(payload.smtpPass);
  await doc.save();
  const fresh = await MarketingSenderProfile.findById(doc._id).select('+smtpPassEncrypted').lean();
  return toPublicSenderProfile(fresh);
}

async function deleteSenderProfile(id) {
  const doc = await MarketingSenderProfile.findByIdAndDelete(id).lean();
  if (!doc) throw new ApiError(404, 'SMTP sender account not found');
  return { deleted: true };
}

async function testSenderProfile(id, { testTo = '' } = {}) {
  const doc = await MarketingSenderProfile.findById(id).select('+smtpPassEncrypted').lean();
  if (!doc) throw new ApiError(404, 'SMTP sender account not found');
  const baseCfg = await getDecryptedMarketingConfig();
  const cfg = await resolveConfigForCampaign({ senderProfileId: doc._id }, baseCfg);
  try {
    const verified = await verifyMarketingProvider(cfg);
    let message = verified.message;
    if (testTo && isValidEmail(testTo)) {
      const res = await sendMarketingEmail(cfg, {
        to: normEmail(testTo),
        fromEmail: cfg.senderEmail,
        fromName: cfg.senderName,
        replyTo: cfg.replyToEmail,
        subject: `SMTP Test — ${doc.label}`,
        html: `<p>Test email sent successfully from <strong>${doc.senderEmail}</strong> (${doc.label}).</p>`,
        text: `Test email sent successfully from ${doc.senderEmail} (${doc.label}).`,
      });
      message = `${verified.message} · Test email accepted (${res.providerMessageId || 'OK'})`;
    }
    await MarketingSenderProfile.updateOne(
      { _id: doc._id },
      { $set: { lastTestedAt: new Date(), lastTestStatus: 'ok', lastTestMessage: message.slice(0, 380) } }
    );
    return { ok: true, message };
  } catch (err) {
    const msg = String(err.message || 'SMTP test failed').slice(0, 380);
    await MarketingSenderProfile.updateOne(
      { _id: doc._id },
      { $set: { lastTestedAt: new Date(), lastTestStatus: 'error', lastTestMessage: msg } }
    );
    return { ok: false, message: msg };
  }
}

/* =========================================================================
   2. VISUAL EMAIL TEMPLATES CRUD
   ========================================================================= */

async function listTemplates(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const baseFilter = await buildScopeFilter(actor, 'createdBy');
  const filter =
    actor.role === ROLES.ADMIN
      ? { isDeleted: false }
      : { isDeleted: false, $or: [{ scope: 'global' }, baseFilter] };

  if (query.category) filter.category = query.category;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [{ $or: [{ name: rx }, { subject: rx }, { category: rx }] }];
  }

  const [items, total] = await Promise.all([
    MarketingEmailTemplate.find(filter)
      .populate('websiteId', 'name domain')
      .populate('createdBy', 'name email')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    MarketingEmailTemplate.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getTemplate(id, actor) {
  const tpl = await MarketingEmailTemplate.findOne({ _id: id, isDeleted: false })
    .populate('websiteId', 'name domain')
    .lean();
  if (!tpl) throw new ApiError(404, 'Marketing email template not found');
  if (tpl.scope !== 'global' && !(await canAccessDoc(actor, tpl, 'createdBy'))) {
    throw new ApiError(403, 'Access denied to this template');
  }
  return tpl;
}

async function createTemplate(payload, actor) {
  const cfg = await getDecryptedMarketingConfig();
  const blocks = Array.isArray(payload.blocks) ? payload.blocks : [];
  const theme = payload.theme || {};
  const compiled = compileEmailTemplate({
    blocks,
    theme,
    previewText: payload.previewText || '',
    companyFooterAddress: cfg.companyFooterAddress || '',
  });

  const tpl = await MarketingEmailTemplate.create({
    name: payload.name,
    description: payload.description || '',
    category: payload.category || 'Newsletter',
    subject: payload.subject || '',
    previewText: payload.previewText || '',
    scope: actor.role === ROLES.ADMIN ? payload.scope || 'global' : payload.scope === 'global' ? 'team' : payload.scope || 'personal',
    websiteId: payload.websiteId || null,
    teamManagerId: actor.role === ROLES.SALES_MANAGER ? actor._id : actor.managerId || null,
    theme,
    blocks,
    compiledHtml: compiled.html,
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  return tpl.toJSON();
}

async function updateTemplate(id, payload, actor) {
  const tpl = await MarketingEmailTemplate.findOne({ _id: id, isDeleted: false });
  if (!tpl) throw new ApiError(404, 'Marketing email template not found');
  if (tpl.scope === 'global' && actor.role !== ROLES.ADMIN) {
    throw new ApiError(403, 'Only Admins can edit global marketing templates');
  }
  if (!(await canAccessDoc(actor, tpl, 'createdBy'))) {
    throw new ApiError(403, 'Access denied');
  }

  for (const f of ['name', 'description', 'category', 'subject', 'previewText', 'websiteId', 'isActive']) {
    if (payload[f] !== undefined) tpl[f] = payload[f];
  }
  if (payload.scope !== undefined && actor.role === ROLES.ADMIN) tpl.scope = payload.scope;
  if (payload.theme !== undefined) tpl.theme = { ...tpl.theme.toObject(), ...payload.theme };
  if (payload.blocks !== undefined) tpl.blocks = payload.blocks;

  const cfg = await getDecryptedMarketingConfig();
  tpl.compiledHtml = compileEmailTemplate({
    blocks: tpl.blocks,
    theme: tpl.theme,
    previewText: tpl.previewText,
    companyFooterAddress: cfg.companyFooterAddress || '',
  }).html;
  tpl.updatedBy = actor._id;
  await tpl.save();
  return tpl.toJSON();
}

async function duplicateTemplate(id, actor) {
  const src = await getTemplate(id, actor);
  return createTemplate(
    {
      name: `${src.name} (Copy)`,
      description: src.description,
      category: src.category,
      subject: src.subject,
      previewText: src.previewText,
      scope: actor.role === ROLES.ADMIN ? src.scope : 'personal',
      websiteId: src.websiteId?._id || src.websiteId || null,
      theme: src.theme,
      blocks: src.blocks,
    },
    actor
  );
}

async function deleteTemplate(id, actor) {
  const tpl = await MarketingEmailTemplate.findOne({ _id: id, isDeleted: false });
  if (!tpl) throw new ApiError(404, 'Template not found');
  if (tpl.scope === 'global' && actor.role !== ROLES.ADMIN) {
    throw new ApiError(403, 'Only Admins can delete global templates');
  }
  if (!(await canAccessDoc(actor, tpl, 'createdBy'))) throw new ApiError(403, 'Access denied');
  tpl.isDeleted = true;
  tpl.deletedAt = new Date();
  await tpl.save();
  return { deleted: true };
}

async function loadDefaultMarketingTemplates(actor) {
  const cfg = await getDecryptedMarketingConfig();
  const blueprints = getDefaultMarketingTemplates({
    companyFooterAddress: cfg.companyFooterAddress || '',
  });
  let created = 0;
  let skipped = 0;
  const createdItems = [];

  for (const bp of blueprints) {
    const exists = await MarketingEmailTemplate.findOne({
      name: bp.name,
      isDeleted: false,
    }).select('_id').lean();
    if (exists) {
      skipped += 1;
      continue;
    }
    const compiled = compileEmailTemplate({
      blocks: bp.blocks,
      theme: bp.theme,
      previewText: bp.previewText,
      companyFooterAddress: cfg.companyFooterAddress || '',
    });
    const doc = await MarketingEmailTemplate.create({
      ...bp,
      scope: actor.role === ROLES.ADMIN ? 'global' : 'team',
      teamManagerId: actor.role === ROLES.SALES_MANAGER ? actor._id : actor.managerId || null,
      compiledHtml: compiled.html,
      createdBy: actor._id,
      updatedBy: actor._id,
    });
    created += 1;
    createdItems.push(doc.toJSON());
  }

  return { created, skipped, totalBlueprints: blueprints.length, items: createdItems };
}

/* =========================================================================
   3. CONTACT LISTS, IMPORT, CONSENT & SUPPRESSIONS
   ========================================================================= */

async function recountList(listId) {
  const [totalContacts, subscribedContacts] = await Promise.all([
    EmailContact.countDocuments({ listId }),
    EmailContact.countDocuments({ listId, consentStatus: 'opted_in' }),
  ]);
  await EmailContactList.updateOne({ _id: listId }, { $set: { totalContacts, subscribedContacts } });
  return { totalContacts, subscribedContacts };
}

async function listContactLists(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const filter = await buildScopeFilter(actor, 'ownerId');
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    filter.websiteId = toObjectId(query.websiteId);
  }
  if (query.search) {
    filter.name = new RegExp(escapeRegex(query.search), 'i');
  }
  const [items, total] = await Promise.all([
    EmailContactList.find(filter)
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    EmailContactList.countDocuments(filter),
  ]);
  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getContactList(id, query, actor) {
  const list = await EmailContactList.findOne({ _id: id, isDeleted: false })
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email')
    .lean();
  if (!list) throw new ApiError(404, 'Contact list not found');
  if (!(await canAccessDoc(actor, list, 'ownerId'))) throw new ApiError(403, 'Access denied');

  const { page, limit, skip } = parsePagination(query);
  const cFilter = { listId: list._id };
  if (query.consentStatus) cFilter.consentStatus = query.consentStatus;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    cFilter.$or = [{ email: rx }, { fullName: rx }, { company: rx }, { city: rx }];
  }
  const [contacts, total] = await Promise.all([
    EmailContact.find(cFilter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    EmailContact.countDocuments(cFilter),
  ]);
  return { list, contacts, pagination: buildPaginationMeta(total, page, limit) };
}

async function createContactList(payload, actor) {
  const list = await EmailContactList.create({
    name: payload.name,
    description: payload.description || '',
    sourceType: payload.sourceType || 'manual',
    websiteId: payload.websiteId || null,
    ownerId: actor._id,
    teamManagerId: actor.role === ROLES.SALES_MANAGER ? actor._id : actor.managerId || null,
    savedFilters: payload.savedFilters || null,
  });
  return list.toJSON();
}

async function deleteContactList(id, actor) {
  const list = await EmailContactList.findOne({ _id: id, isDeleted: false });
  if (!list) throw new ApiError(404, 'Contact list not found');
  if (!(await canAccessDoc(actor, list, 'ownerId'))) throw new ApiError(403, 'Access denied');
  list.isDeleted = true;
  list.deletedAt = new Date();
  await list.save();
  return { deleted: true };
}

async function addManualContact(listId, payload, actor) {
  const list = await EmailContactList.findOne({ _id: listId, isDeleted: false });
  if (!list) throw new ApiError(404, 'Contact list not found');
  if (!(await canAccessDoc(actor, list, 'ownerId'))) throw new ApiError(403, 'Access denied');

  const email = normEmail(payload.email);
  if (!isValidEmail(email)) throw new ApiError(400, 'Please enter a valid email address');

  const names = payload.firstName || payload.lastName
    ? {
        firstName: payload.firstName || '',
        lastName: payload.lastName || '',
        fullName: `${payload.firstName || ''} ${payload.lastName || ''}`.trim(),
      }
    : splitName(payload.fullName || '');

  const consentStatus = payload.consentStatus || 'pending';
  const contact = await EmailContact.findOneAndUpdate(
    { listId: list._id, email },
    {
      $set: {
        firstName: names.firstName,
        lastName: names.lastName,
        fullName: names.fullName,
        company: payload.company || '',
        city: payload.city || '',
        phone: payload.phone || '',
        source: 'manual',
        consentStatus,
        consentSource: payload.consentSource || 'manual_entry',
        ...(consentStatus === 'opted_in' ? { consentedAt: new Date() } : {}),
        createdBy: actor._id,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  if (consentStatus === 'opted_in' || consentStatus === 'opted_out') {
    await EmailConsent.findOneAndUpdate(
      { email },
      {
        $set: {
          status: consentStatus,
          source: payload.consentSource || 'manual_entry',
          ...(consentStatus === 'opted_in' ? { consentedAt: new Date() } : { revokedAt: new Date() }),
          recordedBy: actor._id,
        },
      },
      { upsert: true }
    );
  }

  await recountList(list._id);
  return contact.toJSON();
}

const PDF_EMAIL_RX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PDF_PHONE_RX = /(?:\+?\d[\d\s\-().]{6,18}\d)/;
const NON_NAME_LABELS = new Set(['email', 'e-mail', 'mail', 'contact', 'to', 'from', 'name', 'client', 'lead', 'customer', 'id', 'sr', 'no', 'phone', 'mobile']);

function parseCsvRecords(csvText) {
  const cleanText = String(csvText || '').trim();
  if (!cleanText) throw new ApiError(400, 'CSV data is empty');
  const records = parse(cleanText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
    relax_column_count: true,
  });
  if (!records.length) throw new ApiError(400, 'CSV file has no data rows');
  return records;
}

function parseExcelRecords(buffer) {
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer' });
  } catch {
    throw new ApiError(400, 'Could not read Excel file. Please upload a valid .xlsx or .xls file.');
  }
  if (!workbook.SheetNames?.length) {
    throw new ApiError(400, 'Excel workbook has no sheets');
  }

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
      .filter((row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''));
    if (!matrix.length) continue;

    // If the first row already contains an email address, treat sheet as headerless
    const firstRowHasEmail = matrix[0].some((cell) => EMAIL_RX.test(String(cell ?? '').trim().toLowerCase()));
    if (firstRowHasEmail) {
      return matrix.map((row) => {
        const emailCell = row.find((cell) => EMAIL_RX.test(String(cell ?? '').trim().toLowerCase())) || '';
        const otherCells = row
          .map((cell) => String(cell ?? '').trim())
          .filter((val) => val && val !== String(emailCell).trim());
        const phoneCell = otherCells.find((val) => PDF_PHONE_RX.test(val) && val.replace(/\D/g, '').length >= 7) || '';
        const nameCell = otherCells.find((val) => val !== phoneCell && /[a-zA-Z]/.test(val) && val.length <= 80) || '';
        return {
          email: String(emailCell).trim(),
          full_name: nameCell,
          phone: phoneCell,
        };
      });
    }

    const records = XLSX.utils.sheet_to_json(sheet, { defval: '' })
      .filter((row) => Object.values(row).some((val) => String(val ?? '').trim() !== ''));
    if (records.length) return records;
  }

  throw new ApiError(400, 'Excel file has no contact rows');
}

function cleanPdfNameCandidate(raw) {
  let s = String(raw || '')
    .replace(PDF_PHONE_RX, ' ')
    .replace(/^\s*(?:\d+[.)\s-]+|[•*\-–—]+\s*)/, '')
    .replace(/[\s<,;|:\-–—(\[\]]+$/g, '')
    .replace(/^[\s<,;|:\-–—(\[\]]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || s.length < 2 || s.length > 60) return '';
  if (NON_NAME_LABELS.has(s.toLowerCase())) return '';
  if (!/^[a-zA-Z][a-zA-Z.'\-\s]*$/.test(s)) return '';
  if (s.split(' ').length > 5) return '';
  return s;
}

function extractContactsFromPdfText(text) {
  const lines = String(text || '').split(/\r?\n/);
  const records = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^--\s*\d+\s+of\s+\d+\s*--$/i.test(line)) continue;
    const matches = line.match(PDF_EMAIL_RX);
    if (!matches?.length) continue;

    if (matches.length === 1) {
      const email = matches[0];
      const idx = line.indexOf(email);
      const before = line.slice(0, idx);
      const after = line.slice(idx + email.length);
      const phoneMatch = after.match(PDF_PHONE_RX) || before.match(PDF_PHONE_RX);
      const fullName = cleanPdfNameCandidate(before);
      records.push({
        email,
        full_name: fullName,
        phone: phoneMatch ? phoneMatch[0].trim() : '',
      });
    } else {
      for (const email of matches) {
        records.push({ email, full_name: '', phone: '' });
      }
    }
  }

  return records;
}

async function parsePdfRecords(buffer) {
  let parser;
  let text = '';
  try {
    parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    text = String(result?.text || '');
  } catch (err) {
    const msg = String(err?.message || err?.name || '');
    if (/password/i.test(msg)) {
      throw new ApiError(400, 'This PDF is password-protected. Please unlock it and upload again.');
    }
    throw new ApiError(400, 'Could not read PDF file. Please ensure it is a valid, uncorrupted PDF.');
  } finally {
    if (parser && typeof parser.destroy === 'function') {
      await parser.destroy().catch(() => {});
    }
  }

  const records = extractContactsFromPdfText(text);
  if (!records.length) {
    throw new ApiError(
      400,
      'No email addresses found in this PDF. If it is a scanned/image PDF, please upload a text-based PDF, Excel (.xlsx/.xls), or CSV file.'
    );
  }
  return records;
}

async function importParsedRecords(listId, { records, columnMap = {}, markConsented = false, consentSource = 'csv_import' }, actor) {
  const list = await EmailContactList.findOne({ _id: listId, isDeleted: false });
  if (!list) throw new ApiError(404, 'Contact list not found');
  if (!(await canAccessDoc(actor, list, 'ownerId'))) throw new ApiError(403, 'Access denied');

  if (!records.length) throw new ApiError(400, 'File has no rows to import');

  const headers = Object.keys(records[0]);
  const pick = (row, field, guesses) => {
    const mapped = columnMap[field];
    if (mapped && row[mapped] !== undefined) return String(row[mapped]).trim();
    for (const h of headers) {
      if (guesses.some((g) => h.toLowerCase().includes(g))) return String(row[h] ?? '').trim();
    }
    return '';
  };

  const seenEmails = new Set();
  const suppressedDocs = await EmailSuppression.find({}).select('email').lean();
  const suppressedSet = new Set(suppressedDocs.map((s) => s.email));

  let imported = 0;
  let duplicates = 0;
  let invalid = 0;
  let suppressed = 0;
  let matchedCrm = 0;
  const errors = [];

  for (let i = 0; i < records.length; i += 1) {
    const row = records[i];
    const rowNum = i + 2;
    const email = normEmail(pick(row, 'email', ['email', 'e-mail', 'mail']));
    if (!isValidEmail(email)) {
      invalid += 1;
      errors.push({ row: rowNum, email: email || '(blank)', reason: 'Invalid email address' });
      continue;
    }
    if (seenEmails.has(email)) {
      duplicates += 1;
      errors.push({ row: rowNum, email, reason: 'Duplicate inside file' });
      continue;
    }
    seenEmails.add(email);
    if (suppressedSet.has(email)) {
      suppressed += 1;
      errors.push({ row: rowNum, email, reason: 'Suppressed / unsubscribed' });
      continue;
    }

    const rawFirst = pick(row, 'firstName', ['first_name', 'firstname', 'first name']);
    const rawLast = pick(row, 'lastName', ['last_name', 'lastname', 'last name']);
    const rawFull = pick(row, 'fullName', ['full_name', 'fullname', 'full name', 'name']);
    const names = rawFirst || rawLast
      ? { firstName: rawFirst, lastName: rawLast, fullName: `${rawFirst} ${rawLast}`.trim() || rawFull }
      : splitName(rawFull);

    // Match existing CRM records WITHOUT ever overwriting them
    const [leadMatch, clientMatch] = await Promise.all([
      Lead.findOne({ email }).select('_id websiteId').lean(),
      Client.findOne({ email }).select('_id websiteId').lean(),
    ]);
    if (leadMatch || clientMatch) matchedCrm += 1;

    await EmailContact.findOneAndUpdate(
      { listId: list._id, email },
      {
        $set: {
          firstName: names.firstName,
          lastName: names.lastName,
          fullName: names.fullName,
          company: pick(row, 'company', ['company', 'organization', 'business']),
          city: pick(row, 'city', ['city', 'location']),
          phone: pick(row, 'phone', ['phone', 'mobile', 'tel']),
          source: 'csv_import',
          crmLeadId: leadMatch?._id || null,
          crmClientId: clientMatch?._id || null,
          websiteId: list.websiteId || leadMatch?.websiteId || clientMatch?.websiteId || null,
          consentStatus: markConsented ? 'opted_in' : 'pending',
          consentSource: markConsented ? consentSource : '',
          ...(markConsented ? { consentedAt: new Date() } : {}),
          createdBy: actor._id,
        },
      },
      { upsert: true }
    );

    if (markConsented) {
      await EmailConsent.findOneAndUpdate(
        { email },
        {
          $setOnInsert: { status: 'opted_in', source: consentSource, consentedAt: new Date(), recordedBy: actor._id },
        },
        { upsert: true }
      );
    }

    imported += 1;
  }

  list.sourceType = list.sourceType === 'crm_segment' ? 'mixed' : 'csv_import';
  await list.save();
  await recountList(list._id);

  return { headers, totalRows: records.length, imported, duplicates, invalid, suppressed, matchedCrm, errors };
}

async function importCsvContacts(listId, { csvText, columnMap = {}, markConsented = false, consentSource = 'csv_import' }, actor) {
  const records = parseCsvRecords(csvText);
  return importParsedRecords(listId, { records, columnMap, markConsented, consentSource }, actor);
}

async function importContactsFile(listId, file, { columnMap = {}, markConsented = false } = {}, actor) {
  if (!file || !file.buffer) {
    throw new ApiError(400, 'Please select a CSV, Excel (.xlsx/.xls), or PDF file to upload');
  }
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  let fileType = 'csv';
  let consentSource = 'csv_import';
  let records;

  if (ext === '.xlsx' || ext === '.xls') {
    fileType = 'excel';
    consentSource = 'excel_import';
    records = parseExcelRecords(file.buffer);
  } else if (ext === '.pdf') {
    fileType = 'pdf';
    consentSource = 'pdf_import';
    records = await parsePdfRecords(file.buffer);
  } else if (ext === '.csv' || ext === '.txt') {
    fileType = 'csv';
    consentSource = 'csv_import';
    records = parseCsvRecords(file.buffer.toString('utf8'));
  } else {
    throw new ApiError(400, 'Unsupported file type. Upload .csv, .xlsx, .xls, or .pdf files only.');
  }

  const summary = await importParsedRecords(
    listId,
    { records, columnMap, markConsented: Boolean(markConsented), consentSource },
    actor
  );
  return { ...summary, fileName: file.originalname || '', fileType };
}

async function listSuppressions(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.reason) filter.reason = query.reason;
  if (query.search) filter.email = new RegExp(escapeRegex(query.search), 'i');
  const [items, total] = await Promise.all([
    EmailSuppression.find(filter).sort({ suppressedAt: -1 }).skip(skip).limit(limit).lean(),
    EmailSuppression.countDocuments(filter),
  ]);
  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function addSuppression(payload, actor) {
  const email = normEmail(payload.email);
  if (!isValidEmail(email)) throw new ApiError(400, 'Invalid email address');
  const doc = await EmailSuppression.findOneAndUpdate(
    { email },
    {
      $set: {
        reason: payload.reason || 'manual',
        detail: payload.detail || 'Manually suppressed',
        suppressedAt: new Date(),
        createdBy: actor._id,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  await EmailConsent.findOneAndUpdate(
    { email },
    { $set: { status: 'opted_out', source: payload.reason || 'manual', revokedAt: new Date(), recordedBy: actor._id } },
    { upsert: true }
  );
  await EmailContact.updateMany({ email }, { $set: { consentStatus: 'opted_out' } });
  return doc.toJSON();
}

async function removeSuppression(id) {
  const doc = await EmailSuppression.findByIdAndDelete(id).lean();
  if (!doc) throw new ApiError(404, 'Suppression entry not found');
  return { deleted: true };
}

/* =========================================================================
   4. AUDIENCE RESOLUTION (Duplicate + Invalid + Unsubscribed + Consent Safe)
   ========================================================================= */

async function listContactGroups(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const filter = await buildScopeFilter(actor, 'ownerId');
  if (query.search) filter.name = new RegExp(escapeRegex(query.search), 'i');
  const [items, total] = await Promise.all([
    EmailContactGroup.find(filter)
      .populate('listIds', 'name totalContacts subscribedContacts')
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    EmailContactGroup.countDocuments(filter),
  ]);
  const enriched = items.map((g) => ({
    ...g,
    totalContacts: (g.listIds || []).reduce((sum, l) => sum + (l?.totalContacts || 0), 0),
    subscribedContacts: (g.listIds || []).reduce((sum, l) => sum + (l?.subscribedContacts || 0), 0),
  }));
  return { items: enriched, pagination: buildPaginationMeta(total, page, limit) };
}

async function createContactGroup(payload, actor) {
  if (!payload.name?.trim()) throw new ApiError(400, 'Group name is required');
  const listIds = Array.isArray(payload.listIds)
    ? payload.listIds.filter((x) => mongoose.Types.ObjectId.isValid(String(x)))
    : [];
  const doc = await EmailContactGroup.create({
    name: payload.name.trim(),
    description: payload.description || '',
    color: payload.color || '#4f46e5',
    listIds,
    websiteId: payload.websiteId || null,
    ownerId: actor._id,
    teamManagerId: actor.role === ROLES.SALES_MANAGER ? actor._id : actor.managerId || null,
  });
  const fresh = await EmailContactGroup.findById(doc._id)
    .populate('listIds', 'name totalContacts subscribedContacts')
    .lean();
  return fresh;
}

async function updateContactGroup(id, payload, actor) {
  const doc = await EmailContactGroup.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Contact group not found');
  if (!(await canAccessDoc(actor, doc, 'ownerId'))) throw new ApiError(403, 'Access denied');
  if (payload.name !== undefined) doc.name = String(payload.name).trim();
  if (payload.description !== undefined) doc.description = payload.description;
  if (payload.color !== undefined) doc.color = payload.color;
  if (payload.websiteId !== undefined) doc.websiteId = payload.websiteId || null;
  if (Array.isArray(payload.listIds)) {
    doc.listIds = payload.listIds.filter((x) => mongoose.Types.ObjectId.isValid(String(x)));
  }
  await doc.save();
  return EmailContactGroup.findById(doc._id)
    .populate('listIds', 'name totalContacts subscribedContacts')
    .lean();
}

async function deleteContactGroup(id, actor) {
  const doc = await EmailContactGroup.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Contact group not found');
  if (!(await canAccessDoc(actor, doc, 'ownerId'))) throw new ApiError(403, 'Access denied');
  doc.isDeleted = true;
  doc.deletedAt = new Date();
  await doc.save();
  return { deleted: true };
}

async function resolveAudience(configInput, actor) {
  const cfg = await getDecryptedMarketingConfig();
  const requireConsent = cfg.requireExplicitConsent !== false;
  const rawEntries = [];

  // 1. Selected Contact Lists + Lists expanded from selected Contact Groups
  const directListIds = Array.isArray(configInput.listIds)
    ? configInput.listIds.map(String).filter((x) => mongoose.Types.ObjectId.isValid(x))
    : [];
  const groupIds = Array.isArray(configInput.groupIds)
    ? configInput.groupIds.map(String).filter((x) => mongoose.Types.ObjectId.isValid(x))
    : [];

  const mergedListIdSet = new Set(directListIds);
  if (groupIds.length) {
    const groups = await EmailContactGroup.find({ _id: { $in: groupIds }, isDeleted: false }).lean();
    for (const grp of groups) {
      if (!(await canAccessDoc(actor, grp, 'ownerId'))) continue;
      for (const lid of grp.listIds || []) mergedListIdSet.add(String(lid));
    }
  }

  const listIds = Array.from(mergedListIdSet);
  if (listIds.length) {
    const allowedLists = await EmailContactList.find({ _id: { $in: listIds }, isDeleted: false }).lean();
    for (const list of allowedLists) {
      if (!(await canAccessDoc(actor, list, 'ownerId'))) continue;
      const contacts = await EmailContact.find({ listId: list._id }).lean();
      for (const c of contacts) {
        rawEntries.push({
          email: c.email,
          firstName: c.firstName,
          lastName: c.lastName,
          fullName: c.fullName,
          company: c.company,
          city: c.city,
          source: c.source,
          crmLeadId: c.crmLeadId,
          crmClientId: c.crmClientId,
          contactListId: list._id,
          contactConsent: c.consentStatus,
        });
      }
    }
  }

  const f = configInput.audienceFilters || {};

  // 2. CRM Leads (NEVER auto-treated as consented unless explicit EmailConsent exists!)
  if (configInput.includeCrmLeads) {
    const lFilter = {};
    if (actor.role === ROLES.SALESPERSON) lFilter.assignedTo = toObjectId(actor._id);
    else if (actor.role === ROLES.SALES_MANAGER) {
      const teamIds = await getManagerTeamIds(actor._id);
      const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
      lFilter.$or = [{ assignedTo: { $in: teamIds } }, ...(managed.length ? [{ websiteId: { $in: managed } }] : [])];
    }
    if (f.websiteId && mongoose.Types.ObjectId.isValid(f.websiteId)) lFilter.websiteId = toObjectId(f.websiteId);
    if (f.assignedTo && mongoose.Types.ObjectId.isValid(f.assignedTo)) lFilter.assignedTo = toObjectId(f.assignedTo);
    if (f.stageSlug) lFilter.stageSlug = f.stageSlug;
    if (f.search) {
      const rx = new RegExp(escapeRegex(f.search), 'i');
      lFilter.$and = [{ $or: [{ name: rx }, { email: rx }] }];
    }
    if (f.dateFrom || f.dateTo) {
      lFilter.createdAt = {};
      if (f.dateFrom) lFilter.createdAt.$gte = new Date(f.dateFrom);
      if (f.dateTo) {
        const end = new Date(f.dateTo);
        if (String(f.dateTo).length === 10) end.setHours(23, 59, 59, 999);
        lFilter.createdAt.$lte = end;
      }
    }
    const leads = await Lead.find(lFilter).select('name email metadata websiteId').lean();
    for (const l of leads) {
      if (!l.email) continue;
      const names = splitName(l.name);
      rawEntries.push({
        email: l.email,
        ...names,
        company: l.metadata?.company || '',
        city: l.metadata?.city || '',
        source: 'crm_lead',
        crmLeadId: l._id,
        crmClientId: null,
        contactConsent: 'pending',
      });
    }
  }

  // 3. CRM Customers
  if (configInput.includeCrmCustomers) {
    const cFilter = {};
    if (actor.role === ROLES.SALESPERSON) cFilter.ownerId = toObjectId(actor._id);
    else if (actor.role === ROLES.SALES_MANAGER) {
      const teamIds = await getManagerTeamIds(actor._id);
      const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
      cFilter.$or = [{ ownerId: { $in: teamIds } }, ...(managed.length ? [{ websiteId: { $in: managed } }] : [])];
    }
    if (f.websiteId && mongoose.Types.ObjectId.isValid(f.websiteId)) cFilter.websiteId = toObjectId(f.websiteId);
    if (f.company) cFilter.companyName = new RegExp(escapeRegex(f.company), 'i');
    const clients = await Client.find(cFilter).select('name companyName email address').lean();
    for (const cl of clients) {
      if (!cl.email) continue;
      const names = splitName(cl.name);
      rawEntries.push({
        email: cl.email,
        ...names,
        company: cl.companyName || '',
        city: cl.address?.city || '',
        source: 'crm_customer',
        crmLeadId: null,
        crmClientId: cl._id,
        contactConsent: 'pending',
      });
    }
  }

  // Filter strictly for duplicates, invalid emails, suppressions, unsubscribes & consent
  const [suppressions, consents] = await Promise.all([
    EmailSuppression.find({}).select('email reason').lean(),
    EmailConsent.find({}).select('email status').lean(),
  ]);
  const suppressionMap = new Map(suppressions.map((s) => [s.email, s.reason]));
  const consentMap = new Map(consents.map((c) => [c.email, c.status]));

  const seen = new Set();
  const eligible = [];
  let skippedDuplicates = 0;
  let skippedInvalid = 0;
  let skippedUnsubscribed = 0;
  let skippedSuppressed = 0;
  let skippedNoConsent = 0;

  for (const r of rawEntries) {
    const email = normEmail(r.email);
    if (!isValidEmail(email)) {
      skippedInvalid += 1;
      continue;
    }
    if (seen.has(email)) {
      skippedDuplicates += 1;
      continue;
    }
    seen.add(email);

    const supReason = suppressionMap.get(email);
    if (supReason === 'unsubscribe') {
      skippedUnsubscribed += 1;
      continue;
    }
    if (supReason) {
      skippedSuppressed += 1;
      continue;
    }

    const globalConsent = consentMap.get(email);
    if (globalConsent === 'opted_out' || r.contactConsent === 'opted_out') {
      skippedUnsubscribed += 1;
      continue;
    }

    const hasConsent = globalConsent === 'opted_in' || r.contactConsent === 'opted_in';
    if (requireConsent && !hasConsent) {
      skippedNoConsent += 1;
      continue;
    }

    eligible.push({ ...r, email });
  }

  return {
    eligible,
    summary: {
      totalFound: rawEntries.length,
      eligible: eligible.length,
      skippedDuplicates,
      skippedInvalid,
      skippedUnsubscribed,
      skippedSuppressed,
      skippedNoConsent,
      requireExplicitConsent: requireConsent,
    },
  };
}

/* =========================================================================
   5. CAMPAIGNS CRUD, TEST SEND, SCHEDULE, LAUNCH, PAUSE/RESUME/CANCEL
   ========================================================================= */

async function listCampaigns(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const filter = await buildScopeFilter(actor, 'ownerId');
  if (query.status) filter.status = query.status;
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    filter.websiteId = toObjectId(query.websiteId);
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [{ $or: [{ name: rx }, { subject: rx }] }];
  }

  const [items, total] = await Promise.all([
    EmailCampaign.find(filter)
      .populate('listIds', 'name totalContacts')
      .populate('templateId', 'name category')
      .populate('ownerId', 'name email')
      .populate('websiteId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    EmailCampaign.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getCampaign(id, actor) {
  const campaign = await EmailCampaign.findOne({ _id: id, isDeleted: false })
    .populate('listIds', 'name totalContacts')
    .populate('templateId', 'name category subject previewText blocks theme')
    .populate('ownerId', 'name email')
    .populate('websiteId', 'name domain')
    .lean();
  if (!campaign) throw new ApiError(404, 'Campaign not found');
  if (!(await canAccessDoc(actor, campaign, 'ownerId'))) throw new ApiError(403, 'Access denied');
  return campaign;
}

async function compileFromTemplateOrFallback(templateId, previewText = '') {
  if (!templateId) return { html: '', text: '', templateName: '' };
  const tpl = await MarketingEmailTemplate.findById(templateId).lean();
  if (!tpl) throw new ApiError(404, 'Selected email template not found');
  const cfg = await getDecryptedMarketingConfig();
  const compiled = compileEmailTemplate({
    blocks: tpl.blocks || [],
    theme: tpl.theme || {},
    previewText: previewText || tpl.previewText || '',
    companyFooterAddress: cfg.companyFooterAddress || '',
  });
  return { html: compiled.html, text: compiled.text, templateName: tpl.name };
}

async function createCampaign(payload, actor) {
  const cfg = await getDecryptedMarketingConfig();
  const compiled = await compileFromTemplateOrFallback(payload.templateId, payload.previewText);

  const campaign = await EmailCampaign.create({
    name: payload.name,
    description: payload.description || '',
    subject: payload.subject || '',
    previewText: payload.previewText || '',
    senderName: payload.senderName || cfg.senderName || '',
    senderEmail: payload.senderEmail || cfg.senderEmail || '',
    replyToEmail: payload.replyToEmail || cfg.replyToEmail || '',
    senderProfileId: payload.senderProfileId || null,
    templateId: payload.templateId || null,
    templateName: compiled.templateName,
    compiledHtml: compiled.html || payload.compiledHtml || '',
    compiledText: compiled.text || '',
    listIds: payload.listIds || [],
    groupIds: payload.groupIds || [],
    includeCrmLeads: Boolean(payload.includeCrmLeads),
    includeCrmCustomers: Boolean(payload.includeCrmCustomers),
    audienceFilters: payload.audienceFilters || {},
    websiteId: payload.websiteId || null,
    ownerId: actor._id,
    teamManagerId: actor.role === ROLES.SALES_MANAGER ? actor._id : actor.managerId || null,
    createdBy: actor._id,
    updatedBy: actor._id,
    provider: cfg.activeProvider || 'smtp',
  });

  return campaign.toJSON();
}

async function updateCampaign(id, payload, actor) {
  const c = await EmailCampaign.findOne({ _id: id, isDeleted: false });
  if (!c) throw new ApiError(404, 'Campaign not found');
  if (!(await canAccessDoc(actor, c, 'ownerId'))) throw new ApiError(403, 'Access denied');
  if (!['draft', 'paused', 'scheduled'].includes(c.status)) {
    throw new ApiError(400, `Cannot edit campaign while status is "${c.status}"`);
  }

  for (const f of ['name', 'description', 'subject', 'previewText', 'senderName', 'senderEmail', 'replyToEmail', 'senderProfileId', 'listIds', 'groupIds', 'includeCrmLeads', 'includeCrmCustomers', 'audienceFilters', 'websiteId']) {
    if (payload[f] !== undefined) c[f] = payload[f];
  }
  if (payload.templateId !== undefined) {
    c.templateId = payload.templateId || null;
    if (c.templateId) {
      const compiled = await compileFromTemplateOrFallback(c.templateId, c.previewText);
      c.compiledHtml = compiled.html;
      c.compiledText = compiled.text;
      c.templateName = compiled.templateName;
    }
  }
  c.updatedBy = actor._id;
  await c.save();
  return c.toJSON();
}

async function deleteCampaign(id, actor) {
  const c = await EmailCampaign.findOne({ _id: id, isDeleted: false });
  if (!c) throw new ApiError(404, 'Campaign not found');
  if (!(await canAccessDoc(actor, c, 'ownerId'))) throw new ApiError(403, 'Access denied');
  if (['sending'].includes(c.status)) {
    throw new ApiError(400, 'Pause or cancel the campaign before deleting it');
  }
  c.isDeleted = true;
  c.deletedAt = new Date();
  await c.save();
  return { deleted: true };
}

async function sendTestCampaignEmail(id, toEmail, actor) {
  const c = await getCampaign(id, actor);
  const target = normEmail(toEmail);
  if (!isValidEmail(target)) throw new ApiError(400, 'Valid test email address required');
  const baseCfg = await getDecryptedMarketingConfig();
  const cfg = await resolveConfigForCampaign(c, baseCfg);
  if (!c.subject) throw new ApiError(400, 'Campaign subject is required');

  const compiled = c.templateId
    ? await compileFromTemplateOrFallback(c.templateId._id || c.templateId, c.previewText)
    : { html: c.compiledHtml, text: c.compiledText };

  const sampleRecipient = { firstName: actor.name?.split(' ')[0] || 'Test', fullName: actor.name || 'Test User', email: target, company: 'Sample Company', city: 'Sample City' };
  let html = personalizeContent(compiled.html || '<p>Preview email</p>', sampleRecipient, { unsubscribeUrl: '#', escapeValues: true });
  html = ensureUnsubscribeLink(html, '#');

  const res = await sendMarketingEmail(cfg, {
    to: target,
    toName: actor.name || '',
    fromEmail: c.senderEmail || cfg.senderEmail,
    fromName: c.senderName || cfg.senderName,
    replyTo: c.replyToEmail || cfg.replyToEmail,
    subject: `[TEST] ${personalizeContent(c.subject, sampleRecipient)}`,
    html,
    text: personalizeContent(compiled.text || '', sampleRecipient),
  });
  return { accepted: true, provider: res.provider, messageId: res.providerMessageId };
}

async function launchOrScheduleCampaign(id, { mode = 'send', scheduledAt = null, submissionKey = null }, actor) {
  const c = await EmailCampaign.findOne({ _id: id, isDeleted: false });
  if (!c) throw new ApiError(404, 'Campaign not found');
  if (!(await canAccessDoc(actor, c, 'ownerId'))) throw new ApiError(403, 'Access denied');

  if (submissionKey && c.submissionKey === submissionKey) {
    return { campaign: c.toJSON(), duplicate: true };
  }
  if (!['draft', 'scheduled'].includes(c.status)) {
    throw new ApiError(400, `Campaign cannot be launched from "${c.status}" status`);
  }
  if (!c.subject?.trim()) throw new ApiError(400, 'Email subject is required before sending');
  if (!c.templateId && !c.compiledHtml) throw new ApiError(400, 'Please select an email template first');

  const cfg = await getDecryptedMarketingConfig();
  if (c.templateId) {
    const compiled = await compileFromTemplateOrFallback(c.templateId, c.previewText);
    c.compiledHtml = compiled.html;
    c.compiledText = compiled.text;
    c.templateName = compiled.templateName;
  }

  // Snapshot audience cleanly into EmailCampaignRecipient (idempotent upsert)
  const audience = await resolveAudience(c, actor);
  if (audience.eligible.length === 0) {
    throw new ApiError(
      400,
      `No eligible recipients found. (${audience.summary.skippedNoConsent} missing consent, ${audience.summary.skippedUnsubscribed} unsubscribed, ${audience.summary.skippedSuppressed} suppressed, ${audience.summary.skippedInvalid} invalid.)`
    );
  }

  const bulkOps = audience.eligible.map((r) => ({
    updateOne: {
      filter: { campaignId: c._id, email: r.email },
      update: {
        $setOnInsert: {
          campaignId: c._id,
          email: r.email,
          firstName: r.firstName || '',
          lastName: r.lastName || '',
          fullName: r.fullName || '',
          company: r.company || '',
          city: r.city || '',
          source: r.source || '',
          crmLeadId: r.crmLeadId || null,
          crmClientId: r.crmClientId || null,
          contactListId: r.contactListId || null,
          status: 'queued',
          maxAttempts: cfg.maxRetries ?? 3,
          idempotencyKey: `em:${c._id}:${r.email}`,
          nextAttemptAt: mode === 'schedule' && scheduledAt ? new Date(scheduledAt) : new Date(),
        },
      },
      upsert: true,
    },
  }));

  if (bulkOps.length) await EmailCampaignRecipient.bulkWrite(bulkOps, { ordered: false });

  c.stats = {
    ...c.stats.toObject(),
    totalRecipients: audience.summary.eligible,
    eligible: audience.summary.eligible,
    skippedDuplicates: audience.summary.skippedDuplicates,
    skippedInvalid: audience.summary.skippedInvalid,
    skippedUnsubscribed: audience.summary.skippedUnsubscribed,
    skippedSuppressed: audience.summary.skippedSuppressed,
    skippedNoConsent: audience.summary.skippedNoConsent,
    queued: audience.summary.eligible,
  };
  c.provider = cfg.activeProvider || 'smtp';
  if (typeof submissionKey === 'string' && submissionKey.trim()) c.submissionKey = submissionKey.trim();

  if (mode === 'schedule') {
    const dt = new Date(scheduledAt);
    if (!scheduledAt || Number.isNaN(dt.getTime()) || dt <= new Date()) {
      throw new ApiError(400, 'Please pick a valid future date and time');
    }
    c.status = 'scheduled';
    c.scheduledAt = dt;
  } else {
    c.status = 'sending';
    c.startedAt = new Date();
  }
  c.updatedBy = actor._id;
  await c.save();

  if (c.templateId) {
    await MarketingEmailTemplate.updateOne({ _id: c.templateId }, { $inc: { usageCount: 1 } });
  }

  return { campaign: c.toJSON(), audienceSummary: audience.summary };
}

async function controlCampaignStatus(id, action, actor) {
  const c = await EmailCampaign.findOne({ _id: id, isDeleted: false });
  if (!c) throw new ApiError(404, 'Campaign not found');
  if (!(await canAccessDoc(actor, c, 'ownerId'))) throw new ApiError(403, 'Access denied');

  if (action === 'pause' && ['sending', 'scheduled'].includes(c.status)) {
    c.status = 'paused';
    c.pausedAt = new Date();
  } else if (action === 'resume' && c.status === 'paused') {
    c.status = 'sending';
    c.pausedAt = null;
  } else if (action === 'cancel' && ['draft', 'scheduled', 'sending', 'paused'].includes(c.status)) {
    c.status = 'cancelled';
    c.cancelledAt = new Date();
    await EmailCampaignRecipient.updateMany({ campaignId: c._id, status: 'queued' }, { $set: { status: 'cancelled' } });
  } else {
    throw new ApiError(400, `Cannot ${action} a campaign in "${c.status}" status`);
  }
  c.updatedBy = actor._id;
  await c.save();
  await recalculateCampaignStats(c._id);
  return c.toJSON();
}

/* =========================================================================
   6. OVERVIEW DASHBOARD & DETAILED CAMPAIGN REPORTS
   ========================================================================= */

function pct(num, den) {
  if (!den || den <= 0) return 0;
  return Number(((num / den) * 100).toFixed(1));
}

async function getOverviewDashboard(actor) {
  const filter = await buildScopeFilter(actor, 'ownerId');
  const campaigns = await EmailCampaign.find(filter).sort({ createdAt: -1 }).lean();

  const summary = {
    totalCampaigns: campaigns.length,
    activeCampaigns: 0,
    scheduledCampaigns: 0,
    completedCampaigns: 0,
    totalRecipients: 0,
    totalSent: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    failed: 0,
    unsubscribed: 0,
  };

  for (const c of campaigns) {
    if (c.status === 'sending') summary.activeCampaigns += 1;
    else if (c.status === 'scheduled') summary.scheduledCampaigns += 1;
    else if (c.status === 'completed') summary.completedCampaigns += 1;
    const s = c.stats || {};
    summary.totalRecipients += s.totalRecipients || 0;
    summary.totalSent += s.sent || 0;
    summary.delivered += s.delivered || 0;
    summary.opened += s.opened || 0;
    summary.clicked += s.clicked || 0;
    summary.bounced += s.bounced || 0;
    summary.failed += s.failed || 0;
    summary.unsubscribed += s.unsubscribed || 0;
  }

  const rates = {
    deliveryRate: pct(summary.delivered, summary.totalSent),
    openRate: pct(summary.opened, summary.delivered || summary.totalSent),
    clickRate: pct(summary.clicked, summary.delivered || summary.totalSent),
    bounceRate: pct(summary.bounced, summary.totalSent),
    unsubscribeRate: pct(summary.unsubscribed, summary.delivered || summary.totalSent),
  };

  const comparison = campaigns.slice(0, 8).map((c) => ({
    name: c.name.slice(0, 22),
    sent: c.stats?.sent || 0,
    delivered: c.stats?.delivered || 0,
    opened: c.stats?.opened || 0,
    clicked: c.stats?.clicked || 0,
  }));

  const campaignIds = campaigns.map((c) => c._id);
  const timeline = campaignIds.length
    ? await EmailCampaignEvent.aggregate([
        { $match: { campaignId: { $in: campaignIds }, occurredAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' } },
            sent: { $sum: { $cond: [{ $eq: ['$type', 'accepted'] }, 1, 0] } },
            delivered: { $sum: { $cond: [{ $eq: ['$type', 'delivered'] }, 1, 0] } },
            opened: { $sum: { $cond: [{ $eq: ['$type', 'opened'] }, 1, 0] } },
            clicked: { $sum: { $cond: [{ $eq: ['$type', 'clicked'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', sent: 1, delivered: 1, opened: 1, clicked: 1 } },
      ])
    : [];

  return { summary, rates, comparison, timeline, recentCampaigns: campaigns.slice(0, 10) };
}

async function getCampaignReport(id, query, actor) {
  const campaign = await getCampaign(id, actor);
  await recalculateCampaignStats(campaign._id);
  const fresh = await EmailCampaign.findById(campaign._id)
    .populate('listIds', 'name')
    .populate('ownerId', 'name email')
    .lean();

  const { page, limit, skip } = parsePagination(query);
  const rFilter = { campaignId: fresh._id };
  const tab = String(query.tab || 'all');
  if (tab === 'delivered') rFilter.deliveredAt = { $ne: null };
  else if (tab === 'opened') rFilter.openCount = { $gt: 0 };
  else if (tab === 'clicked') rFilter.clickCount = { $gt: 0 };
  else if (tab === 'replied') rFilter.repliedAt = { $ne: null };
  else if (tab === 'no_reply') {
    rFilter.sentAt = { $ne: null };
    rFilter.repliedAt = null;
  } else if (tab === 'converted') rFilter.convertedAt = { $ne: null };
  else if (tab === 'bounced') rFilter.status = 'bounced';
  else if (tab === 'failed') rFilter.status = 'failed';
  else if (tab === 'unsubscribed') rFilter.status = 'unsubscribed';
  else if (query.status) rFilter.status = query.status;

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    rFilter.$or = [{ email: rx }, { fullName: rx }, { company: rx }];
  }

  const [recipients, total] = await Promise.all([
    EmailCampaignRecipient.find(rFilter).sort({ lastActivityAt: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    EmailCampaignRecipient.countDocuments(rFilter),
  ]);

  // Real CRM conversion check: leads created after campaign start with matching email or UTM campaign
  const sentRecipientEmails = await EmailCampaignRecipient.find({
    campaignId: fresh._id,
    sentAt: { $ne: null },
  }).distinct('email');
  const utmSlug = String(fresh.name || fresh._id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const startWindow = fresh.startedAt || fresh.createdAt;
  const leadMatches = sentRecipientEmails.length
    ? await Lead.countDocuments({
        createdAt: { $gte: startWindow },
        $or: [
          { email: { $in: sentRecipientEmails } },
          ...(utmSlug ? [{ 'utm.campaign': utmSlug }] : []),
        ],
      })
    : 0;

  // Enrich each recipient row with matching CRM Lead (read-only) so user can jump straight to the Lead
  const pageLeadIds = recipients.map((r) => r.crmLeadId).filter(Boolean);
  const pageEmails = recipients.map((r) => r.email).filter(Boolean);
  const matchingLeads =
    pageLeadIds.length || pageEmails.length
      ? await Lead.find({
          $or: [
            ...(pageLeadIds.length ? [{ _id: { $in: pageLeadIds } }] : []),
            ...(pageEmails.length ? [{ email: { $in: pageEmails } }] : []),
          ],
        })
          .select('_id name email stageSlug dealValue websiteId')
          .sort({ createdAt: -1 })
          .lean()
      : [];
  const leadById = new Map(matchingLeads.map((l) => [String(l._id), l]));
  const leadByEmail = new Map();
  for (const l of matchingLeads) {
    if (l.email && !leadByEmail.has(l.email)) leadByEmail.set(l.email, l);
  }
  const enrichedRecipients = recipients.map((r) => ({
    ...r,
    linkedLead: (r.crmLeadId && leadById.get(String(r.crmLeadId))) || leadByEmail.get(r.email) || null,
  }));

  const s = fresh.stats || {};
  return {
    campaign: fresh,
    rates: {
      deliveryRate: pct(s.delivered, s.sent),
      openRate: pct(s.opened, s.delivered || s.sent),
      clickRate: pct(s.clicked, s.delivered || s.sent),
      bounceRate: pct(s.bounced, s.sent),
      unsubscribeRate: pct(s.unsubscribed, s.delivered || s.sent),
      replyRate: pct(s.replied, s.sent),
      conversionRate: pct(s.converted || leadMatches, s.sent),
      leadMatches,
    },
    recipients: enrichedRecipients,
    pagination: buildPaginationMeta(total, page, limit),
  };
}

async function createOrLinkLeadFromRecipient(campaignId, recipientId, payload, actor) {
  const campaign = await getCampaign(campaignId, actor);
  const rec = await EmailCampaignRecipient.findOne({ _id: recipientId, campaignId });
  if (!rec) throw new ApiError(404, 'Campaign recipient not found');

  // If already linked or matching Lead exists by email, reuse & link without duplicating
  let existing = rec.crmLeadId ? await Lead.findById(rec.crmLeadId).lean() : null;
  if (!existing && rec.email) {
    existing = await Lead.findOne({ email: rec.email }).sort({ createdAt: -1 }).lean();
  }
  if (existing) {
    if (!rec.crmLeadId) {
      rec.crmLeadId = existing._id;
      await rec.save();
    }
    return { lead: existing, created: false };
  }

  let websiteId = payload?.websiteId || campaign.websiteId?._id || campaign.websiteId || null;
  if (!websiteId) {
    const firstWebsite = await Website.findOne({ isActive: { $ne: false } }).select('_id').sort({ createdAt: 1 }).lean();
    if (!firstWebsite) {
      throw new ApiError(400, 'Please register at least one Website before creating a Lead');
    }
    websiteId = firstWebsite._id;
  }

  const defaultStage = await PipelineStage.findOne({})
    .sort({ isDefault: -1, order: 1 })
    .select('_id slug')
    .lean();

  const utmSlug = String(campaign.name || campaign._id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  const leadName = rec.fullName || rec.firstName || rec.email.split('@')[0] || 'Email Lead';
  const msgParts = [`Created from Email Campaign: "${campaign.name}"`];
  if (rec.replySnippet) msgParts.push(`Reply: ${rec.replySnippet}`);
  if (rec.company) msgParts.push(`Company: ${rec.company}`);
  if (rec.city) msgParts.push(`City: ${rec.city}`);

  const lead = await Lead.create({
    websiteId,
    name: leadName,
    email: rec.email,
    source: 'Email Campaign',
    formName: campaign.name,
    message: msgParts.join('\n'),
    campaign: { name: campaign.name, id: String(campaign._id) },
    utm: { source: 'email_campaign', medium: 'email', campaign: utmSlug },
    metadata: {
      company: rec.company || '',
      city: rec.city || '',
      emailCampaignId: String(campaign._id),
      recipientId: String(rec._id),
    },
    assignedTo: actor._id,
    assignmentSource: 'manual',
    stageId: defaultStage?._id || null,
    stageSlug: defaultStage?.slug || 'new',
    origin: 'manual',
    createdBy: actor._id,
    lastActivityAt: new Date(),
  });

  await Activity.create({
    leadId: lead._id,
    websiteId,
    userId: actor._id,
    type: 'lead_created',
    title: 'Lead created from Email Campaign',
    content: rec.replySnippet
      ? `Campaign "${campaign.name}" reply: ${rec.replySnippet}`
      : `Converted from recipient in campaign "${campaign.name}"`,
    metadata: { campaignId: String(campaign._id), recipientId: String(rec._id) },
  }).catch(() => {});

  rec.crmLeadId = lead._id;
  if (!rec.convertedAt) {
    rec.convertedAt = new Date();
    rec.conversionNote = `Lead created from campaign`;
  }
  rec.lastActivityAt = new Date();
  await rec.save();
  await recalculateCampaignStats(rec.campaignId);

  return { lead: lead.toJSON(), created: true };
}

async function updateRecipientEngagement(campaignId, recipientId, payload, actor) {
  await getCampaign(campaignId, actor);
  const rec = await EmailCampaignRecipient.findOne({ _id: recipientId, campaignId });
  if (!rec) throw new ApiError(404, 'Campaign recipient not found');

  const action = String(payload.action || '');
  const now = new Date();

  if (action === 'mark_replied') {
    rec.repliedAt = now;
    rec.replySource = 'manual';
    if (payload.note) rec.replySnippet = String(payload.note).slice(0, 480);
    rec.lastActivityAt = now;
    await EmailCampaignEvent.create({
      eventKey: `manual_reply:${rec._id}:${Date.now()}`,
      campaignId: rec.campaignId,
      recipientId: rec._id,
      email: rec.email,
      type: 'replied',
      provider: 'manual',
      detail: payload.note ? `Marked replied: ${String(payload.note).slice(0, 300)}` : `Marked replied by ${actor.name || 'user'}`,
    }).catch(() => {});

    // Log reply on linked/matching CRM Lead timeline too
    const leadDoc = (rec.crmLeadId && (await Lead.findById(rec.crmLeadId).select('_id websiteId').lean()))
      || (await Lead.findOne({ email: rec.email }).select('_id websiteId').sort({ createdAt: -1 }).lean());
    if (leadDoc) {
      rec.crmLeadId = leadDoc._id;
      await Activity.create({
        leadId: leadDoc._id,
        websiteId: leadDoc.websiteId,
        userId: actor._id,
        type: 'email',
        title: 'Email Campaign Reply Received',
        content: payload.note ? String(payload.note).slice(0, 500) : `Marked replied by ${actor.name || 'user'}`,
        metadata: { campaignId: String(rec.campaignId), recipientId: String(rec._id) },
      }).catch(() => {});
      await Lead.updateOne({ _id: leadDoc._id }, { $set: { lastActivityAt: now } }).catch(() => {});
    }
  } else if (action === 'unmark_replied') {
    rec.repliedAt = null;
    rec.replySource = '';
    rec.replySnippet = '';
    rec.replySubject = '';
    rec.replyMessageId = '';
  } else if (action === 'mark_converted') {
    rec.convertedAt = now;
    rec.conversionNote = String(payload.note || '').slice(0, 290);
    rec.conversionValue = Math.max(0, Number(payload.value) || 0);
    rec.lastActivityAt = now;
    await EmailCampaignEvent.create({
      eventKey: `manual_conv:${rec._id}:${Date.now()}`,
      campaignId: rec.campaignId,
      recipientId: rec._id,
      email: rec.email,
      type: 'converted',
      provider: 'manual',
      detail: `Marked converted${rec.conversionValue ? ` (${rec.conversionValue})` : ''}${rec.conversionNote ? ` — ${rec.conversionNote}` : ''}`,
    }).catch(() => {});
  } else if (action === 'unmark_converted') {
    rec.convertedAt = null;
    rec.conversionNote = '';
    rec.conversionValue = 0;
  } else {
    throw new ApiError(400, 'Invalid engagement action');
  }

  await rec.save();
  await recalculateCampaignStats(rec.campaignId);
  return rec.toJSON();
}

async function createFollowUpListFromNoReply(campaignId, actor) {
  const campaign = await getCampaign(campaignId, actor);
  const noReply = await EmailCampaignRecipient.find({
    campaignId: campaign._id,
    sentAt: { $ne: null },
    repliedAt: null,
    status: { $nin: ['bounced', 'complained', 'unsubscribed', 'failed'] },
  }).lean();

  if (!noReply.length) {
    throw new ApiError(400, 'No eligible "No Reply" recipients found for follow-up');
  }

  const listName = `Follow-Up (No Reply): ${campaign.name}`.slice(0, 155);
  const list = await EmailContactList.create({
    name: listName,
    description: `Auto-created from recipients who did not reply to "${campaign.name}".`,
    sourceType: 'manual',
    websiteId: campaign.websiteId?._id || campaign.websiteId || null,
    ownerId: actor._id,
    teamManagerId: actor.role === ROLES.SALES_MANAGER ? actor._id : actor.managerId || null,
  });

  const docs = noReply.map((r) => ({
    listId: list._id,
    email: r.email,
    firstName: r.firstName || '',
    lastName: r.lastName || '',
    fullName: r.fullName || '',
    company: r.company || '',
    city: r.city || '',
    source: 'manual',
    crmLeadId: r.crmLeadId || null,
    crmClientId: r.crmClientId || null,
    consentStatus: 'opted_in',
    consentSource: 'campaign_followup',
    consentedAt: new Date(),
    createdBy: actor._id,
  }));

  await EmailContact.insertMany(docs, { ordered: false }).catch(() => {});
  await recountList(list._id);
  return { list: list.toJSON(), count: docs.length };
}

async function getRecipientActivity(campaignId, recipientId, actor) {
  await getCampaign(campaignId, actor);
  const events = await EmailCampaignEvent.find({ campaignId, recipientId }).sort({ occurredAt: -1 }).lean();
  return { events };
}

async function exportCampaignCsv(id, actor) {
  const campaign = await getCampaign(id, actor);
  const rows = await EmailCampaignRecipient.find({ campaignId: campaign._id }).sort({ createdAt: 1 }).lean();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Name', 'Email', 'Company', 'City', 'Status', 'Sent At', 'Delivered At', 'Open Count', 'Click Count', 'Replied', 'Replied At', 'Reply Snippet', 'Converted', 'Conversion Value', 'Failure Reason'];
  const lines = [
    header.map(esc).join(','),
    ...rows.map((r) =>
      [
        r.fullName, r.email, r.company, r.city, r.status,
        r.sentAt || '', r.deliveredAt || '', r.openCount || 0, r.clickCount || 0,
        r.repliedAt ? 'Yes' : 'No', r.repliedAt || '', r.replySnippet || '',
        r.convertedAt ? 'Yes' : 'No', r.conversionValue || 0, r.failureReason || '',
      ].map(esc).join(',')
    ),
  ];
  return { filename: `${campaign.name.replace(/[^a-z0-9-_]+/gi, '_')}_report.csv`, csv: lines.join('\n') };
}

/* =========================================================================
   7. PUBLIC TRACKING, UNSUBSCRIBE & VERIFIED PROVIDER WEBHOOKS
   ========================================================================= */

async function handleUnsubscribe(rawToken) {
  const tokenHash = sha256(String(rawToken || ''));
  const recipient = await EmailCampaignRecipient.findOne({ unsubscribeTokenHash: tokenHash });
  if (!recipient) return { ok: false, message: 'Invalid or expired unsubscribe link.' };

  if (recipient.status !== 'unsubscribed') {
    recipient.status = 'unsubscribed';
    recipient.unsubscribedAt = new Date();
    recipient.lastActivityAt = new Date();
    await recipient.save();
  }

  await Promise.all([
    EmailSuppression.findOneAndUpdate(
      { email: recipient.email },
      { $set: { reason: 'unsubscribe', campaignId: recipient.campaignId, detail: 'Unsubscribed via email link', suppressedAt: new Date() } },
      { upsert: true }
    ),
    EmailConsent.findOneAndUpdate(
      { email: recipient.email },
      { $set: { status: 'opted_out', source: 'unsubscribe_link', revokedAt: new Date() } },
      { upsert: true }
    ),
    EmailContact.updateMany({ email: recipient.email }, { $set: { consentStatus: 'opted_out' } }),
    EmailCampaignEvent.create({
      eventKey: `unsub:${recipient._id}`,
      campaignId: recipient.campaignId,
      recipientId: recipient._id,
      email: recipient.email,
      type: 'unsubscribed',
      detail: 'Recipient clicked unsubscribe link',
    }).catch(() => {}),
  ]);

  await recalculateCampaignStats(recipient.campaignId);
  return { ok: true, email: recipient.email };
}

async function handleOpenPixel(rawToken) {
  const tokenHash = sha256(String(rawToken || ''));
  const recipient = await EmailCampaignRecipient.findOne({ unsubscribeTokenHash: tokenHash });
  if (!recipient) return;

  const isFirst = !recipient.openedAt;
  recipient.openCount = (recipient.openCount || 0) + 1;
  if (isFirst) recipient.openedAt = new Date();
  if (!['clicked', 'bounced', 'complained', 'unsubscribed'].includes(recipient.status)) {
    recipient.status = 'opened';
  }
  recipient.lastActivityAt = new Date();
  await recipient.save();

  await EmailCampaignEvent.create({
    eventKey: `open:${recipient._id}:${recipient.openCount}`,
    campaignId: recipient.campaignId,
    recipientId: recipient._id,
    email: recipient.email,
    type: 'opened',
  }).catch(() => {});

  await recalculateCampaignStats(recipient.campaignId);
}

async function handleClickRedirect(rawToken, targetUrl) {
  const safe = /^https?:\/\//i.test(String(targetUrl || '')) ? String(targetUrl) : '/';
  const tokenHash = sha256(String(rawToken || ''));
  const recipient = await EmailCampaignRecipient.findOne({ unsubscribeTokenHash: tokenHash });
  if (recipient) {
    recipient.clickCount = (recipient.clickCount || 0) + 1;
    if (!recipient.clickedAt) recipient.clickedAt = new Date();
    if (!['bounced', 'complained', 'unsubscribed'].includes(recipient.status)) {
      recipient.status = 'clicked';
    }
    recipient.lastActivityAt = new Date();
    await recipient.save();

    await EmailCampaignEvent.create({
      eventKey: `click:${recipient._id}:${recipient.clickCount}`,
      campaignId: recipient.campaignId,
      recipientId: recipient._id,
      email: recipient.email,
      type: 'clicked',
      url: safe.slice(0, 950),
    }).catch(() => {});

    await recalculateCampaignStats(recipient.campaignId);
  }
  return safe;
}

async function applyProviderEvent({ eventKey, provider, providerMessageId, email, type, detail = '', url = '', meta = {} }) {
  const recipient = providerMessageId
    ? await EmailCampaignRecipient.findOne({ providerMessageId })
    : email
      ? await EmailCampaignRecipient.findOne({ email: normEmail(email) }).sort({ sentAt: -1 })
      : null;

  if (!recipient) return false;

  try {
    await EmailCampaignEvent.create({
      eventKey,
      campaignId: recipient.campaignId,
      recipientId: recipient._id,
      email: recipient.email,
      type,
      provider,
      url: String(url || '').slice(0, 950),
      detail: String(detail || '').slice(0, 480),
      meta,
    });
  } catch (err) {
    if (err.code === 11000) return false; // duplicate webhook event ignored safely
    throw err;
  }

  const now = new Date();
  recipient.lastActivityAt = now;
  if (type === 'delivered') {
    if (!recipient.deliveredAt) recipient.deliveredAt = now;
    if (['queued', 'processing', 'accepted'].includes(recipient.status)) recipient.status = 'delivered';
  } else if (type === 'opened') {
    recipient.openCount = (recipient.openCount || 0) + 1;
    if (!recipient.openedAt) recipient.openedAt = now;
    if (!['clicked', 'bounced', 'complained', 'unsubscribed'].includes(recipient.status)) recipient.status = 'opened';
  } else if (type === 'clicked') {
    recipient.clickCount = (recipient.clickCount || 0) + 1;
    if (!recipient.clickedAt) recipient.clickedAt = now;
    if (!['bounced', 'complained', 'unsubscribed'].includes(recipient.status)) recipient.status = 'clicked';
  } else if (type === 'bounced' || type === 'complained') {
    recipient.status = type;
    if (type === 'bounced') recipient.bouncedAt = now;
    recipient.failureReason = String(detail || type).slice(0, 480);
    await EmailSuppression.findOneAndUpdate(
      { email: recipient.email },
      { $set: { reason: type === 'complained' ? 'complaint' : 'hard_bounce', provider, eventId: eventKey, detail: recipient.failureReason, campaignId: recipient.campaignId, suppressedAt: now } },
      { upsert: true }
    );
    await EmailContact.updateMany({ email: recipient.email }, { $set: { consentStatus: 'opted_out' } });
  } else if (type === 'unsubscribed') {
    recipient.status = 'unsubscribed';
    recipient.unsubscribedAt = now;
    await EmailSuppression.findOneAndUpdate(
      { email: recipient.email },
      { $set: { reason: 'unsubscribe', provider, eventId: eventKey, campaignId: recipient.campaignId, suppressedAt: now } },
      { upsert: true }
    );
  }
  await recipient.save();
  await recalculateCampaignStats(recipient.campaignId);
  return true;
}

async function handleSendGridWebhook({ rawBody, events, signatureHeader }) {
  const cfg = await getDecryptedMarketingConfig();
  if (cfg.sendgridWebhookSecret && !verifyHmacSha256Signature(rawBody, signatureHeader, cfg.sendgridWebhookSecret)) {
    throw new ApiError(403, 'Invalid SendGrid webhook signature');
  }
  const map = {
    delivered: 'delivered',
    open: 'opened',
    click: 'clicked',
    bounce: 'bounced',
    dropped: 'bounced',
    spamreport: 'complained',
    unsubscribe: 'unsubscribed',
    group_unsubscribe: 'unsubscribed',
  };
  let processed = 0;
  for (const ev of Array.isArray(events) ? events : []) {
    const type = map[ev?.event];
    if (!type) continue;
    const msgId = ev.sg_message_id ? String(ev.sg_message_id).split('.')[0] : null;
    const key = `sg:${ev.sg_event_id || `${ev.event}:${msgId}:${ev.timestamp}`}`;
    const ok = await applyProviderEvent({
      eventKey: key,
      provider: 'sendgrid',
      providerMessageId: msgId,
      email: ev.email,
      type,
      detail: ev.reason || ev.response || '',
      url: ev.url || '',
    });
    if (ok) processed += 1;
  }
  return { processed };
}

async function handleSesWebhook({ body, secretHeader }) {
  const cfg = await getDecryptedMarketingConfig();
  if (cfg.sesWebhookSecret && secretHeader !== cfg.sesWebhookSecret) {
    throw new ApiError(403, 'Invalid SES webhook secret');
  }
  const message = typeof body?.Message === 'string' ? JSON.parse(body.Message) : body;
  const evType = message?.eventType || message?.notificationType || '';
  const msgId = message?.mail?.messageId || null;
  let type = null;
  let detail = '';
  if (evType === 'Delivery') type = 'delivered';
  else if (evType === 'Open') type = 'opened';
  else if (evType === 'Click') type = 'clicked';
  else if (evType === 'Bounce') { type = 'bounced'; detail = message?.bounce?.bounceType || 'Bounce'; }
  else if (evType === 'Complaint') { type = 'complained'; detail = 'Spam complaint'; }
  if (!type) return { processed: 0 };

  const key = `ses:${message?.mail?.messageId || ''}:${evType}:${body?.MessageId || Date.now()}`;
  const ok = await applyProviderEvent({
    eventKey: key,
    provider: 'ses',
    providerMessageId: msgId,
    email: message?.mail?.destination?.[0] || '',
    type,
    detail,
    url: message?.click?.link || '',
  });
  return { processed: ok ? 1 : 0 };
}

function saveUploadedMarketingImage(file) {
  if (!file) throw new ApiError(400, 'Image file is required');
  const dir = path.resolve(env.uploadDir, 'marketing');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const safeExt = path.extname(file.originalname || '.png').replace(/[^a-zA-Z0-9.]/g, '') || '.png';
  const filename = `${crypto.randomUUID()}${safeExt}`;
  fs.writeFileSync(path.join(dir, filename), file.buffer);
  return { filename, url: `/api/v1/email-marketing/assets/${filename}` };
}

function getUploadedMarketingImagePath(filename) {
  const safe = path.basename(String(filename || ''));
  const full = path.resolve(env.uploadDir, 'marketing', safe);
  if (!fs.existsSync(full)) throw new ApiError(404, 'Image not found');
  return full;
}

module.exports = {
  getSettings,
  updateSettings,
  testProviderConnection,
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
  loadDefaultMarketingTemplates,
  listContactLists,
  listContactGroups,
  createContactGroup,
  updateContactGroup,
  deleteContactGroup,
  getContactList,
  createContactList,
  deleteContactList,
  addManualContact,
  importCsvContacts,
  importContactsFile,
  parseCsvRecords,
  parseExcelRecords,
  parsePdfRecords,
  listSuppressions,
  addSuppression,
  removeSuppression,
  resolveAudience,
  listCampaigns,
  getCampaign,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  sendTestCampaignEmail,
  launchOrScheduleCampaign,
  controlCampaignStatus,
  getOverviewDashboard,
  getCampaignReport,
  updateRecipientEngagement,
  createOrLinkLeadFromRecipient,
  createFollowUpListFromNoReply,
  getRecipientActivity,
  exportCampaignCsv,
  handleUnsubscribe,
  handleOpenPixel,
  handleClickRedirect,
  handleSendGridWebhook,
  handleSesWebhook,
  saveUploadedMarketingImage,
  getUploadedMarketingImagePath,
};
