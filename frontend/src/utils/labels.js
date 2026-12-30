/**
 * User-friendly frontend display labels for backend enum values.
 * Backend enums, API payloads, and DB models remain unchanged.
 */

export const INVOICE_STATUS_LABELS = {
  draft: 'Draft',
  pending_approval: 'Awaiting Approval',
  issued: 'Finalized',
  sent: 'Sent',
  partially_paid: 'Partially Paid',
  paid: 'Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS = {
  pending_verification: 'Awaiting Confirmation',
  completed: 'Completed',
  failed: 'Failed',
  reversed: 'Reversed',
  refunded: 'Refunded',
};

export const DEAL_STAGE_LABELS = {
  won: 'Completed',
  lost: 'Not Converted',
};

export function formatInvoiceStatus(status) {
  const key = String(status || 'draft').toLowerCase();
  return INVOICE_STATUS_LABELS[key] || key.replace(/_/g, ' ');
}

export function formatPaymentStatus(status) {
  const key = String(status || 'pending_verification').toLowerCase();
  return PAYMENT_STATUS_LABELS[key] || key.replace(/_/g, ' ');
}

export function formatSaleStage(stageOrSlug) {
  const raw = typeof stageOrSlug === 'object' ? stageOrSlug?.slug || stageOrSlug?.name : stageOrSlug;
  const key = String(raw || '').toLowerCase();
  if (DEAL_STAGE_LABELS[key]) return DEAL_STAGE_LABELS[key];
  if (typeof stageOrSlug === 'object' && stageOrSlug?.name) return stageOrSlug.name;
  return String(raw || '').replace(/[-_]/g, ' ');
}
