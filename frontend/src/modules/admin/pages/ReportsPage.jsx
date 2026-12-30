import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/Badge';
import { BarListChart } from '../../../components/charts/BarListChart';
import { DataTable } from '../../../components/tables/DataTable';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

function csvCell(val) {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export function ReportsPage({ title = 'Reports & Analytics', description = 'Real-time conversion and revenue reporting calculated from MongoDB records.' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const leadsPath = user?.role === 'SALES_MANAGER' ? '/manager/leads' : '/admin/leads';

  const [data, setData] = useState(null);
  const [websites, setWebsites] = useState([]);
  const [websiteId, setWebsiteId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/websites?limit=100')
      .then((res) => setWebsites(res.data?.data?.items || []))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (websiteId) params.set('websiteId', websiteId);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const { data: res } = await apiClient.get(`/reports/dashboard?${params.toString()}`);
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load reports'));
    } finally {
      setLoading(false);
    }
  }, [websiteId, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  const exportSalespersonCsv = () => {
    const rows = data?.charts?.bySalesperson || [];
    const header = ['Salesperson', 'Email', 'Role', 'Total Leads', 'In Progress', 'Won', 'Lost', 'Conversion %', 'Open Value', 'Won Value'];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((u) => [
        u.name,
        u.email || '',
        u.role || '',
        u.count || 0,
        u.activeCount ?? Math.max(0, (u.count || 0) - (u.wonCount || 0) - (u.lostCount || 0)),
        u.wonCount || 0,
        u.lostCount || 0,
        `${u.conversionRate || 0}%`,
        u.pipelineValue || 0,
        u.revenue || 0,
      ].map(csvCell).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salesperson-report-${dateFrom || 'all'}-to-${dateTo || 'today'}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          <div className="flex flex-wrap gap-2">
            <Select
              value={websiteId}
              onChange={(e) => setWebsiteId(e.target.value)}
              placeholder="All Websites"
              className="w-44"
              options={websites.map((w) => ({ value: w._id, label: w.name }))}
            />
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-40" />
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-40" />
          </div>
        }
      />

      <SectionCard title="Website-wise Conversion Report" bodyClassName="p-0">
        <DataTable
          rows={data.charts.byWebsite}
          rowKey="websiteId"
          emptyTitle="No website report data yet"
          columns={[
            { key: 'name', label: 'Website', render: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
            { key: 'domain', label: 'Domain' },
            { key: 'count', label: 'Leads' },
            { key: 'unassignedCount', label: 'Unassigned' },
            { key: 'wonCount', label: 'Won' },
            { key: 'conversionRate', label: 'Conversion', render: (r) => `${r.conversionRate}%` },
            { key: 'revenue', label: 'Revenue', render: (r) => formatCurrency(r.revenue) },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Salesperson Conversion Matrix"
        subtitle="Live leads, active pipeline, conversion & revenue per salesperson (click a row to view their leads)"
        action={
          (data.charts.bySalesperson || []).length > 0 && (
            <Button size="sm" variant="secondary" icon={Download} onClick={exportSalespersonCsv}>
              Export CSV
            </Button>
          )
        }
        bodyClassName="p-0"
      >
        <DataTable
          rows={data.charts.bySalesperson || []}
          rowKey="rowKey"
          onRowClick={(u) => navigate(`${leadsPath}?assignedTo=${u.userId || 'unassigned'}`)}
          emptyTitle="No salesperson metrics yet"
          columns={[
            {
              key: 'name',
              label: 'Salesperson',
              render: (u) =>
                u.userId ? (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{u.name}</span>
                      {u.isActive === false && <StatusBadge tone="rose">Inactive</StatusBadge>}
                    </div>
                    <p className="text-xs text-slate-500">
                      {u.role ? u.role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—'}
                      {u.email ? ` · ${u.email}` : ''}
                    </p>
                  </div>
                ) : (
                  <StatusBadge tone="amber">Unassigned</StatusBadge>
                ),
            },
            { key: 'count', label: 'Total Leads', render: (u) => <span className="font-semibold text-slate-900">{u.count}</span> },
            { key: 'activeCount', label: 'In Progress', render: (u) => <span className="text-slate-700">{u.activeCount ?? Math.max(0, u.count - u.wonCount - u.lostCount)}</span> },
            { key: 'wonCount', label: 'Won', render: (u) => <span className="font-medium text-emerald-700">{u.wonCount}</span> },
            { key: 'lostCount', label: 'Lost', render: (u) => <span className="font-medium text-rose-600">{u.lostCount}</span> },
            {
              key: 'conversionRate',
              label: 'Conv. %',
              render: (u) => (
                <StatusBadge tone={u.conversionRate >= 30 ? 'green' : u.conversionRate > 0 ? 'amber' : 'slate'}>
                  {u.conversionRate}%
                </StatusBadge>
              ),
            },
            { key: 'pipelineValue', label: 'Open Value', render: (u) => <span className="text-slate-700">{formatCurrency(u.pipelineValue || 0)}</span> },
            { key: 'revenue', label: 'Won Value', render: (u) => <span className="font-semibold text-emerald-700">{formatCurrency(u.revenue || 0)}</span> },
          ]}
        />
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Pipeline Stage Distribution">
          <BarListChart
            items={data.charts.byStage}
            labelKey="name"
            valueKey="count"
            colorKey="color"
            subLabel={(s) => formatCurrency(s.totalValue)}
          />
        </SectionCard>

        <SectionCard title="Salesperson Performance">
          <BarListChart
            items={data.charts.bySalesperson}
            labelKey="name"
            valueKey="count"
            subLabel={(u) => `${u.wonCount} won (${u.conversionRate}%)`}
            emptyTitle="No salesperson metrics yet"
          />
        </SectionCard>
      </div>
    </div>
  );
}
