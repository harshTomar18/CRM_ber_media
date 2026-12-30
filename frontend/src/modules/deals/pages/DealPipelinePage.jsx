import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Kanban, List, Settings2 } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { Modal } from '../../../components/modals/Modal';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { CURRENCY_OPTIONS, CURRENCY_SHORT_OPTIONS } from '../../../constants/currencies';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';
import { formatSaleStage } from '../../../utils/labels';

export function DealPipelinePage({ basePath, defaultView = 'kanban' }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canCreate = hasPermission('deals.create');
  const canManageStages = hasPermission('deals.manage_stages');

  const [view, setView] = useState(defaultView);
  const [stages, setStages] = useState([]);
  const [deals, setDeals] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { users, canFilterOwner } = useFilterOptions({ websites: false, users: true });
  const [filters, setFilters] = useState({ search: '', websiteId: '', ownerId: '', currency: '', dateFrom: '', dateTo: '' });
  const [dragDealId, setDragDealId] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    clientId: '',
    websiteId: '',
    value: '',
    currency: 'USD',
    expectedCloseDate: '',
    competitor: '',
    negotiationNotes: '',
  });

  const [lostModal, setLostModal] = useState({ open: false, dealId: '', stageId: '', reason: '' });
  const [stageModal, setStageModal] = useState({ open: false, name: '', probability: 30, color: '#6366F1' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '200' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });

      const [stageRes, dealRes, siteRes, clientRes] = await Promise.all([
        apiClient.get('/deals/stages'),
        apiClient.get(`/deals?${params.toString()}`),
        apiClient.get('/websites'),
        apiClient.get('/clients').catch(() => ({ data: { data: { items: [] } } })),
      ]);
      setStages(stageRes.data.data?.items || []);
      setDeals(dealRes.data.data?.items || []);
      setWebsites(siteRes.data.data?.items || siteRes.data.data?.websites || []);
      setClients(clientRes.data.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStageMove = async (dealId, targetStage, lostReason = '') => {
    if (targetStage.isLost && !lostReason) {
      setLostModal({ open: true, dealId, stageId: targetStage._id, reason: '' });
      return;
    }
    setBusy(true);
    try {
      await apiClient.post(`/deals/${dealId}/stage`, {
        stageId: targetStage._id,
        lostReason: lostReason || undefined,
      });
      toast.success(`Moved to ${formatSaleStage(targetStage)}`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDeal = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Sale title is required');
    if (!form.clientId && !form.websiteId) return toast.error('Select a customer or website');
    setBusy(true);
    try {
      const { data } = await apiClient.post('/deals', {
        ...form,
        clientId: form.clientId || null,
        websiteId: form.websiteId || null,
        value: Number(form.value) || 0,
        expectedCloseDate: form.expectedCloseDate || null,
      });
      toast.success(`Sale ${data.data.deal.dealNumber} added`);
      setCreateOpen(false);
      setForm({ title: '', clientId: '', websiteId: '', value: '', currency: 'USD', expectedCloseDate: '', competitor: '', negotiationNotes: '' });
      navigate(`${basePath}/${data.data.deal._id}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStage = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.post('/deals/stages', {
        name: stageModal.name,
        probability: Number(stageModal.probability),
        color: stageModal.color,
      });
      toast.success('Stage added');
      setStageModal({ open: false, name: '', probability: 30, color: '#6366F1' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStageProbChange = async (stage, probability) => {
    try {
      await apiClient.patch(`/deals/stages/${stage._id}`, { probability: Number(probability) });
      toast.success(`Updated ${stage.name} probability`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading && deals.length === 0) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={view === 'kanban' ? 'Sales Stages' : 'All Sales'}
        description={
          view === 'kanban'
            ? 'Drag and drop sales records between stages or switch to the list view.'
            : 'View, search, and manage all your sales records.'
        }
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setView('kanban')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${view === 'kanban' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                <Kanban className="w-3.5 h-3.5" /> Stages
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${view === 'list' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                <List className="w-3.5 h-3.5" /> All Sales
              </button>
            </div>
            {canManageStages && (
              <Button variant="secondary" icon={Settings2} onClick={() => setStageModal({ open: true, name: '', probability: 30, color: '#6366F1' })}>
                Manage Stages
              </Button>
            )}
            {canCreate && (
              <Button icon={Plus} onClick={() => setCreateOpen(true)}>
                Add Sale
              </Button>
            )}
          </>
        }
      />

      {/* Filters */}
      <ListingFilterBar
        values={filters}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => setFilters({ search: '', websiteId: '', ownerId: '', currency: '', dateFrom: '', dateTo: '' })}
        searchPlaceholder="Search by sale title, number, or customer..."
        websites={websites}
        showOwner={canFilterOwner}
        users={users}
        extraSelects={[
          {
            key: 'currency',
            placeholder: 'All Currencies',
            options: CURRENCY_SHORT_OPTIONS,
          },
        ]}
      />

      {view === 'kanban' ? (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-max">
            {stages.map((stage) => {
              const colDeals = deals.filter((d) => d.stageSlug === stage.slug);
              return (
                <div
                  key={stage._id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragDealId) {
                      const d = deals.find((item) => item._id === dragDealId);
                      if (d && d.stageSlug !== stage.slug) handleStageMove(dragDealId, stage);
                      setDragDealId(null);
                    }
                  }}
                  className="w-72 shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col max-h-[72vh]"
                >
                  <div className="p-3 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                      <h3 className="text-xs font-bold text-slate-800 truncate">{formatSaleStage(stage)}</h3>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                        {colDeals.length}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium">{stage.probability}%</span>
                  </div>
                  <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                    {colDeals.length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-6">No sales records</p>
                    ) : (
                      colDeals.map((d) => (
                        <div
                          key={d._id}
                          draggable={!stage.isWon && !stage.isLost}
                          onDragStart={() => setDragDealId(d._id)}
                          className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs hover:border-indigo-300 transition cursor-grab active:cursor-grabbing"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link to={`${basePath}/${d._id}`} className="text-xs font-bold text-slate-900 hover:text-indigo-600 leading-snug">
                              {d.title}
                            </Link>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5">{d.dealNumber} · {d.clientId?.name || d.websiteId?.name || '—'}</p>
                          <div className="mt-2.5 flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-900">{formatCurrency(d.value, d.currency)}</span>
                            <span className="text-[10px] text-indigo-600 font-medium">
                              Exp: {formatCurrency(d.weightedValue, d.currency)}
                            </span>
                          </div>
                          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                            <span className="truncate max-w-[120px]">{d.ownerId?.name || '—'}</span>
                            <span>{d.expectedCloseDate ? formatDate(d.expectedCloseDate) : 'No close date'}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : deals.length === 0 ? (
        <EmptyState title="No sales records found" description="Try adjusting your filters or add a new sale." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="min-w-full text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Sale</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Customer / Website</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Stage</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Value</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">Expected Sales Value</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Sales Representative</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Close Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deals.map((d) => (
                <tr key={d._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`${basePath}/${d._id}`} className="font-bold text-indigo-600 hover:underline">{d.title}</Link>
                    <p className="text-[10px] text-slate-400">{d.dealNumber}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-800">{d.clientId?.name || '—'}</p>
                    <p className="text-[10px] text-slate-400">{d.websiteId?.name || ''}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-800">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: d.stageId?.color || '#6366F1' }} />
                      {formatSaleStage(d.stageId || d.stageSlug)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{formatCurrency(d.value, d.currency)}</td>
                  <td className="px-4 py-3 text-right text-indigo-700">{formatCurrency(d.weightedValue, d.currency)}</td>
                  <td className="px-4 py-3 text-slate-700">{d.ownerId?.name || '—'}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(d.expectedCloseDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Sale Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Sale"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={handleCreateDeal}>Add Sale</Button>
          </>
        }
      >
        <form onSubmit={handleCreateDeal} className="space-y-3">
          <Input label="Sale Title" required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Customer (optional)"
              placeholder="Select existing customer..."
              value={form.clientId}
              onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}
              options={clients.map((c) => ({ value: c._id, label: c.name }))}
            />
            <Select
              label="Website"
              placeholder="Select website..."
              value={form.websiteId}
              onChange={(e) => setForm((f) => ({ ...f, websiteId: e.target.value }))}
              options={websites.map((w) => ({ value: w._id, label: w.name }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label="Value" type="number" step="0.01" required value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} />
            <Select
              label="Currency"
              value={form.currency}
              onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
              options={CURRENCY_OPTIONS}
            />
            <Input label="Expected Close Date" type="date" value={form.expectedCloseDate} onChange={(e) => setForm((f) => ({ ...f, expectedCloseDate: e.target.value }))} />
          </div>
          <Input label="Competitor (optional)" value={form.competitor} onChange={(e) => setForm((f) => ({ ...f, competitor: e.target.value }))} />
          <Textarea label="Negotiation Notes" rows={3} value={form.negotiationNotes} onChange={(e) => setForm((f) => ({ ...f, negotiationNotes: e.target.value }))} />
        </form>
      </Modal>

      {/* Not Converted Reason Modal */}
      <Modal
        open={lostModal.open}
        onClose={() => setLostModal({ open: false, dealId: '', stageId: '', reason: '' })}
        title="Mark as Not Converted"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLostModal({ open: false, dealId: '', stageId: '', reason: '' })}>Cancel</Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                if (!lostModal.reason.trim()) return toast.error('Please provide a reason');
                const stage = stages.find((s) => s._id === lostModal.stageId);
                await handleStageMove(lostModal.dealId, stage, lostModal.reason.trim());
                setLostModal({ open: false, dealId: '', stageId: '', reason: '' });
              }}
            >
              Mark as Not Converted
            </Button>
          </>
        }
      >
        <Textarea label="Reason" required rows={3} value={lostModal.reason} onChange={(e) => setLostModal((m) => ({ ...m, reason: e.target.value }))} />
      </Modal>

      {/* Manage Stages Modal */}
      <Modal
        open={stageModal.open}
        onClose={() => setStageModal({ open: false, name: '', probability: 30, color: '#6366F1' })}
        title="Manage Sales Stages"
      >
        <div className="space-y-4">
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {stages.map((s) => (
              <div key={s._id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="font-semibold">{formatSaleStage(s)}</span>
                  {s.isWon && <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">Completed</span>}
                  {s.isLost && <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">Not Converted</span>}
                </div>
                {!s.isWon && !s.isLost && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Prob %</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      defaultValue={s.probability}
                      onBlur={(e) => {
                        if (Number(e.target.value) !== s.probability) handleStageProbChange(s, e.target.value);
                      }}
                      className="w-16 rounded border border-slate-200 px-2 py-1 text-right"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={handleSaveStage} className="border-t border-slate-200 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <Input label="New Stage Name" required value={stageModal.name} onChange={(e) => setStageModal((m) => ({ ...m, name: e.target.value }))} />
            <Input label="Probability %" type="number" min={0} max={100} value={stageModal.probability} onChange={(e) => setStageModal((m) => ({ ...m, probability: e.target.value }))} />
            <Button type="submit" loading={busy}>Add Stage</Button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
