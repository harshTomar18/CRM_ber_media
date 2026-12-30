import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, Globe, Calendar, Paperclip, Send, Download, Trash2, Edit2 } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { StatusBadge } from '../../../components/ui/Badge';
import { Modal } from '../../../components/modals/Modal';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LeadCommunicationTab } from '../communication/LeadCommunicationTab';
import { formatCurrency, formatDateTime, extractErrorMessage } from '../../../utils/format';

export function LeadDetailView({ backPath }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();

  const canAssign = hasPermission('leads:assign');
  const canDelete = hasPermission('leads:delete');

  const [data, setData] = useState(null);
  const [stages, setStages] = useState([]);
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [noteType, setNoteType] = useState('note');
  const [noteContent, setNoteContent] = useState('');
  const [postingNote, setPostingNote] = useState(false);

  const [fuOpen, setFuOpen] = useState(false);
  const [fuForm, setFuForm] = useState({ type: 'call', title: '', dueAt: '', priority: 'medium', notes: '' });
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', source: '', dealValue: 0, message: '' });
  const [lostModal, setLostModal] = useState({ open: false, stageId: '', reason: '' });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const reqs = [apiClient.get(`/leads/${id}`), apiClient.get('/stages')];
      if (canAssign) reqs.push(apiClient.get('/users/assignable'));
      const [lRes, sRes, uRes] = await Promise.all(reqs);
      setData(lRes.data?.data);
      setStages(sRes.data?.data?.items || []);
      if (uRes) setAssignableUsers(uRes.data?.data?.items || []);
    } catch (err) {
      const status = err?.response?.status;
      const msg = extractErrorMessage(err, 'Failed to load lead');
      if (status === 403 || status === 404) {
        toast.error(status === 403 ? 'You do not have access to this lead.' : 'Lead not found.');
        navigate(backPath, { replace: true });
        return;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [id, canAssign, navigate, backPath, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStageChange = async (nextStageId) => {
    const stageObj = stages.find((s) => s._id === nextStageId);
    if (!stageObj) return;
    if (stageObj.isLost) {
      setLostModal({ open: true, stageId: nextStageId, reason: '' });
      return;
    }
    try {
      await apiClient.patch(`/leads/${id}/stage`, { stageId: nextStageId });
      toast.success(`Stage updated to ${stageObj.name}`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const confirmLost = async () => {
    if (!lostModal.reason.trim()) {
      toast.error('Please enter a lost reason');
      return;
    }
    setBusy(true);
    try {
      await apiClient.patch(`/leads/${id}/stage`, {
        stageId: lostModal.stageId,
        lostReason: lostModal.reason.trim(),
      });
      toast.success('Lead marked as Lost');
      setLostModal({ open: false, stageId: '', reason: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (nextUserId) => {
    try {
      await apiClient.patch(`/leads/${id}/assign`, {
        assignedTo: nextUserId || null,
        reason: 'Manual reassignment from lead profile',
      });
      toast.success('Lead ownership updated');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handlePostNote = async (e) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    setPostingNote(true);
    try {
      await apiClient.post(`/leads/${id}/activities`, { type: noteType, content: noteContent.trim() });
      setNoteContent('');
      toast.success('Activity logged');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setPostingNote(false);
    }
  };

  const handleUploadFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiClient.post(`/leads/${id}/files`, fd, { headers: { 'Content-Type': undefined } });
      toast.success('File uploaded');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
    e.target.value = '';
  };

  const handleDownloadFile = async (file) => {
    try {
      const res = await apiClient.get(`/leads/${id}/files/${file._id}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = file.originalName;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCreateFollowUp = async () => {
    setBusy(true);
    try {
      await apiClient.post('/followups', { ...fuForm, leadId: id });
      toast.success('Follow-up scheduled');
      setFuOpen(false);
      setFuForm({ type: 'call', title: '', dueAt: '', priority: 'medium', notes: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openEdit = () => {
    const l = data.lead;
    setEditForm({
      name: l.name || '',
      email: l.email || '',
      phone: l.phone || '',
      source: l.source || '',
      dealValue: l.dealValue || 0,
      message: l.message || '',
    });
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    setBusy(true);
    try {
      await apiClient.patch(`/leads/${id}`, { ...editForm, dealValue: Number(editForm.dealValue) || 0 });
      toast.success('Lead updated');
      setEditOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await apiClient.delete(`/leads/${id}`);
      toast.success('Lead deleted');
      navigate(backPath);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.lead) return null;

  const { lead, activities = [], assignmentHistory = [], stageHistory = [], followUps = [] } = data;

  return (
    <div>
      <PageHeader
        breadcrumb={
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700 font-medium cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to leads
          </button>
        }
        title={lead.name}
        description={`${lead.websiteId?.name || 'Website'} · Created ${formatDateTime(lead.createdAt)}`}
        actions={
          <>
            <Button variant="secondary" icon={Calendar} onClick={() => setFuOpen(true)}>
              Schedule Follow-up
            </Button>
            <Button variant="secondary" icon={Edit2} onClick={openEdit}>
              Edit
            </Button>
            {canDelete && (
              <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Overview & Controls */}
        <div className="space-y-6">
          <SectionCard title="Lead Details">
            <div className="space-y-4 text-sm">
              <div className="flex items-center gap-2.5 text-slate-700">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{lead.email || '—'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{lead.phone || '—'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700">
                <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{lead.websiteId?.name} ({lead.websiteId?.domain})</span>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3">
                <Select
                  label="Pipeline Stage"
                  value={lead.stageId?._id || ''}
                  onChange={(e) => handleStageChange(e.target.value)}
                  options={stages.map((s) => ({ value: s._id, label: s.name }))}
                />
                {lead.lostReason && (
                  <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                    <strong>Lost reason:</strong> {lead.lostReason}
                  </div>
                )}
                {canAssign ? (
                  <Select
                    label="Owner (manual override)"
                    placeholder="Unassigned"
                    value={lead.assignedTo?._id || ''}
                    onChange={(e) => handleAssign(e.target.value)}
                    options={assignableUsers.map((u) => ({ value: u._id, label: `${u.name} (${u.role})` }))}
                  />
                ) : (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1">Owner</p>
                    <p className="font-medium text-slate-900">{lead.assignedTo?.name || 'Unassigned'}</p>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <p className="text-xs text-slate-500">Deal Value</p>
                    <p className="text-base font-bold text-slate-900">{formatCurrency(lead.dealValue)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Source</p>
                    <StatusBadge tone="slate">{lead.source || 'unspecified'}</StatusBadge>
                  </div>
                </div>
                {lead.message && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-xs font-medium text-slate-500 mb-1">Inquiry Message</p>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap">{lead.message}</p>
                  </div>
                )}
                {(lead.formName || lead.pageUrl) && (
                  <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs">
                    {lead.formName && (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-slate-500 shrink-0">Form</span>
                        <span className="font-medium text-slate-800 text-right">{lead.formName}</span>
                      </div>
                    )}
                    {lead.pageUrl && (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-slate-500 shrink-0">Page</span>
                        <a
                          href={lead.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-indigo-600 hover:underline text-right break-all"
                        >
                          {lead.pageUrl}
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </SectionCard>

          {lead.metadata && Object.entries(lead.metadata).some(([, v]) => v !== null && v !== undefined && String(v).trim() !== '') && (
            <SectionCard title="Additional Form Details" subtitle="Booking, appointment & custom fields submitted by the visitor">
              <dl className="space-y-2.5 text-xs">
                {Object.entries(lead.metadata)
                  .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
                  .map(([key, value]) => {
                    const label = key
                      .replace(/([a-z])([A-Z])/g, '$1 $2')
                      .replace(/[_-]+/g, ' ')
                      .replace(/\b\w/g, (c) => c.toUpperCase());
                    const display =
                      typeof value === 'object' ? JSON.stringify(value) : String(value);
                    return (
                      <div key={key} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                        <dt className="text-slate-500 font-medium shrink-0">{label}</dt>
                        <dd className="text-slate-900 font-semibold text-right break-words max-w-[62%]">{display}</dd>
                      </div>
                    );
                  })}
              </dl>
            </SectionCard>
          )}

          {lead.utm && Object.values(lead.utm).some((v) => v && String(v).trim() !== '') && (
            <SectionCard title="Campaign / UTM Details">
              <dl className="space-y-2 text-xs">
                {Object.entries(lead.utm)
                  .filter(([, v]) => v && String(v).trim() !== '')
                  .map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 capitalize">UTM {k}</dt>
                      <dd className="font-medium text-slate-900 break-all">{String(v)}</dd>
                    </div>
                  ))}
              </dl>
            </SectionCard>
          )}

          <SectionCard
            title="Files"
            action={
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer">
                <Paperclip className="w-3.5 h-3.5" /> Attach
                <input type="file" className="hidden" onChange={handleUploadFile} />
              </label>
            }
          >
            {lead.files?.length ? (
              <ul className="space-y-2">
                {lead.files.map((f) => (
                  <li key={f._id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs">
                    <span className="truncate font-medium text-slate-700">{f.originalName}</span>
                    <button
                      type="button"
                      onClick={() => handleDownloadFile(f)}
                      className="text-indigo-600 hover:text-indigo-800 shrink-0 cursor-pointer"
                      aria-label={`Download ${f.originalName}`}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No files attached yet.</p>
            )}
          </SectionCard>

          <SectionCard title="Assignment History">
            {assignmentHistory.length ? (
              <ul className="space-y-3 text-xs">
                {assignmentHistory.map((h) => (
                  <li key={h._id} className="border-l-2 border-indigo-200 pl-3">
                    <p className="font-medium text-slate-800">
                      {h.fromUserId?.name || 'Unassigned'} → {h.toUserId?.name || 'Unassigned'}
                    </p>
                    <p className="text-slate-500">{h.assignmentType.replace('_', ' ')} · {formatDateTime(h.createdAt)}</p>
                    {h.reason && <p className="text-slate-500 mt-0.5">{h.reason}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No assignment records yet.</p>
            )}
          </SectionCard>
        </div>

        {/* Right: Communication Center, Activities, Follow-ups, Stage History */}
        <div className="lg:col-span-2 space-y-6">
          <LeadCommunicationTab lead={lead} />

          <SectionCard title="Log Activity / Note">
            <form onSubmit={handlePostNote} className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {['note', 'call', 'email', 'meeting'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNoteType(t)}
                    className={`px-3 py-1 rounded-full text-xs font-medium capitalize cursor-pointer border ${
                      noteType === t
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <Textarea
                rows={3}
                placeholder={`Write a ${noteType} update...`}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
              />
              <div className="flex justify-end">
                <Button type="submit" loading={postingNote} icon={Send}>Save Activity</Button>
              </div>
            </form>
          </SectionCard>

          <SectionCard title="Upcoming Follow-ups">
            {followUps.length ? (
              <ul className="divide-y divide-slate-100">
                {followUps.map((f) => (
                  <li key={f._id} className="py-3 flex items-start justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{f.title}</p>
                      <p className="text-xs text-slate-500 capitalize">
                        {f.type} · Due {formatDateTime(f.dueAt)} · {f.assignedTo?.name || '—'}
                      </p>
                    </div>
                    <StatusBadge tone={f.status === 'completed' ? 'green' : 'amber'}>{f.status}</StatusBadge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No follow-ups scheduled for this lead.</p>
            )}
          </SectionCard>

          <SectionCard title="Activity Timeline">
            {activities.length ? (
              <ul className="space-y-4">
                {activities.map((a) => (
                  <li key={a._id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <p className="font-medium text-slate-900">{a.title || a.type}</p>
                        <span className="text-xs text-slate-400">{formatDateTime(a.createdAt)}</span>
                      </div>
                      {a.content && <p className="mt-0.5 text-slate-600 text-xs whitespace-pre-wrap">{a.content}</p>}
                      {a.userId?.name && <p className="mt-0.5 text-[11px] text-slate-400">by {a.userId.name}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No activity yet" description="Notes, calls, and stage updates will appear here." />
            )}
          </SectionCard>

          <SectionCard title="Stage History">
            {stageHistory.length ? (
              <ul className="space-y-2 text-xs">
                {stageHistory.map((sh) => (
                  <li key={sh._id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <span className="text-slate-700">
                      {sh.fromStageName || 'Created'} → <strong>{sh.toStageName}</strong>
                      {sh.lostReason ? ` (${sh.lostReason})` : ''}
                    </span>
                    <span className="text-slate-400">{formatDateTime(sh.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No stage changes recorded.</p>
            )}
          </SectionCard>
        </div>
      </div>

      {/* Follow-up Modal */}
      <Modal
        open={fuOpen}
        onClose={() => setFuOpen(false)}
        title="Schedule Follow-up"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFuOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={handleCreateFollowUp}>Schedule</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Type"
            value={fuForm.type}
            onChange={(e) => setFuForm((f) => ({ ...f, type: e.target.value }))}
            options={[
              { value: 'call', label: 'Call' },
              { value: 'meeting', label: 'Meeting' },
              { value: 'task', label: 'Task' },
              { value: 'email', label: 'Email' },
            ]}
          />
          <Input
            label="Title"
            required
            value={fuForm.title}
            onChange={(e) => setFuForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g. Discovery call"
          />
          <Input
            label="Due date & time"
            type="datetime-local"
            required
            value={fuForm.dueAt}
            onChange={(e) => setFuForm((f) => ({ ...f, dueAt: e.target.value }))}
          />
          <Select
            label="Priority"
            value={fuForm.priority}
            onChange={(e) => setFuForm((f) => ({ ...f, priority: e.target.value }))}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
            ]}
          />
          <Textarea
            label="Notes"
            rows={2}
            value={fuForm.notes}
            onChange={(e) => setFuForm((f) => ({ ...f, notes: e.target.value }))}
          />
        </div>
      </Modal>

      {/* Edit Lead Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Lead"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={handleSaveEdit}>Save Changes</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Name" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
            <Input label="Email" type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} />
            <Input label="Phone" value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} />
            <Input label="Source" value={editForm.source} onChange={(e) => setEditForm((f) => ({ ...f, source: e.target.value }))} />
            <Input label="Deal Value" type="number" step="0.01" value={editForm.dealValue} onChange={(e) => setEditForm((f) => ({ ...f, dealValue: e.target.value }))} />
          </div>
          <Textarea label="Message / Notes" rows={3} value={editForm.message} onChange={(e) => setEditForm((f) => ({ ...f, message: e.target.value }))} />
        </div>
      </Modal>

      {/* Lost Reason Modal */}
      <Modal
        open={lostModal.open}
        onClose={() => setLostModal({ open: false, stageId: '', reason: '' })}
        title="Reason for Lost Lead"
        description="A reason is required before marking a lead as Lost."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLostModal({ open: false, stageId: '', reason: '' })}>Cancel</Button>
            <Button variant="danger" loading={busy} onClick={confirmLost}>Mark as Lost</Button>
          </>
        }
      >
        <Textarea
          label="Lost reason"
          required
          rows={3}
          value={lostModal.reason}
          onChange={(e) => setLostModal((m) => ({ ...m, reason: e.target.value }))}
          placeholder="e.g. Budget constraint, chose competitor, unresponsive..."
        />
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete lead?"
        message="This permanently removes the lead and its activities, follow-ups, and history."
        confirmLabel="Delete Lead"
        loading={busy}
      />
    </div>
  );
}
