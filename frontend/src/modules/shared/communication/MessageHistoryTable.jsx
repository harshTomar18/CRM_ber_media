import React from 'react';
import { RotateCw } from 'lucide-react';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { Button } from '../../../components/ui/Button';
import { DeliveryStatusBadge } from './DeliveryStatusBadge';
import { formatDateTime } from '../../../utils/format';

export function MessageHistoryTable({
  items = [],
  pagination,
  loading = false,
  onPageChange,
  canRetry = false,
  onRetry,
  onLeadClick,
}) {
  return (
    <>
      <DataTable
        rows={items}
        loading={loading}
        emptyTitle="No emails sent yet"
        emptyDescription="Outbound email records will appear here."
        columns={[
          {
            key: 'lead',
            label: 'Lead / Recipient',
            render: (r) => (
              <div>
                <button
                  type="button"
                  onClick={() => r.leadId?._id && onLeadClick?.(r.leadId._id)}
                  className="font-semibold text-slate-900 hover:text-indigo-600 cursor-pointer text-left"
                >
                  {r.leadId?.name || '—'}
                </button>
                <p className="text-xs text-slate-500">{r.recipient}</p>
              </div>
            ),
          },
          {
            key: 'content',
            label: 'Email',
            render: (r) => (
              <div className="max-w-xs">
                <p className="text-xs font-medium text-slate-800 truncate">{r.subject || r.templateName || '—'}</p>
                <p className="text-xs text-slate-500 truncate">{r.previewText}</p>
              </div>
            ),
          },
          { key: 'sender', label: 'Sender', render: (r) => r.senderId?.name || '—' },
          { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
          {
            key: 'status',
            label: 'Status',
            render: (r) => (
              <div className="space-y-0.5">
                <DeliveryStatusBadge status={r.status} />
                {r.failureReason && <p className="text-[11px] text-red-600 max-w-[180px] truncate" title={r.failureReason}>{r.failureReason}</p>}
              </div>
            ),
          },
          { key: 'createdAt', label: 'Date', render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime(r.createdAt)}</span> },
          ...(canRetry
            ? [
                {
                  key: 'actions',
                  label: '',
                  render: (r) =>
                    r.status === 'failed' ? (
                      <Button size="sm" variant="secondary" icon={RotateCw} onClick={() => onRetry?.(r)}>
                        Retry
                      </Button>
                    ) : null,
                },
              ]
            : []),
        ]}
      />
      <Pagination pagination={pagination} onPageChange={onPageChange} />
    </>
  );
}
