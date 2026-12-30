import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Trophy, XCircle, TrendingUp, ArrowRight } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard, StatCard } from '../../../components/ui/Card';
import { Select } from '../../../components/ui/Select';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import {
  InteractiveDonutChart,
  InteractiveGroupedBarChart,
} from '../../../components/charts/InteractiveCharts';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function DealDashboardPage({ basePath }) {
  const [data, setData] = useState(null);
  const [websites, setWebsites] = useState([]);
  const [websiteId, setWebsiteId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = websiteId ? `?websiteId=${websiteId}` : '';
      const [dashRes, siteRes] = await Promise.all([
        apiClient.get(`/deals/dashboard${q}`),
        apiClient.get('/websites'),
      ]);
      setData(dashRes.data.data);
      setWebsites(siteRes.data.data?.items || siteRes.data.data?.websites || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [websiteId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const summary = data?.summary || { total: 0, active: 0, won: 0, lost: 0, conversionRate: 0 };
  const currencyTotals = data?.currencyTotals || [];
  const byOwner = data?.byOwner || [];
  const byWebsite = data?.byWebsite || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Overview"
        description="Real-time sales counts and currency-separated sales values."
        actions={
          <div className="flex items-center gap-2">
            <div className="w-48">
              <Select
                placeholder="All Websites"
                value={websiteId}
                onChange={(e) => setWebsiteId(e.target.value)}
                options={websites.map((w) => ({ value: w._id, label: w.name }))}
              />
            </div>
            <Link
              to={`${basePath}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              View Sales Stages <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Active Sales" value={summary.active} icon={Briefcase} tone="indigo" />
        <StatCard label="Completed" value={summary.won} icon={Trophy} tone="emerald" />
        <StatCard label="Not Converted" value={summary.lost} icon={XCircle} tone="red" />
        <StatCard label="Conversion Rate" value={`${summary.conversionRate}%`} icon={TrendingUp} tone="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Sales Outcome Mix" subtitle="Active vs Completed vs Not Converted">
          <InteractiveDonutChart
            centerLabel="Sales"
            data={[
              { name: 'Active', value: summary.active || 0, color: '#4F46E5' },
              { name: 'Completed', value: summary.won || 0, color: '#10B981' },
              { name: 'Not Converted', value: summary.lost || 0, color: '#F43F5E' },
            ]}
            emptyTitle="No sales records yet"
          />
        </SectionCard>

        <SectionCard title="Sales by Currency Breakdown" subtitle="Separate interactive chart per currency (never mixed)">
          {currencyTotals.length === 0 ? (
            <EmptyState icon={Briefcase} title="No sales totals yet" />
          ) : (
            <div className="space-y-4">
              {currencyTotals.map((row) => (
                <div key={`chart-${row.currency}`}>
                  <p className="text-[11px] font-bold text-slate-500 mb-1">{row.currency} Sales Values</p>
                  <InteractiveGroupedBarChart
                    height={165}
                    allowDecimals
                    valueFormatter={(v) => formatCurrency(v, row.currency)}
                    data={[
                      {
                        name: row.currency,
                        pipelineValue: row.pipelineValue,
                        weightedValue: row.weightedValue,
                        wonValue: row.wonValue,
                      },
                    ]}
                    series={[
                      { key: 'pipelineValue', label: 'Active Sales', color: '#3B82F6' },
                      { key: 'weightedValue', label: 'Expected Sales', color: '#6366F1' },
                      { key: 'wonValue', label: 'Completed', color: '#10B981' },
                    ]}
                  />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Sales Value Matrix by Currency"
        subtitle="Values are strictly separated by currency and never summed across different currencies."
      >
        {currencyTotals.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="No sales recorded yet"
            description="Add a sale or convert an accepted proposal to see live totals."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Currency</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Active Sales</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Active Sales Value</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Expected Sales Value</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Scheduled Close Value</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Completed Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currencyTotals.map((row) => (
                  <tr key={row.currency}>
                    <td className="px-3 py-2.5 font-bold text-slate-900">{row.currency}</td>
                    <td className="px-3 py-2.5 text-right">{row.activeCount}</td>
                    <td className="px-3 py-2.5 text-right font-medium">{formatCurrency(row.pipelineValue, row.currency)}</td>
                    <td className="px-3 py-2.5 text-right text-indigo-700 font-semibold">{formatCurrency(row.weightedValue, row.currency)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(row.expectedClosingValue, row.currency)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">{formatCurrency(row.wonValue, row.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Sales Representative Performance">
          {byOwner.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No sales performance data yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Sales Representative</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Currency</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Sales</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Completed</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Completed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byOwner.map((r, i) => (
                    <tr key={`${r.ownerId}-${r.currency}-${i}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                      <td className="px-3 py-2 text-slate-500">{r.currency}</td>
                      <td className="px-3 py-2 text-right">{r.totalDeals}</td>
                      <td className="px-3 py-2 text-right">{r.wonDeals}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700">{formatCurrency(r.wonValue, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Website Performance">
          {byWebsite.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No website sales data yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Website</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Currency</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Sales</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Completed</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Active Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byWebsite.map((r, i) => (
                    <tr key={`${r.websiteId}-${r.currency}-${i}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                      <td className="px-3 py-2 text-slate-500">{r.currency}</td>
                      <td className="px-3 py-2 text-right">{r.totalDeals}</td>
                      <td className="px-3 py-2 text-right">{r.wonDeals}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatCurrency(r.pipelineValue, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
