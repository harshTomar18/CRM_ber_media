const ProposalTemplate = require('./proposalTemplate.model');
const { ROLES } = require('../../constants/roles');
const { toObjectId } = require('../../services/scope.service');
const { sanitizeEmailHtml, extractVariables } = require('../../utils/templateEngine');
const ApiError = require('../../utils/ApiError');

function buildVisibility(actor) {
  if (actor.role === ROLES.ADMIN) return { isArchived: false };
  const userId = toObjectId(actor._id);
  const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
  if (actor.role === ROLES.SALES_MANAGER) {
    return {
      isArchived: false,
      $or: [
        { scope: 'global', isActive: true },
        { createdBy: userId },
        { teamManagerId: userId },
        ...(managed.length ? [{ scope: 'website', isActive: true, websiteIds: { $in: managed } }] : []),
      ],
    };
  }
  const or = [{ scope: 'global', isActive: true }, { scope: 'personal', createdBy: userId }];
  if (actor.managerId) or.push({ scope: 'team', teamManagerId: toObjectId(actor.managerId), isActive: true });
  return { isArchived: false, $or: or };
}

function canEdit(actor, tpl) {
  if (actor.role === ROLES.ADMIN) return true;
  if (actor.role === ROLES.SALES_MANAGER) {
    return tpl.scope === 'team' && String(tpl.createdBy) === String(actor._id);
  }
  return tpl.scope === 'personal' && String(tpl.createdBy) === String(actor._id);
}

function sanitizeSections(sections = []) {
  return sections.map((s, i) => ({
    key: String(s.key || `sec_${i}`),
    type: String(s.type || 'custom'),
    title: String(s.title || 'Section').trim(),
    content: sanitizeEmailHtml(s.content || ''),
    order: typeof s.order === 'number' ? s.order : i,
  }));
}

async function listTemplates(query, actor) {
  const filter = buildVisibility(actor);
  const items = await ProposalTemplate.find(filter)
    .populate('websiteIds', 'name domain')
    .populate('createdBy', 'name role')
    .sort({ isDefault: -1, updatedAt: -1 })
    .lean();
  return items.map((t) => ({ ...t, canEdit: canEdit(actor, t) }));
}

async function createTemplate(payload, actor) {
  let scope = payload.scope || 'global';
  let teamManagerId = null;
  if (actor.role === ROLES.SALES_MANAGER) {
    scope = 'team';
    teamManagerId = actor._id;
  } else if (actor.role === ROLES.SALESPERSON) {
    scope = 'personal';
  }
  const sections = sanitizeSections(payload.sections || []);
  const variables = extractVariables(
    `${sections.map((s) => `${s.title} ${s.content}`).join(' ')} ${payload.paymentTerms || ''} ${payload.termsAndConditions || ''}`
  );
  if (payload.isDefault && actor.role === ROLES.ADMIN) {
    await ProposalTemplate.updateMany({ scope: 'global' }, { $set: { isDefault: false } });
  }
  const doc = await ProposalTemplate.create({
    ...payload,
    scope,
    teamManagerId,
    sections,
    variables,
    createdBy: actor._id,
    updatedBy: actor._id,
  });
  return { ...doc.toJSON(), canEdit: true };
}

async function updateTemplate(id, payload, actor) {
  const doc = await ProposalTemplate.findOne({ _id: id, isArchived: false });
  if (!doc) throw new ApiError(404, 'Template not found');
  if (!canEdit(actor, doc)) throw new ApiError(403, 'Not authorized to edit this template');

  if (payload.name !== undefined) doc.name = payload.name;
  if (payload.category !== undefined) doc.category = payload.category;
  if (payload.sections !== undefined) doc.sections = sanitizeSections(payload.sections);
  if (payload.paymentTerms !== undefined) doc.paymentTerms = payload.paymentTerms;
  if (payload.termsAndConditions !== undefined) doc.termsAndConditions = payload.termsAndConditions;
  if (payload.branding !== undefined) doc.branding = { ...doc.branding.toObject(), ...payload.branding };
  if (payload.isActive !== undefined) doc.isActive = payload.isActive;
  if (actor.role === ROLES.ADMIN) {
    if (payload.scope !== undefined) doc.scope = payload.scope;
    if (payload.websiteIds !== undefined) doc.websiteIds = payload.websiteIds;
    if (payload.isDefault !== undefined) {
      if (payload.isDefault) await ProposalTemplate.updateMany({ _id: { $ne: doc._id } }, { $set: { isDefault: false } });
      doc.isDefault = payload.isDefault;
    }
  }
  doc.version = (doc.version || 1) + 1;
  doc.variables = extractVariables(
    `${doc.sections.map((s) => `${s.title} ${s.content}`).join(' ')} ${doc.paymentTerms || ''} ${doc.termsAndConditions || ''}`
  );
  doc.updatedBy = actor._id;
  await doc.save();
  return { ...doc.toJSON(), canEdit: true };
}

async function duplicateTemplate(id, actor) {
  const visibility = buildVisibility(actor);
  const src = await ProposalTemplate.findOne({ $and: [{ _id: id }, visibility] }).lean();
  if (!src) throw new ApiError(404, 'Template not found or access denied');
  return createTemplate(
    {
      name: `${src.name} (Copy)`,
      category: src.category,
      scope: actor.role === ROLES.ADMIN ? src.scope : actor.role === ROLES.SALES_MANAGER ? 'team' : 'personal',
      sections: src.sections,
      paymentTerms: src.paymentTerms,
      termsAndConditions: src.termsAndConditions,
      branding: src.branding,
      isDefault: false,
    },
    actor
  );
}

async function archiveTemplate(id, actor) {
  const doc = await ProposalTemplate.findOne({ _id: id, isArchived: false });
  if (!doc) throw new ApiError(404, 'Template not found');
  if (!canEdit(actor, doc)) throw new ApiError(403, 'Not authorized to archive this template');
  doc.isArchived = true;
  doc.isActive = false;
  await doc.save();
  return { archived: true };
}

module.exports = { listTemplates, createTemplate, updateTemplate, duplicateTemplate, archiveTemplate };
