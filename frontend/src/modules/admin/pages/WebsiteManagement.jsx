import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, KeyRound, Copy, Edit2, Archive, ShieldOff, Globe, AlertCircle, UserPlus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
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
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { SearchBar } from '../../../components/forms/SearchBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatRelative, extractErrorMessage } from '../../../utils/format';

export function WebsiteManagement() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectedRef = useRef(false);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [assignable, setAssignable] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', domain: '', description: '', assignedSalespersonId: '', isActive: true });
  const [saving, setSaving] = useState(false);

  const [revealedKey, setRevealedKey] = useState({ open: false, websiteName: '', apiKey: '' });
  const [archiveTarget, setArchiveTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = search ? `?search=${encodeURIComponent(search)}&page=${page}&limit=20` : `?page=${page}&limit=20`;
      const [wRes, uRes] = await Promise.all([
        apiClient.get(`/websites${q}`),
        apiClient.get('/users/assignable'),
      ]);
      setItems(wRes.data?.data?.items || []);
      setPagination(wRes.data?.data?.pagination || null);
      setAssignable(uRes.data?.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load websites'));
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (loading || error || redirectedRef.current) return;
    if (searchParams.get('create') === 'true') {
      if (assignable.length === 0) {
        redirectedRef.current = true;
        toast.error('Please create at least one active salesperson before registering a website.');
        navigate('/admin/users?create=true', { replace: true });
      } else {
        setEditing(null);
        setForm({ name: '', domain: '', description: '', assignedSalespersonId: '', isActive: true });
        setFormOpen(true);
        setSearchParams({}, { replace: true });
      }
    }
  }, [loading, error, assignable.length, searchParams, setSearchParams, navigate, toast]);

  const openCreate = () => {
    if (assignable.length === 0) {
      toast.error('Please create at least one active salesperson before registering a website.');
      navigate('/admin/users?create=true');
      return;
    }
    setEditing(null);
    setForm({ name: '', domain: '', description: '', assignedSalespersonId: '', isActive: true });
    setFormOpen(true);
  };

  const openEdit = (w) => {
    setEditing(w);
    setForm({
      name: w.name || '',
      domain: w.domain || '',
      description: w.description || '',
      assignedSalespersonId: w.assignedSalespersonId?._id || '',
      isActive: Boolean(w.isActive),
    });
    setFormOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        domain: form.domain,
        description: form.description,
        assignedSalespersonId: form.assignedSalespersonId || null,
        isActive: form.isActive,
      };
      if (editing) {
        await apiClient.patch(`/websites/${editing._id}`, payload);
        toast.success('Website updated (assignment changes apply to future leads only)');
      } else {
        const { data } = await apiClient.post('/websites', payload);
        toast.success('Website registered');
        setRevealedKey({
          open: true,
          websiteName: data.data.website.name,
          apiKey: data.data.apiKey,
        });
      }
      setFormOpen(false);
      load();
    } catch (err) {
      if (err?.response?.data?.code === 'PREREQUISITE_SALESPERSON_REQUIRED') {
        toast.error('Please create at least one active salesperson before registering a website.');
        setFormOpen(false);
        navigate('/admin/users?create=true');
        return;
      }
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRotateKey = async (w) => {
    try {
      const { data } = await apiClient.post(`/websites/${w._id}/api-key/rotate`);
      toast.success('New API key generated');
      setRevealedKey({ open: true, websiteName: w.name, apiKey: data.data.apiKey });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleRevokeKey = async (w) => {
    try {
      await apiClient.post(`/websites/${w._id}/api-key/revoke`);
      toast.success('API credential revoked');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setSaving(true);
    try {
      await apiClient.delete(`/websites/${archiveTarget._id}`);
      toast.success('Website archived safely (existing leads preserved)');
      setArchiveTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(revealedKey.apiKey);
      toast.success('API key copied to clipboard');
    } catch {
      toast.error('Copy failed — please copy manually');
    }
  };

  const statusTone = (status) => {
    if (status === 'connected') return 'green';
    if (status === 'revoked' || status === 'error') return 'red';
    return 'amber';
  };

  const columns = [
    {
      key: 'name',
      label: 'Website',
      render: (w) => (
        <div className="min-w-[150px] whitespace-nowrap">
          <p className="font-semibold text-slate-900">{w.name}</p>
          <p className="text-xs text-slate-500">{w.domain}</p>
        </div>
      ),
    },
    {
      key: 'owner',
      label: 'Default Salesperson',
      cellClassName: 'whitespace-nowrap',
      render: (w) =>
        w.assignedSalespersonId ? (
          <span className="text-sm text-slate-800">{w.assignedSalespersonId.name}</span>
        ) : (
          <StatusBadge tone="amber">Unassigned</StatusBadge>
        ),
    },
    {
      key: 'integration',
      label: 'Integration',
      cellClassName: 'whitespace-nowrap',
      render: (w) => (
        <div className="space-y-0.5">
          <StatusBadge tone={statusTone(w.integrationStatus)}>{w.integrationStatus}</StatusBadge>
          {w.apiKeyPrefix && <p className="text-[11px] font-mono text-slate-400">{w.apiKeyPrefix}_•••</p>}
        </div>
      ),
    },
    {
      key: 'stats',
      label: 'Performance',
      cellClassName: 'whitespace-nowrap',
      render: (w) => (
        <div className="text-xs text-slate-600">
          <p>
            <strong className="text-slate-900">{w.stats?.totalLeads || 0}</strong> leads · {w.stats?.conversionRate || 0}% conv · {formatCurrency(w.stats?.wonRevenue || 0)}
          </p>
          {w.lastLeadReceivedAt && <p className="text-[11px] text-slate-400 mt-0.5">Last lead {formatRelative(w.lastLeadReceivedAt)}</p>}
        </div>
      ),
    },
    {
      key: 'active',
      label: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (w) => <StatusBadge tone={w.isActive ? 'green' : 'slate'}>{w.isActive ? 'Active' : 'Inactive'}</StatusBadge>,
    },
    {
      key: 'actions',
      label: 'Actions',
      className: 'text-right',
      cellClassName: 'whitespace-nowrap text-right',
      render: (w) => (
        <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
          <button
            type="button"
            title="Edit website"
            onClick={() => openEdit(w)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer transition-colors"
          >
            <Edit2 className="w-3.5 h-3.5 shrink-0" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            title="Rotate API key"
            onClick={() => handleRotateKey(w)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-amber-50 hover:text-amber-700 cursor-pointer transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Rotate</span>
          </button>
          <button
            type="button"
            title="Revoke API key"
            onClick={() => handleRevokeKey(w)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-orange-50 hover:text-orange-700 cursor-pointer transition-colors"
          >
            <ShieldOff className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Revoke</span>
          </button>
          <button
            type="button"
            title="Archive website"
            onClick={() => setArchiveTarget(w)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer transition-colors"
          >
            <Archive className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Archive</span>
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Website Management"
        description="Register unlimited websites, generate hashed API credentials, and configure default salesperson assignments."
        actions={<Button icon={Plus} onClick={openCreate}>Register Website</Button>}
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      {!loading && !error && assignable.length === 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Step required: Create a salesperson first</p>
              <p className="text-xs text-amber-800 mt-0.5">
                Before registering and linking a website, create at least one active Salesperson account so incoming leads can follow your assignment flow.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            icon={UserPlus}
            onClick={() => {
              toast.info('Create your first salesperson account to unlock website registration.');
              navigate('/admin/users?create=true');
            }}
          >
            Create Salesperson
          </Button>
        </div>
      )}

      <SectionCard bodyClassName="p-0">
        <div className="p-4 border-b border-slate-100">
          <SearchBar
            value={search}
            onChange={(v) => { setSearch(v); setPage(1); }}
            placeholder="Search by website name or domain..."
            className="sm:max-w-sm"
          />
        </div>
        <DataTable
          columns={columns}
          rows={items}
          loading={loading}
          emptyTitle="No websites registered yet"
          emptyDescription="Register your first website to receive its unique API credential and start capturing leads."
          emptyAction={<Button size="sm" icon={Globe} onClick={openCreate}>Register Website</Button>}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Register New Website'}
        description={
          editing
            ? 'Changing the default salesperson affects future leads only. Existing leads keep their owner.'
            : 'A unique API key will be generated automatically and shown once upon creation.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleSave}>{editing ? 'Save Changes' : 'Register Website'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Website name"
            required
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Enter website name"
          />
          <Input
            label="Domain"
            required
            value={form.domain}
            onChange={(e) => setForm((f) => ({ ...f, domain: e.target.value }))}
            placeholder="example.com"
          />
          <Select
            label="Default salesperson"
            placeholder="Unassigned (admin assigns manually)"
            value={form.assignedSalespersonId}
            onChange={(e) => setForm((f) => ({ ...f, assignedSalespersonId: e.target.value }))}
            options={assignable.map((u) => ({ value: u._id, label: `${u.name} (${u.role})` }))}
          />
          <Textarea
            label="Description (optional)"
            rows={2}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="rounded border-slate-300 text-indigo-600"
            />
            Website active (accept incoming API leads)
          </label>
        </div>
      </Modal>

      {/* One-time API Key Reveal */}
      <Modal
        open={revealedKey.open}
        onClose={() => setRevealedKey({ open: false, websiteName: '', apiKey: '' })}
        title={`API Credential — ${revealedKey.websiteName}`}
        description="Store this secret key in your website backend environment variables (.env). Never place it in React frontend code. It will NOT be shown again."
        footer={<Button onClick={() => setRevealedKey({ open: false, websiteName: '', apiKey: '' })}>I have saved it</Button>}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <code className="text-xs font-mono text-slate-900 break-all flex-1">{revealedKey.apiKey}</code>
            <Button size="sm" variant="secondary" icon={Copy} onClick={copyKey}>Copy</Button>
          </div>
          <div className="rounded-lg bg-slate-900 text-slate-100 p-3.5 text-xs font-mono overflow-x-auto">
            <pre>{`POST /api/integrations/leads
Headers:
  X-API-Key: <YOUR_WEBSITE_API_KEY>
  Idempotency-Key: <EXTERNAL_LEAD_ID>
  Content-Type: application/json

Body:
{
  "name": "...",
  "email": "...",
  "phone": "...",
  "message": "...",
  "source": "contact_form",
  "externalLeadId": "..."
}`}</pre>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleArchive}
        title="Archive website?"
        message={`This deactivates "${archiveTarget?.name}" and revokes its API credential. All historical leads remain safely preserved.`}
        confirmLabel="Archive Website"
        loading={saving}
      />
    </div>
  );
}
