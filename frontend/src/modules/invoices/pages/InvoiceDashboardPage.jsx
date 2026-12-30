import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FileText, CheckCircle2, AlertTriangle, Clock, Plus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard, StatCard } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import {
  InteractiveDonutChart,
  InteractiveGroupedBarChart,
} from '../../../components/charts/InteractiveCharts';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function InvoiceDashboardPage({ basePath }) {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('invoices.create');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get('/invoices/dashboard');
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const s = data?.summary || {};
  const currencyTotals = data?.currencyTotals || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing Overview"
        description="Currency-separated billing totals from finalized invoices and confirmed payments."
        actions={
          <div className="flex items-center gap-2">
            <Link to={basePath} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              All Invoices
            </Link>
            {canCreate && (
              <Link to={`${basePath}/new`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
                <Plus className="w-3.5 h-3.5" /> Create Invoice
              </Link>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Invoices" value={s.total || 0} icon={FileText} tone="indigo" />
        <StatCard label="Paid Invoices" value={s.paid || 0} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Partially Paid" value={s.partially_paid || 0} icon={Clock} tone="amber" />
        <StatCard label="Overdue" value={s.overdue || 0} icon={AlertTriangle} tone="red" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Invoice Status Mix" subtitle="Live distribution across billing states">
          <InteractiveDonutChart
            centerLabel="Invoices"
            data={[
              { name: 'Draft', value: s.draft || 0, color: '#94A3B8' },
              { name: 'Finalized / Sent', value: (s.issued || 0) + (s.sent || 0), color: '#3B82F6' },
              { name: 'Partially Paid', value: s.partially_paid || 0, color: '#06B6D4' },
              { name: 'Paid', value: s.paid || 0, color: '#10B981' },
              { name: 'Overdue', value: s.overdue || 0, color: '#F43F5E' },
              { name: 'Cancelled', value: s.cancelled || 0, color: '#CBD5E1' },
            ]}
            emptyTitle="No invoices yet"
          />
        </SectionCard>

        <SectionCard title="Billing Comparison by Currency" subtitle="Invoiced vs Paid vs Outstanding (currency-separated)">
          {currencyTotals.length === 0 ? (
            <EmptyState icon={FileText} title="No invoice totals yet" />
          ) : (
            <div className="space-y-4">
              {currencyTotals.map((row) => (
                <div key={`inv-chart-${row.currency}`}>
                  <p className="text-[11px] font-bold text-slate-500 mb-1">{row.currency} Billing Overview</p>
                  <InteractiveGroupedBarChart
                    height={165}
                    allowDecimals
                    valueFormatter={(v) => formatCurrency(v, row.currency)}
                    data={[
                      {
                        name: row.currency,
                        totalInvoiced: row.totalInvoiced,
                        totalPaid: row.totalPaid,
                        outstandingBalance: row.outstandingBalance,
                      },
                    ]}
                    series={[
                      { key: 'totalInvoiced', label: 'Invoiced', color: '#4F46E5' },
                      { key: 'totalPaid', label: 'Paid', color: '#10B981' },
                      { key: 'outstandingBalance', label: 'Outstanding', color: '#F43F5E' },
                    ]}
                  />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Totals Matrix by Currency"
        subtitle="Non-cancelled invoices grouped strictly by currency."
      >
        {currencyTotals.length === 0 ? (
          <EmptyState icon={FileText} title="No invoices yet" description="Create an invoice from a won deal, client, or manually to track billing." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Currency</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Invoices</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Total Invoiced</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Billing Adjustments</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Amount Paid</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Outstanding Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currencyTotals.map((row) => (
                  <tr key={row.currency}>
                    <td className="px-3 py-2.5 font-bold text-slate-900">{row.currency}</td>
                    <td className="px-3 py-2.5 text-right">{row.count}</td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatCurrency(row.totalInvoiced, row.currency)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700">{formatCurrency(row.totalCredits, row.currency)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">{formatCurrency(row.totalPaid, row.currency)}</td>
                    <td className="px-3 py-2.5 text-right text-rose-700 font-bold">{formatCurrency(row.outstandingBalance, row.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
