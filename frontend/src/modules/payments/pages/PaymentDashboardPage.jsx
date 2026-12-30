import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, CheckCircle2, RotateCcw, Clock, Plus } from 'lucide-react';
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
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';
import { formatPaymentStatus } from '../../../utils/labels';

export function PaymentDashboardPage({ basePath }) {
  const { hasPermission } = useAuth();
  const canRecord = hasPermission('payments.record');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get('/payments/dashboard');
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
  const payTotals = data?.paymentCurrencyTotals || [];
  const invTotals = data?.invoiceCurrencyTotals || [];
  const recent = data?.recentPayments || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Overview"
        description="Confirmed payments, refunds, and outstanding balances separated by currency."
        actions={
          <div className="flex items-center gap-2">
            <Link to={basePath} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              All Payments
            </Link>
            {canRecord && (
              <Link to={`${basePath}/record`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
                <Plus className="w-3.5 h-3.5" /> Add Payment
              </Link>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Completed Payments" value={s.completed || 0} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Awaiting Confirmation" value={s.pending_verification || 0} icon={Clock} tone="amber" />
        <StatCard label="Refunded" value={s.refunded || 0} icon={RotateCcw} tone="red" />
        <StatCard label="Total Records" value={s.total || 0} icon={CreditCard} tone="indigo" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Payment Status Mix" subtitle="Live distribution of recorded payments">
          <InteractiveDonutChart
            centerLabel="Payments"
            data={[
              { name: 'Completed', value: s.completed || 0, color: '#10B981' },
              { name: 'Awaiting Confirmation', value: s.pending_verification || 0, color: '#F59E0B' },
              { name: 'Refunded', value: s.refunded || 0, color: '#8B5CF6' },
              { name: 'Failed / Reversed', value: (s.failed || 0) + (s.reversed || 0), color: '#F43F5E' },
            ]}
            emptyTitle="No payments yet"
          />
        </SectionCard>

        <SectionCard title="Collections vs Refunds by Currency" subtitle="Separated strictly by currency">
          {payTotals.length === 0 ? (
            <EmptyState icon={CreditCard} title="No payment data yet" />
          ) : (
            <div className="space-y-4">
              {payTotals.map((r) => (
                <div key={`pay-chart-${r.currency}`}>
                  <p className="text-[11px] font-bold text-slate-500 mb-1">{r.currency} Collections</p>
                  <InteractiveGroupedBarChart
                    height={165}
                    allowDecimals
                    valueFormatter={(v) => formatCurrency(v, r.currency)}
                    data={[
                      {
                        name: r.currency,
                        totalReceived: r.totalReceived,
                        netReceived: r.netReceived,
                        totalRefunded: r.totalRefunded,
                        pendingAmount: r.pendingAmount,
                      },
                    ]}
                    series={[
                      { key: 'totalReceived', label: 'Received', color: '#10B981' },
                      { key: 'netReceived', label: 'Net', color: '#3B82F6' },
                      { key: 'totalRefunded', label: 'Refunded', color: '#F43F5E' },
                      { key: 'pendingAmount', label: 'Pending', color: '#F59E0B' },
                    ]}
                  />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Collections Matrix by Currency" subtitle="Only verified/completed payments count as received.">
          {payTotals.length === 0 ? (
            <EmptyState icon={CreditCard} title="No payment records yet" description="Record a manual payment to track collections." />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Currency</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Received</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Refunded</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Net Received</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payTotals.map((r) => (
                    <tr key={r.currency}>
                      <td className="px-3 py-2 font-bold">{r.currency}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-semibold">{formatCurrency(r.totalReceived, r.currency)}</td>
                      <td className="px-3 py-2 text-right text-rose-700">{formatCurrency(r.totalRefunded, r.currency)}</td>
                      <td className="px-3 py-2 text-right font-bold">{formatCurrency(r.netReceived, r.currency)}</td>
                      <td className="px-3 py-2 text-right text-amber-700">{formatCurrency(r.pendingAmount, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Outstanding Receivables by Currency">
          {invTotals.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No issued invoices yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Currency</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Invoiced</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Outstanding</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Overdue</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Partial</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invTotals.map((r) => (
                    <tr key={r.currency}>
                      <td className="px-3 py-2 font-bold">{r.currency}</td>
                      <td className="px-3 py-2 text-right font-medium">{formatCurrency(r.totalInvoiced, r.currency)}</td>
                      <td className="px-3 py-2 text-right font-bold text-rose-700">{formatCurrency(r.outstandingBalance, r.currency)}</td>
                      <td className="px-3 py-2 text-right">{r.overdueCount}</td>
                      <td className="px-3 py-2 text-right">{r.partiallyPaidCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Recent Payments">
        {recent.length === 0 ? (
          <p className="text-xs text-slate-500">No payments recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Payment #</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Invoice</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Client</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Method</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Status</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Amount</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-bold text-indigo-600">
                      <Link to={`${basePath}/${p._id}`}>{p.paymentNumber}</Link>
                    </td>
                    <td className="px-3 py-2">{p.invoiceId?.invoiceNumber || '—'}</td>
                    <td className="px-3 py-2">{p.clientId?.name || '—'}</td>
                    <td className="px-3 py-2 capitalize">{String(p.method || '').replace(/_/g, ' ')}</td>
                    <td className="px-3 py-2">{formatPaymentStatus(p.status)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatCurrency(p.amount, p.currency)}</td>
                    <td className="px-3 py-2 text-slate-500">{formatDate(p.paymentDate)}</td>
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
