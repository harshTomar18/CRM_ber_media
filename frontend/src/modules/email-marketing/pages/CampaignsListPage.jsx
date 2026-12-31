import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, BarChart3, Pause, Play, XCircle, Trash2, Edit2 } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/Select';
import { SearchBar } from '../../../components/forms/SearchBar';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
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

export function CampaignsListPage({ basePath }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, hasPermission } = useAuth();
  const canCreate = user?.role === 'ADMIN' || hasPermission('email_marketing.create');
  const canPause = user?.role === 'ADMIN' || hasPermission('email_marketing.pause');
  const canDelete = user?.role === 'ADMIN' || hasPermission('email_marketing.delete');

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) p.set('search', search);
      if (status) p.set('status', status);
      const { data } = await apiClient.get(`/v1/email-marketing/campaigns?${p.toString()}`);
      setItems(data?.data?.items || []);
      setPagination(data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const control = async (id, action) => {
    try {
      await apiClient.post(`/v1/email-marketing/campaigns/${id}/${action}`);
      toast.success(`Campaign ${action}d`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.delete(`/v1/email-marketing/campaigns/${deleteTarget._id}`);
      toast.success('Campaign deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="All Email Campaigns"
        description="Manage draft, scheduled, sending, paused, and completed email marketing campaigns."
        actions={canCreate ? <Button icon={Plus} onClick={() => navigate(`${basePath}/campaigns/new`)}>Create Campaign</Button> : null}
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <SectionCard className="mb-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <SearchBar value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search campaign name or subject..." className="sm:max-w-sm" />
          <div className="w-full sm:w-48">
            <Select
              placeholder="All Statuses"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              options={['draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled', 'failed'].map((s) => ({
                value: s,
                label: s.charAt(0).toUpperCase() + s.slice(1),
              }))}
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No email campaigns found"
          emptyDescription="Create and send your first campaign in 1 screen using Quick Send."
          columns={[
            {
              key: 'name',
              label: 'Campaign',
              className: 'min-w-[230px]',
              cellClassName: 'min-w-[230px] max-w-[290px]',
              render: (c) => (
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={c.name}>
                    {c.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5" title={c.subject || ''}>
                    {c.subject || 'No subject'}
                  </p>
                </div>
              ),
            },
            {
              key: 'list',
              label: 'Lists',
              className: 'px-3',
              cellClassName: 'px-3 whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-200',
              render: (c) =>
                (c.listIds || []).map((l) => l.name).join(', ') ||
                (c.includeCrmLeads || c.includeCrmCustomers ? 'CRM Audience' : '—'),
            },
            {
              key: 'status',
              label: 'Status',
              align: 'center',
              className: 'px-3',
              cellClassName: 'px-3 whitespace-nowrap',
              render: (c) => <StatusBadge tone={STATUS_TONE[c.status] || 'slate'}>{c.status}</StatusBadge>,
            },
            { key: 'rec', label: 'Recipients', align: 'center', className: 'px-2.5', cellClassName: 'px-2.5 tabular-nums font-medium', render: (c) => c.stats?.totalRecipients || 0 },
            { key: 'sent', label: 'Sent', align: 'center', className: 'px-2.5', cellClassName: 'px-2.5 tabular-nums font-medium', render: (c) => c.stats?.sent || 0 },
            { key: 'del', label: 'Delivered', align: 'center', className: 'px-2.5', cellClassName: 'px-2.5 tabular-nums', render: (c) => c.stats?.delivered || 0 },
            { key: 'open', label: 'Opened', align: 'center', className: 'px-2.5', cellClassName: 'px-2.5 tabular-nums', render: (c) => c.stats?.opened || 0 },
            { key: 'click', label: 'Clicked', align: 'center', className: 'px-2.5', cellClassName: 'px-2.5 tabular-nums', render: (c) => c.stats?.clicked || 0 },
            { key: 'bounce', label: 'Bounced', align: 'center', className: 'px-2.5', cellClassName: 'px-2.5 tabular-nums', render: (c) => c.stats?.bounced || 0 },
            {
              key: 'created',
              label: 'Created',
              align: 'center',
              className: 'px-3',
              cellClassName: 'px-3 whitespace-nowrap',
              render: (c) => <span className="text-xs text-slate-500 dark:text-slate-400">{formatDate(c.createdAt)}</span>,
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              className: 'px-4',
              cellClassName: 'px-4 whitespace-nowrap',
              render: (c) => (
                <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="ghost" title="Report" icon={BarChart3} onClick={() => navigate(`${basePath}/campaigns/${c._id}/report`)} />
                  {['draft', 'paused', 'scheduled'].includes(c.status) && (
                    <Button size="sm" variant="ghost" title="Edit" icon={Edit2} onClick={() => navigate(`${basePath}/campaigns/${c._id}/edit`)} />
                  )}
                  {canPause && ['sending', 'scheduled'].includes(c.status) && (
                    <Button size="sm" variant="ghost" title="Pause" icon={Pause} onClick={() => control(c._id, 'pause')} />
                  )}
                  {canPause && c.status === 'paused' && (
                    <Button size="sm" variant="ghost" title="Resume" icon={Play} onClick={() => control(c._id, 'resume')} />
                  )}
                  {canPause && ['draft', 'scheduled', 'sending', 'paused'].includes(c.status) && (
                    <Button size="sm" variant="ghost" title="Cancel" icon={XCircle} onClick={() => control(c._id, 'cancel')} />
                  )}
                  {canDelete && c.status !== 'sending' && (
                    <Button size="sm" variant="ghost" title="Delete" icon={Trash2} onClick={() => setDeleteTarget(c)} />
                  )}
                </div>
              ),
            },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Campaign?"
        message={`Delete "${deleteTarget?.name || ''}"?`}
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
