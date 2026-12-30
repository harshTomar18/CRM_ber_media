import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, Globe, Building2, FileText, Briefcase, Receipt, CreditCard, History, UserPlus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ProposalStatusBadge } from '../../proposals/components/ProposalStatusBadge';
import { InvoiceStatusBadge } from '../../invoices/components/InvoiceStatusBadge';
import { formatCurrency, formatDate, formatDateTime, extractErrorMessage } from '../../../utils/format';
import { formatPaymentStatus, formatSaleStage } from '../../../utils/labels';

export function CustomerDetailPage({
  basePath,
  leadsBasePath,
  proposalsBasePath,
  dealsBasePath,
  invoicesBasePath,
  paymentsBasePath,
}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get(`/clients/${id}`);
      setData(res.data);
    } catch (err) {
      if (err?.response?.status === 403 || err?.response?.status === 404) {
        toast.error(extractErrorMessage(err));
        navigate(basePath, { replace: true });
        return;
      }
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, basePath, navigate, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.customer) return null;

  const {
    customer: c,
    permissions = {},
    leads = [],
    proposals = [],
    quotations = [],
    deals = [],
    invoices = [],
    payments = [],
    communications = [],
    timeline = [],
  } = data;

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Building2 },
    { id: 'leads', label: `Leads (${leads.length})`, icon: UserPlus },
    { id: 'proposals', label: `Proposals & Quotations (${proposals.length + quotations.length})`, icon: FileText },
    ...(permissions.canViewDeals ? [{ id: 'sales', label: `Sales (${deals.length})`, icon: Briefcase }] : []),
    ...(permissions.canViewInvoices ? [{ id: 'invoices', label: `Invoices (${invoices.length})`, icon: Receipt }] : []),
    ...(permissions.canViewPayments ? [{ id: 'payments', label: `Payments (${payments.length})`, icon: CreditCard }] : []),
    ...(permissions.canViewComm ? [{ id: 'emails', label: `Communication (${communications.length})`, icon: Mail }] : []),
    { id: 'timeline', label: `Activity (${timeline.length})`, icon: History },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        stacked
        breadcrumb={
          <Link to={basePath} className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-medium whitespace-nowrap">
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> Back to Customers
          </Link>
        }
        title={c.name}
        badge={<StatusBadge tone="green">Customer</StatusBadge>}
        description={`${c.companyName ? `${c.companyName} · ` : ''}Website: ${c.websiteId?.name || '—'} · Sales Representative: ${c.ownerId?.name || '—'}`}
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                active ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SectionCard title="Customer Details" className="lg:col-span-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="flex items-center gap-2"><Mail className="w-4 h-4 text-slate-400" /><span>{c.email || '—'}</span></div>
              <div className="flex items-center gap-2"><Phone className="w-4 h-4 text-slate-400" /><span>{c.phone || '—'}</span></div>
              <div className="flex items-center gap-2"><Globe className="w-4 h-4 text-slate-400" /><span>{c.websiteId?.name || '—'} ({c.websiteId?.domain || ''})</span></div>
              <div className="flex items-center gap-2"><Building2 className="w-4 h-4 text-slate-400" /><span>{c.companyName || '—'}</span></div>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div><p className="text-slate-400">Related Leads</p><p className="text-lg font-bold text-slate-900">{leads.length}</p></div>
              <div><p className="text-slate-400">Proposals</p><p className="text-lg font-bold text-slate-900">{proposals.length}</p></div>
              {permissions.canViewDeals && <div><p className="text-slate-400">Sales Records</p><p className="text-lg font-bold text-slate-900">{deals.length}</p></div>}
              {permissions.canViewInvoices && <div><p className="text-slate-400">Invoices</p><p className="text-lg font-bold text-slate-900">{invoices.length}</p></div>}
            </div>
          </SectionCard>

          <SectionCard title="Conversion Summary">
            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between"><span>Converted Date</span><span>{formatDate(c.convertedAt)}</span></div>
              <div className="flex justify-between"><span>Source</span><span className="capitalize">{String(c.conversionSource || '').replace(/_/g, ' ')}</span></div>
              <div className="flex justify-between"><span>Accepted Proposals</span><span className="font-semibold">{c.acceptedProposalIds?.length || 0}</span></div>
            </div>
          </SectionCard>
        </div>
      )}

      {tab === 'leads' && (
        <SectionCard title="Related Leads" subtitle="Original lead records are preserved after conversion.">
          {leads.length === 0 ? <p className="text-xs text-slate-500">No linked leads.</p> : (
            <ul className="divide-y divide-slate-100 text-xs">
              {leads.map((l) => (
                <li key={l._id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <Link to={`${leadsBasePath}/${l._id}`} className="font-bold text-indigo-600 hover:underline">{l.name}</Link>
                    <p className="text-slate-500">{l.email} · {l.phone || '—'}</p>
                  </div>
                  <StatusBadge color={l.stageId?.color || '#64748B'}>{l.stageId?.name || l.stageSlug}</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {tab === 'proposals' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SectionCard title="Proposals">
            {proposals.length === 0 ? <p className="text-xs text-slate-500">No proposals linked.</p> : (
              <ul className="divide-y divide-slate-100 text-xs">
                {proposals.map((p) => (
                  <li key={p._id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <Link to={`${proposalsBasePath}/${p._id}`} className="font-bold text-indigo-600 hover:underline">{p.proposalNumber} — {p.title}</Link>
                      <p className="text-slate-500">{formatCurrency(p.grandTotal, p.currency)} · {formatDate(p.createdAt)}</p>
                    </div>
                    <ProposalStatusBadge status={p.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
          <SectionCard title="Quotations">
            {quotations.length === 0 ? <p className="text-xs text-slate-500">No quotations linked.</p> : (
              <ul className="divide-y divide-slate-100 text-xs">
                {quotations.map((q) => (
                  <li key={q._id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{q.quotationNumber} — {q.title}</p>
                      <p className="text-slate-500">{formatCurrency(q.grandTotal, q.currency)} · {formatDate(q.createdAt)}</p>
                    </div>
                    <ProposalStatusBadge status={q.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      )}

      {tab === 'sales' && permissions.canViewDeals && (
        <SectionCard title="Sales Records">
          {deals.length === 0 ? <p className="text-xs text-slate-500">No sales linked yet.</p> : (
            <ul className="divide-y divide-slate-100 text-xs">
              {deals.map((d) => (
                <li key={d._id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <Link to={`${dealsBasePath}/${d._id}`} className="font-bold text-indigo-600 hover:underline">{d.dealNumber} — {d.title}</Link>
                    <p className="text-slate-500">{formatCurrency(d.value, d.currency)} · Rep: {d.ownerId?.name || '—'}</p>
                  </div>
                  <StatusBadge color={d.stageId?.color || '#6366F1'}>{formatSaleStage(d.stageId || d.stageSlug)}</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {tab === 'invoices' && permissions.canViewInvoices && (
        <SectionCard title="Invoices">
          {invoices.length === 0 ? <p className="text-xs text-slate-500">No invoices yet.</p> : (
            <ul className="divide-y divide-slate-100 text-xs">
              {invoices.map((inv) => (
                <li key={inv._id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <Link to={`${invoicesBasePath}/${inv._id}`} className="font-bold text-indigo-600 hover:underline">{inv.invoiceNumber}</Link>
                    <p className="text-slate-500">Total: {formatCurrency(inv.grandTotal, inv.currency)} · Balance: {formatCurrency(inv.balanceDue, inv.currency)}</p>
                  </div>
                  <InvoiceStatusBadge status={inv.status} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {tab === 'payments' && permissions.canViewPayments && (
        <SectionCard title="Payments">
          {payments.length === 0 ? <p className="text-xs text-slate-500">No payments yet.</p> : (
            <ul className="divide-y divide-slate-100 text-xs">
              {payments.map((p) => (
                <li key={p._id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <Link to={`${paymentsBasePath}/${p._id}`} className="font-bold text-indigo-600 hover:underline">{p.paymentNumber}</Link>
                    <p className="text-slate-500">{formatCurrency(p.amount, p.currency)} · {String(p.method).replace(/_/g, ' ')} · {formatDate(p.paymentDate)}</p>
                  </div>
                  <StatusBadge tone={p.status === 'completed' ? 'green' : p.status === 'pending_verification' ? 'amber' : 'slate'}>
                    {formatPaymentStatus(p.status)}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {tab === 'emails' && permissions.canViewComm && (
        <SectionCard title="Communication History">
          {communications.length === 0 ? <p className="text-xs text-slate-500">No emails sent yet.</p> : (
            <ul className="divide-y divide-slate-100 text-xs">
              {communications.map((m) => (
                <li key={m._id} className="py-2.5">
                  <div className="flex justify-between gap-2">
                    <p className="font-semibold text-slate-900">{m.subject}</p>
                    <span className="capitalize text-slate-500">{m.status}</span>
                  </div>
                  <p className="text-slate-500 mt-0.5">To: {m.recipient} · {formatDateTime(m.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {tab === 'timeline' && (
        <SectionCard title="Unified Activity Timeline">
          {timeline.length === 0 ? <p className="text-xs text-slate-500">No activity recorded yet.</p> : (
            <ul className="space-y-2.5 text-xs">
              {timeline.map((a) => (
                <li key={a.id} className="border-l-2 border-indigo-200 pl-3 py-1">
                  <p className="font-medium text-slate-900">{a.title}</p>
                  <p className="text-slate-400 uppercase text-[10px]">{a.type} · {a.actor} · {formatDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}
    </div>
  );
}
