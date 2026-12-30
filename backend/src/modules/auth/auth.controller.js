const asyncHandler = require('../../utils/asyncHandler');
const authService = require('./auth.service');
const { recordAudit } = require('../../services/audit.service');
const { env } = require('../../config/env');
const { getEffectivePermissions } = require('../roles-permissions/rolePermission.service');

const REFRESH_COOKIE_NAME = 'crm_refresh_token';

function getCookieOptions(expiresAt) {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/api/auth',
    ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
    expires: expiresAt,
  };
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/api/auth',
    ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
  });
}

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body, {
    userAgent: req.headers['user-agent'] || '',
    ipAddress: req.ip || '',
  });
  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getCookieOptions(result.expiresAt));
  await recordAudit({
    actor: result.user,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: result.user._id,
    summary: `User logged in: ${result.user.email}`,
    ipAddress: req.ip || '',
  });
  res.json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
      permissions: await getEffectivePermissions(result.user.role),
    },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const result = await authService.rotateRefreshToken(rawToken, {
    userAgent: req.headers['user-agent'] || '',
    ipAddress: req.ip || '',
  });
  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getCookieOptions(result.expiresAt));
  res.json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
      permissions: await getEffectivePermissions(result.user.role),
    },
  });
});

const logout = asyncHandler(async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.revokeRefreshToken(rawToken);
  clearRefreshCookie(res);
  res.json({ success: true, message: 'Signed out successfully' });
});

const me = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      user: req.user,
      permissions: await getEffectivePermissions(req.user.role),
    },
  });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user._id, req.body);
  clearRefreshCookie(res);
  await recordAudit({
    actor: req.user,
    action: 'PASSWORD_CHANGED',
    entityType: 'user',
    entityId: req.user._id,
    summary: 'User changed their password',
    ipAddress: req.ip || '',
  });
  res.json({ success: true, message: 'Password updated. Please sign in again.' });
});

module.exports = {
  login,
  refresh,
  logout,
  me,
  changePassword,
};
