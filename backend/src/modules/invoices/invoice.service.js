const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Invoice = require('./invoice.model');
const InvoiceVersion = require('./invoiceVersion.model');
const CreditNote = require('./creditNote.model');
const InvoiceSetting = require('./invoiceSetting.model');
const Deal = require('../deals/deal.model');
const { logDealActivity } = require('../deals/deal.service');
const Proposal = require('../proposals/proposal.model');
const Client = require('../clients/client.model');
const Lead = require('../leads/lead.model');
const User = require('../users/user.model');
const Website = require('../websites/website.model');
const Setting = require('../settings/setting.model');
const { enqueueEmail, enqueueDirectEmail } = require('../communications/communication.service');
const { ROLES } = require('../../constants/roles');
const { env } = require('../../config/env');
const { getManagerTeamIds, toObjectId } = require('../../services/scope.service');
const { recordAudit } = require('../../services/audit.service');
const { calculateDocumentTotals, toScaled, fromScaled } = require('../../utils/money');
const { runAtomic } = require('../../utils/transaction');
const { nextSequenceNumber } = require('../../utils/counter');
const { generateInvoicePdf } = require('../../utils/pdfGenerator');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

function buildSnapshot(inv) {
  return {
    invoiceNumber: inv.invoiceNumber,
    status: inv.status,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    billingAddress: inv.billingAddress,
    clientContact: inv.clientContact,
    currency: inv.currency,
    taxMode: inv.taxMode,
    lineItems: inv.lineItems,
    subtotal: inv.subtotal,
    discountTotal: inv.discountTotal,
    taxTotal: inv.taxTotal,
    additionalCharges: inv.additionalCharges,
    grandTotal: inv.grandTotal,
    creditTotal: inv.creditTotal,
    amountPaid: inv.amountPaid,
    balanceDue: inv.balanceDue,
    paymentInstructions: inv.paymentInstructions,
    notes: inv.notes,
    termsAndConditions: inv.termsAndConditions,
  };
}

async function getInvoiceSettings() {
  let doc = await InvoiceSetting.findOne({ key: 'global' }).lean();
  if (!doc) {
    doc = {
      key: 'global',
      numberPrefix: 'INV',
      requireApprovalBeforeIssue: false,
      defaultDueDays: 15,
      defaultTaxMode: 'exclusive',
      defaultPaymentInstructions: '',
      defaultTermsAndConditions: '',
    };
  }
  return doc;
}

async function updateInvoiceSettings(payload, actor) {
  const doc = await InvoiceSetting.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...payload, updatedBy: actor._id } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();
  await recordAudit({
    actor,
    action: 'INVOICE_SETTINGS_UPDATED',
    entityType: 'invoice_setting',
    entityId: doc._id,
    summary: 'Updated global invoice settings',
  });
  return doc;
}

async function buildInvoiceScopeFilter(actor) {
  if (!actor) return { _id: null };
  if (actor.role === ROLES.ADMIN) return {};
  if (actor.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagerTeamIds(actor._id);
    const managed = (actor.managedWebsiteIds || []).map(toObjectId).filter(Boolean);
    return {
      $or: [
        { ownerId: { $in: teamIds } },
        { teamManagerId: toObjectId(actor._id) },
        ...(managed.length ? [{ websiteId: { $in: managed } }] : []),
      ],
    };
  }
  return { ownerId: toObjectId(actor._id) };
}

async function canAccessInvoice(actor, invoice) {
  if (!actor || !invoice) return false;
  if (actor.role === ROLES.ADMIN) return true;
  const ownerId = String(invoice.ownerId?._id || invoice.ownerId || '');
  if (actor.role === ROLES.SALESPERSON) return ownerId === String(actor._id);
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (managed.includes(String(invoice.websiteId?._id || invoice.websiteId))) return true;
    if (invoice.teamManagerId && String(invoice.teamManagerId._id || invoice.teamManagerId) === String(actor._id)) return true;
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    return teamIds.includes(ownerId);
  }
  return false;
}

/**
 * Derives authoritative invoice financial balances & status from actual
 * completed PaymentAllocation records, completed PaymentRefund records, and CreditNotes.
 */
async function recalculateInvoiceFinancials(invoiceId, session = null) {
  const PaymentAllocation = require('../payments/paymentAllocation.model');
  const Payment = require('../payments/payment.model');
  const PaymentRefund = require('../payments/paymentRefund.model');

  const invoice = await Invoice.findById(invoiceId).session(session);
  if (!invoice || invoice.status === 'cancelled') return invoice;

  const precision = invoice.precision ?? 2;

  // Credit notes total
  const credits = await CreditNote.find({ invoiceId: invoice._id }).session(session).lean();
  let creditScaled = 0n;
  for (const cn of credits) creditScaled += toScaled(cn.amount, 'credit');

  // Completed payments allocated to this invoice
  const allocations = await PaymentAllocation.find({ invoiceId: invoice._id }).session(session).lean();
  const paymentIds = [...new Set(allocations.map((a) => String(a.paymentId)))];

  let paidScaled = 0n;
  let refundedScaled = 0n;

  if (paymentIds.length > 0) {
    const completedPayments = await Payment.find({
      _id: { $in: paymentIds },
      status: { $in: ['completed', 'refunded'] },
    })
      .session(session)
      .lean();
    const completedMap = new Map(completedPayments.map((p) => [String(p._id), p]));

    for (const alloc of allocations) {
      if (completedMap.has(String(alloc.paymentId))) {
        paidScaled += toScaled(alloc.amount, 'allocation');
      }
    }

    // Refunds linked directly to this invoice (or single-invoice payments checked against TOTAL allocation count!)
    const allRefundPaymentIds = Array.from(completedMap.keys());
    const [refunds, allocCountAgg] = await Promise.all([
      PaymentRefund.find({
        paymentId: { $in: allRefundPaymentIds },
        status: 'completed',
      })
        .session(session)
        .lean(),
      PaymentAllocation.aggregate([
        { $match: { paymentId: { $in: Array.from(completedMap.values()).map((p) => p._id) } } },
        { $group: { _id: '$paymentId', count: { $sum: 1 } } },
      ]).session(session),
    ]);
    const allocCountMap = new Map(allocCountAgg.map((r) => [String(r._id), r.count]));

    for (const rf of refunds) {
      if (rf.invoiceId && String(rf.invoiceId) === String(invoice._id)) {
        refundedScaled += toScaled(rf.amount, 'refund');
      } else if (!rf.invoiceId && allocCountMap.get(String(rf.paymentId)) === 1) {
        refundedScaled += toScaled(rf.amount, 'refund');
      }
    }
  }

  let netPaidScaled = paidScaled - refundedScaled;
  if (netPaidScaled < 0n) {
    console.error(`[FINANCIAL_INVARIANT_VIOLATION] Negative netPaid on invoice ${invoice.invoiceNumber}: paid=${fromScaled(paidScaled, precision)}, refunded=${fromScaled(refundedScaled, precision)}`);
    netPaidScaled = 0n;
  }

  const grandScaled = toScaled(invoice.grandTotal, 'grandTotal');
  let balanceScaled = grandScaled - creditScaled - netPaidScaled;
  if (balanceScaled < 0n) {
    console.error(`[FINANCIAL_INVARIANT_VIOLATION] Over-settled invoice ${invoice.invoiceNumber}: grandTotal=${invoice.grandTotal}, credit=${fromScaled(creditScaled, precision)}, netPaid=${fromScaled(netPaidScaled, precision)}`);
    balanceScaled = 0n;
  }

  invoice.creditTotal = fromScaled(creditScaled, precision);
  invoice.amountPaid = fromScaled(netPaidScaled, precision);
  invoice.balanceDue = fromScaled(balanceScaled, precision);

  // Derive status strictly from actual records
  if (!['draft', 'pending_approval'].includes(invoice.status)) {
    if (balanceScaled === 0n && (netPaidScaled > 0n || creditScaled >= grandScaled)) {
      invoice.status = 'paid';
      if (!invoice.paidAt) invoice.paidAt = new Date();
    } else if (netPaidScaled > 0n) {
      invoice.status = 'partially_paid';
      invoice.paidAt = null;
    } else {
      invoice.paidAt = null;
      const isOverdue = invoice.dueDate && new Date(invoice.dueDate) < new Date();
      if (isOverdue) {
        invoice.status = 'overdue';
      } else if (invoice.sentAt) {
        invoice.status = 'sent';
      } else {
        invoice.status = 'issued';
      }
    }
  }

  await invoice.save({ session });
  return invoice;
}

async function listInvoices(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scope = await buildInvoiceScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scope).length > 0) andConditions.push(scope);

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
    if (Object.keys(range).length > 0) andConditions.push({ issueDate: range });
  }
  if (query.clientId && mongoose.Types.ObjectId.isValid(String(query.clientId))) {
    andConditions.push({ clientId: toObjectId(query.clientId) });
  }
  if (query.dealId && mongoose.Types.ObjectId.isValid(String(query.dealId))) {
    andConditions.push({ dealId: toObjectId(query.dealId) });
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({
      $or: [{ invoiceNumber: rx }, { 'clientContact.name': rx }, { 'clientContact.companyName': rx }],
    });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};
  const sortMap = {
    newest: { createdAt: -1 },
    due_asc: { dueDate: 1 },
    total_desc: { grandTotal: -1 },
  };

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .populate('clientId', 'name companyName email')
      .populate('dealId', 'dealNumber title')
      .populate('proposalId', 'proposalNumber title')
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email role')
      .sort(sortMap[query.sort] || { createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getInvoiceById(id, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid invoice ID');
  const invoice = await Invoice.findById(id)
    .select('+internalNotes')
    .populate('clientId', 'name companyName email phone')
    .populate('leadId', 'name email phone')
    .populate('dealId', 'dealNumber title stageSlug value currency')
    .populate('proposalId', 'proposalNumber title status grandTotal currency')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role')
    .populate('approvedBy', 'name email')
    .populate('cancelledBy', 'name email')
    .lean();
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!(await canAccessInvoice(actor, invoice))) throw new ApiError(403, 'Access denied to this invoice');

  const PaymentAllocation = require('../payments/paymentAllocation.model');
  const [versions, creditNotes, allocations] = await Promise.all([
    InvoiceVersion.find({ invoiceId: invoice._id }).sort({ versionNumber: -1 }).lean(),
    CreditNote.find({ invoiceId: invoice._id }).populate('createdBy', 'name').sort({ createdAt: -1 }).lean(),
    PaymentAllocation.find({ invoiceId: invoice._id })
      .populate('paymentId', 'paymentNumber amount currency method referenceNumber paymentDate status')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return { invoice, versions, creditNotes, allocations };
}

async function getSaleInvoiceSummary(dealId, saleValue = 0, currency = 'USD') {
  const invoices = await Invoice.find({ dealId, status: { $ne: 'cancelled' } })
    .select('invoiceNumber status grandTotal amountPaid balanceDue creditTotal currency issueDate dueDate')
    .sort({ createdAt: -1 })
    .lean();

  let invoicedScaled = 0n;
  for (const inv of invoices) {
    if (!inv.currency || inv.currency === currency) {
      invoicedScaled += toScaled(inv.grandTotal, 'grandTotal');
    }
  }
  const saleScaled = toScaled(saleValue || 0, 'saleValue');
  const remainingScaled = saleScaled > invoicedScaled ? saleScaled - invoicedScaled : 0n;

  return {
    saleValue: fromScaled(saleScaled, 2),
    currency,
    totalInvoiced: fromScaled(invoicedScaled, 2),
    remainingUninvoiced: fromScaled(remainingScaled, 2),
    invoiceCount: invoices.length,
    invoices,
  };
}

async function createInvoice(payload, actor) {
  const idemKey = (payload.idempotencyKey || '').trim() || undefined;
  if (idemKey) {
    const existing = await Invoice.findOne({ idempotencyKey: idemKey }).lean();
    if (existing) return existing;
  }

  const settings = await getInvoiceSettings();

  let websiteId = payload.websiteId || null;
  let ownerId = payload.ownerId || actor._id;
  let clientId = payload.clientId || null;
  let leadId = payload.leadId || null;
  let dealId = payload.dealId || null;
  let proposalId = payload.proposalId || null;
  let linkedDeal = null;
  let clientContact = { ...(payload.clientContact || {}) };

  if (dealId) {
    const deal = await Deal.findOne({ _id: dealId, isDeleted: false }).populate('stageId', 'name isWon isLost').lean();
    if (!deal) throw new ApiError(404, 'Related deal not found');
    if (deal.stageId?.isLost) {
      throw new ApiError(400, 'Cannot create an invoice from a Not Converted sale', null, 'SALE_NOT_INVOICEABLE');
    }
    if (actor.role === ROLES.SALESPERSON && String(deal.ownerId) !== String(actor._id)) {
      throw new ApiError(403, 'You do not have access to this deal');
    }
    if (actor.role === ROLES.SALES_MANAGER) {
      const managed = (actor.managedWebsiteIds || []).map(String);
      const teamIds = (await getManagerTeamIds(actor._id)).map(String);
      if (!managed.includes(String(deal.websiteId)) && !teamIds.includes(String(deal.ownerId))) {
        throw new ApiError(403, 'Deal is outside your authorized team/website scope');
      }
    }
    linkedDeal = deal;
    websiteId = deal.websiteId;
    clientId = clientId || deal.clientId;
    leadId = leadId || deal.leadId;
    proposalId = proposalId || deal.proposalId;
    if (!payload.ownerId && actor.role !== ROLES.SALESPERSON) ownerId = deal.ownerId;
  }
  if (proposalId && !dealId) {
    const prop = await Proposal.findOne({ _id: proposalId, isDeleted: false }).lean();
    if (!prop) throw new ApiError(404, 'Related proposal not found');
    if (actor.role === ROLES.SALESPERSON && String(prop.ownerId) !== String(actor._id)) {
      throw new ApiError(403, 'You do not have access to this proposal');
    }
    if (actor.role === ROLES.SALES_MANAGER) {
      const managed = (actor.managedWebsiteIds || []).map(String);
      const teamIds = (await getManagerTeamIds(actor._id)).map(String);
      if (!managed.includes(String(prop.websiteId)) && !teamIds.includes(String(prop.ownerId))) {
        throw new ApiError(403, 'Proposal is outside your authorized team/website scope');
      }
    }
    websiteId = websiteId || prop.websiteId;
    clientId = clientId || prop.clientId;
    leadId = leadId || prop.leadId;
    if (!payload.ownerId && actor.role !== ROLES.SALESPERSON) ownerId = prop.ownerId;
  }
  if (clientId) {
    const client = await Client.findById(clientId).lean();
    if (!client) throw new ApiError(404, 'Related client not found');
    if (actor.role === ROLES.SALESPERSON && String(client.ownerId) !== String(actor._id)) {
      throw new ApiError(403, 'You do not have access to this client');
    }
    if (actor.role === ROLES.SALES_MANAGER) {
      const managed = (actor.managedWebsiteIds || []).map(String);
      const teamIds = (await getManagerTeamIds(actor._id)).map(String);
      if (!managed.includes(String(client.websiteId)) && !teamIds.includes(String(client.ownerId))) {
        throw new ApiError(403, 'Client is outside your authorized team/website scope');
      }
    }
    websiteId = websiteId || client.websiteId;
    leadId = leadId || client.leadId;
    clientContact = {
      name: clientContact.name || client.name,
      companyName: clientContact.companyName || client.companyName || '',
      email: clientContact.email || client.email || '',
      phone: clientContact.phone || client.phone || '',
    };
  }
  if (leadId && (!websiteId || !clientContact.name)) {
    const lead = await Lead.findById(leadId).lean();
    if (lead) {
      websiteId = websiteId || lead.websiteId;
      clientContact = {
        name: clientContact.name || lead.name,
        companyName: clientContact.companyName || '',
        email: clientContact.email || lead.email || '',
        phone: clientContact.phone || lead.phone || '',
      };
    }
  }

  if (!websiteId) {
    throw new ApiError(400, 'A website, client, deal, or proposal is required to create an invoice');
  }
  const website = await Website.findById(websiteId).lean();
  if (!website) throw new ApiError(404, 'Website not found');

  if (actor.role === ROLES.SALESPERSON) {
    ownerId = actor._id;
  } else if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    if (!managed.includes(String(websiteId)) && !teamIds.includes(String(ownerId))) {
      throw new ApiError(403, 'You can only create invoices within your authorized scope');
    }
  }

  const owner = await User.findById(ownerId).select('_id managerId isActive').lean();
  if (!owner || !owner.isActive) throw new ApiError(400, 'Invoice owner must be an active user');

  // Authoritative server-side calculation reusing Phase 3 BigInt money engine
  const calc = calculateDocumentTotals({
    items: payload.lineItems,
    documentDiscountType: payload.documentDiscountType || 'none',
    documentDiscountValue: payload.documentDiscountValue || 0,
    additionalCharges: payload.additionalCharges || 0,
    taxMode: payload.taxMode || settings.defaultTaxMode || 'exclusive',
    precision: payload.precision ?? 2,
  });

  const invoiceCurrency = String(payload.currency || linkedDeal?.currency || 'USD').toUpperCase();

  // Enforce Sale currency match & remaining uninvoiced cap (unless explicit Admin override)
  if (linkedDeal) {
    if (linkedDeal.currency && invoiceCurrency !== linkedDeal.currency) {
      throw new ApiError(
        400,
        `Currency mismatch: Sale ${linkedDeal.dealNumber} is in ${linkedDeal.currency}, but invoice is ${invoiceCurrency}`,
        null,
        'CURRENCY_MISMATCH'
      );
    }
    const saleSummary = await getSaleInvoiceSummary(linkedDeal._id, linkedDeal.value, linkedDeal.currency);
    const newTotalScaled = toScaled(calc.grandTotal, 'grandTotal');
    const remainingScaled = toScaled(saleSummary.remainingUninvoiced, 'remainingUninvoiced');
    const canOverride = Boolean(payload.allowExceedSaleValue && actor.role === ROLES.ADMIN);
    if (newTotalScaled > remainingScaled && !canOverride) {
      throw new ApiError(
        400,
        `Invoice total (${invoiceCurrency} ${calc.grandTotal}) exceeds remaining uninvoiced amount for Sale ${linkedDeal.dealNumber} (${linkedDeal.currency} ${saleSummary.remainingUninvoiced})`,
        null,
        'INVOICE_EXCEEDS_SALE_VALUE'
      );
    }
  }

  const prefix = settings.numberPrefix || 'INV';
  const invoiceNumber = await nextSequenceNumber(prefix, { pad: 3 });

  const issueDate = payload.issueDate ? new Date(payload.issueDate) : new Date();
  const dueDate = payload.dueDate
    ? new Date(payload.dueDate)
    : new Date(issueDate.getTime() + (settings.defaultDueDays ?? 15) * 24 * 60 * 60 * 1000);

  let invoice;
  try {
    invoice = await Invoice.create({
      invoiceNumber,
      clientId,
      leadId,
      dealId,
      proposalId,
      websiteId,
      ownerId: owner._id,
      teamManagerId: owner.managerId || null,
      status: 'draft',
      version: 1,
      issueDate,
      dueDate,
      billingAddress: payload.billingAddress || '',
      clientContact,
      currency: invoiceCurrency,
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
      creditTotal: 0,
      amountPaid: 0,
      balanceDue: calc.grandTotal,
      paymentInstructions: payload.paymentInstructions ?? settings.defaultPaymentInstructions ?? '',
      notes: payload.notes || '',
      termsAndConditions: payload.termsAndConditions ?? settings.defaultTermsAndConditions ?? '',
      internalNotes: payload.internalNotes || '',
      createdBy: actor._id,
      updatedBy: actor._id,
      idempotencyKey: idemKey,
    });
  } catch (err) {
    if (err?.code === 11000 && idemKey) {
      const existing = await Invoice.findOne({ idempotencyKey: idemKey }).lean();
      if (existing) return existing;
    }
    throw err;
  }

  await InvoiceVersion.create({
    invoiceId: invoice._id,
    versionNumber: 1,
    changeSummary: 'Initial draft created',
    snapshot: buildSnapshot(invoice),
    createdBy: actor._id,
  });

  if (dealId) {
    await logDealActivity({
      dealId,
      websiteId,
      actor,
      action: 'invoice_created',
      summary: `Invoice ${invoiceNumber} created (${invoice.currency} ${invoice.grandTotal})`,
      metadata: { invoiceId: invoice._id, invoiceNumber },
    });
  }

  await recordAudit({
    actor,
    action: 'INVOICE_CREATED',
    entityType: 'invoice',
    entityId: invoice._id,
    summary: `Created invoice ${invoiceNumber} (${invoice.currency} ${invoice.grandTotal})`,
  });

  return invoice.toJSON();
}

async function updateDraftInvoice(id, payload, actor) {
  const invoice = await Invoice.findById(id).select('+internalNotes');
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!(await canAccessInvoice(actor, invoice))) throw new ApiError(403, 'Access denied');

  if (invoice.status !== 'draft') {
    throw new ApiError(
      400,
      `Invoices in "${invoice.status}" status are immutable. Issue a credit note to adjust finalized invoices.`,
      null,
      'INVOICE_IMMUTABLE'
    );
  }

  const calc = calculateDocumentTotals({
    items: payload.lineItems ?? invoice.lineItems,
    documentDiscountType: payload.documentDiscountType ?? invoice.documentDiscountType,
    documentDiscountValue: payload.documentDiscountValue ?? invoice.documentDiscountValue,
    additionalCharges: payload.additionalCharges ?? invoice.additionalCharges,
    taxMode: payload.taxMode ?? invoice.taxMode,
    precision: payload.precision ?? invoice.precision,
  });

  const fields = ['billingAddress', 'paymentInstructions', 'notes', 'termsAndConditions', 'internalNotes'];
  for (const f of fields) {
    if (payload[f] !== undefined) invoice[f] = payload[f];
  }
  if (payload.clientContact) {
    invoice.clientContact = { ...invoice.clientContact.toObject(), ...payload.clientContact };
  }
  if (payload.currency) invoice.currency = String(payload.currency).toUpperCase();
  if (payload.issueDate) invoice.issueDate = new Date(payload.issueDate);
  if (payload.dueDate) invoice.dueDate = new Date(payload.dueDate);

  invoice.taxMode = calc.taxMode;
  invoice.precision = calc.precision;
  invoice.documentDiscountType = payload.documentDiscountType ?? invoice.documentDiscountType;
  invoice.documentDiscountValue = Number(payload.documentDiscountValue ?? invoice.documentDiscountValue) || 0;
  invoice.documentDiscountAmount = calc.documentDiscountAmount;
  invoice.additionalCharges = calc.additionalCharges;
  invoice.lineItems = calc.lineItems;
  invoice.subtotal = calc.subtotal;
  invoice.itemDiscountTotal = calc.itemDiscountTotal;
  invoice.discountTotal = calc.discountTotal;
  invoice.taxableAmount = calc.taxableAmount;
  invoice.taxTotal = calc.taxTotal;
  invoice.grandTotal = calc.grandTotal;
  invoice.balanceDue = calc.grandTotal;
  invoice.version += 1;
  invoice.updatedBy = actor._id;
  await invoice.save();

  await InvoiceVersion.create({
    invoiceId: invoice._id,
    versionNumber: invoice.version,
    changeSummary: 'Draft updated',
    snapshot: buildSnapshot(invoice),
    createdBy: actor._id,
  });

  await recordAudit({
    actor,
    action: 'INVOICE_UPDATED',
    entityType: 'invoice',
    entityId: invoice._id,
    summary: `Updated draft invoice ${invoice.invoiceNumber} (v${invoice.version})`,
  });

  return invoice.toJSON();
}

async function issueInvoice(id, actor) {
  const invoice = await Invoice.findById(id);
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!(await canAccessInvoice(actor, invoice))) throw new ApiError(403, 'Access denied');

  if (!['draft', 'pending_approval'].includes(invoice.status)) {
    throw new ApiError(400, `Cannot issue invoice in "${invoice.status}" status`);
  }

  invoice.status = 'issued';
  invoice.issuedAt = new Date();
  invoice.approvedAt = new Date();
  invoice.approvedBy = actor._id;
  invoice.updatedBy = actor._id;
  await invoice.save();

  if (invoice.dueDate && new Date(invoice.dueDate) < new Date() && invoice.balanceDue > 0) {
    invoice.status = 'overdue';
    await invoice.save();
  }

  await InvoiceVersion.findOneAndUpdate(
    { invoiceId: invoice._id, versionNumber: invoice.version },
    { $set: { snapshot: buildSnapshot(invoice), changeSummary: 'Invoice finalized & issued' } }
  );

  await recordAudit({
    actor,
    action: 'INVOICE_ISSUED',
    entityType: 'invoice',
    entityId: invoice._id,
    summary: `Issued invoice ${invoice.invoiceNumber}`,
  });

  return invoice.toJSON();
}

async function cancelInvoice(id, reason, actor) {
  const invoice = await Invoice.findById(id);
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!(await canAccessInvoice(actor, invoice))) throw new ApiError(403, 'Access denied');

  if (invoice.status === 'cancelled') {
    throw new ApiError(400, 'Invoice is already cancelled');
  }
  if (invoice.amountPaid > 0) {
    throw new ApiError(
      400,
      'Cannot cancel an invoice with recorded payments. Refund payments or issue a credit note instead.',
      null,
      'HAS_PAYMENTS'
    );
  }
  const PaymentAllocation = require('../payments/paymentAllocation.model');
  const Payment = require('../payments/payment.model');
  const existingAllocs = await PaymentAllocation.find({ invoiceId: invoice._id }).lean();
  if (existingAllocs.length > 0) {
    const activePaymentCount = await Payment.countDocuments({
      _id: { $in: existingAllocs.map((a) => a.paymentId) },
      status: { $in: ['pending_verification', 'completed'] },
    });
    if (activePaymentCount > 0) {
      throw new ApiError(
        400,
        'Cannot cancel an invoice with pending or completed payment allocations. Mark pending payments failed first.',
        null,
        'HAS_PENDING_PAYMENTS'
      );
    }
  }

  invoice.status = 'cancelled';
  invoice.cancelledAt = new Date();
  invoice.cancelledBy = actor._id;
  invoice.cancelReason = reason;
  invoice.balanceDue = 0;
  invoice.updatedBy = actor._id;
  await invoice.save();

  await recordAudit({
    actor,
    action: 'INVOICE_CANCELLED',
    entityType: 'invoice',
    entityId: invoice._id,
    summary: `Cancelled invoice ${invoice.invoiceNumber}: ${reason}`,
  });

  return invoice.toJSON();
}

async function createCreditNote(invoiceId, payload, actor) {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!(await canAccessInvoice(actor, invoice))) throw new ApiError(403, 'Access denied');

  if (['draft', 'cancelled'].includes(invoice.status)) {
    throw new ApiError(400, 'Credit notes can only be issued against active/issued invoices');
  }

  const idemKey = (payload.idempotencyKey || '').trim() || undefined;
  if (idemKey) {
    const existing = await CreditNote.findOne({ idempotencyKey: idemKey }).lean();
    if (existing) return { creditNote: existing, duplicate: true };
  }

  const creditScaled = toScaled(payload.amount, 'amount');
  if (creditScaled <= 0n) throw new ApiError(400, 'Credit note amount must be greater than zero');
  const creditNum = fromScaled(creditScaled, invoice.precision ?? 2);

  try {
    const outcome = await runAtomic(async (session) => {
      // Atomic conditional balance reservation prevents concurrent over-crediting even on standalone MongoDB
      const reserved = await Invoice.findOneAndUpdate(
        {
          _id: invoice._id,
          status: { $nin: ['draft', 'cancelled'] },
          balanceDue: { $gte: creditNum },
        },
        { $inc: { creditTotal: creditNum, balanceDue: -creditNum } },
        { session, returnDocument: 'after' }
      );
      if (!reserved) {
        throw new ApiError(
          400,
          `Credit note amount cannot exceed remaining balance due (${invoice.currency} ${invoice.balanceDue})`,
          null,
          'CREDIT_EXCEEDS_BALANCE'
        );
      }

      const creditNoteNumber = await nextSequenceNumber('CN', { pad: 3 });
      let cn;
      try {
        [cn] = await CreditNote.create(
          [
            {
              creditNoteNumber,
              invoiceId: invoice._id,
              clientId: invoice.clientId || null,
              websiteId: invoice.websiteId,
              currency: invoice.currency,
              amount: creditNum,
              reason: payload.reason,
              idempotencyKey: idemKey,
              createdBy: actor._id,
            },
          ],
          { session }
        );
      } catch (createErr) {
        // Compensate reservation if standalone MongoDB (no tx rollback)
        if (!session) {
          await recalculateInvoiceFinancials(invoice._id, null);
        }
        throw createErr;
      }

      await recalculateInvoiceFinancials(invoice._id, session);
      const updatedInvoice = await Invoice.findById(invoice._id).session(session).lean();
      return { creditNote: cn.toJSON(), invoice: updatedInvoice, creditNoteNumber };
    });

    await recordAudit({
      actor,
      action: 'CREDIT_NOTE_CREATED',
      entityType: 'credit_note',
      entityId: outcome.creditNote._id,
      summary: `Issued credit note ${outcome.creditNoteNumber} (${invoice.currency} ${outcome.creditNote.amount}) on ${invoice.invoiceNumber}`,
    });

    return { creditNote: outcome.creditNote, invoice: outcome.invoice, duplicate: false };
  } catch (err) {
    if (err?.code === 11000 && idemKey) {
      const existing = await CreditNote.findOne({ idempotencyKey: idemKey }).lean();
      if (existing) {
        const currentInv = await Invoice.findById(invoice._id).lean();
        return { creditNote: existing, invoice: currentInv, duplicate: true };
      }
    }
    throw err;
  }
}

async function generateAndStoreInvoicePdf(id, actor) {
  const invoice = await Invoice.findById(id)
    .populate('clientId', 'name companyName email phone')
    .lean();
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!(await canAccessInvoice(actor, invoice))) throw new ApiError(403, 'Access denied');

  const company = await Setting.findOne({ key: 'global' }).lean();
  const pdfBuffer = await generateInvoicePdf({ invoice, company });

  const dir = path.resolve(env.uploadDir, 'invoices');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const storedName = `${invoice.invoiceNumber}_${crypto.randomUUID().slice(0, 8)}.pdf`;
  const storedPath = path.join(dir, storedName);
  fs.writeFileSync(storedPath, pdfBuffer);

  return { pdfBuffer, filename: `${invoice.invoiceNumber}.pdf`, storedPath, invoice };
}

async function sendInvoiceEmail(id, payload, actor) {
  const { pdfBuffer, filename, storedPath, invoice } = await generateAndStoreInvoicePdf(id, actor);
  const recipient = (payload.to || invoice.clientContact?.email || invoice.clientId?.email || '').trim();
  if (!recipient) {
    throw new ApiError(400, 'Client email address is required to send this invoice');
  }

  const subject = payload.subject || `Invoice ${invoice.invoiceNumber} (${invoice.currency} ${invoice.grandTotal})`;
  const bodyHtml =
    payload.bodyHtml ||
    `<p>Hello ${invoice.clientContact?.name || 'Client'},</p><p>Please find attached invoice <strong>${invoice.invoiceNumber}</strong> for <strong>${invoice.currency} ${invoice.grandTotal}</strong> (Balance Due: ${invoice.currency} ${invoice.balanceDue}).</p><p>Due Date: ${new Date(invoice.dueDate).toLocaleDateString('en-US')}</p>`;

  const emailPayload = {
    to: recipient,
    subject,
    bodyHtml,
    attachments: [{ filename, storedPath, contentType: 'application/pdf', size: pdfBuffer.length }],
    metadata: { invoiceId: String(invoice._id), invoiceNumber: invoice.invoiceNumber },
    ...(payload.idempotencyKey ? { idempotencyKey: payload.idempotencyKey } : {}),
  };

  // Uses existing Phase 2A Email Center; falls back to direct client email when invoice has no Lead ref
  const sent = invoice.leadId
    ? await enqueueEmail({ ...emailPayload, leadId: String(invoice.leadId), templateId: payload.templateId || null }, actor)
    : await enqueueDirectEmail({ ...emailPayload, websiteId: invoice.websiteId }, actor);

  // STRICT: Only mark `sentAt` / `sent` when the SMTP relay actually accepted the message — NEVER on failure or uncertain, and NEVER mark `paid`!
  const commStatus = sent.communication?.status;
  const acceptedByProvider = ['accepted', 'sent', 'delivered', 'read'].includes(commStatus);
  const invDoc = await Invoice.findById(invoice._id);
  if (acceptedByProvider && invDoc && invDoc.status !== 'cancelled') {
    invDoc.sentAt = new Date();
    if (invDoc.status === 'issued') invDoc.status = 'sent';
    await invDoc.save();
  }

  await recordAudit({
    actor,
    action: acceptedByProvider ? 'INVOICE_EMAILED' : 'INVOICE_EMAIL_FAILED',
    entityType: 'invoice',
    entityId: invoice._id,
    summary: acceptedByProvider
      ? `Invoice ${invoice.invoiceNumber} email accepted by SMTP for ${recipient}`
      : `Invoice ${invoice.invoiceNumber} email NOT marked sent (status: ${commStatus || 'unknown'})`,
  });

  return { communication: sent.communication, invoice: invDoc?.toJSON() || invoice, emailAccepted: acceptedByProvider };
}

async function getInvoiceDashboard(query, actor) {
  const scope = await buildInvoiceScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scope).length > 0) andConditions.push(scope);
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.currency) andConditions.push({ currency: String(query.currency).toUpperCase() });
  const match = andConditions.length > 0 ? { $and: andConditions } : {};

  const [statusAgg, currencyTotals] = await Promise.all([
    Invoice.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $match: { ...match, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$currency',
          totalInvoiced: { $sum: '$grandTotal' },
          totalPaid: { $sum: '$amountPaid' },
          totalCredits: { $sum: '$creditTotal' },
          outstandingBalance: { $sum: '$balanceDue' },
          count: { $sum: 1 },
          overdueCount: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          partiallyPaidCount: { $sum: { $cond: [{ $eq: ['$status', 'partially_paid'] }, 1, 0] } },
        },
      },
      {
        $project: {
          _id: 0,
          currency: '$_id',
          totalInvoiced: 1,
          totalPaid: 1,
          totalCredits: 1,
          outstandingBalance: 1,
          count: 1,
          overdueCount: 1,
          partiallyPaidCount: 1,
        },
      },
      { $sort: { currency: 1 } },
    ]),
  ]);

  const byStatus = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
  const total = statusAgg.reduce((s, r) => s + r.count, 0);

  return {
    summary: {
      total,
      draft: byStatus.draft || 0,
      issued: byStatus.issued || 0,
      sent: byStatus.sent || 0,
      partially_paid: byStatus.partially_paid || 0,
      paid: byStatus.paid || 0,
      overdue: byStatus.overdue || 0,
      cancelled: byStatus.cancelled || 0,
    },
    currencyTotals,
  };
}

module.exports = {
  getInvoiceSettings,
  updateInvoiceSettings,
  buildInvoiceScopeFilter,
  canAccessInvoice,
  recalculateInvoiceFinancials,
  getSaleInvoiceSummary,
  listInvoices,
  getInvoiceById,
  createInvoice,
  updateDraftInvoice,
  issueInvoice,
  cancelInvoice,
  createCreditNote,
  generateAndStoreInvoicePdf,
  sendInvoiceEmail,
  getInvoiceDashboard,
};
