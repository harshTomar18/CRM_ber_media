const PipelineStage = require('./stage.model');
const Lead = require('../leads/lead.model');
const { slugify } = require('../../utils/crypto');
const ApiError = require('../../utils/ApiError');

async function listStages({ includeInactive = false } = {}) {
  const filter = includeInactive ? {} : { isActive: true };
  return PipelineStage.find(filter).sort({ order: 1, createdAt: 1 }).lean();
}

async function createStage(payload) {
  const slug = slugify(payload.name);
  if (!slug) throw new ApiError(400, 'Invalid stage name');

  const existing = await PipelineStage.findOne({ slug });
  if (existing) throw new ApiError(409, 'A stage with this name already exists');

  if (payload.isDefault) {
    await PipelineStage.updateMany({}, { $set: { isDefault: false } });
  }

  let order = payload.order;
  if (order === undefined) {
    const last = await PipelineStage.findOne().sort({ order: -1 }).lean();
    order = last ? last.order + 1 : 0;
  }

  const stage = await PipelineStage.create({
    name: payload.name,
    slug,
    color: payload.color || '#64748B',
    order,
    isDefault: Boolean(payload.isDefault),
    isWon: Boolean(payload.isWon),
    isLost: Boolean(payload.isLost),
    isSystem: false,
    isActive: true,
  });

  return stage.toJSON();
}

async function updateStage(id, payload) {
  const stage = await PipelineStage.findById(id);
  if (!stage) throw new ApiError(404, 'Stage not found');

  if (payload.isDefault === true) {
    await PipelineStage.updateMany({ _id: { $ne: stage._id } }, { $set: { isDefault: false } });
    stage.isDefault = true;
  } else if (payload.isDefault === false) {
    stage.isDefault = false;
  }

  if (payload.name !== undefined) stage.name = payload.name;
  if (payload.color !== undefined) stage.color = payload.color;
  if (payload.order !== undefined) stage.order = payload.order;
  if (payload.isWon !== undefined) stage.isWon = payload.isWon;
  if (payload.isLost !== undefined) stage.isLost = payload.isLost;
  if (payload.isActive !== undefined) stage.isActive = payload.isActive;

  await stage.save();
  return stage.toJSON();
}

async function reorderStages(stageIds) {
  await Promise.all(
    stageIds.map((id, idx) =>
      PipelineStage.updateOne({ _id: id }, { $set: { order: idx } })
    )
  );
  return listStages({ includeInactive: true });
}

async function deleteStage(id) {
  const stage = await PipelineStage.findById(id);
  if (!stage) throw new ApiError(404, 'Stage not found');
  const leadCount = await Lead.countDocuments({ stageId: stage._id });
  if (leadCount > 0) {
    throw new ApiError(400, `Cannot delete stage with ${leadCount} lead(s). Move them first or deactivate this stage.`);
  }
  await stage.deleteOne();
  return { deleted: true };
}

module.exports = { listStages, createStage, updateStage, reorderStages, deleteStage };
