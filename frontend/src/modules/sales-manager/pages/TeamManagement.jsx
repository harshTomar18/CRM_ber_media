import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ROLE_LABELS } from '../../../constants/roles';
import { extractErrorMessage } from '../../../utils/format';

export function TeamManagement() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/users?limit=100');
      setItems(data?.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader title="Team Management" description="Sales representatives reporting within your authorized scope." />
      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No team members assigned"
          columns={[
            { key: 'name', label: 'Name', render: (u) => <div><p className="font-semibold text-slate-900">{u.name}</p><p className="text-xs text-slate-500">{u.email}</p></div> },
            { key: 'role', label: 'Role', render: (u) => <StatusBadge tone="indigo">{ROLE_LABELS[u.role] || u.role}</StatusBadge> },
            { key: 'status', label: 'Status', render: (u) => <StatusBadge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Inactive'}</StatusBadge> },
            { key: 'leads', label: 'Assigned Leads', render: (u) => u.assignedLeadCount || 0 },
            { key: 'sites', label: 'Websites', render: (u) => u.assignedWebsiteCount || 0 },
          ]}
        />
      </SectionCard>
    </div>
  );
}
