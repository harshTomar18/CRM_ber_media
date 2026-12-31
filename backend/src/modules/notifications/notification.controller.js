const Notification = require('./notification.model');
const asyncHandler = require('../../utils/asyncHandler');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { emitToUser } = require('../../config/socket');
const ApiError = require('../../utils/ApiError');

const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { userId: req.user._id };
  if (req.query.unreadOnly === 'true') filter.isRead = false;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId: req.user._id, isRead: false }),
  ]);

  res.json({
    success: true,
    data: { items, unreadCount, pagination: buildPaginationMeta(total, page, limit) },
  });
});

const markAsRead = asyncHandler(async (req, res) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: 'after' }
  ).lean();
  if (!notif) throw new ApiError(404, 'Notification not found');
  const unreadCount = await Notification.countDocuments({ userId: req.user._id, isRead: false });
  emitToUser(req.user._id, 'notification:read', { id: String(notif._id), unreadCount });
  res.json({ success: true, data: { notification: notif, unreadCount } });
});

const markAllAsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { userId: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  emitToUser(req.user._id, 'notification:read-all', { unreadCount: 0 });
  res.json({ success: true, data: { unreadCount: 0 }, message: 'All notifications marked as read' });
});

module.exports = { listNotifications, markAsRead, markAllAsRead };
