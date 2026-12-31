import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, CreditCard } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { Pagination } from '../../../components/tables/Pagination';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';
import { formatPaymentStatus } from '../../../utils/labels';
import { CURRENCY_SHORT_OPTIONS } from '../../../constants/currencies';

const STATUS_STYLE = {
  pending_verification: 'bg-amber-100 text-amber-800',
  completed: 'bg-emerald-100 text-emerald-800',
  failed: 'bg-rose-100 text-rose-800',
  reversed: 'bg-slate-200 text-slate-700',
  refunded: 'bg-purple-100 text-purple-800',
};

export function PaymentsListPage({ basePath }) {
  const { hasPermission } = useAuth();
  const canRecord = hasPermission('payments.record');

  const { websites, users, canFilterOwner } = useFilterOptions();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ search: '', websiteId: '', ownerId: '', status: '', method: '', currency: '', dateFrom: '', dateTo: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) p.set(k, v);
      });
      const { data } = await apiClient.get(`/payments?${p.toString()}`);
      setItems(data.data?.items || []);
      setPagination(data.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && items.length === 0) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="All Payments"
        description="Track payments, confirmation status, payment distribution, and refunds."
        actions={
          canRecord && (
            <Link to={`${basePath}/record`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
              <Plus className="w-3.5 h-3.5" /> Add Payment
            </Link>
          )
        }
      />

      <ListingFilterBar
        values={filters}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters({ search: '', websiteId: '', ownerId: '', status: '', method: '', currency: '', dateFrom: '', dateTo: '' }); setPage(1); }}
        searchPlaceholder="Search payment # or reference #..."
        websites={websites}
        showOwner={canFilterOwner}
        users={users}
        dateFromLabel="Paid From"
        dateToLabel="Paid To"
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: [
              { value: 'pending_verification', label: 'Awaiting Confirmation' },
              { value: 'completed', label: 'Completed' },
              { value: 'failed', label: 'Failed' },
              { value: 'reversed', label: 'Reversed' },
              { value: 'refunded', label: 'Refunded' },
            ],
          },
          {
            key: 'method',
            placeholder: 'All Methods',
            options: [
              { value: 'bank_transfer', label: 'Bank Transfer' },
              { value: 'upi', label: 'UPI' },
              { value: 'cash', label: 'Cash' },
              { value: 'card', label: 'Card' },
              { value: 'cheque', label: 'Cheque' },
              { value: 'other', label: 'Other' },
            ],
          },
          {
            key: 'currency',
            placeholder: 'All Currencies',
            options: CURRENCY_SHORT_OPTIONS,
          },
        ]}
      />

      {items.length === 0 ? (
        <EmptyState icon={CreditCard} title="No payments found" description="Record a payment against an issued invoice to get started." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="min-w-full text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Payment #</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Invoice / Client</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Method / Ref</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Status</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Amount</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Refunded</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-bold text-indigo-600">
                    <Link to={`${basePath}/${p._id}`} className="hover:underline">{p.paymentNumber}</Link>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{p.invoiceId?.invoiceNumber || 'Multi / Unallocated'}</p>
                    <p className="text-[10px] text-slate-400">{p.clientId?.name || p.websiteId?.name || ''}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="capitalize">{String(p.method || '').replace(/_/g, ' ')}</p>
                    <p className="text-[10px] text-slate-400">{p.referenceNumber || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${STATUS_STYLE[p.status] || 'bg-slate-100'}`}>
                      {formatPaymentStatus(p.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{formatCurrency(p.amount, p.currency)}</td>
                  <td className="px-4 py-3 text-right text-rose-700">{p.refundedAmount > 0 ? formatCurrency(p.refundedAmount, p.currency) : '—'}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(p.paymentDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pagination={pagination} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
