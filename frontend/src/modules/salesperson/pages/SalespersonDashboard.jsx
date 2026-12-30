import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Sparkles, CalendarClock, Trophy } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import {
  InteractiveHorizontalBarChart,
  InteractiveDonutChart,
  InteractiveColumnTrendChart,
} from '../../../components/charts/InteractiveCharts';
import { DataTable } from '../../../components/tables/DataTable';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function SalespersonDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get('/reports/dashboard');
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const { metrics, charts, recentLeads } = data;

  return (
    <div>
      <PageHeader
        title="My Dashboard"
        description="Your assigned leads, follow-ups, pipeline progress, and closed deals."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="My Leads" value={metrics.totalLeads} icon={Users} tone="indigo" onClick={() => navigate('/sales/leads')} />
        <StatCard label="New Leads" value={metrics.newLeads} icon={Sparkles} tone="blue" />
        <StatCard label="Follow-ups Due" value={metrics.followUpsDue} helper={`${metrics.followUpsOverdue} overdue`} icon={CalendarClock} tone="amber" onClick={() => navigate('/sales/followups')} />
        <StatCard label="Won / Lost" value={`${metrics.wonLeads} / ${metrics.lostLeads}`} helper={formatCurrency(metrics.revenue)} icon={Trophy} tone="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <SectionCard title="My Pipeline Breakdown" subtitle="Lead count across stages">
          <InteractiveHorizontalBarChart data={charts.byStage} labelKey="name" valueKey="count" colorKey="color" />
        </SectionCard>
        <SectionCard title="My Leads by Website" subtitle="Share of assigned leads per domain">
          <InteractiveDonutChart
            data={(charts.byWebsite || []).map((w) => ({ name: w.name, value: w.count }))}
            centerLabel="My Leads"
            emptyTitle="No leads assigned yet"
          />
        </SectionCard>
      </div>

      <SectionCard title="14-Day Activity Volume" subtitle="Recent leads assigned to you" className="mb-6">
        <InteractiveColumnTrendChart
          data={charts.dailyTrend}
          xKey="date"
          yKey="count"
          label="Leads"
          color="#3B82F6"
          fillDays={14}
          height={210}
          emptyTitle="No recent lead trend yet"
        />
      </SectionCard>

      <SectionCard title="Recent Assigned Leads" bodyClassName="p-0">
        <DataTable
          rows={recentLeads}
          onRowClick={(r) => navigate(`/sales/leads/${r._id}`)}
          emptyTitle="No leads assigned to you yet"
          columns={[
            { key: 'name', label: 'Lead', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
            { key: 'stage', label: 'Stage', render: (r) => <StatusBadge color={r.stageId?.color || '#64748B'}>{r.stageId?.name || r.stageSlug}</StatusBadge> },
            { key: 'dealValue', label: 'Value', render: (r) => formatCurrency(r.dealValue) },
            { key: 'createdAt', label: 'Date', render: (r) => <span className="text-xs text-slate-500">{formatDate(r.createdAt)}</span> },
          ]}
        />
      </SectionCard>
    </div>
  );
}
