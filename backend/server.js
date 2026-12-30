const http = require('http');
const { env, validateEnv } = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const { initSocket } = require('./src/config/socket');
const { createApp } = require('./src/app');
const { processPendingQueue } = require('./src/modules/communications/communication.service');

async function startServer() {
  validateEnv();
  const conn = await connectDB();
  console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);

  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);

  let queueBusy = false;
  const queueTimer = setInterval(async () => {
    if (queueBusy) return;
    queueBusy = true;
    try {
      await processPendingQueue(15);
    } catch (err) {
      console.error('[COMM_QUEUE_ERROR]', err.message);
    } finally {
      queueBusy = false;
    }
  }, env.commQueueIntervalMs);
  queueTimer.unref?.();

  server.listen(env.port, () => {
    console.log(`Sales CRM API running on http://localhost:${env.port}`);
  });

  const shutdown = async (signal) => {
    console.log(`\n${signal} received, shutting down gracefully...`);
    clearInterval(queueTimer);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
