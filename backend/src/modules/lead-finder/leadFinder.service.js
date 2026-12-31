const dns = require('dns').promises;
const net = require('net');
const LeadFinderSetting = require('./leadFinderSetting.model');
const EmailContactList = require('../email-marketing/models/emailContactList.model');
const EmailContact = require('../email-marketing/models/emailContact.model');
const EmailSuppression = require('../email-marketing/models/emailSuppression.model');
const EmailConsent = require('../email-marketing/models/emailConsent.model');
const Lead = require('../leads/lead.model');
const Website = require('../websites/website.model');
const PipelineStage = require('../stages/stage.model');
const Activity = require('../leads/activity.model');
const { env } = require('../../config/env');
const { encryptSecret, decryptSecret } = require('../../utils/encryption');
const { normalizePhone } = require('../../utils/crypto');
const ApiError = require('../../utils/ApiError');

const EMAIL_RX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const VALID_EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RX = /(?:\+?\d[\d\s\-().]{7,17}\d)/g;

const IGNORED_EMAIL_PARTS = [
  'noreply', 'no-reply', 'donotreply', 'sentry', 'wixpress', 'example.com',
  'domain.com', 'yourdomain', 'email.com', 'test@', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif', '.css', '.js',
];

function isPrivateIp(ip = '') {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    return low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80');
  }
  return true;
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid URL');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP/HTTPS URLs are allowed');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local')) {
    throw new Error('Local addresses are blocked');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private IP addresses are blocked');
  } else {
    const records = await dns.lookup(host, { all: true }).catch(() => []);
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error('Target host could not be safely resolved');
    }
  }
  return parsed.toString();
}

function stripHtmlToText(html = '') {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCleanEmails(text = '') {
  const matches = String(text || '').match(EMAIL_RX) || [];
  const seen = new Set();
  const out = [];
  for (const raw of matches) {
    const email = raw.trim().toLowerCase().replace(/[.,;:)\]]+$/, '');
    if (!VALID_EMAIL_RX.test(email)) continue;
    if (email.length > 100) continue;
    if (IGNORED_EMAIL_PARTS.some((p) => email.includes(p))) continue;
    if (seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

function extractFirstPhone(text = '') {
  const matches = String(text || '').match(PHONE_RX) || [];
  for (const m of matches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) return m.trim();
  }
  return '';
}

async function fetchPublicPage(rawUrl, timeoutMs = 6000) {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const resp = await fetch(safeUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; BERCrmLeadFinder/1.0)',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const ct = String(resp.headers.get('content-type') || '');
  if (!ct.includes('text/html') && !ct.includes('text/plain')) {
    throw new Error('Non-HTML content');
  }
  const html = (await resp.text()).slice(0, 200000);
  return { url: safeUrl, html, text: stripHtmlToText(html) };
}

async function getDecryptedKeys() {
  const doc = await LeadFinderSetting.findOne({ key: 'global' })
    .select('+geminiApiKeyEncrypted +serperApiKeyEncrypted')
    .lean();

  const dbGemini = doc?.geminiApiKeyEncrypted ? decryptSecret(doc.geminiApiKeyEncrypted) : '';
  const dbSerper = doc?.serperApiKeyEncrypted ? decryptSecret(doc.serperApiKeyEncrypted) : '';

  const geminiApiKey = dbGemini || env.gemini?.apiKey || '';
  const serperApiKey = dbSerper || env.serperApiKey || '';
  const geminiModel = doc?.geminiModel || env.gemini?.model || 'gemini-2.5-flash';

  return {
    geminiApiKey,
    geminiSource: dbGemini ? 'db' : env.gemini?.apiKey ? 'env' : 'none',
    serperApiKey,
    serperSource: dbSerper ? 'db' : env.serperApiKey ? 'env' : 'none',
    geminiModel,
    doc,
  };
}

async function getSettings() {
  const keys = await getDecryptedKeys();
  return {
    hasGeminiKey: Boolean(keys.geminiApiKey),
    geminiSource: keys.geminiSource,
    geminiModel: keys.geminiModel,
    hasSerperKey: Boolean(keys.serperApiKey),
    serperSource: keys.serperSource,
    lastTestedAt: keys.doc?.lastTestedAt || null,
    lastTestStatus: keys.doc?.lastTestStatus || 'untested',
    lastTestMessage: keys.doc?.lastTestMessage || '',
  };
}

async function updateSettings(payload, actor) {
  const doc = await LeadFinderSetting.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { upsert: true, returnDocument: 'after' }
  );
  if (payload.geminiModel) doc.geminiModel = String(payload.geminiModel).trim();
  if (payload.geminiApiKey && String(payload.geminiApiKey).trim()) {
    doc.geminiApiKeyEncrypted = encryptSecret(String(payload.geminiApiKey).trim());
  }
  if (payload.serperApiKey && String(payload.serperApiKey).trim()) {
    doc.serperApiKeyEncrypted = encryptSecret(String(payload.serperApiKey).trim());
  }
  doc.updatedBy = actor._id;
  await doc.save();
  return getSettings();
}

async function callGeminiJson(promptText, keys) {
  if (!keys.geminiApiKey) return null;
  const model = keys.geminiModel || 'gemini-2.5-flash';
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': keys.geminiApiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini HTTP ${resp.status}`);
  }
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    return match ? JSON.parse(match[0]) : null;
  }
}

async function testKeys() {
  const keys = await getDecryptedKeys();
  const status = { serper: { ok: false, message: 'Not configured' }, gemini: { ok: false, message: 'Not configured' } };

  if (keys.serperApiKey) {
    try {
      const r = await fetch('https://google.serper.dev/places', {
        method: 'POST',
        headers: { 'X-API-KEY': keys.serperApiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: 'coffee shop Delhi', num: 1 }),
        signal: AbortSignal.timeout(10000),
      });
      if (r.ok) status.serper = { ok: true, message: 'Serper API connected' };
      else status.serper = { ok: false, message: `Serper HTTP ${r.status}` };
    } catch (e) {
      status.serper = { ok: false, message: e.message };
    }
  }

  if (keys.geminiApiKey) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(keys.geminiModel)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': keys.geminiApiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply OK' }] }] }),
        signal: AbortSignal.timeout(10000),
      });
      if (r.ok) status.gemini = { ok: true, message: `Gemini (${keys.geminiModel}) connected` };
      else {
        const j = await r.json().catch(() => ({}));
        status.gemini = { ok: false, message: j?.error?.message || `Gemini HTTP ${r.status}` };
      }
    } catch (e) {
      status.gemini = { ok: false, message: e.message };
    }
  }

  const allOk = status.serper.ok && status.gemini.ok;
  const msg = `Serper: ${status.serper.message} | Gemini: ${status.gemini.message}`;
  await LeadFinderSetting.findOneAndUpdate(
    { key: 'global' },
    { $set: { lastTestedAt: new Date(), lastTestStatus: allOk ? 'ok' : 'error', lastTestMessage: msg.slice(0, 380) } },
    { upsert: true }
  );
  return { ok: allOk, ...status, message: msg };
}

async function enrichWebsiteEmail(websiteUrl) {
  if (!websiteUrl) return { email: '', extraEmails: [], snippet: '' };
  try {
    const home = await fetchPublicPage(websiteUrl, 5000);
    let emails = extractCleanEmails(`${home.html} ${home.text}`);
    let contactText = home.text.slice(0, 3500);

    if (!emails.length) {
      // Try common /contact page once for better email hit rate
      try {
        const u = new URL(home.url);
        const contactUrl = `${u.origin}/contact`;
        const cPage = await fetchPublicPage(contactUrl, 4000);
        emails = extractCleanEmails(`${cPage.html} ${cPage.text}`);
        contactText += ` ${cPage.text.slice(0, 2000)}`;
      } catch {
        // ignore missing /contact page
      }
    }
    return { email: emails[0] || '', extraEmails: emails.slice(1, 3), snippet: contactText };
  } catch {
    return { email: '', extraEmails: [], snippet: '' };
  }
}

async function searchBusinesses({ keyword, city = '', country = 'in', page = 1, enrichEmails = true }) {
  if (!keyword || !String(keyword).trim()) {
    throw new ApiError(400, 'Search keyword is required');
  }
  const keys = await getDecryptedKeys();
  if (!keys.serperApiKey) {
    throw new ApiError(400, 'SERPER_API_KEY is not configured. Add it in API Keys & Settings.');
  }

  const currentPage = Math.max(1, Math.min(10, Number(page) || 1));
  const query = [String(keyword).trim(), String(city || '').trim()].filter(Boolean).join(' ');
  const resp = await fetch('https://google.serper.dev/places', {
    method: 'POST',
    headers: {
      'X-API-KEY': keys.serperApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      q: query,
      gl: String(country || 'in').toLowerCase(),
      hl: 'en',
      page: currentPage,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ApiError(400, `Serper API error (HTTP ${resp.status}): ${data?.message || 'Search failed'}`);
  }

  const places = Array.isArray(data.places) ? data.places.slice(0, 15) : [];
  const results = places.map((p, idx) => ({
    id: String(p.cid || `${currentPage}_${idx}_${p.title}`),
    businessName: String(p.title || '').trim(),
    email: '',
    extraEmails: [],
    phone: String(p.phoneNumber || '').trim(),
    website: String(p.website || '').trim(),
    address: String(p.address || '').trim(),
    city: String(city || '').trim(),
    category: String(p.category || '').trim(),
    rating: p.rating ?? null,
    ratingCount: p.ratingCount ?? null,
    source: 'serper_places',
  }));

  if (enrichEmails && results.length > 0) {
    // Controlled concurrency (5 at a time) so VPS stays snappy
    for (let i = 0; i < results.length; i += 5) {
      const batch = results.slice(i, i + 5);
      await Promise.all(
        batch.map(async (item) => {
          if (!item.website) return;
          const found = await enrichWebsiteEmail(item.website);
          item.email = found.email;
          item.extraEmails = found.extraEmails;
        })
      );
    }
  }

  const hasMore = places.length >= 10 && currentPage < 10;
  return {
    query,
    total: results.length,
    withEmail: results.filter((r) => Boolean(r.email)).length,
    page: currentPage,
    hasMore,
    pagination: {
      page: currentPage,
      limit: Math.max(10, results.length),
      total: hasMore ? (currentPage + 1) * 10 : (currentPage - 1) * 10 + results.length,
      totalPages: hasMore ? currentPage + 1 : currentPage,
    },
    items: results,
  };
}

async function extractFromUrls({ urls = [] }) {
  const cleanUrls = (Array.isArray(urls) ? urls : [])
    .map((u) => String(u || '').trim())
    .filter(Boolean)
    .slice(0, 10);

  if (!cleanUrls.length) {
    throw new ApiError(400, 'Please enter at least one valid website URL');
  }

  const keys = await getDecryptedKeys();
  const items = [];

  for (const raw of cleanUrls) {
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const page = await fetchPublicPage(normalized, 6500);
      let contactText = page.text;
      let emails = extractCleanEmails(`${page.html} ${page.text}`);
      let phone = extractFirstPhone(page.text);

      if (!emails.length) {
        try {
          const u = new URL(page.url);
          const cp = await fetchPublicPage(`${u.origin}/contact`, 4500);
          emails = extractCleanEmails(`${cp.html} ${cp.text}`);
          if (!phone) phone = extractFirstPhone(cp.text);
          contactText += ` ${cp.text}`;
        } catch {
          // ignore
        }
      }

      let aiData = null;
      if (keys.geminiApiKey) {
        try {
          const prompt = `Extract public business contact details from this website text and return ONLY valid JSON with keys: businessName (string), email (string), phone (string), city (string), address (string), category (string). Use empty string if missing. Do NOT invent fake emails. Known candidate emails: ${JSON.stringify(emails.slice(0, 5))}.\n\nTEXT:\n${contactText.slice(0, 4500)}`;
          aiData = await callGeminiJson(prompt, keys);
        } catch {
          aiData = null;
        }
      }

      const finalEmail = (aiData?.email && VALID_EMAIL_RX.test(String(aiData.email).trim().toLowerCase()))
        ? String(aiData.email).trim().toLowerCase()
        : emails[0] || '';

      items.push({
        id: normalized,
        businessName: String(aiData?.businessName || new URL(page.url).hostname.replace(/^www\./, '')).trim(),
        email: finalEmail,
        extraEmails: emails.filter((e) => e !== finalEmail).slice(0, 3),
        phone: String(aiData?.phone || phone || '').trim(),
        website: page.url,
        address: String(aiData?.address || '').trim(),
        city: String(aiData?.city || '').trim(),
        category: String(aiData?.category || '').trim(),
        rating: null,
        ratingCount: null,
        source: aiData ? 'gemini_ai' : 'url_extract',
        error: '',
      });
    } catch (err) {
      items.push({
        id: normalized,
        businessName: normalized,
        email: '',
        extraEmails: [],
        phone: '',
        website: normalized,
        address: '',
        city: '',
        category: '',
        rating: null,
        ratingCount: null,
        source: 'url_extract',
        error: String(err.message || 'Could not fetch URL'),
      });
    }
  }

  return {
    total: items.length,
    withEmail: items.filter((r) => Boolean(r.email)).length,
    items,
  };
}

async function saveToContactList({ items = [], listId = '', newListName = '', markConsented = false }, actor) {
  if (!Array.isArray(items) || !items.length) {
    throw new ApiError(400, 'Select at least one business with an email address');
  }

  let list;
  if (listId && listId !== '__new__') {
    list = await EmailContactList.findOne({ _id: listId, isDeleted: false });
    if (!list) throw new ApiError(404, 'Contact list not found');
  } else {
    if (!String(newListName || '').trim()) {
      throw new ApiError(400, 'Please enter a new contact list name');
    }
    list = await EmailContactList.create({
      name: String(newListName).trim(),
      description: 'Imported via AI Lead Finder (Serper + Gemini)',
      sourceType: 'manual',
      ownerId: actor._id,
    });
  }

  const suppressedDocs = await EmailSuppression.find({}).select('email').lean();
  const suppressedSet = new Set(suppressedDocs.map((s) => s.email));

  let saved = 0;
  let skippedNoEmail = 0;
  let skippedSuppressed = 0;

  for (const row of items) {
    const email = String(row.email || '').trim().toLowerCase();
    if (!VALID_EMAIL_RX.test(email)) {
      skippedNoEmail += 1;
      continue;
    }
    if (suppressedSet.has(email)) {
      skippedSuppressed += 1;
      continue;
    }

    await EmailContact.findOneAndUpdate(
      { listId: list._id, email },
      {
        $set: {
          fullName: String(row.businessName || '').trim(),
          firstName: String(row.businessName || '').trim().split(/\s+/)[0] || '',
          company: String(row.businessName || '').trim(),
          city: String(row.city || '').trim(),
          phone: String(row.phone || '').trim(),
          source: 'manual',
          consentStatus: markConsented ? 'opted_in' : 'pending',
          consentSource: markConsented ? 'lead_finder_confirmed' : '',
          ...(markConsented ? { consentedAt: new Date() } : {}),
          createdBy: actor._id,
        },
      },
      { upsert: true }
    );

    if (markConsented) {
      await EmailConsent.findOneAndUpdate(
        { email },
        { $setOnInsert: { status: 'opted_in', source: 'lead_finder_confirmed', consentedAt: new Date(), recordedBy: actor._id } },
        { upsert: true }
      );
    }
    saved += 1;
  }

  const [totalContacts, subscribedContacts] = await Promise.all([
    EmailContact.countDocuments({ listId: list._id }),
    EmailContact.countDocuments({ listId: list._id, consentStatus: 'opted_in' }),
  ]);
  await EmailContactList.updateOne({ _id: list._id }, { $set: { totalContacts, subscribedContacts } });

  return { listId: list._id, listName: list.name, saved, skippedNoEmail, skippedSuppressed };
}

async function saveToCrmLeads({ items = [], websiteId }, actor) {
  if (!Array.isArray(items) || !items.length) {
    throw new ApiError(400, 'Select at least one business to save as CRM Lead');
  }
  const site = websiteId
    ? await Website.findById(websiteId).lean()
    : await Website.findOne({ isActive: { $ne: false } }).sort({ createdAt: 1 }).lean();
  if (!site) throw new ApiError(400, 'Please register at least one Website first');

  const defaultStage = await PipelineStage.findOne({}).sort({ isDefault: -1, order: 1 }).select('_id slug').lean();

  let created = 0;
  let skippedDuplicate = 0;

  for (const row of items) {
    const email = String(row.email || '').trim().toLowerCase();
    const phone = String(row.phone || '').trim();
    const name = String(row.businessName || email || phone || 'Scraped Lead').trim();

    if (email && VALID_EMAIL_RX.test(email)) {
      const exists = await Lead.findOne({ websiteId: site._id, email }).select('_id').lean();
      if (exists) {
        skippedDuplicate += 1;
        continue;
      }
    }

    const lead = await Lead.create({
      websiteId: site._id,
      name,
      email: VALID_EMAIL_RX.test(email) ? email : '',
      phone,
      normalizedPhone: normalizePhone(phone),
      source: 'AI Lead Finder',
      pageUrl: String(row.website || '').trim(),
      message: [row.category, row.address].filter(Boolean).join(' — '),
      metadata: {
        category: row.category || '',
        address: row.address || '',
        city: row.city || '',
        rating: row.rating,
        ratingCount: row.ratingCount,
        scraperSource: row.source || 'serper_places',
      },
      assignedTo: site.assignedSalespersonId || actor._id,
      assignmentSource: 'import',
      stageId: defaultStage?._id || null,
      stageSlug: defaultStage?.slug || 'new',
      origin: 'import',
      createdBy: actor._id,
      lastActivityAt: new Date(),
    });

    await Activity.create({
      leadId: lead._id,
      websiteId: site._id,
      userId: actor._id,
      type: 'lead_created',
      title: 'Lead imported via AI Lead Finder',
      content: `${name}${row.website ? ` (${row.website})` : ''}`,
    }).catch(() => {});

    created += 1;
  }

  return { websiteName: site.name, created, skippedDuplicate };
}

module.exports = {
  getSettings,
  updateSettings,
  testKeys,
  searchBusinesses,
  extractFromUrls,
  saveToContactList,
  saveToCrmLeads,
};
