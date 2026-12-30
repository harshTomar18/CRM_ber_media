const crypto = require('crypto');

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function generateApiKey() {
  const prefix = crypto.randomBytes(4).toString('hex');
  const secret = crypto.randomBytes(24).toString('base64url');
  const rawKey = `crm_${prefix}_${secret}`;
  return {
    rawKey,
    prefix: `crm_${prefix}`,
    hash: sha256(rawKey),
  };
}

function timingSafeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function generateRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function extractApiKeyPrefix(rawKey) {
  if (typeof rawKey !== 'string') return null;
  const parts = rawKey.split('_');
  if (parts.length < 3 || parts[0] !== 'crm') return null;
  return `${parts[0]}_${parts[1]}`;
}

function normalizePhone(phone) {
  if (!phone) return '';
  return String(phone).replace(/[^\d+]/g, '').trim();
}

function normalizeDomain(domain) {
  if (!domain) return '';
  return String(domain)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = {
  sha256,
  generateApiKey,
  timingSafeEqualHex,
  generateRefreshToken,
  extractApiKeyPrefix,
  normalizePhone,
  normalizeDomain,
  slugify,
};
