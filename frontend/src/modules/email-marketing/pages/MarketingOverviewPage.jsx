import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Mail, Send, CheckCircle2, Eye, MousePointerClick, AlertTriangle, UserX, CalendarClock, Activity } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { InteractiveGroupedBarChart } from '../../../components/charts/InteractiveCharts';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDate, extractErrorMessage } from '../../../utils/format';

const STATUS_TONE = {
  draft: 'slate',
  scheduled: 'blue',
  sending: 'indigo',
  paused: 'amber',
  completed: 'green',
  cancelled: 'slate',
  failed: 'red',
};

export function MarketingOverviewPage({ basePath }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/v1/email-marketing/overview');
      setData(res.data?.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load campaign overview'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const { summary = {}, rates = {}, comparison = [], recentCampaigns = [] } = data || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Marketing Overview"
        description="Real-time bulk campaign metrics calculated strictly from database records and provider webhooks."
        actions={
          <Button icon={Plus} onClick={() => navigate(`${basePath}/campaigns/new`)}>
            Create Campaign
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3.5">
        <StatCard label="Total Campaigns" value={summary.totalCampaigns || 0} icon={Mail} tone="indigo" />
        <StatCard label="Active Sending" value={summary.activeCampaigns || 0} icon={Activity} tone="blue" />
        <StatCard label="Scheduled" value={summary.scheduledCampaigns || 0} icon={CalendarClock} tone="amber" />
        <StatCard label="Completed" value={summary.completedCampaigns || 0} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Total Recipients" value={summary.totalRecipients || 0} icon={Mail} tone="slate" />
        <StatCard label="Sent (Accepted)" value={summary.totalSent || 0} icon={Send} tone="indigo" />
        <StatCard label="Delivered" value={summary.delivered || 0} helper={`${rates.deliveryRate || 0}% delivery`} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Opened" value={summary.opened || 0} helper={`${rates.openRate || 0}% open rate`} icon={Eye} tone="blue" />
        <StatCard label="Clicked" value={summary.clicked || 0} helper={`${rates.clickRate || 0}% click rate`} icon={MousePointerClick} tone="indigo" />
        <StatCard label="Bounced" value={summary.bounced || 0} helper={`${rates.bounceRate || 0}% bounce`} icon={AlertTriangle} tone="amber" />
        <StatCard label="Failed" value={summary.failed || 0} icon={AlertTriangle} tone="red" />
        <StatCard label="Unsubscribed" value={summary.unsubscribed || 0} helper={`${rates.unsubscribeRate || 0}% unsub`} icon={UserX} tone="red" />
      </div>

      <SectionCard title="Campaign Comparison" subtitle="Sent, Delivered, Opened & Clicked across recent campaigns">
        <InteractiveGroupedBarChart
          data={comparison}
          xKey="name"
          series={[
            { key: 'sent', label: 'Sent', color: '#6366F1' },
            { key: 'delivered', label: 'Delivered', color: '#10B981' },
            { key: 'opened', label: 'Opened', color: '#3B82F6' },
            { key: 'clicked', label: 'Clicked', color: '#F59E0B' },
          ]}
          emptyTitle="No campaigns sent yet"
          emptyDescription="Create and send your first campaign to see real comparison analytics."
        />
      </SectionCard>

      <SectionCard title="Recent Campaigns" bodyClassName="p-0">
        <DataTable
          rows={recentCampaigns}
          onRowClick={(c) => navigate(`${basePath}/campaigns/${c._id}/report`)}
          emptyTitle="No campaigns yet"
          emptyDescription="Click Create Campaign above to build your first Mailchimp-style campaign."
          columns={[
            { key: 'name', label: 'Campaign', render: (c) => <span className="font-semibold text-slate-900">{c.name}</span> },
            { key: 'subject', label: 'Subject', render: (c) => <span className="text-xs text-slate-600">{c.subject || '—'}</span> },
            { key: 'status', label: 'Status', render: (c) => <StatusBadge tone={STATUS_TONE[c.status] || 'slate'}>{c.status}</StatusBadge> },
            { key: 'total', label: 'Recipients', render: (c) => c.stats?.totalRecipients || 0 },
            { key: 'sent', label: 'Sent', render: (c) => c.stats?.sent || 0 },
            { key: 'delivered', label: 'Delivered', render: (c) => c.stats?.delivered || 0 },
            { key: 'opened', label: 'Opened', render: (c) => c.stats?.opened || 0 },
            { key: 'clicked', label: 'Clicked', render: (c) => c.stats?.clicked || 0 },
            { key: 'date', label: 'Created', render: (c) => <span className="text-xs text-slate-500">{formatDate(c.createdAt)}</span> },
          ]}
        />
      </SectionCard>
    </div>
  );
}
