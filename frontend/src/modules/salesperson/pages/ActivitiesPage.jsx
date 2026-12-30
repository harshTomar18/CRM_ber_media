import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

export function ActivitiesPage() {
  const navigate = useNavigate();
  const { websites } = useFilterOptions({ websites: true, users: false });
  const [filters, setFilters] = useState({ websiteId: '', type: '', dateFrom: '', dateTo: '' });
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ limit: '60' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) p.set(k, v);
      });
      const { data } = await apiClient.get(`/reports/activities?${p.toString()}`);
      setItems(data?.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader title="Activities" description="Recent timeline of notes, calls, stage updates, and assignments on your leads." />
      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      <ListingFilterBar
        className="mb-4"
        values={filters}
        showSearch={false}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => setFilters({ websiteId: '', type: '', dateFrom: '', dateTo: '' })}
        websites={websites}
        extraSelects={[
          {
            key: 'type',
            placeholder: 'All Activity Types',
            options: [
              { value: 'lead_created', label: 'Lead Created' },
              { value: 'stage_change', label: 'Stage Change' },
              { value: 'note', label: 'Note' },
              { value: 'call', label: 'Call' },
              { value: 'followup_created', label: 'Follow-up Created' },
              { value: 'followup_completed', label: 'Follow-up Completed' },
              { value: 'assignment', label: 'Assignment' },
            ],
          },
        ]}
      />
      <SectionCard bodyClassName="p-0">
        {loading ? (
          <div className="p-5 space-y-3">{[1, 2, 3, 4].map((i) => <LoadingSkeleton key={i} className="h-14 w-full" />)}</div>
        ) : items.length === 0 ? (
          <EmptyState title="No activities yet" description="Notes, calls, and updates on your leads will appear here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((a) => (
              <li
                key={a._id}
                onClick={() => a.leadId?._id && navigate(`/sales/leads/${a.leadId._id}`)}
                className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2 hover:bg-slate-50 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{a.title || a.type}</span>
                    <StatusBadge tone="slate">{a.type.replace('_', ' ')}</StatusBadge>
                  </div>
                  {a.content && <p className="text-xs text-slate-600 mt-1">{a.content}</p>}
                  <p className="text-[11px] text-slate-400 mt-1">
                    Lead: {a.leadId?.name || '—'} · Website: {a.websiteId?.name || '—'}
                  </p>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">{formatDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
