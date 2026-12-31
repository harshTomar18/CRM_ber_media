const Notification = require('../modules/notifications/notification.model');
const User = require('../modules/users/user.model');
const { ROLES } = require('../constants/roles');
const { emitToUser } = require('../config/socket');

async function createNotification({ userId, type = 'system', title, message = '', entityType = '', entityId = null }) {
  if (!userId) return null;
  const notification = await Notification.create({
    userId,
    type,
    title,
    message,
    entityType,
    entityId,
  });
  const unreadCount = await Notification.countDocuments({ userId, isRead: false });
  emitToUser(userId, 'notification:new', { ...notification.toJSON(), unreadCount });
  return notification;
}

async function notifyAdmins({ type = 'system', title, message = '', entityType = '', entityId = null, excludeUserIds = [] }) {
  const excluded = new Set((excludeUserIds || []).filter(Boolean).map(String));
  const admins = await User.find({ role: ROLES.ADMIN, isActive: true }).select('_id').lean();
  const targets = admins.filter((a) => !excluded.has(String(a._id)));
  const docs = await Promise.all(
    targets.map((admin) =>
      createNotification({
        userId: admin._id,
        type,
        title,
        message,
        entityType,
        entityId,
      })
    )
  );
  return docs.filter(Boolean);
}

async function notifyWebsiteManagers({ websiteId, type = 'new_lead', title, message = '', entityType = 'lead', entityId = null }) {
  if (!websiteId) return [];
  const managers = await User.find({
    role: ROLES.SALES_MANAGER,
    isActive: true,
    managedWebsiteIds: websiteId,
  })
    .select('_id')
    .lean();

  const docs = await Promise.all(
    managers.map((m) =>
      createNotification({
        userId: m._id,
        type,
        title,
        message,
        entityType,
        entityId,
      })
    )
  );
  return docs.filter(Boolean);
}

module.exports = { createNotification, notifyAdmins, notifyWebsiteManagers };
