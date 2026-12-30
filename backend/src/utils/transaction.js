const mongoose = require('mongoose');

let cachedSupportsTransactions = null;

async function supportsTransactions() {
  if (cachedSupportsTransactions !== null) return cachedSupportsTransactions;
  try {
    const admin = mongoose.connection.db.admin();
    const info = await admin.command({ hello: 1 });
    cachedSupportsTransactions = Boolean(info.setName || info.msg === 'isdbgrid');
  } catch {
    cachedSupportsTransactions = false;
  }
  return cachedSupportsTransactions;
}

/**
 * Runs a callback inside a MongoDB transaction when connected to a replica set or mongos.
 * On standalone MongoDB instances, runs with session = null so callers rely on atomic
 * conditional updates + unique idempotency keys instead of crashing with code 20.
 */
async function runAtomic(fn) {
  const canTx = await supportsTransactions();
  if (!canTx) {
    return fn(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function resetTransactionSupportCache() {
  cachedSupportsTransactions = null;
}

module.exports = { runAtomic, supportsTransactions, resetTransactionSupportCache };
