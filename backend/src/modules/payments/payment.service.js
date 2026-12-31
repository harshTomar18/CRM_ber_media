const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Payment = require('./payment.model');
const PaymentAllocation = require('./paymentAllocation.model');
const PaymentRefund = require('./paymentRefund.model');
const PaymentReceipt = require('./paymentReceipt.model');
const PaymentSetting = require('./paymentSetting.model');
const Invoice = require('../invoices/invoice.model');
const { recalculateInvoiceFinancials, canAccessInvoice } = require('../invoices/invoice.service');
const Client = require('../clients/client.model');
const Setting = require('../settings/setting.model');
const { enqueueEmail, enqueueDirectEmail } = require('../communications/communication.service');
const { ROLES } = require('../../constants/roles');
const { PERMISSIONS } = require('../../constants/permissions');
const { hasEffectivePermission } = require('../roles-permissions/rolePermission.service');
const { env } = require('../../config/env');
const { getManagerTeamIds, toObjectId } = require('../../services/scope.service');
const { recordAudit } = require('../../services/audit.service');
const { notifyAdmins } = require('../../services/notification.service');
const { sendPaymentConfirmedAlert } = require('../../services/alertMailer.service');
const { nextSequenceNumber } = require('../../utils/counter');
const { toScaled, fromScaled } = require('../../utils/money');
const { runAtomic } = require('../../utils/transaction');
const { generateReceiptPdf } = require('../../utils/pdfGenerator');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const ApiError = require('../../utils/ApiError');

async function getPaymentSettings() {
  let doc = await PaymentSetting.findOne({ key: 'global' }).lean();
  if (!doc) {
    doc = {
      key: 'global',
      requireVerification: true,
      enabledMethods: ['bank_transfer', 'upi', 'cash', 'card', 'cheque', 'other'],
      defaultReceiptNotes: '',
    };
  }
  return doc;
}

async function updatePaymentSettings(payload, actor) {
  const doc = await PaymentSetting.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...payload, updatedBy: actor._id } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();
  await recordAudit({
    actor,
    action: 'PAYMENT_SETTINGS_UPDATED',
    entityType: 'payment_setting',
    entityId: doc._id,
    summary: 'Updated global payment settings',
  });
  return doc;
}

async function buildPaymentScopeFilter(actor) {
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

async function canAccessPayment(actor, payment) {
  if (!actor || !payment) return false;
  if (actor.role === ROLES.ADMIN) return true;
  const ownerId = String(payment.ownerId?._id || payment.ownerId || '');
  if (actor.role === ROLES.SALESPERSON) return ownerId === String(actor._id);
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    if (managed.includes(String(payment.websiteId?._id || payment.websiteId))) return true;
    if (payment.teamManagerId && String(payment.teamManagerId._id || payment.teamManagerId) === String(actor._id)) return true;
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    return teamIds.includes(ownerId);
  }
  return false;
}

async function listPayments(query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const scope = await buildPaymentScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scope).length > 0) andConditions.push(scope);

  if (query.status) andConditions.push({ status: query.status });
  if (query.method) andConditions.push({ method: query.method });
  if (query.currency) andConditions.push({ currency: String(query.currency).toUpperCase() });
  if (query.invoiceId && mongoose.Types.ObjectId.isValid(String(query.invoiceId))) {
    andConditions.push({ invoiceId: toObjectId(query.invoiceId) });
  }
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
    if (Object.keys(range).length > 0) andConditions.push({ paymentDate: range });
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ paymentNumber: rx }, { referenceNumber: rx }] });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};
  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('clientId', 'name companyName email')
      .populate('invoiceId', 'invoiceNumber grandTotal balanceDue status currency')
      .populate('dealId', 'dealNumber title')
      .populate('websiteId', 'name domain')
      .populate('ownerId', 'name email role')
      .populate('recordedBy', 'name')
      .populate('verifiedBy', 'name')
      .sort({ paymentDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, limit) };
}

async function getPaymentById(id, actor) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid payment ID');
  const payment = await Payment.findById(id)
    .populate('clientId', 'name companyName email phone')
    .populate('invoiceId', 'invoiceNumber grandTotal balanceDue amountPaid status currency leadId')
    .populate('dealId', 'dealNumber title')
    .populate('websiteId', 'name domain')
    .populate('ownerId', 'name email role')
    .populate('recordedBy', 'name email')
    .populate('verifiedBy', 'name email')
    .lean();
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (!(await canAccessPayment(actor, payment))) throw new ApiError(403, 'Access denied to this payment');

  const [allocations, refunds, receipt] = await Promise.all([
    PaymentAllocation.find({ paymentId: payment._id })
      .populate('invoiceId', 'invoiceNumber grandTotal balanceDue status currency')
      .lean(),
    PaymentRefund.find({ paymentId: payment._id }).populate('createdBy', 'name').sort({ createdAt: -1 }).lean(),
    PaymentReceipt.findOne({ paymentId: payment._id }).lean(),
  ]);

  return { payment, allocations, refunds, receipt };
}

async function validateAllocations({ allocations, paymentAmountScaled, currency, actor = null, session = null }) {
  let allocTotalScaled = 0n;
  const validated = [];
  const seenInvoices = new Set();

  for (const row of allocations) {
    if (seenInvoices.has(String(row.invoiceId))) {
      throw new ApiError(400, 'Duplicate invoice entry in payment allocations');
    }
    seenInvoices.add(String(row.invoiceId));

    const inv = await Invoice.findById(row.invoiceId).session(session);
    if (!inv) throw new ApiError(404, `Allocated invoice ${row.invoiceId} not found`);
    if (actor && !(await canAccessInvoice(actor, inv))) {
      throw new ApiError(403, `You do not have access to allocate payment to invoice ${inv.invoiceNumber}`);
    }
    if (['draft', 'cancelled'].includes(inv.status)) {
      throw new ApiError(400, `Cannot allocate payment to invoice ${inv.invoiceNumber} in "${inv.status}" status`);
    }
    if (inv.currency !== currency) {
      throw new ApiError(
        400,
        `Currency mismatch: payment is ${currency} but invoice ${inv.invoiceNumber} is ${inv.currency}`,
        null,
        'CURRENCY_MISMATCH'
      );
    }

    const rowAmtScaled = toScaled(row.amount, 'allocation.amount');
    const balScaled = toScaled(inv.balanceDue, 'balanceDue');
    if (rowAmtScaled > balScaled) {
      throw new ApiError(
        400,
        `Overpayment not allowed: ${inv.invoiceNumber} balance due is ${inv.currency} ${inv.balanceDue}`,
        null,
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }

    allocTotalScaled += rowAmtScaled;
    validated.push({ invoice: inv, amountScaled: rowAmtScaled, amount: fromScaled(rowAmtScaled, 2) });
  }

  if (allocTotalScaled > paymentAmountScaled) {
    throw new ApiError(400, 'Total allocated amount exceeds payment amount', null, 'ALLOCATION_EXCEEDS_PAYMENT');
  }

  return { validated, allocTotalScaled };
}

/**
 * Atomically reserves invoice balanceDue for completed allocations to prevent concurrent overpayment
 * even on standalone MongoDB instances (no multi-document transaction).
 */
async function reserveInvoiceBalances(items, session = null) {
  const reserved = [];
  try {
    for (const item of items) {
      const invId = item.invoiceId || item.invoice?._id;
      const amt = Number(item.amount);
      const updated = await Invoice.findOneAndUpdate(
        {
          _id: invId,
          status: { $nin: ['draft', 'cancelled'] },
          balanceDue: { $gte: amt },
        },
        { $inc: { balanceDue: -amt, amountPaid: amt } },
        { session, returnDocument: 'after' }
      );
      if (!updated) {
        const latest = await Invoice.findById(invId).session(session).lean();
        const label = latest ? `${latest.invoiceNumber} (status: ${latest.status}, balance: ${latest.currency} ${latest.balanceDue})` : String(invId);
        throw new ApiError(400, `Overpayment or invalid status for invoice ${label}`, null, 'OVERPAYMENT_NOT_ALLOWED');
      }
      reserved.push({ invoiceId: invId, amount: amt });
    }
    return reserved;
  } catch (err) {
    // Compensate any reservations made before failure on standalone MongoDB
    if (!session && reserved.length > 0) {
      for (const r of reserved) {
        await recalculateInvoiceFinancials(r.invoiceId, null);
      }
    }
    throw err;
  }
}

async function recordPayment(payload, actor) {
  const idemKey = (payload.idempotencyKey || '').trim() || undefined;
  if (idemKey) {
    const existing = await Payment.findOne({ idempotencyKey: idemKey }).lean();
    if (existing) return { payment: existing, duplicate: true };
  }

  const settings = await getPaymentSettings();
  if (Array.isArray(settings.enabledMethods) && !settings.enabledMethods.includes(payload.method)) {
    throw new ApiError(400, `Payment method "${payload.method}" is disabled in Payment Settings`, null, 'PAYMENT_METHOD_DISABLED');
  }
  const paymentAmountScaled = toScaled(payload.amount, 'amount');
  if (paymentAmountScaled <= 0n) throw new ApiError(400, 'Payment amount must be greater than zero');

  // Auto-build single allocation when invoiceId passed without explicit allocations
  let rawAllocs = Array.isArray(payload.allocations) && payload.allocations.length > 0 ? payload.allocations : [];
  if (rawAllocs.length === 0 && payload.invoiceId) {
    rawAllocs = [{ invoiceId: payload.invoiceId, amount: payload.amount }];
  }

  let primaryInvoice = null;
  if (payload.invoiceId) {
    primaryInvoice = await Invoice.findById(payload.invoiceId).lean();
    if (!primaryInvoice) throw new ApiError(404, 'Invoice not found');
  } else if (rawAllocs.length > 0) {
    primaryInvoice = await Invoice.findById(rawAllocs[0].invoiceId).lean();
    if (!primaryInvoice) throw new ApiError(404, 'Allocated invoice not found');
  }

  const currency = String(payload.currency || primaryInvoice?.currency || 'USD').toUpperCase();
  const websiteId = payload.websiteId || primaryInvoice?.websiteId || null;
  const clientId = payload.clientId || primaryInvoice?.clientId || null;
  const dealId = payload.dealId || primaryInvoice?.dealId || null;
  const ownerId = primaryInvoice?.ownerId || actor._id;
  const teamManagerId = primaryInvoice?.teamManagerId || null;

  if (!websiteId) throw new ApiError(400, 'An invoice, client, or website is required to record a payment');

  // Scope check on target invoice owner/website
  if (actor.role === ROLES.SALESPERSON && String(ownerId) !== String(actor._id)) {
    throw new ApiError(403, 'You can only record payments for your own assigned invoices');
  }
  if (actor.role === ROLES.SALES_MANAGER) {
    const managed = (actor.managedWebsiteIds || []).map(String);
    const teamIds = (await getManagerTeamIds(actor._id)).map(String);
    if (!managed.includes(String(websiteId)) && !teamIds.includes(String(ownerId))) {
      throw new ApiError(403, 'Payment target is outside your authorized team/website scope');
    }
  }

  // Only users with payments.verify can immediately mark a payment completed
  const canVerify = await hasEffectivePermission(actor.role, PERMISSIONS.PAYMENTS_VERIFY);
  const initialStatus =
    (!settings.requireVerification || payload.markCompleted) && canVerify
      ? 'completed'
      : 'pending_verification';

  const paymentNumber = await nextSequenceNumber('PAY', { pad: 4 });

  try {
    const result = await runAtomic(async (session) => {
      const { validated, allocTotalScaled } = await validateAllocations({
        allocations: rawAllocs,
        paymentAmountScaled,
        currency,
        actor,
        session,
      });

      if (initialStatus === 'completed' && validated.length > 0) {
        await reserveInvoiceBalances(validated, session);
      }

      let payment;
      try {
        [payment] = await Payment.create(
          [
            {
              paymentNumber,
              clientId,
              invoiceId: primaryInvoice?._id || null,
              dealId,
              websiteId,
              ownerId,
              teamManagerId,
              amount: fromScaled(paymentAmountScaled, 2),
              allocatedAmount: fromScaled(allocTotalScaled, 2),
              currency,
              method: payload.method,
              referenceNumber: payload.referenceNumber || '',
              paymentDate: payload.paymentDate ? new Date(payload.paymentDate) : new Date(),
              status: initialStatus,
              notes: payload.notes || '',
              recordedBy: actor._id,
              verifiedBy: initialStatus === 'completed' ? actor._id : null,
              verifiedAt: initialStatus === 'completed' ? new Date() : null,
              idempotencyKey: idemKey,
            },
          ],
          { session }
        );
      } catch (createErr) {
        if (!session && initialStatus === 'completed') {
          for (const v of validated) await recalculateInvoiceFinancials(v.invoice._id, null);
        }
        throw createErr;
      }

      for (const v of validated) {
        await PaymentAllocation.create(
          [
            {
              paymentId: payment._id,
              invoiceId: v.invoice._id,
              amount: v.amount,
              currency,
              createdBy: actor._id,
            },
          ],
          { session }
        );
      }

      if (initialStatus === 'completed') {
        for (const v of validated) {
          await recalculateInvoiceFinancials(v.invoice._id, session);
        }
        await ensureReceiptForPayment(payment, actor, session);
      }

      return payment.toJSON();
    });

    await recordAudit({
      actor,
      action: 'PAYMENT_RECORDED',
      entityType: 'payment',
      entityId: result._id,
      summary: `Recorded payment ${paymentNumber} (${currency} ${result.amount}, status: ${initialStatus})`,
    });

    await notifyAdmins({
      type: 'invoice_paid',
      title: initialStatus === 'completed' ? `Payment received: ${paymentNumber}` : `Payment pending verification: ${paymentNumber}`,
      message: `${currency} ${result.amount}${primaryInvoice?.invoiceNumber ? ` for ${primaryInvoice.invoiceNumber}` : ''} recorded by ${actor.name || 'team member'}`,
      entityType: 'payment',
      entityId: result._id,
      excludeUserIds: [actor._id],
    }).catch(() => {});

    return { payment: result, duplicate: false };
  } catch (err) {
    if (err?.code === 11000 && idemKey) {
      const existing = await Payment.findOne({ idempotencyKey: idemKey }).lean();
      if (existing) return { payment: existing, duplicate: true };
    }
    throw err;
  }
}

async function ensureReceiptForPayment(payment, actor, session = null) {
  let receipt = await PaymentReceipt.findOne({ paymentId: payment._id }).session(session);
  const inv = payment.invoiceId ? await Invoice.findById(payment.invoiceId).session(session).lean() : null;
  if (receipt) {
    if (inv && receipt.remainingBalance !== inv.balanceDue) {
      receipt.remainingBalance = inv.balanceDue;
      await receipt.save({ session });
    }
    return receipt;
  }
  const client = payment.clientId ? await Client.findById(payment.clientId).session(session).lean() : null;
  const receiptNumber = await nextSequenceNumber('RCPT', { pad: 4 });
  try {
    const [created] = await PaymentReceipt.create(
      [
        {
          receiptNumber,
          paymentId: payment._id,
          invoiceId: payment.invoiceId || null,
          clientName: client?.name || inv?.clientContact?.name || '',
          invoiceNumber: inv?.invoiceNumber || '',
          remainingBalance: inv?.balanceDue ?? 0,
          issuedAt: new Date(),
          issuedBy: actor?._id || null,
        },
      ],
      { session }
    );
    return created;
  } catch (err) {
    if (err?.code === 11000) {
      const existing = await PaymentReceipt.findOne({ paymentId: payment._id }).session(session);
      if (existing) return existing;
    }
    throw err;
  }
}

async function verifyPayment(id, { action, reason = '' }, actor) {
  const payment = await Payment.findById(id);
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (!(await canAccessPayment(actor, payment))) throw new ApiError(403, 'Access denied');

  const allocs = await PaymentAllocation.find({ paymentId: payment._id }).lean();
  let updatedPayment = payment;

  if (action === 'complete') {
    await runAtomic(async (session) => {
      // Atomic state transition prevents concurrent double-verification
      const claimed = await Payment.findOneAndUpdate(
        { _id: payment._id, status: 'pending_verification' },
        { $set: { status: 'completed', verifiedBy: actor._id, verifiedAt: new Date() } },
        { session, returnDocument: 'after' }
      );
      if (!claimed) {
        throw new ApiError(400, `Only pending payments can be completed (current: ${payment.status})`);
      }

      try {
        await reserveInvoiceBalances(allocs, session);
      } catch (reserveErr) {
        if (!session) {
          await Payment.updateOne({ _id: payment._id }, { $set: { status: 'pending_verification', verifiedBy: null, verifiedAt: null } });
        }
        throw reserveErr;
      }

      for (const a of allocs) {
        await recalculateInvoiceFinancials(a.invoiceId, session);
      }
      await ensureReceiptForPayment(claimed, actor, session);
      updatedPayment = claimed;
    });
  } else if (action === 'fail') {
    const claimed = await Payment.findOneAndUpdate(
      { _id: payment._id, status: 'pending_verification' },
      { $set: { status: 'failed', failureReason: reason, verifiedBy: actor._id, verifiedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!claimed) {
      throw new ApiError(400, 'Only pending payments can be marked failed');
    }
    updatedPayment = claimed;
  } else if (action === 'reverse') {
    await runAtomic(async (session) => {
      const claimed = await Payment.findOneAndUpdate(
        { _id: payment._id, status: 'completed' },
        { $set: { status: 'reversed', failureReason: reason } },
        { session, returnDocument: 'after' }
      );
      if (!claimed) {
        throw new ApiError(400, 'Only completed payments can be reversed');
      }
      for (const a of allocs) {
        await recalculateInvoiceFinancials(a.invoiceId, session);
      }
      updatedPayment = claimed;
    });
  }

  await recordAudit({
    actor,
    action: `PAYMENT_${action.toUpperCase()}D`,
    entityType: 'payment',
    entityId: updatedPayment._id,
    summary: `Payment ${updatedPayment.paymentNumber} marked ${updatedPayment.status}${reason ? `: ${reason}` : ''}`,
  });

  if (action === 'complete') {
    const [invDoc, clientDoc] = await Promise.all([
      updatedPayment.invoiceId ? Invoice.findById(updatedPayment.invoiceId).select('invoiceNumber').lean() : null,
      updatedPayment.clientId ? Client.findById(updatedPayment.clientId).select('name').lean() : null,
    ]);
    sendPaymentConfirmedAlert({
      payment: updatedPayment,
      invoiceNumber: invDoc?.invoiceNumber || '',
      clientName: clientDoc?.name || '',
      verifiedByName: actor?.name || '',
    });
  }

  return updatedPayment.toJSON();
}

async function updatePayment(id, payload, actor) {
  const payment = await Payment.findById(id);
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (!(await canAccessPayment(actor, payment))) throw new ApiError(403, 'Access denied');
  if (payment.status !== 'pending_verification') {
    throw new ApiError(400, 'Only pending payments can be edited. Completed payment records are immutable.');
  }
  if (payload.referenceNumber !== undefined) payment.referenceNumber = payload.referenceNumber;
  if (payload.paymentDate !== undefined) payment.paymentDate = new Date(payload.paymentDate);
  if (payload.notes !== undefined) payment.notes = payload.notes;
  if (payload.method !== undefined) payment.method = payload.method;
  await payment.save();
  return payment.toJSON();
}

async function allocatePayment(id, allocations, actor) {
  const payment = await Payment.findById(id);
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (!(await canAccessPayment(actor, payment))) throw new ApiError(403, 'Access denied');

  const paymentAmtScaled = toScaled(payment.amount, 'amount');
  await runAtomic(async (session) => {
    const existingAllocs = await PaymentAllocation.find({ paymentId: payment._id }).session(session).lean();
    let alreadyScaled = 0n;
    for (const ea of existingAllocs) alreadyScaled += toScaled(ea.amount, 'existing');
    const remainingScaled = paymentAmtScaled - alreadyScaled;

    const { validated, allocTotalScaled } = await validateAllocations({
      allocations,
      paymentAmountScaled: remainingScaled,
      currency: payment.currency,
      actor,
      session,
    });

    if (payment.status === 'completed' && validated.length > 0) {
      await reserveInvoiceBalances(validated, session);
    }

    for (const v of validated) {
      await PaymentAllocation.create(
        [
          {
            paymentId: payment._id,
            invoiceId: v.invoice._id,
            amount: v.amount,
            currency: payment.currency,
            createdBy: actor._id,
          },
        ],
        { session }
      );
      if (payment.status === 'completed') {
        await recalculateInvoiceFinancials(v.invoice._id, session);
      }
    }

    payment.allocatedAmount = fromScaled(alreadyScaled + allocTotalScaled, 2);
    await payment.save({ session });
  });

  return getPaymentById(id, actor);
}

async function refundPayment(paymentId, payload, actor) {
  const idemKey = (payload.idempotencyKey || '').trim() || undefined;
  if (idemKey) {
    const existing = await PaymentRefund.findOne({ idempotencyKey: idemKey }).lean();
    if (existing) return { refund: existing, duplicate: true };
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (!(await canAccessPayment(actor, payment))) throw new ApiError(403, 'Access denied');

  if (!['completed', 'refunded'].includes(payment.status)) {
    throw new ApiError(400, 'Only completed payments can be refunded');
  }

  const refundAmtScaled = toScaled(payload.amount, 'refund.amount');
  const refundNum = fromScaled(refundAmtScaled, 2);
  const paymentAvailScaled = toScaled(payment.amount, 'payment.amount') - toScaled(payment.refundedAmount || 0, 'refunded');
  if (refundAmtScaled > paymentAvailScaled) {
    throw new ApiError(
      400,
      `Refund exceeds refundable balance (${payment.currency} ${fromScaled(paymentAvailScaled, 2)})`,
      null,
      'REFUND_EXCEEDS_AVAILABLE'
    );
  }
  const allAllocs = await PaymentAllocation.find({ paymentId: payment._id }).lean();

  let targetInvoiceId = payload.invoiceId || (allAllocs.length === 1 ? allAllocs[0].invoiceId : payment.invoiceId) || null;
  if (allAllocs.length > 1 && !payload.invoiceId) {
    throw new ApiError(
      400,
      'Specify invoiceId when refunding a payment allocated across multiple invoices',
      null,
      'INVOICE_ID_REQUIRED_FOR_MULTI_ALLOC_REFUND'
    );
  }
  if (targetInvoiceId && allAllocs.length > 0) {
    const matchedAlloc = allAllocs.find((a) => String(a.invoiceId) === String(targetInvoiceId));
    if (!matchedAlloc) {
      throw new ApiError(400, 'Specified invoice is not allocated to this payment', null, 'INVALID_REFUND_INVOICE');
    }
    const priorInvoiceRefunds = await PaymentRefund.find({
      paymentId: payment._id,
      invoiceId: targetInvoiceId,
      status: 'completed',
    }).lean();
    let priorInvRefScaled = 0n;
    for (const r of priorInvoiceRefunds) priorInvRefScaled += toScaled(r.amount, 'refund');
    const maxForInvScaled = toScaled(matchedAlloc.amount, 'alloc') - priorInvRefScaled;
    if (refundAmtScaled > maxForInvScaled) {
      throw new ApiError(
        400,
        `Refund exceeds allocated refundable amount for this invoice (${payment.currency} ${fromScaled(maxForInvScaled, 2)})`,
        null,
        'REFUND_EXCEEDS_ALLOCATION'
      );
    }
  }

  try {
    const refund = await runAtomic(async (session) => {
      // Atomic conditional refund reservation prevents concurrent over-refunding even on standalone MongoDB
      const reservedPayment = await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          status: { $in: ['completed', 'refunded'] },
          $expr: { $gte: [{ $subtract: ['$amount', '$refundedAmount'] }, refundNum] },
        },
        { $inc: { refundedAmount: refundNum } },
        { session, returnDocument: 'after' }
      );
      if (!reservedPayment) {
        const latest = await Payment.findById(payment._id).session(session).lean();
        const avail = latest ? Math.max(0, Number(latest.amount) - Number(latest.refundedAmount || 0)) : 0;
        throw new ApiError(
          400,
          `Refund exceeds refundable balance (${payment.currency} ${avail.toFixed(2)})`,
          null,
          'REFUND_EXCEEDS_AVAILABLE'
        );
      }

      const refundNumber = await nextSequenceNumber('REF', { pad: 4 });
      let created;
      try {
        [created] = await PaymentRefund.create(
          [
            {
              refundNumber,
              paymentId: payment._id,
              invoiceId: targetInvoiceId,
              amount: refundNum,
              currency: payment.currency,
              reason: payload.reason,
              status: 'completed',
              idempotencyKey: idemKey,
              createdBy: actor._id,
            },
          ],
          { session }
        );
      } catch (createErr) {
        // Compensate refund reservation on standalone MongoDB if insert fails (e.g. duplicate idempotencyKey)
        if (!session) {
          await Payment.updateOne({ _id: payment._id }, { $inc: { refundedAmount: -refundNum } });
        }
        throw createErr;
      }

      if (toScaled(reservedPayment.refundedAmount, 'refunded') >= toScaled(reservedPayment.amount, 'amount')) {
        await Payment.updateOne({ _id: payment._id }, { $set: { status: 'refunded' } }, { session });
      }

      if (targetInvoiceId) {
        await recalculateInvoiceFinancials(targetInvoiceId, session);
      } else {
        for (const a of allAllocs) await recalculateInvoiceFinancials(a.invoiceId, session);
      }

      return created.toJSON();
    });

    await recordAudit({
      actor,
      action: 'PAYMENT_REFUNDED',
      entityType: 'payment_refund',
      entityId: refund._id,
      summary: `Issued refund ${refund.refundNumber} (${payment.currency} ${refund.amount}) on ${payment.paymentNumber}`,
    });

    return { refund, duplicate: false };
  } catch (err) {
    if (err?.code === 11000 && idemKey) {
      const existing = await PaymentRefund.findOne({ idempotencyKey: idemKey }).lean();
      if (existing) return { refund: existing, duplicate: true };
    }
    throw err;
  }
}

async function generateAndStoreReceiptPdf(paymentId, actor) {
  const payment = await Payment.findById(paymentId).lean();
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (!(await canAccessPayment(actor, payment))) throw new ApiError(403, 'Access denied');
  if (!['completed', 'refunded'].includes(payment.status)) {
    throw new ApiError(400, 'Receipts are only available for completed payments');
  }

  const receipt = await ensureReceiptForPayment(payment, actor);
  const [invoice, client, company] = await Promise.all([
    payment.invoiceId ? Invoice.findById(payment.invoiceId).lean() : null,
    payment.clientId ? Client.findById(payment.clientId).lean() : null,
    Setting.findOne({ key: 'global' }).lean(),
  ]);

  const pdfBuffer = await generateReceiptPdf({
    receipt: receipt.toObject ? receipt.toObject() : receipt,
    payment,
    invoice,
    client,
    company,
  });

  const dir = path.resolve(env.uploadDir, 'receipts');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const storedName = `${receipt.receiptNumber}_${crypto.randomUUID().slice(0, 8)}.pdf`;
  const storedPath = path.join(dir, storedName);
  fs.writeFileSync(storedPath, pdfBuffer);

  return { pdfBuffer, filename: `${receipt.receiptNumber}.pdf`, storedPath, payment, invoice, receipt };
}

async function sendReceiptEmail(paymentId, payload, actor) {
  const { pdfBuffer, filename, storedPath, payment, invoice, receipt } = await generateAndStoreReceiptPdf(paymentId, actor);
  const recipient = (payload.to || invoice?.clientContact?.email || '').trim();
  if (!recipient) throw new ApiError(400, 'Recipient email address is required');

  const emailPayload = {
    to: recipient,
    subject: payload.subject || `Payment Receipt ${receipt.receiptNumber} (${payment.currency} ${payment.amount})`,
    bodyHtml: `<p>Hello ${invoice?.clientContact?.name || 'Client'},</p><p>Thank you for your payment of <strong>${payment.currency} ${payment.amount}</strong>. Please find your payment receipt <strong>${receipt.receiptNumber}</strong> attached.</p>`,
    attachments: [{ filename, storedPath, contentType: 'application/pdf', size: pdfBuffer.length }],
    metadata: { paymentId: String(payment._id), receiptNumber: receipt.receiptNumber },
  };

  const sent = invoice?.leadId
    ? await enqueueEmail({ ...emailPayload, leadId: String(invoice.leadId) }, actor)
    : await enqueueDirectEmail({ ...emailPayload, websiteId: payment.websiteId }, actor);

  return { communication: sent.communication };
}

async function getFinancialDashboard(query, actor) {
  const scope = await buildPaymentScopeFilter(actor);
  const andConditions = [];
  if (Object.keys(scope).length > 0) andConditions.push(scope);
  if (query.websiteId && mongoose.Types.ObjectId.isValid(String(query.websiteId))) {
    andConditions.push({ websiteId: toObjectId(query.websiteId) });
  }
  if (query.currency) andConditions.push({ currency: String(query.currency).toUpperCase() });
  const match = andConditions.length > 0 ? { $and: andConditions } : {};

  const [paymentCurrencyTotals, invoiceCurrencyTotals, recentPayments, statusAgg] = await Promise.all([
    Payment.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$currency',
          totalReceived: {
            $sum: { $cond: [{ $in: ['$status', ['completed', 'refunded']] }, '$amount', 0] },
          },
          totalRefunded: { $sum: '$refundedAmount' },
          pendingAmount: {
            $sum: { $cond: [{ $eq: ['$status', 'pending_verification'] }, '$amount', 0] },
          },
          completedCount: {
            $sum: { $cond: [{ $in: ['$status', ['completed', 'refunded']] }, 1, 0] },
          },
        },
      },
      {
        $project: {
          _id: 0,
          currency: '$_id',
          totalReceived: 1,
          totalRefunded: 1,
          netReceived: { $subtract: ['$totalReceived', '$totalRefunded'] },
          pendingAmount: 1,
          completedCount: 1,
        },
      },
      { $sort: { currency: 1 } },
    ]),
    Invoice.aggregate([
      { $match: { ...(andConditions.length ? match : {}), status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$currency',
          totalInvoiced: { $sum: '$grandTotal' },
          outstandingBalance: { $sum: '$balanceDue' },
          overdueCount: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          partiallyPaidCount: { $sum: { $cond: [{ $eq: ['$status', 'partially_paid'] }, 1, 0] } },
        },
      },
      { $project: { _id: 0, currency: '$_id', totalInvoiced: 1, outstandingBalance: 1, overdueCount: 1, partiallyPaidCount: 1 } },
    ]),
    Payment.find(match)
      .populate('invoiceId', 'invoiceNumber')
      .populate('clientId', 'name')
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
    Payment.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const byStatus = Object.fromEntries(statusAgg.map((r) => [r._id, r.count]));
  return {
    summary: {
      total: statusAgg.reduce((s, r) => s + r.count, 0),
      pending_verification: byStatus.pending_verification || 0,
      completed: byStatus.completed || 0,
      failed: byStatus.failed || 0,
      reversed: byStatus.reversed || 0,
      refunded: byStatus.refunded || 0,
    },
    paymentCurrencyTotals,
    invoiceCurrencyTotals,
    recentPayments,
  };
}

module.exports = {
  getPaymentSettings,
  updatePaymentSettings,
  listPayments,
  getPaymentById,
  recordPayment,
  verifyPayment,
  updatePayment,
  allocatePayment,
  refundPayment,
  generateAndStoreReceiptPdf,
  sendReceiptEmail,
  getFinancialDashboard,
};
