import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Pause, Play, XCircle, Eye } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/Badge';
import { SearchBar } from '../../../components/forms/SearchBar';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { Modal } from '../../../components/modals/Modal';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

const TABS = [
  { key: 'all', label: 'Overview / All' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'opened', label: 'Opens' },
  { key: 'clicked', label: 'Clicks' },
  { key: 'bounced', label: 'Bounces' },
  { key: 'failed', label: 'Failed' },
  { key: 'unsubscribed', label: 'Unsubscribes' },
];

const REC_TONE = {
  queued: 'slate',
  processing: 'blue',
  accepted: 'indigo',
  delivered: 'green',
  opened: 'blue',
  clicked: 'purple',
  bounced: 'amber',
  complained: 'red',
  failed: 'red',
  unsubscribed: 'red',
  skipped: 'slate',
  cancelled: 'slate',
};

export function CampaignReportPage({ basePath }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activityModal, setActivityModal] = useState({ open: false, recipient: null, events: [] });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ tab, page: String(page), limit: '25' });
      if (search) p.set('search', search);
      const res = await apiClient.get(`/v1/email-marketing/campaigns/${id}/report?${p.toString()}`);
      setData(res.data?.data);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, tab, page, search]);

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [load]);

  const handleControl = async (action) => {
    try {
      await apiClient.post(`/v1/email-marketing/campaigns/${id}/${action}`);
      toast.success(`Campaign ${action}d`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleExport = async () => {
    try {
      const res = await apiClient.get(`/v1/email-marketing/campaigns/${id}/export`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `campaign-${id}-report.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const openActivity = async (recipient) => {
    try {
      const res = await apiClient.get(`/v1/email-marketing/campaigns/${id}/recipients/${recipient._id}/events`);
      setActivityModal({ open: true, recipient, events: res.data?.data?.events || [] });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.campaign) return null;

  const { campaign: c, rates = {}, recipients = [], pagination } = data;
  const s = c.stats || {};

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={
          <button type="button" onClick={() => navigate(`${basePath}/campaigns`)} className="inline-flex items-center gap-1 text-indigo-600 font-medium cursor-pointer">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to campaigns
          </button>
        }
        title={c.name}
        badge={<StatusBadge tone={c.status === 'completed' ? 'green' : c.status === 'sending' ? 'indigo' : 'slate'}>{c.status}</StatusBadge>}
        description={`Subject: ${c.subject || '—'} · Provider: ${c.provider || '—'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {['sending', 'scheduled'].includes(c.status) && (
              <Button size="sm" variant="secondary" icon={Pause} onClick={() => handleControl('pause')}>Pause</Button>
            )}
            {c.status === 'paused' && (
              <Button size="sm" variant="secondary" icon={Play} onClick={() => handleControl('resume')}>Resume</Button>
            )}
            {['draft', 'scheduled', 'sending', 'paused'].includes(c.status) && (
              <Button size="sm" variant="danger" icon={XCircle} onClick={() => handleControl('cancel')}>Cancel</Button>
            )}
            <Button size="sm" variant="secondary" icon={Download} onClick={handleExport}>Export CSV</Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <StatCard label="Recipients" value={s.totalRecipients || 0} tone="slate" />
        <StatCard label="Queued" value={s.queued || 0} tone="slate" />
        <StatCard label="Sent" value={s.sent || 0} tone="indigo" />
        <StatCard label="Delivered" value={s.delivered || 0} helper={`${rates.deliveryRate || 0}%`} tone="emerald" />
        <StatCard label="Opened" value={s.opened || 0} helper={`${rates.openRate || 0}%`} tone="blue" />
        <StatCard label="Clicked" value={s.clicked || 0} helper={`${rates.clickRate || 0}%`} tone="indigo" />
        <StatCard label="Bounced" value={s.bounced || 0} helper={`${rates.bounceRate || 0}%`} tone="amber" />
        <StatCard label="Unsub / Fail" value={`${s.unsubscribed || 0} / ${s.failed || 0}`} helper={`${rates.unsubscribeRate || 0}% unsub`} tone="red" />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => { setTab(t.key); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === t.key ? 'bg-indigo-600 text-white shadow-sm' : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <SectionCard
        title="Recipient Activity Report"
        action={<SearchBar value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search recipient..." className="w-60" />}
        bodyClassName="p-0"
      >
        <DataTable
          rows={recipients}
          loading={loading}
          emptyTitle="No recipients in this filter"
          columns={[
            {
              key: 'name',
              label: 'Recipient',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.fullName || '—'}</p>
                  <p className="text-xs text-slate-500">{r.email}</p>
                </div>
              ),
            },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge tone={REC_TONE[r.status] || 'slate'}>{r.status}</StatusBadge> },
            { key: 'sentAt', label: 'Sent', render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.sentAt)}</span> },
            { key: 'deliveredAt', label: 'Delivered', render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.deliveredAt)}</span> },
            { key: 'opens', label: 'Opens', render: (r) => r.openCount || 0 },
            { key: 'clicks', label: 'Clicks', render: (r) => r.clickCount || 0 },
            { key: 'reason', label: 'Failure Reason', render: (r) => <span className="text-xs text-red-600 max-w-[180px] truncate block">{r.failureReason || r.skipReason || '—'}</span> },
            {
              key: 'hist',
              label: 'History',
              render: (r) => <Button size="sm" variant="ghost" icon={Eye} onClick={() => openActivity(r)}>Events</Button>,
            },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      <Modal
        open={activityModal.open}
        onClose={() => setActivityModal({ open: false, recipient: null, events: [] })}
        title={`Activity: ${activityModal.recipient?.email || ''}`}
        size="md"
      >
        {activityModal.events.length === 0 ? (
          <p className="text-sm text-slate-500">No tracking or delivery events recorded yet.</p>
        ) : (
          <ul className="space-y-2.5 text-xs">
            {activityModal.events.map((ev) => (
              <li key={ev._id} className="rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-3">
                <div>
                  <StatusBadge tone={REC_TONE[ev.type] || 'slate'}>{ev.type}</StatusBadge>
                  {ev.detail && <p className="mt-1 text-slate-700">{ev.detail}</p>}
                  {ev.url && <p className="mt-1 text-indigo-600 break-all">{ev.url}</p>}
                </div>
                <span className="text-slate-400 whitespace-nowrap">{formatDateTime(ev.occurredAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
