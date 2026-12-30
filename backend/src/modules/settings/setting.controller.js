const Setting = require('./setting.model');
const { DEFAULT_SYSTEM_SETTINGS } = require('../../constants/defaults');
const asyncHandler = require('../../utils/asyncHandler');
const { recordAudit } = require('../../services/audit.service');

const getSettings = asyncHandler(async (_req, res) => {
  let setting = await Setting.findOne({ key: 'global' }).lean();
  if (!setting) {
    setting = { key: 'global', ...DEFAULT_SYSTEM_SETTINGS };
  }
  res.json({ success: true, data: { settings: setting } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const setting = await Setting.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...req.body, updatedBy: req.user._id } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).lean();

  await recordAudit({
    actor: req.user,
    action: 'SETTINGS_UPDATED',
    entityType: 'setting',
    entityId: setting._id,
    summary: 'Updated global system settings',
    details: { fields: Object.keys(req.body) },
    ipAddress: req.ip || '',
  });

  res.json({ success: true, data: { settings: setting } });
});

module.exports = { getSettings, updateSettings };
