const AuditLog = require('../modules/audit/auditLog.model');

async function recordAudit({ actor = null, action, entityType, entityId = null, summary = '', details = {}, ipAddress = '' }) {
  try {
    await AuditLog.create({
      actorId: actor?._id || actor?.id || null,
      actorRole: actor?.role || '',
      action,
      entityType,
      entityId: entityId || null,
      summary,
      details,
      ipAddress,
    });
  } catch (err) {
    // Do not fail primary business operations on audit write errors, but log them.
    console.error('[AUDIT_ERROR]', err.message);
  }
}

module.exports = { recordAudit };
