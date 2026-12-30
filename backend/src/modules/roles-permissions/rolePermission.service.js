const RolePermission = require('./rolePermission.model');
const { ROLES } = require('../../constants/roles');
const {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  CONFIGURABLE_PERMISSION_GROUPS,
  CONFIGURABLE_PERMISSION_KEYS,
  LOCKED_ADMIN_PERMISSIONS,
} = require('../../constants/permissions');
const { recordAudit } = require('../../services/audit.service');
const ApiError = require('../../utils/ApiError');

// Lightweight per-role cache with short TTL; invalidated immediately on updates/resets
const cache = new Map();
const CACHE_TTL_MS = 10_000;

function invalidateRolePermissionCache(role = null) {
  if (role) {
    cache.delete(role);
  } else {
    cache.clear();
  }
}

async function getEffectivePermissions(role) {
  if (!role || !Object.values(ROLES).includes(role)) return [];

  const cached = cache.get(role);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.permissions;
  }

  const defaults = ROLE_PERMISSIONS[role] || [];
  // Fail closed on DB errors — never fall back to defaults and accidentally grant revoked permissions
  const doc = await RolePermission.findOne({ role }).lean();

  let effective;
  if (!doc) {
    effective = [...defaults];
  } else {
    // Non-configurable base permissions remain anchored to role defaults;
    // configurable Phase 4/5/6 permissions come strictly from the DB document.
    const basePerms = defaults.filter((p) => !CONFIGURABLE_PERMISSION_KEYS.includes(p));
    const configuredPerms = (doc.permissions || []).filter((p) =>
      CONFIGURABLE_PERMISSION_KEYS.includes(p)
    );
    const merged = new Set([...basePerms, ...configuredPerms]);
    if (role === ROLES.ADMIN) {
      for (const p of LOCKED_ADMIN_PERMISSIONS) merged.add(p);
    }
    effective = Array.from(merged);
  }

  cache.set(role, { permissions: effective, expiresAt: Date.now() + CACHE_TTL_MS });
  return effective;
}

async function hasEffectivePermission(role, permission) {
  const perms = await getEffectivePermissions(role);
  return perms.includes(permission);
}

async function getPermissionMatrix() {
  const roles = [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALESPERSON];
  const entries = await Promise.all(
    roles.map(async (role) => {
      const effective = await getEffectivePermissions(role);
      const doc = await RolePermission.findOne({ role }).populate('updatedBy', 'name email').lean();
      return {
        role,
        configurablePermissions: effective.filter((p) => CONFIGURABLE_PERMISSION_KEYS.includes(p)),
        allPermissions: effective,
        updatedAt: doc?.updatedAt || null,
        updatedBy: doc?.updatedBy || null,
        isCustomized: Boolean(doc),
      };
    })
  );

  return {
    groups: CONFIGURABLE_PERMISSION_GROUPS,
    lockedAdminPermissions: LOCKED_ADMIN_PERMISSIONS,
    defaults: {
      [ROLES.ADMIN]: ROLE_PERMISSIONS[ROLES.ADMIN].filter((p) => CONFIGURABLE_PERMISSION_KEYS.includes(p)),
      [ROLES.SALES_MANAGER]: ROLE_PERMISSIONS[ROLES.SALES_MANAGER].filter((p) => CONFIGURABLE_PERMISSION_KEYS.includes(p)),
      [ROLES.SALESPERSON]: ROLE_PERMISSIONS[ROLES.SALESPERSON].filter((p) => CONFIGURABLE_PERMISSION_KEYS.includes(p)),
    },
    roles: entries,
  };
}

async function updateRolePermissions(role, permissionsInput, actor, ipAddress = '') {
  if (!Object.values(ROLES).includes(role)) {
    throw new ApiError(400, `Invalid role: ${role}`, null, 'INVALID_ROLE');
  }
  if (!Array.isArray(permissionsInput)) {
    throw new ApiError(400, 'permissions must be an array of permission keys');
  }

  const validSet = new Set(CONFIGURABLE_PERMISSION_KEYS);
  const cleaned = new Set();
  for (const key of permissionsInput) {
    if (!validSet.has(key)) {
      throw new ApiError(400, `Permission "${key}" is not configurable`, null, 'INVALID_PERMISSION');
    }
    cleaned.add(key);
  }

  // Prevent locking out Admin from core administrative controls
  if (role === ROLES.ADMIN) {
    const lockedConfigurable = LOCKED_ADMIN_PERMISSIONS.filter((p) => validSet.has(p));
    for (const p of lockedConfigurable) cleaned.add(p);
  }

  const finalPerms = Array.from(cleaned);
  const doc = await RolePermission.findOneAndUpdate(
    { role },
    { $set: { permissions: finalPerms, updatedBy: actor._id } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();

  invalidateRolePermissionCache(role);

  await recordAudit({
    actor,
    action: 'ROLE_PERMISSIONS_UPDATED',
    entityType: 'role_permission',
    entityId: doc._id,
    summary: `Updated configurable permissions for ${role} (${finalPerms.length} enabled)`,
    details: { role, permissions: finalPerms },
    ipAddress,
  });

  return {
    role,
    configurablePermissions: finalPerms,
    allPermissions: await getEffectivePermissions(role),
    updatedAt: doc.updatedAt,
  };
}

async function resetRolePermissions(actor, role = null, ipAddress = '') {
  const targetRoles = role ? [role] : Object.values(ROLES);
  for (const r of targetRoles) {
    if (!Object.values(ROLES).includes(r)) {
      throw new ApiError(400, `Invalid role: ${r}`);
    }
    const defaultConfigurable = (ROLE_PERMISSIONS[r] || []).filter((p) =>
      CONFIGURABLE_PERMISSION_KEYS.includes(p)
    );
    await RolePermission.findOneAndUpdate(
      { role: r },
      { $set: { permissions: defaultConfigurable, updatedBy: actor._id } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    invalidateRolePermissionCache(r);
  }

  await recordAudit({
    actor,
    action: 'ROLE_PERMISSIONS_RESET',
    entityType: 'role_permission',
    summary: `Reset permissions to safe defaults for: ${targetRoles.join(', ')}`,
    details: { roles: targetRoles },
    ipAddress,
  });

  return getPermissionMatrix();
}

module.exports = {
  invalidateRolePermissionCache,
  getEffectivePermissions,
  hasEffectivePermission,
  getPermissionMatrix,
  updateRolePermissions,
  resetRolePermissions,
  PERMISSIONS,
};
