import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Receipt, RotateCcw, MessageSquarePlus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { Modal } from '../../../components/modals/Modal';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatDate, formatDateTime, extractErrorMessage } from '../../../utils/format';
import { formatSaleStage, formatInvoiceStatus } from '../../../utils/labels';

export function DealDetailPage({ basePath, invoicesBasePath }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();

  const canCreateInvoice = hasPermission('invoices.create');
  const canReopen = hasPermission('deals.reopen');
  const canAssign = hasPermission('deals.assign');

  const [data, setData] = useState(null);
  const [stages, setStages] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [note, setNote] = useState('');
  const [lostModal, setLostModal] = useState({ open: false, stageId: '', reason: '' });
  const [reopenModal, setReopenModal] = useState({ open: false, stageId: '', reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dealRes, stageRes] = await Promise.all([
        apiClient.get(`/deals/${id}`),
        apiClient.get('/deals/stages'),
      ]);
      setData(dealRes.data.data);
      setStages(stageRes.data.data?.items || []);
      if (canAssign) {
        const uRes = await apiClient.get('/users?limit=100').catch(() => null);
        setUsers(uRes?.data?.data?.items || uRes?.data?.data?.users || []);
      }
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
  }, [id, basePath, navigate, toast, canAssign]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStageChange = async (stageId, lostReason = '') => {
    const target = stages.find((s) => s._id === stageId);
    if (!target) return;
    if (target.isLost && !lostReason) {
      setLostModal({ open: true, stageId, reason: '' });
      return;
    }
    setBusy(true);
    try {
      await apiClient.post(`/deals/${id}/stage`, { stageId, lostReason: lostReason || undefined });
      toast.success(`Moved to ${formatSaleStage(target)}`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!reopenModal.stageId || reopenModal.reason.trim().length < 3) {
      return toast.error('Select a stage and provide a reason');
    }
    setBusy(true);
    try {
      await apiClient.post(`/deals/${id}/reopen`, { stageId: reopenModal.stageId, reason: reopenModal.reason.trim() });
      toast.success('Sale reopened');
      setReopenModal({ open: false, stageId: '', reason: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await apiClient.post(`/deals/${id}/notes`, { summary: note.trim(), action: 'negotiation_note' });
      setNote('');
      toast.success('Note added');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (ownerId) => {
    if (!ownerId) return;
    setBusy(true);
    try {
      await apiClient.post(`/deals/${id}/assign`, { ownerId });
      toast.success('Sales representative updated');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.deal) return null;

  const { deal, activities = [], invoiceSummary = null } = data;
  const isTerminal = Boolean(deal.stageId?.isWon || deal.stageId?.isLost);
  const activeStages = stages.filter((s) => !s.isWon && !s.isLost);

  return (
    <div className="space-y-6">
      <PageHeader
        stacked
        breadcrumb={
          <Link to={basePath} className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-medium whitespace-nowrap">
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> Back to Sales
          </Link>
        }
        title={`${deal.dealNumber} — ${deal.title}`}
        description={`Website: ${deal.websiteId?.name || '—'} · Sales Representative: ${deal.ownerId?.name || '—'}`}
        actions={
          <>
            {isTerminal && canReopen && (
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setReopenModal({ open: true, stageId: activeStages[0]?._id || '', reason: '' })}>
                Reopen Sale
              </Button>
            )}
            {canCreateInvoice && !deal.stageId?.isLost && (
              <Button size="sm" icon={Receipt} onClick={() => navigate(`${invoicesBasePath}/new?dealId=${deal._id}`)}>
                Create Invoice
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <SectionCard title="Sale Details">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-slate-400">Sale Value</p>
                <p className="text-base font-bold text-slate-900 mt-0.5">{formatCurrency(deal.value, deal.currency)}</p>
              </div>
              <div>
                <p className="text-slate-400">Expected Sales Value</p>
                <p className="text-base font-bold text-indigo-700 mt-0.5">{formatCurrency(deal.weightedValue, deal.currency)}</p>
              </div>
              <div>
                <p className="text-slate-400">Chance of Closing</p>
                <p className="text-base font-bold text-slate-900 mt-0.5">{deal.probability}%</p>
              </div>
              <div>
                <p className="text-slate-400">Expected Close</p>
                <p className="text-sm font-semibold text-slate-800 mt-1">{formatDate(deal.expectedCloseDate)}</p>
              </div>
            </div>

            {deal.lostReason && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                <strong>Not Converted Reason:</strong> {deal.lostReason}
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-semibold text-slate-600 mb-1">Competitor</p>
                <p className="text-slate-800">{deal.competitor || '—'}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-600 mb-1">Source</p>
                <p className="text-slate-800 capitalize">{String(deal.source || '').replace(/_/g, ' ')}</p>
              </div>
            </div>

            {deal.negotiationNotes && (
              <div className="mt-4 text-xs">
                <p className="font-semibold text-slate-600 mb-1">Negotiation Notes</p>
                <p className="text-slate-700 whitespace-pre-wrap">{deal.negotiationNotes}</p>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Activity Timeline">
            <form onSubmit={handleAddNote} className="flex gap-2 mb-4">
              <input
                type="text"
                placeholder="Add a negotiation or follow-up note..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <Button type="submit" size="sm" icon={MessageSquarePlus} loading={busy}>Add</Button>
            </form>
            <ul className="space-y-2.5 text-xs">
              {activities.map((a) => (
                <li key={a._id} className="border-l-2 border-indigo-200 pl-3 py-1">
                  <p className="font-medium text-slate-900">{a.summary}</p>
                  <p className="text-slate-400">{a.actorName} · {formatDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="Sales Stage & Assignment">
            <div className="space-y-4">
              {isTerminal ? (
                <div className="rounded-lg bg-slate-100 p-3 text-xs text-slate-700">
                  Current Stage: <strong>{formatSaleStage(deal.stageId || deal.stageSlug)}</strong>. Use <em>Reopen Sale</em> to move it back into active sales.
                </div>
              ) : (
                <Select
                  label="Change Sales Stage"
                  value={deal.stageId?._id || ''}
                  onChange={(e) => handleStageChange(e.target.value)}
                  options={stages.map((s) => ({ value: s._id, label: `${formatSaleStage(s)} (${s.probability}%)` }))}
                />
              )}

              {canAssign && users.length > 0 && (
                <Select
                  label="Sales Representative"
                  value={deal.ownerId?._id || ''}
                  onChange={(e) => handleAssign(e.target.value)}
                  options={users.map((u) => ({ value: u._id, label: `${u.name} (${u.role})` }))}
                />
              )}
            </div>
          </SectionCard>

          {invoiceSummary && (
            <SectionCard title="Billing Summary" subtitle="Total sale value vs invoiced and remaining uninvoiced amounts.">
              <div className="grid grid-cols-3 gap-3 text-xs mb-3">
                <div>
                  <p className="text-slate-400">Total Sale</p>
                  <p className="font-bold text-slate-900">{formatCurrency(invoiceSummary.saleValue, invoiceSummary.currency)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Invoiced</p>
                  <p className="font-bold text-indigo-700">{formatCurrency(invoiceSummary.totalInvoiced, invoiceSummary.currency)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Remaining</p>
                  <p className="font-bold text-emerald-700">{formatCurrency(invoiceSummary.remainingUninvoiced, invoiceSummary.currency)}</p>
                </div>
              </div>
              {invoiceSummary.invoices.length > 0 && (
                <ul className="divide-y divide-slate-100 text-xs">
                  {invoiceSummary.invoices.map((inv) => (
                    <li key={inv._id} className="py-1.5 flex items-center justify-between gap-2">
                      <Link to={`${invoicesBasePath}/${inv._id}`} className="font-semibold text-indigo-600 hover:underline">
                        {inv.invoiceNumber}
                      </Link>
                      <span className="text-slate-600">{formatCurrency(inv.grandTotal, inv.currency)} · {formatInvoiceStatus(inv.status)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}

          <SectionCard title="Linked Records">
            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between">
                <span>Customer</span>
                {deal.clientId?._id ? (
                  <span className="font-medium">{deal.clientId.name}</span>
                ) : (
                  <span className="font-medium">—</span>
                )}
              </div>
              <div className="flex justify-between"><span>Lead</span><span className="font-medium">{deal.leadId?.name || '—'}</span></div>
              <div className="flex justify-between"><span>Proposal</span><span className="font-medium">{deal.proposalId?.proposalNumber || '—'}</span></div>
              <div className="flex justify-between"><span>Quotation</span><span className="font-medium">{deal.quotationId?.quotationNumber || '—'}</span></div>
            </div>
          </SectionCard>
        </div>
      </div>

      <Modal
        open={lostModal.open}
        onClose={() => setLostModal({ open: false, stageId: '', reason: '' })}
        title="Mark as Not Converted"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLostModal({ open: false, stageId: '', reason: '' })}>Cancel</Button>
            <Button variant="danger" loading={busy} onClick={() => {
              if (!lostModal.reason.trim()) return toast.error('Please provide a reason');
              handleStageChange(lostModal.stageId, lostModal.reason.trim());
              setLostModal({ open: false, stageId: '', reason: '' });
            }}>Mark as Not Converted</Button>
          </>
        }
      >
        <Textarea label="Reason" required rows={3} value={lostModal.reason} onChange={(e) => setLostModal((m) => ({ ...m, reason: e.target.value }))} />
      </Modal>

      <Modal
        open={reopenModal.open}
        onClose={() => setReopenModal({ open: false, stageId: '', reason: '' })}
        title="Reopen Sale"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReopenModal({ open: false, stageId: '', reason: '' })}>Cancel</Button>
            <Button loading={busy} onClick={handleReopen}>Reopen Sale</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Target Active Stage"
            value={reopenModal.stageId}
            onChange={(e) => setReopenModal((m) => ({ ...m, stageId: e.target.value }))}
            options={activeStages.map((s) => ({ value: s._id, label: s.name }))}
          />
          <Textarea label="Reason for Reopening" required rows={3} value={reopenModal.reason} onChange={(e) => setReopenModal((m) => ({ ...m, reason: e.target.value }))} />
        </div>
      </Modal>
    </div>
  );
}
