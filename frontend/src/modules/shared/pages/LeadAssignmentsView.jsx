import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Select } from '../../../components/ui/Select';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDate, extractErrorMessage } from '../../../utils/format';

export function LeadAssignmentsView({ title = 'Lead Assignments' }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [filterMode, setFilterMode] = useState('unassigned');
  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (filterMode === 'unassigned') params.set('assignedTo', 'unassigned');
      const [lRes, uRes] = await Promise.all([
        apiClient.get(`/leads?${params.toString()}`),
        apiClient.get('/users/assignable'),
      ]);
      setLeads(lRes.data?.data?.items || []);
      setPagination(lRes.data?.data?.pagination || null);
      setUsers(uRes.data?.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load leads'));
    } finally {
      setLoading(false);
    }
  }, [filterMode, page]);

  useEffect(() => {
    load();
  }, [load]);

  const reassign = async (leadId, toUserId) => {
    if (toUserId && users.length === 0) {
      toast.error('Please create an active salesperson before assigning leads.');
      if (user?.role === 'ADMIN') navigate('/admin/users?create=true');
      return;
    }
    try {
      await apiClient.patch(`/leads/${leadId}/assign`, {
        assignedTo: toUserId || null,
        reason: 'Manual assignment from assignment console',
      });
      toast.success('Assignment updated');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title={title}
        description="Assign unassigned leads or override individual lead ownership without altering website defaults."
        actions={
          <div className="flex gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
            {['unassigned', 'all'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => { setFilterMode(mode); setPage(1); }}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                  filterMode === mode ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {mode === 'unassigned' ? 'Unassigned Queue' : 'All Leads'}
              </button>
            ))}
          </div>
        }
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={leads}
          loading={loading}
          emptyTitle={filterMode === 'unassigned' ? 'No unassigned leads' : 'No leads found'}
          emptyDescription="Website leads without an active default salesperson appear here for manual assignment."
          columns={[
            {
              key: 'lead',
              label: 'Lead',
              render: (r) => (
                <div>
                  <p className="font-semibold text-slate-900">{r.name}</p>
                  <p className="text-xs text-slate-500">{r.email || r.phone || '—'}</p>
                </div>
              ),
            },
            { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
            {
              key: 'sourceType',
              label: 'Assignment Rule',
              render: (r) => <StatusBadge tone={r.assignmentSource === 'manual' ? 'indigo' : r.assignmentSource === 'unassigned' ? 'amber' : 'slate'}>{(r.assignmentSource || 'unassigned').replace('_', ' ')}</StatusBadge>,
            },
            {
              key: 'assign',
              label: 'Assigned Owner',
              render: (r) => (
                <div className="w-52">
                  <Select
                    placeholder="Unassigned"
                    value={r.assignedTo?._id || ''}
                    onChange={(e) => reassign(r._id, e.target.value)}
                    options={users.map((u) => ({ value: u._id, label: u.name }))}
                  />
                </div>
              ),
            },
            { key: 'createdAt', label: 'Created', render: (r) => <span className="text-xs text-slate-500">{formatDate(r.createdAt)}</span> },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>
    </div>
  );
}
