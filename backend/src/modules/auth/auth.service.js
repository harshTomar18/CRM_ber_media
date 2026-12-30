const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../users/user.model');
const RefreshToken = require('./refreshToken.model');
const PipelineStage = require('../stages/stage.model');
const Setting = require('../settings/setting.model');
const { env } = require('../../config/env');
const { ROLES } = require('../../constants/roles');
const { DEFAULT_PIPELINE_STAGES, DEFAULT_SYSTEM_SETTINGS } = require('../../constants/defaults');
const { sha256, generateRefreshToken } = require('../../utils/crypto');
const ApiError = require('../../utils/ApiError');

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      tv: user.tokenVersion || 0,
    },
    env.jwtAccessSecret,
    { expiresIn: env.accessTokenExpiresIn }
  );
}

async function issueTokenPair(user, { userAgent = '', ipAddress = '', familyId = null } = {}) {
  const accessToken = signAccessToken(user);
  const rawRefresh = generateRefreshToken();
  const tokenHash = sha256(rawRefresh);
  const expiresAt = new Date(Date.now() + env.refreshTokenExpiresDays * 24 * 60 * 60 * 1000);

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    familyId: familyId || crypto.randomUUID(),
    expiresAt,
    userAgent: String(userAgent || '').slice(0, 300),
    ipAddress: String(ipAddress || '').slice(0, 80),
  });

  return { accessToken, refreshToken: rawRefresh, expiresAt };
}

async function initializeSystemDefaults() {
  const stageCount = await PipelineStage.countDocuments();
  if (stageCount === 0) {
    await PipelineStage.insertMany(DEFAULT_PIPELINE_STAGES.map((s) => ({ ...s })));
  }
  const existingSetting = await Setting.findOne({ key: 'global' });
  if (!existingSetting) {
    await Setting.create({ key: 'global', ...DEFAULT_SYSTEM_SETTINGS });
  }
}

async function loginUser({ email, password }, meta = {}) {
  const normalizedEmail = email.toLowerCase().trim();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password', null, 'INVALID_CREDENTIALS');
  }
  if (!user.isActive) {
    throw new ApiError(403, 'Your account has been deactivated. Contact an administrator.', null, 'ACCOUNT_DEACTIVATED');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password', null, 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const tokens = await issueTokenPair(user, meta);
  return { user: user.toJSON(), ...tokens };
}

async function rotateRefreshToken(rawToken, meta = {}) {
  if (!rawToken) {
    throw new ApiError(401, 'Refresh token required', null, 'REFRESH_REQUIRED');
  }

  const tokenHash = sha256(rawToken);
  const existing = await RefreshToken.findOne({ tokenHash });
  if (!existing) {
    throw new ApiError(401, 'Invalid refresh token', null, 'INVALID_REFRESH');
  }

  // Reuse detection: revoke entire token family if a rotated/revoked token is replayed
  if (existing.revokedAt) {
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new ApiError(401, 'Refresh token has been revoked. Please sign in again.', null, 'TOKEN_REUSE');
  }

  if (existing.expiresAt < new Date()) {
    existing.revokedAt = new Date();
    await existing.save();
    throw new ApiError(401, 'Refresh token expired. Please sign in again.', null, 'REFRESH_EXPIRED');
  }

  const user = await User.findById(existing.userId);
  if (!user || !user.isActive) {
    existing.revokedAt = new Date();
    await existing.save();
    throw new ApiError(403, 'Account is unavailable or deactivated', null, 'ACCOUNT_DEACTIVATED');
  }

  const nextTokens = await issueTokenPair(user, { ...meta, familyId: existing.familyId });
  existing.revokedAt = new Date();
  existing.replacedByHash = sha256(nextTokens.refreshToken);
  await existing.save();

  return { user: user.toJSON(), ...nextTokens };
}

async function revokeRefreshToken(rawToken) {
  if (!rawToken) return;
  const tokenHash = sha256(rawToken);
  await RefreshToken.updateOne({ tokenHash, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

async function revokeAllUserSessions(userId) {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new ApiError(404, 'User not found');

  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) throw new ApiError(400, 'Current password is incorrect', null, 'WRONG_PASSWORD');

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await RefreshToken.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return user.toJSON();
}

module.exports = {
  signAccessToken,
  initializeSystemDefaults,
  loginUser,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserSessions,
  changePassword,
};
