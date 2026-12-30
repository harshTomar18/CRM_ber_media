import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Trash2, Clock, AlertCircle, Calendar } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard, StatCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

export function FollowUpsView({ leadBasePath, title = 'Follow-ups' }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { websites, users, canFilterOwner } = useFilterOptions();
  const [bucket, setBucket] = useState('');
  const [filters, setFilters] = useState({ search: '', websiteId: '', assignedTo: '', type: '', dateFrom: '', dateTo: '' });
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ overdueCount: 0, todayCount: 0, upcomingCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      if (bucket) p.set('bucket', bucket);
      Object.entries(filters).forEach(([k, v]) => {
        if (v) p.set(k, v);
      });
      const qs = p.toString() ? `?${p.toString()}` : '';
      const { data } = await apiClient.get(`/followups${qs}`);
      setItems(data?.data?.items || []);
      setSummary(data?.data?.summary || { overdueCount: 0, todayCount: 0, upcomingCount: 0 });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load follow-ups'));
    } finally {
      setLoading(false);
    }
  }, [bucket, filters]);

  useEffect(() => {
    load();
  }, [load]);

  const markComplete = async (id) => {
    try {
      await apiClient.patch(`/followups/${id}`, { status: 'completed' });
      toast.success('Follow-up completed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const remove = async (id) => {
    try {
      await apiClient.delete(`/followups/${id}`);
      toast.success('Follow-up removed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const tabs = [
    { id: '', label: 'All' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <div>
      <PageHeader
        title={title}
        description="Track calls, meetings, and scheduled tasks across your leads."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <StatCard label="Overdue" value={summary.overdueCount} icon={AlertCircle} tone="red" onClick={() => setBucket('overdue')} />
        <StatCard label="Due Today" value={summary.todayCount} icon={Clock} tone="amber" onClick={() => setBucket('today')} />
        <StatCard label="Upcoming" value={summary.upcomingCount} icon={Calendar} tone="indigo" onClick={() => setBucket('upcoming')} />
      </div>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <ListingFilterBar
        className="mb-4"
        values={filters}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => setFilters({ search: '', websiteId: '', assignedTo: '', type: '', dateFrom: '', dateTo: '' })}
        searchPlaceholder="Search follow-up title or notes..."
        websites={websites}
        showOwner={canFilterOwner}
        ownerKey="assignedTo"
        users={users}
        dateFromLabel="Due From"
        dateToLabel="Due To"
        extraSelects={[
          {
            key: 'type',
            placeholder: 'All Types',
            options: [
              { value: 'call', label: 'Call' },
              { value: 'meeting', label: 'Meeting' },
              { value: 'task', label: 'Task' },
              { value: 'email', label: 'Email' },
            ],
          },
        ]}
      />

      <SectionCard bodyClassName="p-0">
        <div className="flex flex-wrap gap-1 border-b border-slate-100 px-4 pt-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBucket(t.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                bucket === t.id
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3].map((i) => <LoadingSkeleton key={i} className="h-14 w-full" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title="No follow-ups here"
            description="Open any lead profile to schedule a call, meeting, or task reminder."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((f) => {
              const isOverdue = f.status === 'pending' && new Date(f.dueAt) < new Date();
              return (
                <li key={f._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => f.leadId?._id && navigate(`${leadBasePath}/${f.leadId._id}`)}
                        className="text-sm font-semibold text-slate-900 hover:text-indigo-600 cursor-pointer text-left"
                      >
                        {f.title}
                      </button>
                      <StatusBadge tone="slate">{f.type}</StatusBadge>
                      <StatusBadge tone={f.priority === 'high' ? 'red' : f.priority === 'low' ? 'slate' : 'amber'}>
                        {f.priority}
                      </StatusBadge>
                      {isOverdue && <StatusBadge tone="red">Overdue</StatusBadge>}
                      {f.status === 'completed' && <StatusBadge tone="green">Completed</StatusBadge>}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Lead: {f.leadId?.name || '—'} · Website: {f.websiteId?.name || '—'} · Due: {formatDateTime(f.dueAt)} · Owner: {f.assignedTo?.name || '—'}
                    </p>
                    {f.notes && <p className="mt-1 text-xs text-slate-600">{f.notes}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {f.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => markComplete(f._id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Complete
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(f._id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      aria-label="Delete follow-up"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
