import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, CheckCircle2, AlertTriangle, Send } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { BarListChart } from '../../../components/charts/BarListChart';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ProviderStatusCard } from '../../shared/communication/ProviderStatusCard';
import { extractErrorMessage } from '../../../utils/format';

export function CommunicationOverviewPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const [reports, setReports] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [stRes, repRes] = await Promise.all([
        apiClient.get('/communication-providers/status'),
        apiClient.get('/communications/reports'),
      ]);
      setStatus(stRes.data?.data?.status || null);
      setReports(repRes.data?.data || null);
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

  const s = reports?.summary || { total: 0, acceptedOrSent: 0, deliveredCount: 0, failedCount: 0, uncertainCount: 0 };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Center"
        description="SMTP email provider status, templates, delivery tracking, and messaging analytics."
      />

      <ProviderStatusCard
        status={status?.email}
        onConfigure={() => navigate('/admin/communication/providers')}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Total Emails" value={s.total || 0} icon={Mail} tone="indigo" />
        <StatCard label="Accepted / Sent" value={s.acceptedOrSent || 0} icon={Send} tone="blue" />
        <StatCard label="Delivered / Read" value={s.deliveredCount || 0} helper={`${s.readCount || 0} read`} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Failed / Rejected" value={s.failedCount || 0} helper={`${s.uncertainCount || 0} uncertain`} icon={AlertTriangle} tone={s.failedCount > 0 ? 'red' : 'slate'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Emails by Sender">
          <BarListChart items={reports?.bySender || []} labelKey="name" valueKey="count" subLabel={(u) => `${u.failedCount} failed`} emptyTitle="No emails sent yet" />
        </SectionCard>
        <SectionCard title="Top Templates Used">
          <BarListChart items={reports?.byTemplate || []} labelKey="name" valueKey="count" emptyTitle="No template usage yet" />
        </SectionCard>
      </div>
    </div>
  );
}
