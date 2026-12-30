import React from 'react';
import { formatInvoiceStatus } from '../../../utils/labels';

const STYLES = {
  draft: 'bg-slate-100 text-slate-700',
  pending_approval: 'bg-amber-100 text-amber-800',
  issued: 'bg-blue-100 text-blue-800',
  sent: 'bg-indigo-100 text-indigo-800',
  partially_paid: 'bg-cyan-100 text-cyan-800',
  paid: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-200 text-slate-600 line-through',
};

export function InvoiceStatusBadge({ status }) {
  const cls = STYLES[status] || 'bg-slate-100 text-slate-700';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${cls}`}>
      {formatInvoiceStatus(status)}
    </span>
  );
}
