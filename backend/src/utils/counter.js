const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

async function nextSequenceNumber(prefix, options = {}) {
  const year = options.year || new Date().getUTCFullYear();
  const pad = Number.isInteger(options.pad) ? options.pad : 4;
  const key = `${prefix}_${year}`;
  const doc = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return `${prefix}-${year}-${String(doc.seq).padStart(pad, '0')}`;
}

module.exports = { Counter, nextSequenceNumber };
