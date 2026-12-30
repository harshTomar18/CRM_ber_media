import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ListingFilterBar } from '../../../components/tables/ListingFilterBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

export function ActivityLogsPage() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({ search: '', entityType: '', dateFrom: '', dateTo: '' });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: '25' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) p.set(k, v);
      });
      const { data } = await apiClient.get(`/audit-logs?${p.toString()}`);
      setItems(data?.data?.items || []);
      setPagination(data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load audit logs'));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Activity & Audit Logs"
        description="Immutable security and operational audit trail across the CRM."
      />
      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      <ListingFilterBar
        className="mb-4"
        values={filters}
        showWebsite={false}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters({ search: '', entityType: '', dateFrom: '', dateTo: '' }); setPage(1); }}
        searchPlaceholder="Search action, entity, or summary..."
        extraSelects={[
          {
            key: 'entityType',
            placeholder: 'All Entities',
            options: ['user', 'website', 'lead', 'proposal', 'quotation', 'deal', 'invoice', 'payment', 'setting', 'role_permission'].map((e) => ({
              value: e,
              label: e.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            })),
          },
        ]}
      />
      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No audit events yet"
          columns={[
            { key: 'time', label: 'Timestamp', render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime(r.createdAt)}</span> },
            { key: 'actor', label: 'Actor', render: (r) => r.actorId?.name || r.actorRole || 'System' },
            { key: 'action', label: 'Action', render: (r) => <StatusBadge tone="indigo">{r.action}</StatusBadge> },
            { key: 'entity', label: 'Entity', render: (r) => <span className="text-xs uppercase text-slate-500">{r.entityType}</span> },
            { key: 'summary', label: 'Summary', render: (r) => <span className="text-xs text-slate-700">{r.summary}</span> },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>
    </div>
  );
}
