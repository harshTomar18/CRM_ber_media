const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { env } = require('../../config/env');
const Quotation = require('./quotation.model');
const QuotationVersion = require('./quotationVersion.model');
const Lead = require('../leads/lead.model');
const Setting = require('../settings/setting.model');
const { createProposal } = require('../proposals/proposal.service');
const { enqueueEmail } = require('../communications/communication.service');
const { ROLES } = require('../../constants/roles');
const { canAccessLead, getManagerTeamIds, toObjectId } = require('../../services/scope.service');
const { calculateDocumentTotals } = require('../../utils/money');
const { nextSequenceNumber } = require('../../utils/counter');
const { generateDocumentPdf } = require('../../utils/pdfGenerator');
const { buildDocumentVariableContext } = require('../../utils/templateEngine');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

async function buildScope(actor) {
  if (actor.role === ROLES.ADMIN) return { isDeleted: false };
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return {
      isDeleted: false,
      $or: [{ ownerId: { $in: teamIds } }, ...(managed.length ? [{ websiteId: { $in: managed } }] : [])],
    };
  }
  return { isDeleted: false, ownerId: toObjectId(actor._id) };
}

async function canAccess(actor, q) {
  if (actor.role === ROLES.ADMIN) return true;
  const ownerId = String(q.ownerId?._id || q.ownerId);
  if (actor.role === ROLES.SALESPERSON) return ownerId === String(actor._id);
  const managed = (actor.managedWebsiteIds || []).map(String);
  if (managed.includes(String(q.websiteId?._id || q.websiteId))) return true;
  const teamIds = (await getManagerTeamIds(actor._id)).map(String);
  return teamIds.includes(ownerId);
}

async function listQuotations(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scope = await buildScope(actor);
  const andConditions = [scope];
  if (query.status) andConditions.push({ status: query.status });
  if (query.currency) andConditions.push({ currency: String(query.currency).toUpperCase() });
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.ownerId && mongoose.Types.ObjectId.isValid(String(query.ownerId))) {
    andConditions.push({ ownerId: toObjectId(query.ownerId) });
  }
  if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) {
      const from = new Date(query.dateFrom);
      if (!Number.isNaN(from.getTime())) range.$gte = from;
    }
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (!Number.isNaN(end.getTime())) {
        if (String(query.dateTo).length === 10) end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
    }
    if (Object.keys(range).length > 0) andConditions.push({ createdAt: range });
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ title: rx }, { quotationNumber: rx }] });
  }
  const filter = andConditions.length > 1 ? { $and: andConditions } : scope;
  const [items, total] = await Promise.all([
    Quotation.find(filter)
      .populate('leadId', 'name email phone')
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email role phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Quotation.countDocuments(filter),
  ]);
  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getQuotationById(id, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid quotation ID');
  const q = await Quotation.findOne({ _id: id, isDeleted: false })
    .populate('leadId', 'name email phone')
    .populate('clientId', 'name companyName email phone')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role')
    .lean();
  if (!q) throw new ApiError(404, 'Quotation not found');
  if (!(await canAccess(actor, q))) throw new ApiError(403, 'Access denied');
  const versions = await QuotationVersion.find({ quotationId: q._id }).sort({ versionNumber: -1 }).lean();
  return { quotation: q, versions };
}

async function createQuotation(payload, actor) {
  const lead = await Lead.findById(payload.leadId).lean();
  if (!lead) throw new ApiError(404, 'Lead not found');
  if (!(await canAccessLead(actor, lead))) throw new ApiError(403, 'Access denied to lead');

  const calc = calculateDocumentTotals({
    items: payload.lineItems || [],
    documentDiscountType: payload.documentDiscountType,
    documentDiscountValue: payload.documentDiscountValue,
    additionalCharges: payload.additionalCharges,
    taxMode: payload.taxMode,
    precision: payload.precision,
  });

  const quotationNumber = await nextSequenceNumber('QUO');
  const q = await Quotation.create({
    quotationNumber,
    title: payload.title,
    leadId: lead._id,
    websiteId: lead.websiteId,
    ownerId: actor.role === ROLES.SALESPERSON ? actor._id : lead.assignedTo || actor._id,
    status: 'draft',
    currentVersion: 1,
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
    paymentTerms: payload.paymentTerms || '',
    termsAndConditions: payload.termsAndConditions || '',
    additionalNotes: payload.additionalNotes || '',
    internalNotes: payload.internalNotes || '',
    createdBy: actor._id,
    updatedBy: actor._id,
  });
  await QuotationVersion.create({ quotationId: q._id, versionNumber: 1, changeSummary: 'Initial quotation', snapshot: q.toJSON(), createdBy: actor._id });
  return q.toJSON();
}

async function updateQuotation(id, payload, actor) {
  const q = await Quotation.findOne({ _id: id, isDeleted: false });
  if (!q) throw new ApiError(404, 'Quotation not found');
  if (!(await canAccess(actor, q))) throw new ApiError(403, 'Access denied');
  if (q.status === 'accepted') throw new ApiError(400, 'Accepted quotations cannot be modified');

  const calc = calculateDocumentTotals({
    items: payload.lineItems ?? q.lineItems,
    documentDiscountType: payload.documentDiscountType ?? q.documentDiscountType,
    documentDiscountValue: payload.documentDiscountValue ?? q.documentDiscountValue,
    additionalCharges: payload.additionalCharges ?? q.additionalCharges,
    taxMode: payload.taxMode ?? q.taxMode,
    precision: payload.precision ?? q.precision,
  });

  for (const f of ['title', 'currency', 'paymentTerms', 'termsAndConditions', 'additionalNotes', 'internalNotes']) {
    if (payload[f] !== undefined) q[f] = f === 'currency' ? String(payload[f]).toUpperCase() : payload[f];
  }
  if (payload.expiryDate !== undefined) q.expiryDate = payload.expiryDate ? new Date(payload.expiryDate) : null;
  q.lineItems = calc.lineItems;
  q.subtotal = calc.subtotal;
  q.discountTotal = calc.discountTotal;
  q.taxableAmount = calc.taxableAmount;
  q.taxTotal = calc.taxTotal;
  q.additionalCharges = calc.additionalCharges;
  q.grandTotal = calc.grandTotal;
  q.effectiveDiscountPercent = calc.effectiveDiscountPercent;
  q.currentVersion += 1;
  q.updatedBy = actor._id;
  await q.save();

  await QuotationVersion.create({ quotationId: q._id, versionNumber: q.currentVersion, changeSummary: 'Revised quotation', snapshot: q.toJSON(), createdBy: actor._id });
  return q.toJSON();
}

async function duplicateQuotation(id, actor) {
  const { quotation } = await getQuotationById(id, actor);
  return createQuotation(
    {
      title: `${quotation.title} (Copy)`,
      leadId: String(quotation.leadId?._id || quotation.leadId),
      currency: quotation.currency,
      taxMode: quotation.taxMode,
      documentDiscountType: quotation.documentDiscountType,
      documentDiscountValue: quotation.documentDiscountValue,
      additionalCharges: quotation.additionalCharges,
      lineItems: quotation.lineItems,
      paymentTerms: quotation.paymentTerms,
      termsAndConditions: quotation.termsAndConditions,
      additionalNotes: quotation.additionalNotes,
    },
    actor
  );
}

async function submitApproval(id, actor) {
  const q = await Quotation.findOne({ _id: id, isDeleted: false });
  if (!q) throw new ApiError(404, 'Quotation not found');
  if (!(await canAccess(actor, q))) throw new ApiError(403, 'Access denied');
  q.status = 'pending_approval';
  await q.save();
  return q.toJSON();
}

async function approveQuotation(id, actor) {
  if (actor.role === ROLES.SALESPERSON) throw new ApiError(403, 'Salespeople cannot approve quotations');
  const q = await Quotation.findOne({ _id: id, isDeleted: false });
  if (!q) throw new ApiError(404, 'Quotation not found');
  if (!(await canAccess(actor, q))) throw new ApiError(403, 'Access denied');
  q.status = 'approved';
  q.approvedAt = new Date();
  await q.save();
  return q.toJSON();
}

async function sendQuotation(id, payload, actor) {
  const q = await Quotation.findOne({ _id: id, isDeleted: false })
    .populate('leadId', 'name email phone')
    .populate('clientId', 'name companyName email phone')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email phone');
  if (!q) throw new ApiError(404, 'Quotation not found');
  if (!(await canAccess(actor, q))) throw new ApiError(403, 'Access denied');
  q.status = 'sent';
  q.sentAt = new Date();
  await q.save();

  const recipient = payload.to || q.leadId?.email || '';
  let emailResult = null;
  if (recipient) {
    try {
      const company = await Setting.findOne({ key: 'global' }).lean();
      const pdfBuffer = await generateDocumentPdf({
        docType: 'QUOTATION',
        doc: q.toObject(),
        company,
        versionNumber: q.currentVersion,
      });
      const dir = path.resolve(env.uploadDir, 'documents');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const filename = `${q.quotationNumber}-v${q.currentVersion}.pdf`;
      const storedName = `${q.quotationNumber}_v${q.currentVersion}_${crypto.randomUUID().slice(0, 8)}.pdf`;
      const storedPath = path.join(dir, storedName);
      fs.writeFileSync(storedPath, pdfBuffer);

      const sent = await enqueueEmail(
        {
          leadId: String(q.leadId?._id || q.leadId),
          templateId: payload.emailTemplateId || null,
          to: recipient,
          subject: payload.subject || (payload.emailTemplateId ? '' : `Quotation ${q.quotationNumber}: ${q.title}`),
          bodyHtml:
            payload.bodyHtml ||
            (payload.emailTemplateId
              ? ''
              : `<p>Hello ${q.leadId?.name || ''},</p><p>Please find attached your commercial quotation PDF (<strong>${q.quotationNumber}</strong>) for <strong>${q.currency} ${q.grandTotal}</strong>.</p>`),
          extraContext: buildDocumentVariableContext({ doc: q, company, salesperson: q.ownerId || actor }),
          attachments: [
            {
              filename,
              storedPath,
              contentType: 'application/pdf',
              size: pdfBuffer.length,
            },
          ],
          metadata: { docType: 'quotation', quotationId: String(q._id), versionNumber: q.currentVersion },
        },
        actor
      );
      emailResult = sent.communication;
    } catch (err) {
      emailResult = { status: 'not_sent', error: err.message };
    }
  }
  return { quotation: q.toJSON(), emailResult };
}

async function convertToProposal(id, actor) {
  const { quotation } = await getQuotationById(id, actor);
  const proposal = await createProposal(
    {
      title: quotation.title,
      leadId: String(quotation.leadId?._id || quotation.leadId),
      currency: quotation.currency,
      precision: quotation.precision,
      taxMode: quotation.taxMode,
      documentDiscountType: quotation.documentDiscountType,
      documentDiscountValue: quotation.documentDiscountValue,
      additionalCharges: quotation.additionalCharges,
      lineItems: quotation.lineItems,
      paymentTerms: quotation.paymentTerms,
      termsAndConditions: quotation.termsAndConditions,
      additionalNotes: quotation.additionalNotes,
    },
    actor
  );
  await Quotation.updateOne({ _id: quotation._id }, { $set: { convertedProposalId: proposal._id } });
  return proposal;
}

async function downloadPdf(id, actor) {
  const { quotation } = await getQuotationById(id, actor);
  const company = await Setting.findOne({ key: 'global' }).lean();
  const pdfBuffer = await generateDocumentPdf({
    docType: 'QUOTATION',
    doc: quotation,
    company,
    versionNumber: quotation.currentVersion,
  });
  return { pdfBuffer, filename: `${quotation.quotationNumber}-v${quotation.currentVersion}.pdf` };
}

module.exports = {
  listQuotations,
  getQuotationById,
  createQuotation,
  updateQuotation,
  duplicateQuotation,
  submitApproval,
  approveQuotation,
  sendQuotation,
  convertToProposal,
  downloadPdf,
};
