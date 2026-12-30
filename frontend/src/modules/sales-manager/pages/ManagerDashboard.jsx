import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Globe, TrendingUp, CalendarClock } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import {
  InteractiveGroupedBarChart,
  InteractiveHorizontalBarChart,
  InteractiveDonutChart,
} from '../../../components/charts/InteractiveCharts';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function ManagerDashboard() {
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
      setError(extractErrorMessage(err, 'Failed to load manager dashboard'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const { metrics, charts } = data;

  return (
    <div>
      <PageHeader
        title="Manager Dashboard"
        description="Performance across your authorized websites and sales team."
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Team Leads" value={metrics.totalLeads} icon={Users} tone="indigo" onClick={() => navigate('/manager/leads')} />
        <StatCard label="Managed Websites" value={metrics.websiteCount} icon={Globe} tone="blue" onClick={() => navigate('/manager/websites')} />
        <StatCard label="Team Conversion" value={`${metrics.conversionRate}%`} helper={`${metrics.wonLeads} won · ${formatCurrency(metrics.revenue)}`} icon={TrendingUp} tone="emerald" />
        <StatCard label="Pending Follow-ups" value={metrics.followUpsDue} helper={`${metrics.followUpsOverdue} overdue`} icon={CalendarClock} tone="amber" onClick={() => navigate('/manager/followups')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <SectionCard title="Leads by Managed Website" subtitle="Total vs Won leads per website">
          <InteractiveGroupedBarChart
            data={charts.byWebsite}
            xKey="name"
            series={[
              { key: 'count', label: 'Total Leads', color: '#4F46E5' },
              { key: 'wonCount', label: 'Won', color: '#10B981' },
            ]}
            emptyTitle="No managed website leads yet"
          />
        </SectionCard>
        <SectionCard title="Team Performance" subtitle="Assigned vs Won vs Lost comparison">
          <InteractiveGroupedBarChart
            data={charts.bySalesperson}
            xKey="name"
            series={[
              { key: 'count', label: 'Assigned', color: '#3B82F6' },
              { key: 'wonCount', label: 'Won', color: '#10B981' },
              { key: 'lostCount', label: 'Lost', color: '#F43F5E' },
            ]}
            emptyTitle="No team data yet"
          />
        </SectionCard>
        <SectionCard title="Team Pipeline Matrix" subtitle="Active stage distribution">
          <InteractiveHorizontalBarChart
            data={charts.byStage}
            labelKey="name"
            valueKey="count"
            colorKey="color"
          />
        </SectionCard>
        <SectionCard title="Lead Source Mix" subtitle="Acquisition breakdown for your scope">
          <InteractiveDonutChart
            data={(charts.bySource || []).map((s) => ({ name: s.source, value: s.count }))}
            centerLabel="Leads"
            emptyTitle="No source data yet"
          />
        </SectionCard>
      </div>
    </div>
  );
}
