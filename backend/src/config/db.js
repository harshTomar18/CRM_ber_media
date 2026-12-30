const mongoose = require('mongoose');
const { env } = require('./env');

async function connectDB(uriOverride = null) {
  const uri = uriOverride || env.mongoUri;
  if (!uri) {
    throw new Error('MONGO_URI is not defined in environment variables');
  }
  const conn = await mongoose.connect(uri);
  return conn;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
