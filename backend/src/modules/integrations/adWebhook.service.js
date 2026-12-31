const crypto = require('crypto');
const AdWebhook = require('./adWebhook.model');
const IntegrationLog = require('./integrationLog.model');
const Website = require('../websites/website.model');
const { ingestLead } = require('./integration.service');
const {
  encryptSecret,
  decryptSecret,
  verifyHmacSha256Signature,
} = require('../../utils/encryption');
const ApiError = require('../../utils/ApiError');

function timingSafeEquals(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  try {
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function toPublicView(doc) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    _id: obj._id,
    name: obj.name,
    platform: obj.platform,
    websiteId: obj.websiteId,
    isActive: obj.isActive,
    metaPageId: obj.metaPageId || '',
    metaGraphVersion: obj.metaGraphVersion || 'v21.0',
    hasVerifyToken: Boolean(obj.metaVerifyTokenEncrypted),
    hasAppSecret: Boolean(obj.metaAppSecretEncrypted),
    hasPageAccessToken: Boolean(obj.metaPageAccessTokenEncrypted),
    googleCampaignId: obj.googleCampaignId || '',
    hasGoogleKey: Boolean(obj.googleKeyEncrypted),
    leadsReceivedCount: obj.leadsReceivedCount || 0,
    lastEventAt: obj.lastEventAt || null,
    lastLeadAt: obj.lastLeadAt || null,
    lastError: obj.lastError || '',
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

const SECRET_SELECT =
  '+metaVerifyTokenEncrypted +metaAppSecretEncrypted +metaPageAccessTokenEncrypted +googleKeyEncrypted';

async function listAdWebhooks() {
  const docs = await AdWebhook.find({})
    .select(SECRET_SELECT)
    .populate('websiteId', 'name domain isActive')
    .sort({ createdAt: -1 })
    .lean();
  return { items: docs.map(toPublicView) };
}

async function createAdWebhook(payload, actor) {
  const website = await Website.findById(payload.websiteId).select('_id name isActive').lean();
  if (!website) throw new ApiError(404, 'Selected website not found');

  if (payload.platform === 'meta') {
    if (!payload.metaVerifyToken) {
      throw new ApiError(400, 'Meta Verify Token is required');
    }
    if (!payload.metaAppSecret) {
      throw new ApiError(400, 'Meta App Secret is required for webhook signature verification');
    }
    if (!payload.metaPageAccessToken) {
      throw new ApiError(400, 'Meta Page Access Token is required to fetch lead details');
    }
  } else if (payload.platform === 'google') {
    if (!payload.googleKey) {
      throw new ApiError(400, 'Google Ads Webhook Key is required');
    }
  }

  const created = await AdWebhook.create({
    name: payload.name,
    platform: payload.platform,
    websiteId: payload.websiteId,
    isActive: payload.isActive !== false,
    metaPageId: payload.platform === 'meta' ? payload.metaPageId || '' : '',
    metaVerifyTokenEncrypted: payload.platform === 'meta' ? encryptSecret(payload.metaVerifyToken) : '',
    metaAppSecretEncrypted: payload.platform === 'meta' ? encryptSecret(payload.metaAppSecret) : '',
    metaPageAccessTokenEncrypted: payload.platform === 'meta' ? encryptSecret(payload.metaPageAccessToken) : '',
    metaGraphVersion: payload.metaGraphVersion || 'v21.0',
    googleKeyEncrypted: payload.platform === 'google' ? encryptSecret(payload.googleKey) : '',
    googleCampaignId: payload.platform === 'google' ? payload.googleCampaignId || '' : '',
    createdBy: actor?._id || null,
  });

  const fresh = await AdWebhook.findById(created._id)
    .select(SECRET_SELECT)
    .populate('websiteId', 'name domain isActive')
    .lean();
  return toPublicView(fresh);
}

async function updateAdWebhook(id, payload) {
  const doc = await AdWebhook.findById(id).select(SECRET_SELECT);
  if (!doc) throw new ApiError(404, 'Ad webhook connection not found');

  if (payload.websiteId) {
    const website = await Website.findById(payload.websiteId).select('_id').lean();
    if (!website) throw new ApiError(404, 'Selected website not found');
    doc.websiteId = payload.websiteId;
  }
  if (payload.name !== undefined) doc.name = payload.name;
  if (payload.isActive !== undefined) doc.isActive = payload.isActive;

  if (doc.platform === 'meta') {
    if (payload.metaPageId !== undefined) doc.metaPageId = payload.metaPageId;
    if (payload.metaGraphVersion !== undefined) doc.metaGraphVersion = payload.metaGraphVersion;
    if (payload.metaVerifyToken) doc.metaVerifyTokenEncrypted = encryptSecret(payload.metaVerifyToken);
    if (payload.metaAppSecret) doc.metaAppSecretEncrypted = encryptSecret(payload.metaAppSecret);
    if (payload.metaPageAccessToken) doc.metaPageAccessTokenEncrypted = encryptSecret(payload.metaPageAccessToken);
  } else if (doc.platform === 'google') {
    if (payload.googleCampaignId !== undefined) doc.googleCampaignId = payload.googleCampaignId;
    if (payload.googleKey) doc.googleKeyEncrypted = encryptSecret(payload.googleKey);
  }

  await doc.save();
  const fresh = await AdWebhook.findById(doc._id)
    .select(SECRET_SELECT)
    .populate('websiteId', 'name domain isActive')
    .lean();
  return toPublicView(fresh);
}

async function deleteAdWebhook(id) {
  const doc = await AdWebhook.findByIdAndDelete(id).lean();
  if (!doc) throw new ApiError(404, 'Ad webhook connection not found');
  return { deleted: true };
}

async function rotateAdWebhookKey(id) {
  const doc = await AdWebhook.findById(id).select(SECRET_SELECT);
  if (!doc) throw new ApiError(404, 'Ad webhook connection not found');

  const prefix = doc.platform === 'meta' ? 'meta_vfy_' : 'gads_key_';
  const newKey = `${prefix}${crypto.randomBytes(18).toString('hex')}`;

  if (doc.platform === 'meta') {
    doc.metaVerifyTokenEncrypted = encryptSecret(newKey);
  } else {
    doc.googleKeyEncrypted = encryptSecret(newKey);
  }
  doc.lastError = '';
  await doc.save();

  const fresh = await AdWebhook.findById(doc._id)
    .select(SECRET_SELECT)
    .populate('websiteId', 'name domain isActive')
    .lean();

  return {
    item: toPublicView(fresh),
    newKey,
    keyLabel: doc.platform === 'meta' ? 'Meta Verify Token' : 'Google Webhook Key',
  };
}

/* =========================================================================
   META LEAD ADS WEBHOOK (Verification + Signature Check + Graph Fetch)
   ========================================================================= */

async function verifyMetaWebhook(query) {
  const mode = String(query['hub.mode'] || '');
  const token = String(query['hub.verify_token'] || '');
  const challenge = String(query['hub.challenge'] || '');
  if (mode !== 'subscribe' || !token || !challenge) {
    throw new ApiError(403, 'Meta webhook verification failed');
  }

  const hooks = await AdWebhook.find({ platform: 'meta', isActive: true })
    .select('+metaVerifyTokenEncrypted')
    .lean();

  const matched = hooks.some((h) => timingSafeEquals(decryptSecret(h.metaVerifyTokenEncrypted), token));
  if (!matched) {
    throw new ApiError(403, 'Invalid Meta verify token');
  }
  return challenge;
}

function parseMetaFieldData(fieldData = []) {
  let fullName = '';
  let firstName = '';
  let lastName = '';
  let email = '';
  let phone = '';
  let message = '';
  const metadata = {};

  for (const item of Array.isArray(fieldData) ? fieldData : []) {
    const rawKey = String(item?.name || '').trim();
    if (!rawKey) continue;
    const key = rawKey.toLowerCase();
    const values = Array.isArray(item?.values) ? item.values.filter((v) => v !== null && v !== undefined && String(v).trim() !== '') : [];
    const val = values.join(', ').trim();
    if (!val) continue;

    if (key === 'full_name' || key === 'name') fullName = val;
    else if (key === 'first_name') firstName = val;
    else if (key === 'last_name') lastName = val;
    else if (key === 'email' || key === 'work_email') email = val;
    else if (key === 'phone_number' || key === 'phone' || key === 'mobile') phone = val;
    else if (key === 'message' || key === 'comments' || key === 'notes') message = val;
    else metadata[rawKey] = val;
  }

  const name = (fullName || `${firstName} ${lastName}`.trim() || email || phone || 'Meta Lead').slice(0, 160);
  return { name, email, phone, message, metadata };
}

async function processSingleMetaLead({ hook, value, ipAddress }) {
  const leadgenId = String(value?.leadgen_id || '').trim();
  if (!leadgenId) return;

  const website = await Website.findById(hook.websiteId).lean();
  if (!website || !website.isActive) {
    await AdWebhook.updateOne(
      { _id: hook._id },
      { $set: { lastError: 'Mapped website is missing or inactive', lastEventAt: new Date() } }
    );
    return;
  }

  const pageToken = decryptSecret(hook.metaPageAccessTokenEncrypted);
  const version = hook.metaGraphVersion || 'v21.0';
  const fields = 'id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id';
  const url = `https://graph.facebook.com/${version}/${encodeURIComponent(leadgenId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(pageToken)}`;

  let graphData;
  try {
    const resp = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(12000) });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`Meta Graph API HTTP ${resp.status}: ${errBody.slice(0, 200)}`);
    }
    graphData = await resp.json();
  } catch (err) {
    const safeErr = String(err.message || 'Meta Graph fetch failed').slice(0, 400);
    await Promise.all([
      AdWebhook.updateOne(
        { _id: hook._id },
        { $set: { lastError: safeErr, lastEventAt: new Date() } }
      ),
      IntegrationLog.create({
        websiteId: website._id,
        endpoint: '/api/integrations/meta/webhook',
        status: 'error',
        statusCode: 502,
        externalLeadId: `meta:${leadgenId}`,
        message: safeErr,
        ipAddress,
      }),
    ]);
    return;
  }

  const parsed = parseMetaFieldData(graphData.field_data);
  const payload = {
    name: parsed.name,
    email: parsed.email,
    phone: parsed.phone,
    message: parsed.message,
    source: 'meta_ads',
    formName: String(graphData.form_id || value.form_id || 'Meta Lead Form').slice(0, 120),
    pageUrl: '',
    externalLeadId: `meta:${leadgenId}`,
    idempotencyKey: `meta:${leadgenId}`,
    campaign: {
      name: String(graphData.campaign_name || '').slice(0, 160),
      id: String(graphData.campaign_id || '').slice(0, 160),
      adSet: String(graphData.adset_name || value.adgroup_id || '').slice(0, 160),
      adName: String(graphData.ad_name || value.ad_id || '').slice(0, 160),
    },
    utm: {
      source: 'meta',
      medium: 'paid_social',
      campaign: String(graphData.campaign_name || graphData.campaign_id || '').slice(0, 160),
      term: '',
      content: String(graphData.ad_name || '').slice(0, 160),
    },
    metadata: {
      ...parsed.metadata,
      metaPageId: String(value.page_id || hook.metaPageId || ''),
      metaFormId: String(graphData.form_id || value.form_id || ''),
      metaAdId: String(graphData.ad_id || value.ad_id || ''),
    },
  };

  const result = await ingestLead({
    website,
    payload,
    headerIdempotencyKey: `meta:${leadgenId}`,
    ipAddress,
  });

  await AdWebhook.updateOne(
    { _id: hook._id },
    {
      $set: { lastEventAt: new Date(), lastLeadAt: new Date(), lastError: '' },
      ...(result.statusCode === 201 ? { $inc: { leadsReceivedCount: 1 } } : {}),
    }
  );
}

async function handleMetaWebhook({ rawBody, body, signatureHeader, ipAddress }) {
  const hooks = await AdWebhook.find({ platform: 'meta', isActive: true })
    .select('+metaAppSecretEncrypted +metaPageAccessTokenEncrypted')
    .lean();

  if (!hooks.length) {
    throw new ApiError(404, 'No active Meta Lead Ads webhook configured');
  }

  // Verify HMAC signature against at least one matching active Meta app secret
  const validHookBySig = hooks.filter((h) =>
    verifyHmacSha256Signature(rawBody, signatureHeader, decryptSecret(h.metaAppSecretEncrypted))
  );

  if (!validHookBySig.length) {
    await IntegrationLog.create({
      endpoint: '/api/integrations/meta/webhook',
      status: 'auth_error',
      statusCode: 403,
      message: 'Invalid Meta X-Hub-Signature-256 signature',
      ipAddress,
    });
    throw new ApiError(403, 'Invalid Meta webhook signature');
  }

  const entries = Array.isArray(body?.entry) ? body.entry : [];
  const tasks = [];

  for (const entry of entries) {
    const entryPageId = String(entry?.id || '').trim();
    const matchedHook =
      validHookBySig.find((h) => h.metaPageId && h.metaPageId === entryPageId) ||
      validHookBySig.find((h) => !h.metaPageId) ||
      null;

    if (!matchedHook) continue;

    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      if (change?.field === 'leadgen' && change?.value?.leadgen_id) {
        tasks.push({ hook: matchedHook, value: change.value });
      }
    }
  }

  // Acknowledge Meta immediately with 200 OK; fetch & save leads asynchronously
  if (tasks.length > 0) {
    setImmediate(() => {
      Promise.allSettled(
        tasks.map((t) => processSingleMetaLead({ ...t, ipAddress }))
      ).catch(() => {});
    });
  }

  return { accepted: true, queued: tasks.length };
}

/* =========================================================================
   GOOGLE ADS LEAD FORM WEBHOOK
   ========================================================================= */

function parseGoogleColumns(columns = []) {
  let fullName = '';
  let firstName = '';
  let lastName = '';
  let email = '';
  let phone = '';
  let message = '';
  const metadata = {};

  for (const col of Array.isArray(columns) ? columns : []) {
    const colId = String(col?.column_id || '').trim().toUpperCase();
    const colName = String(col?.column_name || col?.column_id || '').trim();
    const val = String(col?.string_value || '').trim();
    if (!val) continue;

    if (colId === 'FULL_NAME') fullName = val;
    else if (colId === 'FIRST_NAME') firstName = val;
    else if (colId === 'LAST_NAME') lastName = val;
    else if (colId === 'EMAIL' || colId === 'WORK_EMAIL') email = val;
    else if (colId === 'PHONE_NUMBER' || colId === 'WORK_PHONE') phone = val;
    else if (colId === 'COMMENTS' || colId === 'MESSAGE') message = val;
    else metadata[colName || colId] = val;
  }

  const name = (fullName || `${firstName} ${lastName}`.trim() || email || phone || 'Google Ads Lead').slice(0, 160);
  return { name, email, phone, message, metadata };
}

async function handleGoogleWebhook({ webhookId = null, body, ipAddress }) {
  const incomingKey = String(body?.google_key || '').trim();
  if (!incomingKey) {
    await IntegrationLog.create({
      endpoint: webhookId ? `/api/integrations/google/webhook/${webhookId}` : '/api/integrations/google/webhook',
      status: 'auth_error',
      statusCode: 401,
      message: 'Missing google_key in Google Ads webhook payload',
      ipAddress,
    });
    throw new ApiError(401, 'Missing google_key');
  }

  const query = { platform: 'google', isActive: true };
  if (webhookId) query._id = webhookId;

  const hooks = await AdWebhook.find(query).select('+googleKeyEncrypted').lean();
  const campaignId = String(body?.campaign_id || '').trim();

  const keyMatched = hooks.filter((h) => timingSafeEquals(decryptSecret(h.googleKeyEncrypted), incomingKey));
  const hook =
    keyMatched.find((h) => h.googleCampaignId && h.googleCampaignId === campaignId) ||
    keyMatched.find((h) => !h.googleCampaignId) ||
    keyMatched[0] ||
    null;

  if (!hook) {
    await IntegrationLog.create({
      endpoint: webhookId ? `/api/integrations/google/webhook/${webhookId}` : '/api/integrations/google/webhook',
      status: 'auth_error',
      statusCode: 403,
      message: 'Invalid google_key for Google Ads webhook',
      ipAddress,
    });
    throw new ApiError(403, 'Invalid google_key');
  }

  const website = await Website.findById(hook.websiteId).lean();
  if (!website || !website.isActive) {
    await AdWebhook.updateOne(
      { _id: hook._id },
      { $set: { lastError: 'Mapped website is missing or inactive', lastEventAt: new Date() } }
    );
    throw new ApiError(400, 'Mapped CRM website is inactive or missing');
  }

  // Google Ads "Send test data" ping — acknowledge cleanly without polluting leads table
  if (body?.is_test === true) {
    await Promise.all([
      AdWebhook.updateOne(
        { _id: hook._id },
        { $set: { lastEventAt: new Date(), lastError: '' } }
      ),
      IntegrationLog.create({
        websiteId: website._id,
        endpoint: webhookId ? `/api/integrations/google/webhook/${webhookId}` : '/api/integrations/google/webhook',
        status: 'success',
        statusCode: 200,
        externalLeadId: String(body?.lead_id || 'google_test'),
        message: 'Google Ads webhook test ping verified',
        ipAddress,
      }),
    ]);
    return { statusCode: 200, test: true, accepted: true };
  }

  const leadId = String(body?.lead_id || '').trim();
  const parsed = parseGoogleColumns(body?.user_column_data);

  const payload = {
    name: parsed.name,
    email: parsed.email,
    phone: parsed.phone,
    message: parsed.message,
    source: 'google_ads',
    formName: body?.form_id ? `Google Form ${body.form_id}` : 'Google Ads Lead Form',
    pageUrl: '',
    externalLeadId: leadId ? `google:${leadId}` : null,
    idempotencyKey: leadId ? `google:${leadId}` : null,
    campaign: {
      name: campaignId ? `Campaign ${campaignId}` : '',
      id: campaignId,
      adSet: String(body?.adgroup_id || '').slice(0, 160),
      adName: String(body?.creative_id || '').slice(0, 160),
    },
    utm: {
      source: 'google',
      medium: 'paid_search',
      campaign: campaignId,
      term: '',
      content: String(body?.creative_id || '').slice(0, 160),
    },
    metadata: {
      ...parsed.metadata,
      googleFormId: String(body?.form_id || ''),
      googleCampaignId: campaignId,
      googleAdgroupId: String(body?.adgroup_id || ''),
      googleGclId: String(body?.gcl_id || ''),
    },
  };

  const result = await ingestLead({
    website,
    payload,
    headerIdempotencyKey: leadId ? `google:${leadId}` : null,
    ipAddress,
  });

  await AdWebhook.updateOne(
    { _id: hook._id },
    {
      $set: { lastEventAt: new Date(), lastLeadAt: new Date(), lastError: '' },
      ...(result.statusCode === 201 ? { $inc: { leadsReceivedCount: 1 } } : {}),
    }
  );

  return {
    statusCode: result.statusCode,
    accepted: true,
    duplicate: result.duplicate,
    idempotent: result.idempotent,
    leadId: result.lead._id,
  };
}

module.exports = {
  listAdWebhooks,
  createAdWebhook,
  updateAdWebhook,
  deleteAdWebhook,
  rotateAdWebhookKey,
  verifyMetaWebhook,
  handleMetaWebhook,
  handleGoogleWebhook,
};
