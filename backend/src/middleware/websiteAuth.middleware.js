const Website = require('../modules/websites/website.model');
const IntegrationLog = require('../modules/integrations/integrationLog.model');
const { sha256, timingSafeEqualHex, extractApiKeyPrefix } = require('../utils/crypto');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

async function logAuthFailure({ websiteId = null, statusCode, message, ipAddress = '' }) {
  try {
    await IntegrationLog.create({
      websiteId,
      status: 'auth_error',
      statusCode,
      message,
      ipAddress,
    });
  } catch {
    // Do not mask auth error with logging failure
  }
}

const authenticateWebsite = asyncHandler(async (req, _res, next) => {
  const headerKey = req.headers['x-api-key'];
  const authHeader = req.headers.authorization || '';
  const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const rawKey = typeof headerKey === 'string' && headerKey.trim() ? headerKey.trim() : bearerKey;
  const ipAddress = req.ip || '';

  if (!rawKey) {
    await logAuthFailure({ statusCode: 401, message: 'Missing website API credential', ipAddress });
    throw new ApiError(401, 'Missing website API credential', null, 'MISSING_API_KEY');
  }

  const prefix = extractApiKeyPrefix(rawKey);
  if (!prefix) {
    await logAuthFailure({ statusCode: 401, message: 'Invalid website API credential format', ipAddress });
    throw new ApiError(401, 'Invalid website API credential format', null, 'INVALID_API_KEY');
  }

  const website = await Website.findOne({ apiKeyPrefix: prefix, isArchived: false })
    .select('+apiKeyHash')
    .lean();

  if (!website || !website.apiKeyHash) {
    await logAuthFailure({ statusCode: 401, message: `Unrecognized API key prefix: ${prefix}`, ipAddress });
    throw new ApiError(401, 'Invalid website API credential', null, 'INVALID_API_KEY');
  }

  if (!website.isActive) {
    await logAuthFailure({ websiteId: website._id, statusCode: 403, message: 'Website integration is inactive', ipAddress });
    throw new ApiError(403, 'Website integration is currently inactive', null, 'WEBSITE_INACTIVE');
  }

  const candidateHash = sha256(rawKey);
  if (!timingSafeEqualHex(candidateHash, website.apiKeyHash)) {
    await logAuthFailure({ websiteId: website._id, statusCode: 401, message: 'API key signature mismatch', ipAddress });
    throw new ApiError(401, 'Invalid website API credential', null, 'INVALID_API_KEY');
  }

  // Strip hash before attaching to request
  const { apiKeyHash: _omit, ...safeWebsite } = website;
  req.website = safeWebsite;
  next();
});

module.exports = { authenticateWebsite };
