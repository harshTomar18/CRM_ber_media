const crypto = require('crypto');
const { env } = require('../config/env');

const ALGORITHM = 'aes-256-gcm';

function deriveKey() {
  const secret = env.commEncryptionKey || env.jwtRefreshSecret;
  if (!secret) {
    throw new Error('COMM_ENCRYPTION_KEY (or fallback secret) is required to encrypt provider credentials');
  }
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function encryptSecret(plaintext) {
  if (!plaintext) return '';
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(encoded) {
  if (!encoded) return '';
  const parts = String(encoded).split(':');
  if (parts.length !== 3) return '';
  const [ivHex, tagHex, dataHex] = parts;
  const key = deriveKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

function verifyHmacSha256Signature(rawBody, signatureHeader, appSecret) {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  const expectedPrefix = 'sha256=';
  if (!String(signatureHeader).startsWith(expectedPrefix)) return false;
  const receivedHex = String(signatureHeader).slice(expectedPrefix.length).trim();
  const computedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  if (receivedHex.length !== computedHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(receivedHex, 'hex'), Buffer.from(computedHex, 'hex'));
  } catch {
    return false;
  }
}

module.exports = { encryptSecret, decryptSecret, verifyHmacSha256Signature };
