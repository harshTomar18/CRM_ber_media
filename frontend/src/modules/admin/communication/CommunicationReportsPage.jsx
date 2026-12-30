import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard, StatCard } from '../../../components/ui/Card';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { BarListChart } from '../../../components/charts/BarListChart';
import { DataTable } from '../../../components/tables/DataTable';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { extractErrorMessage } from '../../../utils/format';

export function CommunicationReportsPage() {
  const [data, setData] = useState(null);
  const [websites, setWebsites] = useState([]);
  const [filters, setFilters] = useState({ websiteId: '', dateFrom: '', dateTo: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const [repRes, wRes] = await Promise.all([
        apiClient.get(`/communications/reports?${params.toString()}`),
        apiClient.get('/websites/options'),
      ]);
      setData(repRes.data?.data || null);
      setWebsites(wRes.data?.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Reports"
        description="Real-time database-backed email messaging analytics."
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="w-44">
              <Select
                placeholder="All websites"
                value={filters.websiteId}
                onChange={(e) => setFilters((f) => ({ ...f, websiteId: e.target.value }))}
                options={websites.map((w) => ({ value: w._id, label: w.name }))}
              />
            </div>
            <Input type="date" value={filters.dateFrom} onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))} className="w-36" />
            <Input type="date" value={filters.dateTo} onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))} className="w-36" />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Emails" value={s.total || 0} tone="indigo" />
        <StatCard label="Accepted / Sent" value={s.acceptedOrSent || 0} tone="blue" />
        <StatCard label="Delivered" value={s.deliveredCount || 0} helper={`${s.readCount || 0} read`} tone="emerald" />
        <StatCard label="Failed" value={s.failedCount || 0} helper={`${s.uncertainCount || 0} uncertain`} tone="red" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="By Website">
          <BarListChart items={data?.byWebsite || []} labelKey="name" valueKey="count" emptyTitle="No website email data yet" />
        </SectionCard>
        <SectionCard title="By Template">
          <BarListChart items={data?.byTemplate || []} labelKey="name" valueKey="count" emptyTitle="No template usage yet" />
        </SectionCard>
      </div>

      <SectionCard title="Sender Breakdown" bodyClassName="p-0">
        <DataTable
          rows={data?.bySender || []}
          rowKey="userId"
          emptyTitle="No sender activity yet"
          columns={[
            { key: 'name', label: 'User' },
            { key: 'count', label: 'Emails Sent' },
            { key: 'failedCount', label: 'Failed' },
          ]}
        />
      </SectionCard>
    </div>
  );
}
