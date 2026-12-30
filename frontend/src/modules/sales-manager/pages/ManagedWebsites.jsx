import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/tables/DataTable';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function ManagedWebsites() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/websites?limit=100');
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
      <PageHeader title="Managed Websites" description="Websites authorized for your management scope." />
      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No websites assigned"
          emptyDescription="Ask your administrator to assign managed websites to your account."
          columns={[
            { key: 'name', label: 'Website', render: (w) => <div><p className="font-semibold text-slate-900">{w.name}</p><p className="text-xs text-slate-500">{w.domain}</p></div> },
            { key: 'owner', label: 'Default Owner', render: (w) => w.assignedSalespersonId?.name || <StatusBadge tone="amber">Unassigned</StatusBadge> },
            { key: 'leads', label: 'Leads', render: (w) => w.stats?.totalLeads || 0 },
            { key: 'conv', label: 'Conversion', render: (w) => `${w.stats?.conversionRate || 0}%` },
            { key: 'rev', label: 'Revenue', render: (w) => formatCurrency(w.stats?.wonRevenue || 0) },
          ]}
        />
      </SectionCard>
    </div>
  );
}
