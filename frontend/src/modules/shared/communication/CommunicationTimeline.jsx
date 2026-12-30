import React from 'react';
import { Mail, RotateCw } from 'lucide-react';
import { DeliveryStatusBadge } from './DeliveryStatusBadge';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { formatDateTime } from '../../../utils/format';

export function CommunicationTimeline({ items = [], canRetry = false, onRetry }) {
  if (!items.length) {
    return (
      <EmptyState
        icon={Mail}
        title="No email history yet"
        description="Emails sent to this lead will appear here with real provider statuses."
      />
    );
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item._id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-indigo-50 text-indigo-600">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {item.subject || '(No subject)'}
                </p>
                <p className="text-xs text-slate-500">
                  To: {item.recipient} · Sent by {item.senderId?.name || 'System'} · {formatDateTime(item.createdAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <DeliveryStatusBadge status={item.status} />
              {canRetry && item.status === 'failed' && onRetry && (
                <Button size="sm" variant="secondary" icon={RotateCw} onClick={() => onRetry(item)}>
                  Retry
                </Button>
              )}
            </div>
          </div>

          {item.previewText && (
            <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 whitespace-pre-wrap">
              {item.previewText}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            {item.templateName && <span>Template: {item.templateName}</span>}
            {item.provider && <span>Provider: {item.provider}</span>}
            {item.providerMessageId && <span className="font-mono truncate max-w-[220px]">ID: {item.providerMessageId}</span>}
            {item.deliveredAt && <span>Delivered: {formatDateTime(item.deliveredAt)}</span>}
            {item.readAt && <span>Read: {formatDateTime(item.readAt)}</span>}
          </div>

          {item.failureReason && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
              Failure: {item.failureReason}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
