import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

export function IntegrationsPage() {
  const { websites } = useFilterOptions({ websites: true, users: false });
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({ search: '', websiteId: '', status: '', dateFrom: '', dateTo: '' });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });
      const lRes = await apiClient.get(`/integrations/logs?${params.toString()}`);
      setLogs(lRes.data?.data?.items || []);
      setPagination(lRes.data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load integration logs'));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    load();
  }, [load]);

  const toneFor = (st) => {
    if (st === 'success') return 'green';
    if (st === 'duplicate' || st === 'idempotent') return 'amber';
    return 'red';
  };

  return (
    <div>
      <PageHeader
        title="Integrations & Logs"
        description="Monitor live API lead ingestion, duplicate checks, idempotency retries, and status logs."
      />

      <SectionCard
        title="Server-to-Server Lead Endpoint"
        subtitle="Use each website's unique API key stored only inside its backend environment."
        className="mb-6"
      >
        <div className="rounded-lg bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto">
          <pre>{`POST /api/integrations/leads
X-API-Key: <WEBSITE_SECRET_KEY>
Idempotency-Key: <UNIQUE_SUBMISSION_ID>

Recommended outbox pattern for connected websites:
1. Save the inquiry in the website's own MongoDB first.
2. Enqueue a sync record (status: pending, retries: 0).
3. POST to /api/integrations/leads with the same Idempotency-Key.
4. Retry with exponential backoff on network/5xx errors.`}</pre>
        </div>
      </SectionCard>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <ListingFilterBar
        className="mb-4"
        values={filters}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters({ search: '', websiteId: '', status: '', dateFrom: '', dateTo: '' }); setPage(1); }}
        searchPlaceholder="Search details, external ID, or IP..."
        websites={websites}
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: [
              { value: 'success', label: 'Success' },
              { value: 'duplicate', label: 'Duplicate' },
              { value: 'idempotent', label: 'Idempotent' },
              { value: 'error', label: 'Error' },
            ],
          },
        ]}
      />

      <SectionCard title="Ingestion Activity Logs" bodyClassName="p-0">
        <DataTable
          rows={logs}
          loading={loading}
          emptyTitle="No integration events yet"
          emptyDescription="API lead submissions from registered websites will be logged here."
          columns={[
            { key: 'time', label: 'Time', render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime(r.createdAt)}</span> },
            { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge tone={toneFor(r.status)}>{r.status}</StatusBadge> },
            { key: 'code', label: 'HTTP', render: (r) => <span className="font-mono text-xs">{r.statusCode}</span> },
            { key: 'message', label: 'Details', render: (r) => <span className="text-xs text-slate-600">{r.message}</span> },
            { key: 'ms', label: 'Latency', render: (r) => <span className="text-xs text-slate-400">{r.durationMs}ms</span> },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>
    </div>
  );
}
