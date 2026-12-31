const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Proposal = require('./proposal.model');
const ProposalVersion = require('./proposalVersion.model');
const DocumentApproval = require('./documentApproval.model');
const ProposalAcceptance = require('./proposalAcceptance.model');
const ProposalComment = require('./proposalComment.model');
const ProposalDocument = require('./proposalDocument.model');
const ProposalActivity = require('./proposalActivity.model');
const ApprovalPolicy = require('./approvalPolicy.model');
const ProductService = require('../products-services/productService.model');
const Client = require('../clients/client.model');
const Lead = require('../leads/lead.model');
const Activity = require('../leads/activity.model');
const Setting = require('../settings/setting.model');
const { enqueueEmail } = require('../communications/communication.service');
const { ROLES } = require('../../constants/roles');
const { env } = require('../../config/env');
const { canAccessLead, getManagerTeamIds, toObjectId } = require('../../services/scope.service');
const { createNotification, notifyAdmins, notifyWebsiteManagers } = require('../../services/notification.service');
const { recordAudit } = require('../../services/audit.service');
const { calculateDocumentTotals } = require('../../utils/money');
const { nextSequenceNumber } = require('../../utils/counter');
const { generateDocumentPdf } = require('../../utils/pdfGenerator');
const { sanitizeEmailHtml, buildDocumentVariableContext } = require('../../utils/templateEngine');
const { sha256 } = require('../../utils/crypto');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

function isExpired(doc) {
  return Boolean(doc?.expiryDate && new Date(doc.expiryDate) < new Date());
}

function buildPublicSnapshot(proposal) {
  return {
    proposalNumber: proposal.proposalNumber,
    title: proposal.title,
    category: proposal.category,
    versionNumber: proposal.currentVersion,
    status: proposal.status,
    issueDate: proposal.issueDate,
    expiryDate: proposal.expiryDate,
    currency: proposal.currency,
    precision: proposal.precision,
    taxMode: proposal.taxMode,
    lineItems: proposal.lineItems,
    subtotal: proposal.subtotal,
    itemDiscountTotal: proposal.itemDiscountTotal,
    documentDiscountType: proposal.documentDiscountType,
    documentDiscountValue: proposal.documentDiscountValue,
    documentDiscountAmount: proposal.documentDiscountAmount,
    discountTotal: proposal.discountTotal,
    taxableAmount: proposal.taxableAmount,
    taxTotal: proposal.taxTotal,
    additionalCharges: proposal.additionalCharges,
    grandTotal: proposal.grandTotal,
    sections: proposal.sections,
    introduction: proposal.introduction,
    executiveSummary: proposal.executiveSummary,
    scopeOfWork: proposal.scopeOfWork,
    deliverables: proposal.deliverables,
    projectTimeline: proposal.projectTimeline,
    paymentTerms: proposal.paymentTerms,
    termsAndConditions: proposal.termsAndConditions,
    additionalNotes: proposal.additionalNotes,
    branding: proposal.branding,
    // STRICT SECURITY: NEVER include internalNotes
  };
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

async function getApprovalPolicy() {
  let policy = await ApprovalPolicy.findOne({ key: 'global' }).lean();
  if (!policy) {
    policy = {
      key: 'global',
      alwaysRequireApproval: true,
      discountThresholdPercent: 10,
      valueThresholdAmount: 0,
      allowManagerSelfApprove: false,
    };
  }
  return policy;
}

async function updateApprovalPolicy(payload, actor) {
  const doc = await ApprovalPolicy.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...payload, updatedBy: actor._id } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();
  await recordAudit({ actor, action: 'APPROVAL_POLICY_UPDATED', entityType: 'approval_policy', entityId: doc._id, summary: 'Updated proposal approval policy' });
  return doc;
}

async function evaluateRequiresApproval(calc, actor) {
  const policy = await getApprovalPolicy();
  if (actor.role === ROLES.ADMIN) return false;
  if (policy.alwaysRequireApproval) return true;
  if (policy.discountThresholdPercent > 0 && calc.effectiveDiscountPercent >= policy.discountThresholdPercent) return true;
  if (policy.valueThresholdAmount > 0 && calc.grandTotal >= policy.valueThresholdAmount) return true;
  return false;
}

async function buildScopeFilter(actor) {
  if (actor.role === ROLES.ADMIN) return { isDeleted: false };
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return {
      isDeleted: false,
      $or: [
        { ownerId: { $in: teamIds } },
        ...(managed.length ? [{ websiteId: { $in: managed } }] : []),
      ],
    };
  }
  return { isDeleted: false, ownerId: toObjectId(actor._id) };
}

async function canAccessProposal(actor, proposal) {
  if (!actor || !proposal) return false;
  if (actor.role === ROLES.ADMIN) return true;
  const ownerId = String(proposal.ownerId?._id || proposal.ownerId || '');
  if (actor.role === ROLES.SALESPERSON) return ownerId === String(actor._id);
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (managed.includes(String(proposal.websiteId?._id || proposal.websiteId))) return true;
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    return teamIds.includes(ownerId);
  }
  return false;
}

async function logActivity({ documentId, leadId, websiteId, actor = null, actorName = '', action, summary, versionNumber = 1 }) {
  await Promise.all([
    ProposalActivity.create({
      docType: 'proposal',
      documentId,
      leadId,
      websiteId,
      actorId: actor?._id || null,
      actorName: actor?.name || actorName || 'System',
      action,
      summary,
      versionNumber,
    }),
    leadId
      ? Activity.create({
          leadId,
          websiteId,
          userId: actor?._id || null,
          type: 'note',
          title: summary,
          content: `Proposal action: ${action} (v${versionNumber})`,
          metadata: { proposalId: documentId, action },
        })
      : Promise.resolve(),
  ]);
}

async function saveVersion(proposal, actor, changeSummary = 'Initial draft') {
  await ProposalVersion.findOneAndUpdate(
    { proposalId: proposal._id, versionNumber: proposal.currentVersion },
    {
      $setOnInsert: {
        proposalId: proposal._id,
        versionNumber: proposal.currentVersion,
        changeSummary,
        snapshot: buildPublicSnapshot(proposal),
        createdBy: actor?._id || null,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
}

async function ensureClientConversion({ proposal, acceptedByName = '', acceptedByEmail = '', source = 'proposal_acceptance', actor = null }) {
  if (!proposal.leadId) return null;
  let client = await Client.findOne({ leadId: proposal.leadId });
  if (!client) {
    const lead = await Lead.findById(proposal.leadId).lean();
    if (!lead) return null;
    client = await Client.create({
      leadId: lead._id,
      websiteId: lead.websiteId,
      ownerId: proposal.ownerId || lead.assignedTo || null,
      name: acceptedByName || lead.name,
      companyName: lead.metadata?.company || '',
      email: (acceptedByEmail || lead.email || '').toLowerCase(),
      phone: lead.phone || '',
      status: 'converted',
      onboardingStatus: 'not_started', // Explicit boundary: Phase 5 handles onboarding activation
      acceptedProposalIds: source === 'proposal_acceptance' ? [proposal._id] : [],
      acceptedQuotationIds: source === 'quotation_acceptance' ? [proposal._id] : [],
      conversionSource: source,
      convertedAt: new Date(),
      convertedBy: actor?._id || null,
    });
  } else {
    if (source === 'proposal_acceptance') {
      await Client.updateOne({ _id: client._id }, { $addToSet: { acceptedProposalIds: proposal._id } });
    } else if (source === 'quotation_acceptance') {
      await Client.updateOne({ _id: client._id }, { $addToSet: { acceptedQuotationIds: proposal._id } });
    }
  }
  return client;
}

async function listProposals(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scope = await buildScopeFilter(actor);
  const andConditions = [scope];

  if (query.status) andConditions.push({ status: query.status });
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.ownerId && mongoose.Types.ObjectId.isValid(String(query.ownerId))) {
    andConditions.push({ ownerId: toObjectId(query.ownerId) });
  }
  if (query.leadId && mongoose.Types.ObjectId.isValid(String(query.leadId))) {
    andConditions.push({ leadId: toObjectId(query.leadId) });
  }
  if (query.currency) andConditions.push({ currency: String(query.currency).toUpperCase() });
  if (query.category) andConditions.push({ category: query.category });
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ title: rx }, { proposalNumber: rx }, { category: rx }] });
  }
  if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) range.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (query.dateTo.length === 10) end.setHours(23, 59, 59, 999);
      range.$lte = end;
    }
    andConditions.push({ createdAt: range });
  }

  const filter = andConditions.length > 1 ? { $and: andConditions } : scope;
  const [items, total] = await Promise.all([
    Proposal.find(filter)
      .populate('leadId', 'name email phone')
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email role')
      .populate('clientId', 'name status')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Proposal.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getProposalById(id, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid proposal ID');
  const proposal = await Proposal.findOne({ _id: id, isDeleted: false })
    .select('+internalNotes')
    .populate('leadId', 'name email phone stageSlug')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role')
    .populate('clientId', 'name companyName email phone status onboardingStatus')
    .lean();
  if (!proposal) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, proposal))) throw new ApiError(403, 'Access denied to proposal');

  const [versions, approvals, acceptances, comments, activities, companyDoc] = await Promise.all([
    ProposalVersion.find({ proposalId: proposal._id }).sort({ versionNumber: -1 }).lean(),
    DocumentApproval.find({ docType: 'proposal', documentId: proposal._id }).populate('actorId', 'name role').sort({ createdAt: -1 }).lean(),
    ProposalAcceptance.find({ proposalId: proposal._id }).sort({ acceptedAt: -1 }).lean(),
    ProposalComment.find({ proposalId: proposal._id }).sort({ createdAt: -1 }).lean(),
    ProposalActivity.find({ documentId: proposal._id, docType: 'proposal' }).sort({ createdAt: -1 }).limit(50).lean(),
    Setting.findOne({ key: 'global' }).lean(),
  ]);

  const company = {
    companyName: companyDoc?.companyName || '',
    companyEmail: companyDoc?.companyEmail || '',
    companyPhone: companyDoc?.companyPhone || '',
    companyAddress: companyDoc?.companyAddress || '',
    companyWebsite: companyDoc?.companyWebsite || '',
    bankBeneficiaryName: companyDoc?.bankBeneficiaryName || '',
    bankName: companyDoc?.bankName || '',
    bankAccountNumber: companyDoc?.bankAccountNumber || '',
    bankAccountType: companyDoc?.bankAccountType || '',
    bankIfscCode: companyDoc?.bankIfscCode || '',
    bankSwiftCode: companyDoc?.bankSwiftCode || '',
    billingEmail: companyDoc?.billingEmail || '',
    gstin: companyDoc?.gstin || '',
    signatoryName: companyDoc?.signatoryName || '',
    signatoryDesignation: companyDoc?.signatoryDesignation || '',
  };

  return { proposal, versions, approvals, acceptances, comments, activities, company };
}

async function createProposal(payload, actor) {
  const lead = await Lead.findById(payload.leadId).lean();
  if (!lead) throw new ApiError(404, 'Related lead not found');
  if (!(await canAccessLead(actor, lead))) throw new ApiError(403, 'You do not have access to this lead');

  const calc = calculateDocumentTotals({
    items: payload.lineItems || [],
    documentDiscountType: payload.documentDiscountType,
    documentDiscountValue: payload.documentDiscountValue,
    additionalCharges: payload.additionalCharges,
    taxMode: payload.taxMode,
    precision: payload.precision,
  });

  const proposalNumber = await nextSequenceNumber('PROP');
  const requiresApproval = await evaluateRequiresApproval(calc, actor);

  const doc = await Proposal.create({
    proposalNumber,
    title: payload.title,
    category: payload.category || 'General',
    leadId: lead._id,
    websiteId: lead.websiteId,
    ownerId: actor.role === ROLES.SALESPERSON ? actor._id : lead.assignedTo || actor._id,
    templateId: payload.templateId || null,
    status: 'draft',
    currentVersion: 1,
    requiresApproval,
    issueDate: payload.issueDate ? new Date(payload.issueDate) : new Date(),
    expiryDate: payload.expiryDate ? new Date(payload.expiryDate) : null,
    currency: String(payload.currency || 'USD').toUpperCase(),
    precision: calc.precision,
    taxMode: calc.taxMode,
    documentDiscountType: payload.documentDiscountType || 'none',
    documentDiscountValue: Number(payload.documentDiscountValue) || 0,
    documentDiscountAmount: calc.documentDiscountAmount,
    additionalCharges: calc.additionalCharges,
    lineItems: calc.lineItems,
    subtotal: calc.subtotal,
    itemDiscountTotal: calc.itemDiscountTotal,
    discountTotal: calc.discountTotal,
    taxableAmount: calc.taxableAmount,
    taxTotal: calc.taxTotal,
    grandTotal: calc.grandTotal,
    effectiveDiscountPercent: calc.effectiveDiscountPercent,
    sections: sanitizeSections(payload.sections || []),
    introduction: payload.introduction || '',
    executiveSummary: payload.executiveSummary || '',
    scopeOfWork: payload.scopeOfWork || '',
    deliverables: payload.deliverables || '',
    projectTimeline: payload.projectTimeline || '',
    paymentTerms: payload.paymentTerms || '',
    termsAndConditions: payload.termsAndConditions || '',
    additionalNotes: payload.additionalNotes || '',
    internalNotes: payload.internalNotes || '',
    branding: payload.branding || {},
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  // Update catalog usage counts
  const catalogIds = calc.lineItems.map((i) => i.productServiceId).filter(Boolean);
  if (catalogIds.length > 0) {
    await ProductService.updateMany(
      { _id: { $in: catalogIds } },
      { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } }
    );
  }

  await saveVersion(doc, actor, 'Initial proposal created');
  await logActivity({
    documentId: doc._id,
    leadId: lead._id,
    websiteId: lead.websiteId,
    actor,
    action: 'PROPOSAL_CREATED',
    summary: `Proposal ${proposalNumber} created`,
    versionNumber: 1,
  });

  return doc.toJSON();
}

async function updateProposal(id, payload, actor) {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false }).select('+internalNotes');
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');

  // Accepted proposals CANNOT be silently modified
  if (doc.status === 'accepted') {
    throw new ApiError(
      400,
      'Accepted proposals cannot be modified directly. Create a new revision version instead.',
      null,
      'ACCEPTED_IMMUTABLE'
    );
  }

  // Sent/viewed proposals require explicit new version creation for changes (except internal notes)
  const nonInternalKeys = Object.keys(payload).filter((k) => k !== 'internalNotes' && k !== 'changeSummary');
  if (['sent', 'viewed'].includes(doc.status) && nonInternalKeys.length > 0) {
    throw new ApiError(
      400,
      'Sent or viewed proposals must be revised via Create New Version so client history stays intact.',
      null,
      'VERSION_REQUIRED'
    );
  }

  if (doc.status === 'approved' && nonInternalKeys.length > 0 && actor.role === ROLES.SALESPERSON) {
    throw new ApiError(403, 'Approved proposals cannot be modified by salespeople. Create a new revision version.');
  }

  const calc = calculateDocumentTotals({
    items: payload.lineItems ?? doc.lineItems,
    documentDiscountType: payload.documentDiscountType ?? doc.documentDiscountType,
    documentDiscountValue: payload.documentDiscountValue ?? doc.documentDiscountValue,
    additionalCharges: payload.additionalCharges ?? doc.additionalCharges,
    taxMode: payload.taxMode ?? doc.taxMode,
    precision: payload.precision ?? doc.precision,
  });

  const directFields = [
    'title', 'category', 'currency', 'introduction', 'executiveSummary', 'scopeOfWork',
    'deliverables', 'projectTimeline', 'paymentTerms', 'termsAndConditions', 'additionalNotes', 'internalNotes',
  ];
  for (const f of directFields) {
    if (payload[f] !== undefined) doc[f] = f === 'currency' ? String(payload[f]).toUpperCase() : payload[f];
  }
  if (payload.issueDate !== undefined) doc.issueDate = new Date(payload.issueDate);
  if (payload.expiryDate !== undefined) doc.expiryDate = payload.expiryDate ? new Date(payload.expiryDate) : null;
  if (payload.sections !== undefined) doc.sections = sanitizeSections(payload.sections);
  if (payload.branding !== undefined) doc.branding = { ...doc.branding.toObject(), ...payload.branding };

  doc.taxMode = calc.taxMode;
  doc.precision = calc.precision;
  doc.documentDiscountType = payload.documentDiscountType ?? doc.documentDiscountType;
  doc.documentDiscountValue = Number(payload.documentDiscountValue ?? doc.documentDiscountValue) || 0;
  doc.documentDiscountAmount = calc.documentDiscountAmount;
  doc.additionalCharges = calc.additionalCharges;
  doc.lineItems = calc.lineItems;
  doc.subtotal = calc.subtotal;
  doc.itemDiscountTotal = calc.itemDiscountTotal;
  doc.discountTotal = calc.discountTotal;
  doc.taxableAmount = calc.taxableAmount;
  doc.taxTotal = calc.taxTotal;
  doc.grandTotal = calc.grandTotal;
  doc.effectiveDiscountPercent = calc.effectiveDiscountPercent;
  doc.requiresApproval = await evaluateRequiresApproval(calc, actor);
  doc.updatedBy = actor._id;

  await doc.save();
  // Keep latest draft snapshot synced
  await ProposalVersion.updateOne(
    { proposalId: doc._id, versionNumber: doc.currentVersion },
    { $set: { snapshot: buildPublicSnapshot(doc), changeSummary: payload.changeSummary || 'Draft updated' } }
  );

  await logActivity({
    documentId: doc._id,
    leadId: doc.leadId,
    websiteId: doc.websiteId,
    actor,
    action: 'PROPOSAL_UPDATED',
    summary: `Proposal ${doc.proposalNumber} updated`,
    versionNumber: doc.currentVersion,
  });

  return doc.toJSON();
}

async function createNewVersion(id, actor, changeSummary = 'Revised version') {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false }).select('+internalNotes');
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');

  // Preserve previous version before incrementing
  await saveVersion(doc, actor, `Locked v${doc.currentVersion}`);
  doc.currentVersion += 1;
  doc.status = 'draft';
  doc.approvedAt = null;
  doc.acceptedAt = null;
  doc.rejectedAt = null;
  doc.requiresApproval = await evaluateRequiresApproval(
    { effectiveDiscountPercent: doc.effectiveDiscountPercent, grandTotal: doc.grandTotal },
    actor
  );
  doc.updatedBy = actor._id;
  await doc.save();

  await saveVersion(doc, actor, changeSummary);
  await logActivity({
    documentId: doc._id,
    leadId: doc.leadId,
    websiteId: doc.websiteId,
    actor,
    action: 'PROPOSAL_REVISED',
    summary: `Created version v${doc.currentVersion} of ${doc.proposalNumber}`,
    versionNumber: doc.currentVersion,
  });

  return doc.toJSON();
}

async function duplicateProposal(id, actor) {
  const src = await Proposal.findOne({ _id: id, isDeleted: false }).select('+internalNotes').lean();
  if (!src) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, src))) throw new ApiError(403, 'Access denied');

  return createProposal(
    {
      title: `${src.title} (Copy)`,
      category: src.category,
      leadId: String(src.leadId),
      currency: src.currency,
      precision: src.precision,
      taxMode: src.taxMode,
      documentDiscountType: src.documentDiscountType,
      documentDiscountValue: src.documentDiscountValue,
      additionalCharges: src.additionalCharges,
      lineItems: src.lineItems,
      sections: src.sections,
      introduction: src.introduction,
      executiveSummary: src.executiveSummary,
      scopeOfWork: src.scopeOfWork,
      deliverables: src.deliverables,
      projectTimeline: src.projectTimeline,
      paymentTerms: src.paymentTerms,
      termsAndConditions: src.termsAndConditions,
      additionalNotes: src.additionalNotes,
      branding: src.branding,
    },
    actor
  );
}

async function deleteDraftProposal(id, actor) {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');
  if (doc.status !== 'draft' && actor.role !== ROLES.ADMIN) {
    throw new ApiError(400, 'Only draft proposals can be deleted');
  }
  if (doc.status === 'accepted') {
    throw new ApiError(400, 'Accepted proposals cannot be deleted');
  }
  doc.isDeleted = true;
  doc.deletedAt = new Date();
  await doc.save();
  return { deleted: true };
}

async function submitForApproval(id, actor, comment = '') {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');
  if (!['draft', 'changes_requested'].includes(doc.status)) {
    throw new ApiError(400, `Cannot submit proposal in "${doc.status}" status`);
  }

  doc.status = 'pending_approval';
  doc.updatedBy = actor._id;
  await doc.save();

  await DocumentApproval.create({
    docType: 'proposal',
    documentId: doc._id,
    versionNumber: doc.currentVersion,
    action: 'submitted',
    actorId: actor._id,
    actorRole: actor.role,
    comment,
  });

  await Promise.all([
    notifyWebsiteManagers({
      websiteId: doc.websiteId,
      type: 'system',
      title: 'Proposal pending approval',
      message: `${doc.proposalNumber} — ${doc.title} submitted by ${actor.name}`,
      entityType: 'proposal',
      entityId: doc._id,
    }),
    notifyAdmins({
      type: 'system',
      title: 'Proposal pending approval',
      message: `${doc.proposalNumber} — ${doc.title} submitted by ${actor.name}`,
      entityType: 'proposal',
      entityId: doc._id,
    }),
    logActivity({
      documentId: doc._id,
      leadId: doc.leadId,
      websiteId: doc.websiteId,
      actor,
      action: 'SUBMITTED_FOR_APPROVAL',
      summary: `Proposal ${doc.proposalNumber} submitted for approval`,
      versionNumber: doc.currentVersion,
    }),
  ]);

  return doc.toJSON();
}

async function approveProposal(id, actor, comment = '') {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');

  const policy = await getApprovalPolicy();
  // STRICT: Salespeople can NEVER approve their own proposal when approval is required
  if (actor.role === ROLES.SALESPERSON) {
    throw new ApiError(403, 'Salespeople cannot approve proposals');
  }
  if (
    actor.role === ROLES.SALES_MANAGER &&
    String(doc.ownerId) === String(actor._id) &&
    !policy.allowManagerSelfApprove
  ) {
    throw new ApiError(403, 'Managers cannot self-approve their own proposal under current policy');
  }

  doc.status = 'approved';
  doc.approvedAt = new Date();
  doc.updatedBy = actor._id;
  await doc.save();

  await DocumentApproval.create({
    docType: 'proposal',
    documentId: doc._id,
    versionNumber: doc.currentVersion,
    action: 'approved',
    actorId: actor._id,
    actorRole: actor.role,
    comment,
  });

  await Promise.all([
    createNotification({
      userId: doc.ownerId,
      type: 'system',
      title: 'Proposal approved',
      message: `${doc.proposalNumber} was approved by ${actor.name}`,
      entityType: 'proposal',
      entityId: doc._id,
    }),
    logActivity({
      documentId: doc._id,
      leadId: doc.leadId,
      websiteId: doc.websiteId,
      actor,
      action: 'APPROVED',
      summary: `Proposal ${doc.proposalNumber} approved by ${actor.name}`,
      versionNumber: doc.currentVersion,
    }),
  ]);

  return doc.toJSON();
}

async function rejectProposal(id, actor, comment) {
  if (actor.role === ROLES.SALESPERSON) throw new ApiError(403, 'Salespeople cannot reject approvals');
  const doc = await Proposal.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');

  doc.status = 'rejected';
  doc.rejectedAt = new Date();
  doc.updatedBy = actor._id;
  await doc.save();

  await DocumentApproval.create({
    docType: 'proposal',
    documentId: doc._id,
    versionNumber: doc.currentVersion,
    action: 'rejected',
    actorId: actor._id,
    actorRole: actor.role,
    comment,
  });

  await createNotification({
    userId: doc.ownerId,
    type: 'system',
    title: 'Proposal rejected',
    message: `${doc.proposalNumber} rejected: ${comment}`,
    entityType: 'proposal',
    entityId: doc._id,
  });

  return doc.toJSON();
}

async function requestChanges(id, actor, comment) {
  if (actor.role === ROLES.SALESPERSON) throw new ApiError(403, 'Salespeople cannot review approvals');
  const doc = await Proposal.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');

  doc.status = 'changes_requested';
  doc.updatedBy = actor._id;
  await doc.save();

  await DocumentApproval.create({
    docType: 'proposal',
    documentId: doc._id,
    versionNumber: doc.currentVersion,
    action: 'changes_requested',
    actorId: actor._id,
    actorRole: actor.role,
    comment,
  });

  await createNotification({
    userId: doc.ownerId,
    type: 'system',
    title: 'Changes requested on proposal',
    message: `${doc.proposalNumber}: ${comment}`,
    entityType: 'proposal',
    entityId: doc._id,
  });

  return doc.toJSON();
}

async function generateAndStorePdf(proposalId, actor = null, versionNumber = null) {
  const proposal = await Proposal.findById(proposalId)
    .populate('leadId', 'name email phone')
    .populate('clientId', 'name companyName email phone')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email')
    .lean();
  if (!proposal) throw new ApiError(404, 'Proposal not found');

  const targetVersion = versionNumber || proposal.currentVersion;
  const verDoc = await ProposalVersion.findOne({ proposalId: proposal._id, versionNumber: targetVersion }).lean();
  const snapshot = verDoc?.snapshot || buildPublicSnapshot(proposal);
  snapshot.leadId = proposal.leadId;
  snapshot.clientId = proposal.clientId;
  snapshot.websiteId = proposal.websiteId;
  snapshot.ownerId = proposal.ownerId;
  if (!snapshot.category && proposal.category) snapshot.category = proposal.category;

  const company = await Setting.findOne({ key: 'global' }).lean();
  const pdfBuffer = await generateDocumentPdf({
    docType: 'PROPOSAL',
    doc: snapshot,
    company,
    versionNumber: targetVersion,
  });

  const dir = path.resolve(env.uploadDir, 'documents');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const storedName = `${proposal.proposalNumber}_v${targetVersion}_${crypto.randomUUID().slice(0, 8)}.pdf`;
  const storedPath = path.join(dir, storedName);
  fs.writeFileSync(storedPath, pdfBuffer);

  await ProposalDocument.create({
    docType: 'proposal',
    documentId: proposal._id,
    versionNumber: targetVersion,
    filename: `${proposal.proposalNumber}-v${targetVersion}.pdf`,
    storedName,
    size: pdfBuffer.length,
    generatedBy: actor?._id || null,
  });

  return { pdfBuffer, filename: `${proposal.proposalNumber}-v${targetVersion}.pdf`, storedPath };
}

async function sendProposal(id, payload, actor) {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false })
    .populate('leadId', 'name email phone')
    .populate('clientId', 'name companyName email phone')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email phone');
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');

  if (doc.requiresApproval && !['approved', 'sent', 'viewed'].includes(doc.status)) {
    throw new ApiError(
      400,
      'This proposal requires approval before it can be sent to the client.',
      null,
      'APPROVAL_REQUIRED'
    );
  }
  if (isExpired(doc)) {
    throw new ApiError(400, 'Expired proposals cannot be sent. Extend the expiry date in a new revision.');
  }

  // Generate unpredictable public token & store ONLY SHA-256 hash
  const rawToken = crypto.randomBytes(32).toString('base64url');
  doc.publicTokenHash = sha256(rawToken);
  doc.publicTokenPrefix = rawToken.slice(0, 8);
  doc.publicTokenExpiresAt = doc.expiryDate || new Date(Date.now() + (payload.expiresInDays || 30) * 24 * 60 * 60 * 1000);
  doc.publicAccessRevoked = false;
  doc.status = 'sent';
  doc.sentAt = new Date();
  doc.updatedBy = actor._id;
  await doc.save();

  await saveVersion(doc, actor, `Sent v${doc.currentVersion}`);

  const baseUrl = (payload.portalBaseUrl || env.clientOrigins[0] || '').replace(/\/+$/, '');
  const shareUrl = `${baseUrl}/p/${rawToken}`;

  let emailResult = null;
  const recipient = payload.to || doc.leadId?.email || '';
  if (recipient) {
    try {
      const [pdf, company] = await Promise.all([
        generateAndStorePdf(doc._id, actor, doc.currentVersion),
        Setting.findOne({ key: 'global' }).lean(),
      ]);
      const baseBody = payload.bodyHtml
        ? `${payload.bodyHtml}${String(payload.bodyHtml).includes(shareUrl) ? '' : `<p><br/>Online review & acceptance link: <a href="${shareUrl}">${shareUrl}</a></p>`}`
        : payload.emailTemplateId
          ? ''
          : `<p>Hello ${doc.leadId?.name || ''},</p><p>Please find attached our commercial proposal PDF (<strong>${doc.proposalNumber}</strong>).</p><p>You can also review and respond online using this secure link:</p><p><a href="${shareUrl}">${shareUrl}</a></p>`;

      const sent = await enqueueEmail(
        {
          leadId: String(doc.leadId?._id || doc.leadId),
          templateId: payload.emailTemplateId || null,
          to: recipient,
          subject: payload.subject || (payload.emailTemplateId ? '' : `Proposal ${doc.proposalNumber}: ${doc.title}`),
          bodyHtml: baseBody,
          extraContext: buildDocumentVariableContext({
            doc,
            company,
            salesperson: doc.ownerId || actor,
            extra: { share_url: shareUrl, proposal_link: shareUrl },
          }),
          attachments: [
            {
              filename: pdf.filename,
              storedPath: pdf.storedPath,
              contentType: 'application/pdf',
              size: pdf.pdfBuffer.length,
            },
          ],
          metadata: { docType: 'proposal', proposalId: String(doc._id), versionNumber: doc.currentVersion },
        },
        actor
      );
      emailResult = sent.communication;
    } catch (err) {
      // Do not fake email delivery — report exact honest status while still returning the share link
      emailResult = { status: 'not_sent', error: err.message };
    }
  }

  await logActivity({
    documentId: doc._id,
    leadId: doc.leadId?._id || doc.leadId,
    websiteId: doc.websiteId,
    actor,
    action: 'PROPOSAL_SENT',
    summary: `Proposal ${doc.proposalNumber} shared via client link`,
    versionNumber: doc.currentVersion,
  });

  return { proposal: doc.toJSON(), shareUrl, emailResult };
}

async function revokePublicLink(id, actor) {
  const doc = await Proposal.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Proposal not found');
  if (!(await canAccessProposal(actor, doc))) throw new ApiError(403, 'Access denied');
  doc.publicAccessRevoked = true;
  doc.publicTokenHash = null;
  await doc.save();
  return { revoked: true };
}

async function findPublicProposal(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) {
    throw new ApiError(404, 'Invalid proposal link', null, 'INVALID_TOKEN');
  }
  const tokenHash = sha256(rawToken);
  const doc = await Proposal.findOne({
    publicTokenHash: tokenHash,
    publicAccessRevoked: false,
    isDeleted: false,
  })
    .populate('leadId', 'name email phone')
    .populate('clientId', 'name companyName email phone')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email phone')
    .lean();

  if (!doc) throw new ApiError(404, 'Proposal link not found or revoked', null, 'INVALID_TOKEN');
  if (doc.publicTokenExpiresAt && new Date(doc.publicTokenExpiresAt) < new Date()) {
    throw new ApiError(410, 'This proposal link has expired', null, 'PROPOSAL_EXPIRED');
  }
  return doc;
}

async function viewPublicProposal(rawToken) {
  const doc = await findPublicProposal(rawToken);
  const updates = { $inc: { viewCount: 1 }, $set: { lastViewedAt: new Date() } };
  if (!doc.firstViewedAt) updates.$set.firstViewedAt = new Date();
  if (doc.status === 'sent') updates.$set.status = 'viewed';
  await Proposal.updateOne({ _id: doc._id }, updates);

  const [company, comments] = await Promise.all([
    Setting.findOne({ key: 'global' }).lean(),
    ProposalComment.find({ proposalId: doc._id }).sort({ createdAt: -1 }).lean(),
  ]);

  return {
    proposal: {
      ...buildPublicSnapshot({ ...doc, status: doc.status === 'sent' ? 'viewed' : doc.status }),
      leadId: doc.leadId ? { name: doc.leadId.name || '', email: doc.leadId.email || '', phone: doc.leadId.phone || '' } : null,
      clientId: doc.clientId ? { name: doc.clientId.name || '', companyName: doc.clientId.companyName || '', email: doc.clientId.email || '', phone: doc.clientId.phone || '' } : null,
      websiteId: doc.websiteId ? { name: doc.websiteId.name || '', domain: doc.websiteId.domain || '' } : null,
    },
    company: {
      companyName: company?.companyName || '',
      companyEmail: company?.companyEmail || '',
      companyPhone: company?.companyPhone || '',
      companyAddress: company?.companyAddress || '',
      companyWebsite: company?.companyWebsite || '',
      bankBeneficiaryName: company?.bankBeneficiaryName || '',
      bankName: company?.bankName || '',
      bankAccountNumber: company?.bankAccountNumber || '',
      bankAccountType: company?.bankAccountType || '',
      bankIfscCode: company?.bankIfscCode || '',
      bankSwiftCode: company?.bankSwiftCode || '',
      billingEmail: company?.billingEmail || '',
      gstin: company?.gstin || '',
      signatoryName: company?.signatoryName || '',
      signatoryDesignation: company?.signatoryDesignation || '',
    },
    salesperson: {
      name: doc.ownerId?.name || '',
      email: doc.ownerId?.email || '',
    },
    comments,
  };
}

async function respondPublicProposal(rawToken, decision, payload, meta = {}) {
  const doc = await findPublicProposal(rawToken);
  if (isExpired(doc)) {
    throw new ApiError(410, 'Cannot respond to an expired proposal', null, 'PROPOSAL_EXPIRED');
  }

  const idempotencyKey =
    (payload.idempotencyKey || '').trim() ||
    `pub:${doc._id}:v${doc.currentVersion}:${decision}`;

  const existing = await ProposalAcceptance.findOne({ idempotencyKey }).lean();
  if (existing) {
    return { acceptance: existing, duplicate: true };
  }

  if (decision === 'accepted' && doc.status === 'accepted' && doc.acceptedVersion === doc.currentVersion) {
    const prev = await ProposalAcceptance.findOne({ proposalId: doc._id, versionNumber: doc.currentVersion, decision: 'accepted' }).lean();
    return { acceptance: prev, duplicate: true };
  }

  let convertedClient = null;
  if (decision === 'accepted') {
    convertedClient = await ensureClientConversion({
      proposal: doc,
      acceptedByName: payload.clientName,
      acceptedByEmail: payload.clientEmail,
      source: 'proposal_acceptance',
    });
  }

  const acceptance = await ProposalAcceptance.create({
    proposalId: doc._id,
    versionNumber: doc.currentVersion,
    decision,
    clientName: payload.clientName || doc.leadId?.name || '',
    clientEmail: payload.clientEmail || doc.leadId?.email || '',
    method: 'public_portal',
    notes: payload.notes || '',
    ipAddress: meta.ipAddress || '',
    userAgent: meta.userAgent || '',
    idempotencyKey,
    convertedClientId: convertedClient?._id || null,
    acceptedAt: new Date(),
  });

  const statusUpdate = { status: decision };
  if (decision === 'accepted') {
    statusUpdate.acceptedAt = new Date();
    statusUpdate.acceptedVersion = doc.currentVersion;
    if (convertedClient) statusUpdate.clientId = convertedClient._id;
  } else if (decision === 'rejected') {
    statusUpdate.rejectedAt = new Date();
  }
  await Proposal.updateOne({ _id: doc._id }, { $set: statusUpdate });

  if (payload.notes) {
    await ProposalComment.create({
      proposalId: doc._id,
      versionNumber: doc.currentVersion,
      authorType: 'client',
      authorName: payload.clientName || doc.leadId?.name || 'Client',
      body: `[${decision.replace('_', ' ')}] ${payload.notes}`,
    });
  }

  const ownerId = doc.ownerId?._id || doc.ownerId;
  await Promise.all([
    createNotification({
      userId: ownerId,
      type: decision === 'accepted' ? 'quote_accepted' : 'system',
      title: `Proposal ${decision.replace('_', ' ')}`,
      message: `${doc.proposalNumber} (v${doc.currentVersion}) was ${decision.replace('_', ' ')} by ${payload.clientName || 'client'}`,
      entityType: 'proposal',
      entityId: doc._id,
    }),
    notifyAdmins({
      type: decision === 'accepted' ? 'quote_accepted' : 'system',
      title: `Proposal ${decision.replace('_', ' ')}`,
      message: `${doc.proposalNumber} (v${doc.currentVersion}) was ${decision.replace('_', ' ')} by ${payload.clientName || 'client'}`,
      entityType: 'proposal',
      entityId: doc._id,
      excludeUserIds: [ownerId],
    }),
    logActivity({
      documentId: doc._id,
      leadId: doc.leadId?._id || doc.leadId,
      websiteId: doc.websiteId?._id || doc.websiteId,
      actorName: payload.clientName || 'Client',
      action: `CLIENT_${decision.toUpperCase()}`,
      summary: `Client ${decision.replace('_', ' ')} proposal ${doc.proposalNumber} (v${doc.currentVersion})`,
      versionNumber: doc.currentVersion,
    }),
  ]);

  return { acceptance: acceptance.toJSON(), convertedClientId: convertedClient?._id || null, duplicate: false };
}

async function addPublicComment(rawToken, payload) {
  const doc = await findPublicProposal(rawToken);
  const comment = await ProposalComment.create({
    proposalId: doc._id,
    versionNumber: doc.currentVersion,
    authorType: 'client',
    authorName: payload.authorName,
    body: payload.body,
  });
  return comment.toJSON();
}

async function getProposalAnalytics(query, actor) {
  const scope = await buildScopeFilter(actor);
  const andConditions = [scope];
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.currency) {
    andConditions.push({ currency: String(query.currency).toUpperCase() });
  }
  const match = andConditions.length > 1 ? { $and: andConditions } : scope;

  const [statusAgg, currencyTotals, byWebsite, byOwner, monthlyTrend] = await Promise.all([
    Proposal.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    // Separate sums per currency — NEVER mix different currencies!
    Proposal.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$currency',
          proposedValue: { $sum: '$grandTotal' },
          acceptedValue: { $sum: { $cond: [{ $eq: ['$status', 'accepted'] }, '$grandTotal', 0] } },
          count: { $sum: 1 },
        },
      },
      { $project: { _id: 0, currency: '$_id', proposedValue: 1, acceptedValue: 1, count: 1 } },
      { $sort: { count: -1 } },
    ]),
    Proposal.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$websiteId',
          count: { $sum: 1 },
          acceptedCount: { $sum: { $cond: [{ $eq: ['$status', 'accepted'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'websites', localField: '_id', foreignField: '_id', as: 'website' } },
      { $unwind: { path: '$website', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, websiteId: '$_id', name: { $ifNull: ['$website.name', 'Unknown'] }, count: 1, acceptedCount: 1 } },
      { $sort: { count: -1 } },
    ]),
    Proposal.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$ownerId',
          count: { $sum: 1 },
          acceptedCount: { $sum: { $cond: [{ $eq: ['$status', 'accepted'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, userId: '$_id', name: { $ifNull: ['$user.name', 'Unknown'] }, count: 1, acceptedCount: 1 } },
      { $sort: { count: -1 } },
    ]),
    Proposal.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, date: '$_id', count: 1 } },
    ]),
  ]);

  const statusCounts = Object.fromEntries(statusAgg.map((r) => [r._id, r.count]));
  const total = statusAgg.reduce((s, r) => s + r.count, 0);
  const accepted = statusCounts.accepted || 0;

  return {
    summary: {
      total,
      draft: statusCounts.draft || 0,
      pending_approval: statusCounts.pending_approval || 0,
      approved: statusCounts.approved || 0,
      sent: statusCounts.sent || 0,
      viewed: statusCounts.viewed || 0,
      accepted,
      rejected: statusCounts.rejected || 0,
      expired: statusCounts.expired || 0,
      acceptanceRate: total > 0 ? Number(((accepted / total) * 100).toFixed(1)) : 0,
    },
    currencyTotals,
    byWebsite,
    byOwner,
    monthlyTrend,
  };
}

module.exports = {
  getApprovalPolicy,
  updateApprovalPolicy,
  listProposals,
  getProposalById,
  createProposal,
  updateProposal,
  createNewVersion,
  duplicateProposal,
  deleteDraftProposal,
  submitForApproval,
  approveProposal,
  rejectProposal,
  requestChanges,
  generateAndStorePdf,
  sendProposal,
  revokePublicLink,
  findPublicProposal,
  viewPublicProposal,
  respondPublicProposal,
  addPublicComment,
  getProposalAnalytics,
  ensureClientConversion,
};
