import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, TrendingUp, DollarSign, CalendarClock, UserX, ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard, SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import {
  InteractiveComposedChart,
  InteractiveColumnTrendChart,
  InteractiveGroupedBarChart,
  InteractiveHorizontalBarChart,
  InteractiveDonutChart,
} from '../../../components/charts/InteractiveCharts';
import { DataTable } from '../../../components/tables/DataTable';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function AdminDashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [primaryChartView, setPrimaryChartView] = useState('value');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get('/reports/dashboard');
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard metrics'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const { metrics, charts, recentLeads } = data;
  const hasSalesperson = (metrics.assignableUserCount || 0) > 0;
  const hasWebsite = (metrics.websiteCount || 0) > 0;
  const hasLead = (metrics.totalLeads || 0) > 0;
  const showChecklist = !hasSalesperson || !hasWebsite || !hasLead;

  const setupSteps = [
    { label: 'Administrator account created', done: true, hint: 'Completed', onClick: null },
    {
      label: 'Create at least one Salesperson',
      done: hasSalesperson,
      hint: `${metrics.assignableUserCount || 0} active`,
      onClick: () => navigate('/admin/users?create=true'),
    },
    {
      label: 'Register your first Website',
      done: hasWebsite,
      hint: `${metrics.websiteCount || 0} active`,
      onClick: () => {
        if (!hasSalesperson) {
          toast.error('Please create at least one active salesperson before registering a website.');
          navigate('/admin/users?create=true');
          return;
        }
        navigate('/admin/websites?create=true');
      },
    },
    {
      label: 'Connect website API or add first Lead',
      done: hasLead,
      hint: `${metrics.totalLeads || 0} lead(s)`,
      onClick: () => {
        if (!hasSalesperson) {
          toast.error('Please create a salesperson first.');
          navigate('/admin/users?create=true');
          return;
        }
        if (!hasWebsite) {
          toast.error('Please register a website before capturing leads.');
          navigate('/admin/websites?create=true');
          return;
        }
        navigate('/admin/integrations');
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Admin Dashboard"
        description="Live metrics aggregated directly from your registered websites and sales records."
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              if (!hasSalesperson) {
                toast.error('Create at least one active salesperson before managing websites.');
                navigate('/admin/users?create=true');
                return;
              }
              navigate('/admin/websites');
            }}
          >
            Manage Websites
          </Button>
        }
      />

      {showChecklist && (
        <SectionCard
          title="Setup Flow Checklist"
          subtitle="Complete these steps in order to start capturing and assigning website leads."
          className="mb-6 border-indigo-200 bg-indigo-50/30"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {setupSteps.map((step, idx) => (
              <button
                key={step.label}
                type="button"
                disabled={!step.onClick}
                onClick={step.onClick || undefined}
                className={`text-left rounded-xl border p-3.5 transition-all ${
                  step.done
                    ? 'border-emerald-200 bg-white'
                    : 'border-slate-200 bg-white hover:border-indigo-400 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">STEP {idx + 1}</span>
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-900 leading-snug">{step.label}</p>
                <p className="mt-1 text-[11px] text-slate-500">{step.hint}</p>
              </button>
            ))}
          </div>
        </SectionCard>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total Leads"
          value={metrics.totalLeads}
          helper={`${metrics.websiteCount} active website(s)`}
          icon={Users}
          tone="indigo"
          onClick={() => navigate('/admin/leads')}
        />
        <StatCard
          label="Conversion Rate"
          value={`${metrics.conversionRate}%`}
          helper={`${metrics.wonLeads} won · ${metrics.lostLeads} lost`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          label="Won Revenue"
          value={formatCurrency(metrics.revenue)}
          helper={`Pipeline: ${formatCurrency(metrics.pipelineValue)}`}
          icon={DollarSign}
          tone="blue"
        />
        <StatCard
          label="Unassigned Leads"
          value={metrics.unassignedLeads}
          helper={`${metrics.followUpsDue} follow-up(s) due`}
          icon={metrics.unassignedLeads > 0 ? UserX : CalendarClock}
          tone={metrics.unassignedLeads > 0 ? 'amber' : 'slate'}
          onClick={() => navigate('/admin/leads?assignedTo=unassigned')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <SectionCard
          title={primaryChartView === 'value' ? 'Stage Value & Lead Count' : '14-Day Lead Volume'}
          subtitle={
            primaryChartView === 'value'
              ? 'Total deal value (bars) vs lead count (line) by stage'
              : 'Daily incoming leads across the past 14 days'
          }
          action={
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setPrimaryChartView('value')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  primaryChartView === 'value'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Stage Value
              </button>
              <button
                type="button"
                onClick={() => setPrimaryChartView('trend')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  primaryChartView === 'trend'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                14-Day Bars
              </button>
            </div>
          }
        >
          {primaryChartView === 'value' ? (
            <InteractiveComposedChart
              data={charts.byStage}
              xKey="name"
              barKey="totalValue"
              barLabel="Stage Value"
              colorKey="color"
              lineKey="count"
              lineLabel="Leads"
              lineColor="#10B981"
              height={288}
              barValueFormatter={(v) => formatCurrency(v)}
              emptyTitle="No stage value data yet"
            />
          ) : (
            <InteractiveColumnTrendChart
              data={charts.dailyTrend}
              xKey="date"
              yKey="count"
              label="Incoming Leads"
              color="#4F46E5"
              fillDays={14}
              height={288}
              emptyTitle="No lead activity in the last 14 days"
            />
          )}
        </SectionCard>

        <SectionCard title="Pipeline Stage Matrix" subtitle="Lead count across every active stage">
          <InteractiveHorizontalBarChart
            data={charts.byStage}
            labelKey="name"
            valueKey="count"
            colorKey="color"
            emptyTitle="No pipeline stage data yet"
          />
        </SectionCard>

        <SectionCard title="Leads by Website" subtitle="Total vs Won leads per registered domain">
          <InteractiveGroupedBarChart
            data={charts.byWebsite}
            xKey="name"
            series={[
              { key: 'count', label: 'Total Leads', color: '#4F46E5' },
              { key: 'wonCount', label: 'Won', color: '#10B981' },
            ]}
            emptyTitle="No website leads yet"
            emptyDescription="Register a website and submit a lead via API or manually to see stats."
          />
        </SectionCard>

        <SectionCard title="Leads by Salesperson" subtitle="Total, Won, and Lost comparison by owner">
          <InteractiveGroupedBarChart
            data={charts.bySalesperson}
            xKey="name"
            series={[
              { key: 'count', label: 'Assigned', color: '#3B82F6' },
              { key: 'wonCount', label: 'Won', color: '#10B981' },
              { key: 'lostCount', label: 'Lost', color: '#F43F5E' },
            ]}
            emptyTitle="No assigned leads yet"
          />
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <SectionCard title="Lead Source Mix" subtitle="Acquisition channel breakdown">
          <InteractiveDonutChart
            height={190}
            data={(charts.bySource || []).map((s) => ({ name: s.source, value: s.count }))}
            centerLabel="Leads"
            emptyTitle="No source data yet"
          />
        </SectionCard>

        <SectionCard title="Website Conversion Matrix" subtitle="Live conversion & revenue per website" className="lg:col-span-2" bodyClassName="p-0">
          <DataTable
            rows={charts.byWebsite || []}
            rowKey="websiteId"
            emptyTitle="No website metrics yet"
            columns={[
              { key: 'name', label: 'Website', render: (w) => <span className="font-semibold text-slate-900">{w.name}</span> },
              { key: 'count', label: 'Leads' },
              { key: 'wonCount', label: 'Won' },
              { key: 'conversionRate', label: 'Conv. %', render: (w) => <StatusBadge tone={w.conversionRate >= 30 ? 'green' : 'slate'}>{w.conversionRate}%</StatusBadge> },
              { key: 'revenue', label: 'Won Value', render: (w) => <span className="font-semibold text-emerald-700">{formatCurrency(w.revenue)}</span> },
            ]}
          />
        </SectionCard>
      </div>

      <SectionCard
        className="mb-6"
        title="Salesperson Conversion Matrix"
        subtitle="Live leads, active pipeline, conversion & revenue per salesperson (click a row to view leads)"
        action={
          <Button size="sm" variant="ghost" onClick={() => navigate('/admin/reports')}>
            Full report <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        }
        bodyClassName="p-0"
      >
        <DataTable
          rows={charts.bySalesperson || []}
          rowKey="rowKey"
          onRowClick={(u) => navigate(`/admin/leads?assignedTo=${u.userId || 'unassigned'}`)}
          emptyTitle="No salesperson metrics yet"
          emptyDescription="Create a salesperson and assign or receive leads to track performance."
          columns={[
            {
              key: 'name',
              label: 'Salesperson',
              render: (u) =>
                u.userId ? (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{u.name}</span>
                      {u.isActive === false && <StatusBadge tone="rose">Inactive</StatusBadge>}
                    </div>
                    <p className="text-xs text-slate-500">
                      {u.role ? u.role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—'}
                      {u.email ? ` · ${u.email}` : ''}
                    </p>
                  </div>
                ) : (
                  <StatusBadge tone="amber">Unassigned</StatusBadge>
                ),
            },
            { key: 'count', label: 'Leads', render: (u) => <span className="font-semibold text-slate-900">{u.count}</span> },
            { key: 'activeCount', label: 'In Progress', render: (u) => <span className="text-slate-700">{u.activeCount ?? Math.max(0, u.count - u.wonCount - u.lostCount)}</span> },
            { key: 'wonCount', label: 'Won', render: (u) => <span className="font-medium text-emerald-700">{u.wonCount}</span> },
            { key: 'lostCount', label: 'Lost', render: (u) => <span className="font-medium text-rose-600">{u.lostCount}</span> },
            {
              key: 'conversionRate',
              label: 'Conv. %',
              render: (u) => (
                <StatusBadge tone={u.conversionRate >= 30 ? 'green' : u.conversionRate > 0 ? 'amber' : 'slate'}>
                  {u.conversionRate}%
                </StatusBadge>
              ),
            },
            { key: 'pipelineValue', label: 'Open Value', render: (u) => <span className="text-slate-700">{formatCurrency(u.pipelineValue || 0)}</span> },
            { key: 'revenue', label: 'Won Value', render: (u) => <span className="font-semibold text-emerald-700">{formatCurrency(u.revenue || 0)}</span> },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Recent Leads"
        action={
          <Button size="sm" variant="ghost" onClick={() => navigate('/admin/leads')}>
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        }
        bodyClassName="p-0"
      >
        <DataTable
          rows={recentLeads}
          onRowClick={(row) => navigate(`/admin/leads/${row._id}`)}
          emptyTitle="No leads received yet"
          emptyDescription="Incoming website leads and manual entries will appear here."
          columns={[
            { key: 'name', label: 'Lead', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
            { key: 'owner', label: 'Owner', render: (r) => r.assignedTo?.name || <StatusBadge tone="amber">Unassigned</StatusBadge> },
            {
              key: 'stage',
              label: 'Stage',
              render: (r) => (
                <StatusBadge color={r.stageId?.color || '#64748B'}>
                  {r.stageId?.name || r.stageSlug}
                </StatusBadge>
              ),
            },
            { key: 'createdAt', label: 'Created', render: (r) => <span className="text-xs text-slate-500">{formatDate(r.createdAt)}</span> },
          ]}
        />
      </SectionCard>
    </div>
  );
}
