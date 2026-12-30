const ApiError = require('../utils/ApiError');
const { hasEffectivePermission } = require('../modules/roles-permissions/rolePermission.service');

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required', null, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to perform this action', null, 'FORBIDDEN'));
    }
    next();
  };
}

function requirePermission(permission) {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        return next(new ApiError(401, 'Authentication required', null, 'UNAUTHORIZED'));
      }
      const allowed = await hasEffectivePermission(req.user.role, permission);
      if (!allowed) {
        return next(new ApiError(403, 'Insufficient permissions for this resource', null, 'FORBIDDEN'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requireAnyPermission(...permissions) {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        return next(new ApiError(401, 'Authentication required', null, 'UNAUTHORIZED'));
      }
      for (const perm of permissions) {
        if (await hasEffectivePermission(req.user.role, perm)) {
          return next();
        }
      }
      return next(new ApiError(403, 'Insufficient permissions for this resource', null, 'FORBIDDEN'));
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { requireRole, requirePermission, requireAnyPermission };
