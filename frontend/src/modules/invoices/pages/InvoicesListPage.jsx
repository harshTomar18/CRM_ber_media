import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Receipt, Eye, Download, Send } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { Pagination } from '../../../components/tables/Pagination';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { InvoiceStatusBadge } from '../components/InvoiceStatusBadge';
import { InvoicePreviewModal } from '../components/InvoicePreviewModal';
import { SendInvoiceModal } from '../components/SendInvoiceModal';
import { CURRENCY_SHORT_OPTIONS } from '../../../constants/currencies';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function InvoicesListPage({ basePath }) {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canCreate = hasPermission('invoices.create');
  const canDownload = hasPermission('invoices.download');
  const canSend = hasPermission('invoices.send');

  const { websites, users, canFilterOwner } = useFilterOptions();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    websiteId: '',
    ownerId: '',
    status: '',
    currency: '',
    dateFrom: '',
    dateTo: '',
    sort: 'newest',
  });
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [sendInvoice, setSendInvoice] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: '20', sort: filters.sort });
      Object.entries(filters).forEach(([k, v]) => {
        if (k !== 'sort' && v) p.set(k, v);
      });
      const { data } = await apiClient.get(`/invoices?${p.toString()}`);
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

  const handleDownloadPdf = async (inv) => {
    try {
      const res = await apiClient.get(`/invoices/${inv._id}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.invoiceNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${inv.invoiceNumber}.pdf`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading && items.length === 0) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="All Invoices"
        description="Manage draft, finalized, partially paid, paid, and overdue invoices."
        actions={
          canCreate && (
            <Link to={`${basePath}/new`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
              <Plus className="w-3.5 h-3.5" /> Create Invoice
            </Link>
          )
        }
      />

      <ListingFilterBar
        values={filters}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters({ search: '', websiteId: '', ownerId: '', status: '', currency: '', dateFrom: '', dateTo: '', sort: 'newest' }); setPage(1); }}
        searchPlaceholder="Search invoice number or customer..."
        websites={websites}
        showOwner={canFilterOwner}
        users={users}
        dateFromLabel="Issue From"
        dateToLabel="Issue To"
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: [
              { value: 'draft', label: 'Draft' },
              { value: 'issued', label: 'Finalized' },
              { value: 'sent', label: 'Sent' },
              { value: 'partially_paid', label: 'Partially Paid' },
              { value: 'paid', label: 'Paid' },
              { value: 'overdue', label: 'Overdue' },
              { value: 'cancelled', label: 'Cancelled' },
            ],
          },
          {
            key: 'currency',
            placeholder: 'All Currencies',
            options: CURRENCY_SHORT_OPTIONS,
          },
          {
            key: 'sort',
            options: [
              { value: 'newest', label: 'Newest First' },
              { value: 'due_asc', label: 'Due Date (Soonest)' },
              { value: 'total_desc', label: 'Highest Total' },
            ],
          },
        ]}
      />

      {items.length === 0 ? (
        <EmptyState icon={Receipt} title="No invoices found" description="Create your first invoice from a deal, client, or accepted proposal." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="min-w-full text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Invoice #</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Client / Deal</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Status</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Total</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Paid</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Balance</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Due Date</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((inv) => {
                const canEmailRow = canSend && !['draft', 'cancelled'].includes(inv.status);
                return (
                <tr key={inv._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link to={`${basePath}/${inv._id}`} className="font-bold text-indigo-600 hover:underline">
                      {inv.invoiceNumber}
                    </Link>
                    <p className="text-[10px] text-slate-400">{inv.websiteId?.name || ''}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <p className="font-medium text-slate-900">{inv.clientContact?.name || inv.clientId?.name || '—'}</p>
                    <p className="text-[10px] text-slate-400">{inv.dealId?.dealNumber || inv.proposalId?.proposalNumber || ''}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap"><InvoiceStatusBadge status={inv.status} /></td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatCurrency(inv.grandTotal, inv.currency)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700 whitespace-nowrap">{formatCurrency(inv.amountPaid, inv.currency)}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">{formatCurrency(inv.balanceDue, inv.currency)}</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(inv.dueDate)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      {canDownload && (
                        <button
                          type="button"
                          title="Preview invoice PDF"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden xl:inline">Preview</span>
                        </button>
                      )}
                      {canDownload && (
                        <button
                          type="button"
                          title="Download invoice PDF"
                          onClick={() => handleDownloadPdf(inv)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer transition-colors"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden xl:inline">PDF</span>
                        </button>
                      )}
                      {canEmailRow && (
                        <button
                          type="button"
                          title="Send invoice to client or lead"
                          onClick={() => setSendInvoice(inv)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-700 cursor-pointer transition-colors"
                        >
                          <Send className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden xl:inline">Send</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination pagination={pagination} onPageChange={setPage} />
        </div>
      )}

      <InvoicePreviewModal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        invoiceId={previewInvoice?._id}
        invoice={previewInvoice}
        canDownload={canDownload}
        canSend={canSend}
        onSendClick={(inv) => {
          setPreviewInvoice(null);
          setSendInvoice(inv);
        }}
      />

      <SendInvoiceModal
        open={Boolean(sendInvoice)}
        onClose={() => setSendInvoice(null)}
        invoice={sendInvoice}
        onSent={() => load()}
      />
    </div>
  );
}
