const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function getList(raw) {
  return String(raw || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function getOrigins() {
  return getList(process.env.CLIENT_ORIGINS || process.env.CLIENT_ORIGIN || 'http://localhost:5173');
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 5300,
  mongoUri: process.env.MONGO_URI || '',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  accessTokenExpiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN || '15m',
  refreshTokenExpiresDays: Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS) || 7,
  cookieSecure: process.env.COOKIE_SECURE !== undefined ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  clientOrigins: getOrigins(),
  uploadDir: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads'),
  integrationRateLimitPerMin: Number(process.env.INTEGRATION_RATE_LIMIT_PER_MIN) || 120,
  apiRateLimitPerMin: Number(process.env.API_RATE_LIMIT_PER_MIN) || 300,
  trustProxy: process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) || 1 : 1,
  commEncryptionKey: process.env.COMM_ENCRYPTION_KEY || '',
  commQueueIntervalMs: Number(process.env.COMM_QUEUE_INTERVAL_MS) || 15000,
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: process.env.SMTP_PASS || '',
    fromName: (process.env.SMTP_FROM_NAME || '').trim(),
    fromEmail: (process.env.SMTP_FROM_EMAIL || '').trim(),
  },
  notifyEmails: getList(process.env.NOTIFY_EMAILS),
  gemini: {
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
    model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  },
  serperApiKey: (process.env.SERPER_API_KEY || '').trim(),
};

function validateEnv() {
  const required = ['mongoUri', 'jwtAccessSecret', 'jwtRefreshSecret'];
  const missing = required.filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment configuration: ${missing.join(', ')}`);
  }
  if (env.jwtAccessSecret === env.jwtRefreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different values.');
  }
  if (env.isProd) {
    if (env.jwtAccessSecret.length < 32 || env.jwtRefreshSecret.length < 32) {
      throw new Error('Production JWT secrets must be at least 32 characters long.');
    }
    if (!env.commEncryptionKey || env.commEncryptionKey.length < 32) {
      throw new Error('Production COMM_ENCRYPTION_KEY must be set and at least 32 characters long.');
    }
    if (env.commEncryptionKey === env.jwtRefreshSecret || env.commEncryptionKey === env.jwtAccessSecret) {
      throw new Error('COMM_ENCRYPTION_KEY must be separate from JWT secrets.');
    }
    if (env.clientOrigins.some((o) => o.includes('localhost') || o.includes('127.0.0.1'))) {
      console.warn('[SECURITY_WARNING] CLIENT_ORIGINS contains localhost/127.0.0.1 in production.');
    }
  }
}

module.exports = { env, validateEnv };
