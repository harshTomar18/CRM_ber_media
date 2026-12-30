import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ProposalStatusBadge } from '../components/ProposalStatusBadge';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function ProposalsListPage({ basePath }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { websites, users, canFilterOwner } = useFilterOptions();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    websiteId: '',
    ownerId: '',
    status: searchParams.get('status') || '',
    dateFrom: '',
    dateTo: '',
  });
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });
      const { data } = await apiClient.get(`/proposals?${params.toString()}`);
      setItems(data?.data?.items || []);
      setPagination(data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Proposals"
        description="Manage, revise, approve, and share client proposals."
        actions={<Button icon={Plus} onClick={() => navigate(`${basePath}/new`)}>Create Proposal</Button>}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <ListingFilterBar
        values={filters}
        onChange={(k, v) => {
          setFilters((f) => ({ ...f, [k]: v }));
          setPage(1);
        }}
        onClear={() => {
          setFilters({ search: '', websiteId: '', ownerId: '', status: '', dateFrom: '', dateTo: '' });
          setPage(1);
        }}
        searchPlaceholder="Search by title or proposal number..."
        websites={websites}
        showOwner={canFilterOwner}
        users={users}
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: ['draft', 'pending_approval', 'changes_requested', 'approved', 'sent', 'viewed', 'accepted', 'rejected', 'expired'].map((s) => ({
              value: s,
              label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            })),
          },
        ]}
      />

      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          onRowClick={(r) => navigate(`${basePath}/${r._id}`)}
          emptyTitle="No proposals found"
          emptyDescription="Create a proposal for any lead or adjust your active filters."
          emptyAction={<Button size="sm" icon={Plus} onClick={() => navigate(`${basePath}/new`)}>Create Proposal</Button>}
          columns={[
            { key: 'num', label: 'Number', render: (r) => <span className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">{r.proposalNumber}</span> },
            { key: 'title', label: 'Title', render: (r) => <div><p className="font-semibold text-slate-900">{r.title}</p><p className="text-xs text-slate-500">v{r.currentVersion}</p></div> },
            { key: 'lead', label: 'Lead', render: (r) => r.leadId?.name || '—' },
            { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
            { key: 'status', label: 'Status', render: (r) => <ProposalStatusBadge status={r.status} /> },
            { key: 'total', label: 'Total', render: (r) => <span className="font-semibold whitespace-nowrap">{formatCurrency(r.grandTotal, r.currency)}</span> },
            { key: 'expiry', label: 'Expires', render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDate(r.expiryDate)}</span> },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>
    </div>
  );
}
