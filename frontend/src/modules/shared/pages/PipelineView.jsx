import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { List, Kanban, GripVertical, ArrowRight, CheckSquare } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Modal } from '../../../components/modals/Modal';
import { Textarea } from '../../../components/ui/Textarea';
import { Button } from '../../../components/ui/Button';
import { Pagination } from '../../../components/tables/Pagination';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

const EMPTY_FILTERS = { search: '', websiteId: '', assignedTo: '', dateFrom: '', dateTo: '' };

export function PipelineView({ leadBasePath }) {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canFilterOwner = hasPermission('leads:assign');
  const { websites, users } = useFilterOptions({ websites: true, users: canFilterOwner });

  const [view, setView] = useState('list'); // Default: clean scalable List View
  const [stages, setStages] = useState([]);
  const [stageCounts, setStageCounts] = useState({});
  const [totalCount, setTotalCount] = useState(0);
  const [selectedStageId, setSelectedStageId] = useState('');

  // List state
  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkStageId, setBulkStageId] = useState('');
  const [rowBusyId, setRowBusyId] = useState('');

  // Board state (optional toggle)
  const [columns, setColumns] = useState([]);
  const [draggingLead, setDraggingLead] = useState(null);
  const [dragOverStageId, setDragOverStageId] = useState(null);

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [lostModal, setLostModal] = useState({ open: false, leadIds: [], stageId: '', reason: '' });
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const baseParams = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v) baseParams.set(k, v);
      });

      const listParams = new URLSearchParams(baseParams);
      listParams.set('page', String(page));
      listParams.set('limit', '25');
      if (selectedStageId) listParams.set('stageId', selectedStageId);

      const reqs = [
        apiClient.get(`/leads/pipeline?${baseParams.toString()}`),
        apiClient.get(`/leads?${listParams.toString()}`),
      ];
      const [pipeRes, listRes] = await Promise.all(reqs);

      const cols = pipeRes.data?.data?.columns || [];
      setColumns(cols);
      setStages(pipeRes.data?.data?.stages || cols.map((c) => c.stage));

      const countMap = {};
      let sum = 0;
      cols.forEach((c) => {
        countMap[String(c.stage._id)] = c.count;
        sum += c.count;
      });
      setStageCounts(countMap);
      setTotalCount(sum);

      setLeads(listRes.data?.data?.items || []);
      setPagination(listRes.data?.data?.pagination || null);
      setSelectedIds([]);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load lead stages'));
    } finally {
      setLoading(false);
    }
  }, [filters, page, selectedStageId]);

  useEffect(() => {
    const t = setTimeout(loadData, 150);
    return () => clearTimeout(t);
  }, [loadData]);

  const updateStageSingle = async (leadId, targetStage, lostReason = '') => {
    setRowBusyId(leadId);
    try {
      await apiClient.patch(`/leads/${leadId}/stage`, {
        stageId: targetStage._id,
        ...(lostReason ? { lostReason } : {}),
      });
      toast.success(`Moved to ${targetStage.name}`);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setRowBusyId('');
    }
  };

  const handleStageSelect = (lead, targetStageId) => {
    const targetStage = stages.find((s) => String(s._id) === String(targetStageId));
    if (!targetStage) return;
    if (String(lead.stageId?._id || lead.stageId) === String(targetStage._id)) return;
    if (targetStage.isLost) {
      setLostModal({ open: true, leadIds: [lead._id], stageId: targetStage._id, reason: '' });
      return;
    }
    updateStageSingle(lead._id, targetStage);
  };

  const handleBulkApply = async () => {
    if (selectedIds.length === 0 || !bulkStageId) return;
    const targetStage = stages.find((s) => String(s._id) === String(bulkStageId));
    if (!targetStage) return;
    if (targetStage.isLost) {
      setLostModal({ open: true, leadIds: [...selectedIds], stageId: targetStage._id, reason: '' });
      return;
    }
    setBusy(true);
    try {
      await Promise.all(
        selectedIds.map((id) => apiClient.patch(`/leads/${id}/stage`, { stageId: targetStage._id }))
      );
      toast.success(`Moved ${selectedIds.length} lead(s) to ${targetStage.name}`);
      setBulkStageId('');
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = (targetStage) => {
    setDragOverStageId(null);
    if (!draggingLead) return;
    const lead = draggingLead;
    setDraggingLead(null);
    if (String(lead.stageId?._id || lead.stageId) === String(targetStage._id)) return;
    if (targetStage.isLost) {
      setLostModal({ open: true, leadIds: [lead._id], stageId: targetStage._id, reason: '' });
      return;
    }
    updateStageSingle(lead._id, targetStage);
  };

  const submitLost = async () => {
    if (!lostModal.reason.trim()) {
      toast.error('Lost reason is required');
      return;
    }
    setBusy(true);
    try {
      await Promise.all(
        lostModal.leadIds.map((id) =>
          apiClient.patch(`/leads/${id}/stage`, {
            stageId: lostModal.stageId,
            lostReason: lostModal.reason.trim(),
          })
        )
      );
      toast.success(`Marked ${lostModal.leadIds.length} lead(s) as Lost`);
      setLostModal({ open: false, leadIds: [], stageId: '', reason: '' });
      setBulkStageId('');
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleAllOnPage = () => {
    if (selectedIds.length === leads.length) setSelectedIds([]);
    else setSelectedIds(leads.map((l) => l._id));
  };

  const toggleRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (loading && leads.length === 0 && columns.length === 0) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={loadData} />;

  const gridColsClass =
    columns.length <= 4
      ? 'lg:grid-cols-4'
      : columns.length === 5
      ? 'lg:grid-cols-5'
      : 'lg:grid-cols-3 xl:grid-cols-6';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lead Stages"
        description="Manage hundreds of leads easily — update stages directly from the row dropdown or bulk-select rows."
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                view === 'list' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setView('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                view === 'board' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Board
            </button>
          </div>
        }
      />

      {/* Quick Stage Count Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSelectedStageId('');
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
            selectedStageId === ''
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          All Leads <span className="opacity-75">({totalCount})</span>
        </button>
        {stages.map((st) => {
          const active = String(selectedStageId) === String(st._id);
          return (
            <button
              key={st._id}
              type="button"
              onClick={() => {
                setSelectedStageId(active ? '' : String(st._id));
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: active ? '#fff' : st.color }}
              />
              {st.name} <span className="opacity-75">({stageCounts[String(st._id)] || 0})</span>
            </button>
          );
        })}
      </div>

      <ListingFilterBar
        values={filters}
        onChange={(k, v) => {
          setFilters((f) => ({ ...f, [k]: v }));
          setPage(1);
        }}
        onClear={() => {
          setFilters(EMPTY_FILTERS);
          setSelectedStageId('');
          setPage(1);
        }}
        searchPlaceholder="Search lead name, email, phone, or source..."
        websites={websites}
        showOwner={canFilterOwner}
        ownerKey="assignedTo"
        users={users}
      />

      {websites.length === 0 && leadBasePath.startsWith('/admin') && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-amber-900">
            No websites are registered yet. Register a website first to capture leads into your stages.
          </p>
          <Button size="sm" onClick={() => navigate('/admin/websites?create=true')}>
            Go to Websites
          </Button>
        </div>
      )}

      {/* Bulk Stage Action Bar */}
      {view === 'list' && selectedIds.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-900">
            <CheckSquare className="w-4 h-4 text-indigo-600" />
            {selectedIds.length} lead(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Bulk target stage"
              value={bulkStageId}
              onChange={(e) => setBulkStageId(e.target.value)}
              className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Move selected to…</option>
              {stages.map((s) => (
                <option key={s._id} value={String(s._id)}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button size="sm" loading={busy} disabled={!bulkStageId} onClick={handleBulkApply}>
              Update Stage
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {view === 'list' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {leads.length === 0 ? (
            <EmptyState
              title="No leads found"
              description="Try changing your stage tab or filters."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={leads.length > 0 && selectedIds.length === leads.length}
                          onChange={toggleAllOnPage}
                          aria-label="Select all leads on page"
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-600">Lead</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-600">Website</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-600">Owner</th>
                      <th className="px-4 py-3 text-right font-semibold text-slate-600">Value</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-600">Date</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-600 w-44">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leads.map((lead) => {
                      const currentStageId = String(lead.stageId?._id || lead.stageId || '');
                      const currentColor = lead.stageId?.color || '#64748B';
                      const isRowBusy = rowBusyId === lead._id;
                      return (
                        <tr
                          key={lead._id}
                          className={`hover:bg-slate-50 transition-colors ${selectedIds.includes(lead._id) ? 'bg-indigo-50/40' : ''}`}
                        >
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(lead._id)}
                              onChange={() => toggleRow(lead._id)}
                              aria-label={`Select ${lead.name}`}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => navigate(`${leadBasePath}/${lead._id}`)}
                              className="text-left group cursor-pointer"
                            >
                              <p className="font-bold text-indigo-600 group-hover:underline">{lead.name}</p>
                              <p className="text-[11px] text-slate-400">
                                {[lead.phone, lead.email].filter(Boolean).join(' · ') || '—'}
                              </p>
                            </button>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">{lead.websiteId?.name || '—'}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                            {lead.assignedTo?.name || <span className="text-amber-700 font-medium">Unassigned</span>}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right font-semibold text-slate-900">
                            {formatCurrency(lead.dealValue)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-500">{formatDate(lead.createdAt)}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: currentColor }}
                              />
                              <select
                                aria-label={`Stage for ${lead.name}`}
                                value={currentStageId}
                                disabled={isRowBusy}
                                onChange={(e) => handleStageSelect(lead, e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 cursor-pointer"
                              >
                                {stages.map((s) => (
                                  <option key={s._id} value={String(s._id)}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPageChange={setPage} />
            </>
          )}
        </div>
      ) : (
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${gridColsClass} gap-3`}>
          {columns.map(({ stage, count, totalValue, leads: colLeads }) => {
            const isOver = dragOverStageId === stage._id;
            return (
              <div
                key={stage._id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStageId !== stage._id) setDragOverStageId(stage._id);
                }}
                onDragLeave={() => {
                  if (dragOverStageId === stage._id) setDragOverStageId(null);
                }}
                onDrop={() => handleDrop(stage)}
                className={`rounded-xl border flex flex-col min-h-[260px] max-h-[72vh] transition-all ${
                  isOver
                    ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-200'
                    : 'border-slate-200 bg-slate-100/70'
                }`}
              >
                <div className="px-3 py-2.5 border-b border-slate-200 bg-white rounded-t-xl">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 truncate">{stage.name}</h3>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                      {count}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500">{formatCurrency(totalValue)}</p>
                </div>

                <div className="p-2 space-y-2 overflow-y-auto flex-1">
                  {colLeads.map((lead) => (
                    <div
                      key={lead._id}
                      draggable
                      onDragStart={() => setDraggingLead(lead)}
                      onDragEnd={() => {
                        setDraggingLead(null);
                        setDragOverStageId(null);
                      }}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs hover:border-indigo-300 cursor-grab active:cursor-grabbing transition-all space-y-2"
                    >
                      <div
                        onClick={() => navigate(`${leadBasePath}/${lead._id}`)}
                        className="flex items-start justify-between gap-1.5 cursor-pointer group"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 truncate">
                            {lead.name}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{lead.websiteId?.name || '—'}</p>
                        </div>
                        <GripVertical className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5" />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-900">{formatCurrency(lead.dealValue)}</span>
                        <span className="text-slate-500 truncate">{lead.assignedTo?.name || 'Unassigned'}</span>
                      </div>
                      <div className="pt-1.5 border-t border-slate-100 flex items-center gap-1">
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <select
                          aria-label={`Move ${lead.name} to stage`}
                          value={String(stage._id)}
                          onChange={(e) => handleStageSelect(lead, e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                        >
                          {stages.map((s) => (
                            <option key={s._id} value={String(s._id)}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                  {colLeads.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-[11px] text-slate-400">
                      {isOver ? 'Release to move here' : 'Drop lead here'}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={lostModal.open}
        onClose={() => setLostModal({ open: false, leadIds: [], stageId: '', reason: '' })}
        title={`Mark ${lostModal.leadIds.length} Lead(s) as Lost`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLostModal({ open: false, leadIds: [], stageId: '', reason: '' })}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={submitLost}>
              Mark as Lost
            </Button>
          </>
        }
      >
        <Textarea
          label="Why was this lead lost?"
          required
          rows={3}
          value={lostModal.reason}
          onChange={(e) => setLostModal((m) => ({ ...m, reason: e.target.value }))}
          placeholder="Provide a reason..."
        />
      </Modal>
    </div>
  );
}
