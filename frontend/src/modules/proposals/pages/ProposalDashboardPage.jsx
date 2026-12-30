import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Clock, Send, CheckCircle2, XCircle, Plus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import {
  InteractiveAreaChart,
  InteractiveGroupedBarChart,
  InteractiveDonutChart,
} from '../../../components/charts/InteractiveCharts';
import { DataTable } from '../../../components/tables/DataTable';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function ProposalDashboardPage({ basePath }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get('/proposals/analytics');
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const s = data.summary || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Proposal Dashboard"
        description="Real-time metrics calculated from saved proposals across your authorized scope."
        actions={<Button icon={Plus} onClick={() => navigate(`${basePath}/new`)}>Create Proposal</Button>}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard label="Total Proposals" value={s.total || 0} helper={`${s.draft || 0} drafts`} icon={FileText} tone="indigo" />
        <StatCard label="Pending Approval" value={s.pending_approval || 0} icon={Clock} tone="amber" onClick={() => navigate(`${basePath}?status=pending_approval`)} />
        <StatCard label="Sent / Viewed" value={(s.sent || 0) + (s.viewed || 0)} helper={`${s.viewed || 0} viewed`} icon={Send} tone="blue" />
        <StatCard label="Accepted" value={s.accepted || 0} helper={`${s.acceptanceRate || 0}% rate`} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Rejected / Expired" value={(s.rejected || 0) + (s.expired || 0)} icon={XCircle} tone="red" />
      </div>

      <SectionCard title="Value Totals by Currency" subtitle="Currencies are never mixed into a single combined sum." bodyClassName="p-0">
        <DataTable
          rows={data.currencyTotals || []}
          rowKey="currency"
          emptyTitle="No proposal financial totals yet"
          columns={[
            { key: 'currency', label: 'Currency' },
            { key: 'count', label: 'Proposals' },
            { key: 'proposedValue', label: 'Total Proposed Value', render: (r) => formatCurrency(r.proposedValue, r.currency) },
            { key: 'acceptedValue', label: 'Accepted Value', render: (r) => formatCurrency(r.acceptedValue, r.currency) },
          ]}
        />
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Proposal Status Mix" subtitle="Live breakdown of saved proposals">
          <InteractiveDonutChart
            centerLabel="Proposals"
            data={[
              { name: 'Draft', value: s.draft || 0, color: '#94A3B8' },
              { name: 'Pending Approval', value: s.pending_approval || 0, color: '#F59E0B' },
              { name: 'Approved', value: s.approved || 0, color: '#3B82F6' },
              { name: 'Sent', value: s.sent || 0, color: '#6366F1' },
              { name: 'Viewed', value: s.viewed || 0, color: '#8B5CF6' },
              { name: 'Accepted', value: s.accepted || 0, color: '#10B981' },
              { name: 'Rejected / Expired', value: (s.rejected || 0) + (s.expired || 0), color: '#F43F5E' },
            ]}
            emptyTitle="No proposals yet"
          />
        </SectionCard>
        <SectionCard title="Monthly Proposal Creation" subtitle="Interactive trend over time">
          <InteractiveAreaChart
            data={data.monthlyTrend || []}
            xKey="date"
            yKey="count"
            label="Proposals Created"
            color="#4F46E5"
            emptyTitle="No monthly proposal trend yet"
          />
        </SectionCard>
        <SectionCard title="Proposals by Website" subtitle="Total vs Accepted count per website">
          <InteractiveGroupedBarChart
            data={data.byWebsite || []}
            xKey="name"
            series={[
              { key: 'count', label: 'Total', color: '#4F46E5' },
              { key: 'acceptedCount', label: 'Accepted', color: '#10B981' },
            ]}
            emptyTitle="No website proposal data yet"
          />
        </SectionCard>
        <SectionCard title="Proposals by Owner" subtitle="Total vs Accepted count per salesperson">
          <InteractiveGroupedBarChart
            data={data.byOwner || []}
            xKey="name"
            series={[
              { key: 'count', label: 'Total', color: '#3B82F6' },
              { key: 'acceptedCount', label: 'Accepted', color: '#10B981' },
            ]}
            emptyTitle="No owner data yet"
          />
        </SectionCard>
      </div>
    </div>
  );
}
