const { rateLimit } = require('express-rate-limit');
const { env } = require('../config/env');

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.apiRateLimitPerMin,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  message: {
    success: false,
    message: 'Too many requests. Please slow down and try again shortly.',
    code: 'RATE_LIMITED',
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
    code: 'RATE_LIMITED',
  },
});

const integrationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.integrationRateLimitPerMin,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  message: {
    success: false,
    message: 'Integration rate limit exceeded. Please retry with backoff.',
    code: 'RATE_LIMITED',
  },
});

module.exports = { apiLimiter, authLimiter, integrationLimiter };
