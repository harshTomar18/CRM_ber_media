const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const User = require('../modules/users/user.model');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required', null, 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new ApiError(401, 'Authentication required', null, 'UNAUTHORIZED');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtAccessSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired access token', null, 'TOKEN_EXPIRED');
  }

  const user = await User.findById(payload.sub)
    .select('_id name email role isActive managedWebsiteIds managerId tokenVersion lastLoginAt')
    .lean();

  if (!user) {
    throw new ApiError(401, 'User account not found', null, 'UNAUTHORIZED');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Account has been deactivated', null, 'ACCOUNT_DEACTIVATED');
  }

  if (typeof payload.tv === 'number' && payload.tv !== (user.tokenVersion || 0)) {
    throw new ApiError(401, 'Session has been invalidated. Please sign in again.', null, 'SESSION_REVOKED');
  }

  req.user = user;
  next();
});

module.exports = { authenticate };
