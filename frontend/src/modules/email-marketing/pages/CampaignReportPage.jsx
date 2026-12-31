import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Pause, Play, XCircle, Eye, RefreshCw, Reply, BadgeCheck, UserPlus, ExternalLink } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/Badge';
import { SearchBar } from '../../../components/forms/SearchBar';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { Modal } from '../../../components/modals/Modal';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'replied', label: 'Replied' },
  { key: 'no_reply', label: 'No Reply' },
  { key: 'converted', label: 'Converted' },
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
  const [syncing, setSyncing] = useState(false);
  const [creatingFollowUp, setCreatingFollowUp] = useState(false);
  const [websites, setWebsites] = useState([]);
  const [creatingLeadId, setCreatingLeadId] = useState('');
  const [leadModal, setLeadModal] = useState({ open: false, recipient: null, websiteId: '' });
  const [activityModal, setActivityModal] = useState({ open: false, recipient: null, events: [] });
  const [convModal, setConvModal] = useState({ open: false, recipient: null, note: '', value: '' });
  const leadsBasePath = basePath.replace(/\/email-marketing$/, '/leads');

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

  useEffect(() => {
    apiClient
      .get('/websites/options')
      .then((res) => setWebsites(res.data?.data?.items || []))
      .catch(() => {});
  }, []);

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

  const handleSyncReplies = async () => {
    setSyncing(true);
    try {
      const res = await apiClient.post('/v1/email-marketing/settings/imap/sync');
      if (res.data?.data?.ok) toast.success(res.data.data.message);
      else toast.error(res.data?.data?.message || 'Could not sync replies — configure IMAP in Sending Settings');
      await load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleReply = async (recipient) => {
    try {
      const action = recipient.repliedAt ? 'unmark_replied' : 'mark_replied';
      await apiClient.post(`/v1/email-marketing/campaigns/${id}/recipients/${recipient._id}/status`, { action });
      toast.success(recipient.repliedAt ? 'Reply cleared' : 'Marked as replied');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleSaveConversion = async () => {
    if (!convModal.recipient) return;
    try {
      await apiClient.post(`/v1/email-marketing/campaigns/${id}/recipients/${convModal.recipient._id}/status`, {
        action: 'mark_converted',
        note: convModal.note.trim(),
        value: Number(convModal.value) || 0,
      });
      toast.success('Marked as converted');
      setConvModal({ open: false, recipient: null, note: '', value: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleUnmarkConversion = async (recipient) => {
    try {
      await apiClient.post(`/v1/email-marketing/campaigns/${id}/recipients/${recipient._id}/status`, {
        action: 'unmark_converted',
      });
      toast.success('Conversion cleared');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCreateFollowUpList = async () => {
    setCreatingFollowUp(true);
    try {
      const res = await apiClient.post(`/v1/email-marketing/campaigns/${id}/follow-up-list`);
      toast.success(`Created follow-up list with ${res.data?.data?.count || 0} no-reply contact(s)!`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setCreatingFollowUp(false);
    }
  };

  const executeCreateLead = async (recipient, websiteId = '') => {
    setCreatingLeadId(recipient._id);
    try {
      const res = await apiClient.post(
        `/v1/email-marketing/campaigns/${id}/recipients/${recipient._id}/create-lead`,
        websiteId ? { websiteId } : {}
      );
      const { created } = res.data?.data || {};
      toast.success(created ? 'CRM Lead created & linked to this campaign!' : 'Linked to existing CRM Lead!');
      setLeadModal({ open: false, recipient: null, websiteId: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setCreatingLeadId('');
    }
  };

  const handleCreateLeadClick = (recipient) => {
    const campaignSite = data?.campaign?.websiteId?._id || data?.campaign?.websiteId || '';
    if (campaignSite || websites.length <= 1) {
      executeCreateLead(recipient, campaignSite || websites[0]?._id || '');
    } else {
      setLeadModal({ open: true, recipient, websiteId: websites[0]?._id || '' });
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
            <Button size="sm" variant="soft" icon={RefreshCw} loading={syncing} onClick={handleSyncReplies}>
              Sync Replies
            </Button>
            <Button size="sm" variant="secondary" icon={UserPlus} loading={creatingFollowUp} onClick={handleCreateFollowUpList}>
              Follow-Up List (No Reply)
            </Button>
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

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3">
        <StatCard label="Recipients" value={s.totalRecipients || 0} helper={`${s.queued || 0} queued`} tone="slate" />
        <StatCard label="Sent" value={s.sent || 0} helper={`${s.failed || 0} failed`} tone="indigo" />
        <StatCard label="Delivered" value={s.delivered || 0} helper={`${rates.deliveryRate || 0}%`} tone="emerald" />
        <StatCard label="Opened" value={s.opened || 0} helper={`${rates.openRate || 0}%`} tone="blue" />
        <StatCard label="Clicked" value={s.clicked || 0} helper={`${rates.clickRate || 0}%`} tone="indigo" />
        <StatCard label="Replied" value={s.replied || 0} helper={`${rates.replyRate || 0}% reply rate`} tone="emerald" />
        <StatCard label="No Reply" value={Math.max((s.sent || 0) - (s.replied || 0), 0)} helper="Eligible for follow-up" tone="amber" />
        <StatCard label="Converted" value={s.converted || 0} helper={`${rates.conversionRate || 0}% conv${rates.leadMatches ? ` · ${rates.leadMatches} CRM leads` : ''}`} tone="emerald" />
        <StatCard label="Bounced" value={s.bounced || 0} helper={`${rates.bounceRate || 0}%`} tone="amber" />
        <StatCard label="Unsubscribed" value={s.unsubscribed || 0} helper={`${rates.unsubscribeRate || 0}%`} tone="red" />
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
              className: 'min-w-[200px]',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{r.fullName || '—'}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{r.email}</p>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              align: 'center',
              render: (r) => <StatusBadge tone={REC_TONE[r.status] || 'slate'}>{r.status}</StatusBadge>,
            },
            {
              key: 'reply',
              label: 'Reply',
              align: 'center',
              cellClassName: 'whitespace-nowrap',
              render: (r) =>
                r.repliedAt ? (
                  <span title={r.replySnippet || r.replySubject || 'Reply received'}>
                    <StatusBadge tone="green">Replied ({r.replySource || 'manual'})</StatusBadge>
                  </span>
                ) : (
                  <StatusBadge tone="slate">No Reply</StatusBadge>
                ),
            },
            {
              key: 'conv',
              label: 'CRM Lead / Conv',
              align: 'center',
              cellClassName: 'whitespace-nowrap',
              render: (r) => (
                <div className="flex flex-col items-center gap-1">
                  {r.linkedLead ? (
                    <button
                      type="button"
                      onClick={() => navigate(`${leadsBasePath}/${r.linkedLead._id}`)}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-200 border border-indigo-400/25 px-2.5 py-0.5 text-[11px] font-semibold hover:bg-indigo-500/20 cursor-pointer"
                    >
                      View Lead ({r.linkedLead.stageSlug || 'new'}) <ExternalLink className="w-3 h-3" />
                    </button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={UserPlus}
                      loading={creatingLeadId === r._id}
                      onClick={() => handleCreateLeadClick(r)}
                      className="!h-6 !px-2 !text-[11px]"
                    >
                      Create Lead
                    </Button>
                  )}
                  {r.convertedAt && (
                    <span title={r.conversionNote || ''}>
                      <StatusBadge tone="green">Converted{r.conversionValue ? ` · ${r.conversionValue}` : ''}</StatusBadge>
                    </span>
                  )}
                </div>
              ),
            },
            { key: 'sentAt', label: 'Sent', align: 'center', cellClassName: 'whitespace-nowrap', render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.sentAt)}</span> },
            { key: 'opens', label: 'Opens', align: 'center', cellClassName: 'tabular-nums', render: (r) => r.openCount || 0 },
            { key: 'clicks', label: 'Clicks', align: 'center', cellClassName: 'tabular-nums', render: (r) => r.clickCount || 0 },
            { key: 'reason', label: 'Failure Reason', render: (r) => <span className="text-xs text-red-600 max-w-[160px] truncate block" title={r.failureReason || r.skipReason || ''}>{r.failureReason || r.skipReason || '—'}</span> },
            {
              key: 'hist',
              label: 'Actions',
              align: 'right',
              cellClassName: 'whitespace-nowrap',
              render: (r) => (
                <div className="flex items-center justify-end gap-1">
                  <Button size="sm" variant={r.repliedAt ? 'soft' : 'ghost'} icon={Reply} title={r.repliedAt ? 'Clear reply' : 'Mark replied'} onClick={() => handleToggleReply(r)} />
                  <Button
                    size="sm"
                    variant={r.convertedAt ? 'soft' : 'ghost'}
                    icon={BadgeCheck}
                    title={r.convertedAt ? 'Clear conversion' : 'Mark converted'}
                    onClick={() =>
                      r.convertedAt
                        ? handleUnmarkConversion(r)
                        : setConvModal({ open: true, recipient: r, note: '', value: '' })
                    }
                  />
                  <Button size="sm" variant="ghost" icon={Eye} title="View events" onClick={() => openActivity(r)} />
                </div>
              ),
            },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      <Modal
        open={leadModal.open}
        onClose={() => setLeadModal({ open: false, recipient: null, websiteId: '' })}
        title={`Create CRM Lead: ${leadModal.recipient?.email || ''}`}
        description="Choose which website pipeline this campaign Lead should land under."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeadModal({ open: false, recipient: null, websiteId: '' })}>Cancel</Button>
            <Button
              loading={Boolean(creatingLeadId)}
              onClick={() => executeCreateLead(leadModal.recipient, leadModal.websiteId)}
            >
              Create Lead
            </Button>
          </>
        }
      >
        <Select
          label="Website"
          value={leadModal.websiteId}
          onChange={(e) => setLeadModal((m) => ({ ...m, websiteId: e.target.value }))}
          options={websites.map((w) => ({ value: w._id, label: w.name }))}
        />
      </Modal>

      <Modal
        open={convModal.open}
        onClose={() => setConvModal({ open: false, recipient: null, note: '', value: '' })}
        title={`Mark Converted: ${convModal.recipient?.email || ''}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConvModal({ open: false, recipient: null, note: '', value: '' })}>Cancel</Button>
            <Button onClick={handleSaveConversion}>Save Conversion</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Deal / Revenue Value (optional)"
            type="number"
            placeholder="e.g. 25000"
            value={convModal.value}
            onChange={(e) => setConvModal((m) => ({ ...m, value: e.target.value }))}
          />
          <Input
            label="Note (optional)"
            placeholder="e.g. Booked consultation / Paid invoice"
            value={convModal.note}
            onChange={(e) => setConvModal((m) => ({ ...m, note: e.target.value }))}
          />
        </div>
      </Modal>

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
