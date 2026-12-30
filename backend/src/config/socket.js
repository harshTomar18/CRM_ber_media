const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { env } = require('./env');
const User = require('../modules/users/user.model');

let ioInstance = null;

function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.clientOrigins,
      credentials: true,
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const payload = jwt.verify(token, env.jwtAccessSecret);
      const user = await User.findById(payload.sub)
        .select('_id role isActive tokenVersion')
        .lean();

      if (!user || !user.isActive) {
        return next(new Error('Account unavailable or deactivated'));
      }
      if (typeof payload.tv === 'number' && payload.tv !== (user.tokenVersion || 0)) {
        return next(new Error('Session has been invalidated'));
      }

      socket.user = { id: String(user._id), role: user.role };
      next();
    } catch {
      next(new Error('Invalid authentication token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const userId = socket.user?.id;
    const role = socket.user?.role;
    if (userId) socket.join(`user:${userId}`);
    if (role) socket.join(`role:${role}`);
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

function emitToUser(userId, event, payload) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${String(userId)}`).emit(event, payload);
}

function emitToRole(role, event, payload) {
  if (!ioInstance || !role) return;
  ioInstance.to(`role:${role}`).emit(event, payload);
}

module.exports = { initSocket, getIO, emitToUser, emitToRole };
