import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { MessageHistoryTable } from './MessageHistoryTable';
import { extractErrorMessage } from '../../../utils/format';

export function CommunicationHistoryPage({ leadBasePath, title = 'Email History', description = 'All outbound email records within your authorized scope.' }) {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canRetry = hasPermission('comm:retry');

  const { websites } = useFilterOptions({ websites: true, users: false });
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', websiteId: '', dateFrom: '', dateTo: '', page: 1 });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(filters.page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (k !== 'page' && v) params.set(k, String(v));
      });
      const cRes = await apiClient.get(`/communications?${params.toString()}`);
      setItems(cRes.data?.data?.items || []);
      setPagination(cRes.data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRetry = async (comm) => {
    try {
      await apiClient.post(`/communications/${comm._id}/retry`);
      toast.success('Retry triggered');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader title={title} description={description} />
      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <ListingFilterBar
        className="mb-4"
        values={filters}
        showSearch={false}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v, page: 1 }))}
        onClear={() => setFilters({ status: '', websiteId: '', dateFrom: '', dateTo: '', page: 1 })}
        websites={websites}
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: ['queued', 'accepted', 'sent', 'delivered', 'read', 'failed', 'uncertain'].map((s) => ({
              value: s,
              label: s.charAt(0).toUpperCase() + s.slice(1),
            })),
          },
        ]}
      />

      <SectionCard bodyClassName="p-0">
        <MessageHistoryTable
          items={items}
          pagination={pagination}
          loading={loading}
          onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
          canRetry={canRetry}
          onRetry={handleRetry}
          onLeadClick={(id) => navigate(`${leadBasePath}/${id}`)}
        />
      </SectionCard>
    </div>
  );
}
