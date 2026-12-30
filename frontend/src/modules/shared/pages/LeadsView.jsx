import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Download, Upload, Users, Filter } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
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
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { SearchBar } from '../../../components/forms/SearchBar';
import { Modal } from '../../../components/modals/Modal';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

const leadSchema = z.object({
  websiteId: z.string().min(1, 'Website is required'),
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().optional(),
  source: z.string().optional(),
  dealValue: z.coerce.number().min(0).optional(),
  assignedTo: z.string().optional(),
  message: z.string().optional(),
});

export function LeadsView({ basePath, title = 'Leads', description = 'Manage and track incoming leads.' }) {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const canAssign = hasPermission('leads:assign');
  const canExport = hasPermission('leads:export');
  const canImport = hasPermission('leads:import');

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [websites, setWebsites] = useState([]);
  const [stages, setStages] = useState([]);
  const [sources, setSources] = useState([]);
  const [assignableUsers, setAssignableUsers] = useState([]);

  const [filters, setFilters] = useState({
    search: '',
    websiteId: searchParams.get('websiteId') || '',
    assignedTo: searchParams.get('assignedTo') || '',
    stageId: '',
    source: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
  });
  const [showFilters, setShowFilters] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkOwner, setBulkOwner] = useState('');
  const [bulkReason, setBulkReason] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importWebsiteId, setImportWebsiteId] = useState('');
  const [importFile, setImportFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(leadSchema) });

  const loadMeta = useCallback(async () => {
    try {
      const reqs = [
        apiClient.get('/websites/options'),
        apiClient.get('/stages'),
        apiClient.get('/leads/sources'),
      ];
      if (canAssign) reqs.push(apiClient.get('/users/assignable'));
      const [wRes, sRes, srcRes, uRes] = await Promise.all(reqs);
      setWebsites(wRes.data?.data?.items || []);
      setStages(sRes.data?.data?.items || []);
      setSources(srcRes.data?.data?.items || []);
      if (uRes) setAssignableUsers(uRes.data?.data?.items || []);
    } catch {
      // ignore meta errors
    }
  }, [canAssign]);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) params.set(k, String(v));
      });
      params.set('limit', '20');
      const { data } = await apiClient.get(`/leads?${params.toString()}`);
      setItems(data?.data?.items || []);
      setPagination(data?.data?.pagination || null);
      setSelectedIds([]);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load leads'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const t = setTimeout(loadLeads, 200);
    return () => clearTimeout(t);
  }, [loadLeads]);

  const openAddLead = () => {
    if (websites.length === 0) {
      if (user?.role === 'ADMIN') {
        toast.error('Please register a website before adding a lead.');
        navigate('/admin/websites?create=true');
      } else {
        toast.error('No websites are assigned to you yet. Contact your administrator.');
      }
      return;
    }
    if (stages.length === 0) {
      if (user?.role === 'ADMIN') {
        toast.error('Please configure at least one pipeline stage before adding a lead.');
        navigate('/admin/settings');
      } else {
        toast.error('Pipeline stages are not configured yet. Contact your administrator.');
      }
      return;
    }
    setCreateOpen(true);
  };

  const openImportCsv = () => {
    if (websites.length === 0) {
      toast.error('Please register a website before importing leads.');
      navigate('/admin/websites?create=true');
      return;
    }
    setImportOpen(true);
  };

  const onCreate = async (values) => {
    try {
      const payload = {
        ...values,
        source: values.source || 'manual',
        dealValue: Number(values.dealValue) || 0,
      };
      if (canAssign && values.assignedTo === '') {
        delete payload.assignedTo;
      } else if (!canAssign) {
        delete payload.assignedTo;
      }
      await apiClient.post('/leads', payload);
      toast.success('Lead created successfully');
      setCreateOpen(false);
      reset();
      loadLeads();
    } catch (err) {
      if (err?.response?.data?.code === 'PREREQUISITE_STAGE_REQUIRED' && user?.role === 'ADMIN') {
        toast.error('Please configure at least one pipeline stage first.');
        setCreateOpen(false);
        navigate('/admin/settings');
        return;
      }
      toast.error(extractErrorMessage(err));
    }
  };

  const handleBulkAssign = async () => {
    setSubmitting(true);
    try {
      const { data } = await apiClient.post('/leads/bulk-assign', {
        leadIds: selectedIds,
        assignedTo: bulkOwner || null,
        reason: bulkReason,
      });
      toast.success(`Updated ${data?.data?.updatedCount || 0} lead(s)`);
      setBulkOpen(false);
      setBulkOwner('');
      setBulkReason('');
      loadLeads();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (k !== 'page' && v) params.set(k, String(v));
      });
      const res = await apiClient.get(`/leads/export?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'leads-export.csv';
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleImport = async () => {
    if (!importWebsiteId || !importFile) {
      toast.error('Select a website and CSV file');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('websiteId', importWebsiteId);
      fd.append('file', importFile);
      const { data } = await apiClient.post('/leads/import', fd, {
        headers: { 'Content-Type': undefined },
      });
      toast.success(`Imported ${data?.data?.created || 0} lead(s) (${data?.data?.skipped || 0} skipped)`);
      setImportOpen(false);
      setImportFile(null);
      setImportWebsiteId('');
      loadLeads();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Lead',
      render: (row) => (
        <div className="min-w-[150px]">
          <p className="font-semibold text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500 truncate">{row.email || row.phone || 'No contact info'}</p>
        </div>
      ),
    },
    {
      key: 'website',
      label: 'Website',
      render: (row) => (
        <div>
          <p className="text-sm font-medium text-slate-800">{row.websiteId?.name || '—'}</p>
          <p className="text-xs text-slate-400">{row.websiteId?.domain || ''}</p>
        </div>
      ),
    },
    {
      key: 'source',
      label: 'Source',
      render: (row) => <StatusBadge tone="slate">{row.source || 'unspecified'}</StatusBadge>,
    },
    {
      key: 'stage',
      label: 'Stage',
      render: (row) => (
        <StatusBadge color={row.stageId?.color || '#64748B'}>
          {row.stageId?.name || row.stageSlug}
        </StatusBadge>
      ),
    },
    {
      key: 'owner',
      label: 'Owner',
      render: (row) =>
        row.assignedTo ? (
          <span className="text-sm text-slate-800">{row.assignedTo.name}</span>
        ) : (
          <StatusBadge tone="amber">Unassigned</StatusBadge>
        ),
    },
    {
      key: 'dealValue',
      label: 'Value',
      render: (row) => (
        <span className="font-medium text-slate-900 whitespace-nowrap">
          {formatCurrency(row.dealValue)}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (row) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDate(row.createdAt)}</span>,
    },
  ];

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    if (items.length > 0 && items.every((i) => selectedIds.includes(i._id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i._id));
    }
  };

  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {canImport && (
              <Button variant="secondary" icon={Upload} onClick={openImportCsv}>
                Import CSV
              </Button>
            )}
            {canExport && (
              <Button variant="secondary" icon={Download} onClick={handleExport}>
                Export CSV
              </Button>
            )}
            <Button icon={Plus} onClick={openAddLead}>
              Add Lead
            </Button>
          </>
        }
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={loadLeads} /></div>}

      <SectionCard bodyClassName="p-0">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <SearchBar
              value={filters.search}
              onChange={(v) => setFilters((f) => ({ ...f, search: v, page: 1 }))}
              placeholder="Search by name, email, phone, or source..."
              className="sm:max-w-sm"
            />
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {canAssign && selectedIds.length > 0 && (
                <Button size="sm" variant="soft" icon={Users} onClick={() => setBulkOpen(true)}>
                  Assign ({selectedIds.length})
                </Button>
              )}
              <Button
                size="sm"
                variant={showFilters ? 'soft' : 'secondary'}
                icon={Filter}
                onClick={() => setShowFilters((s) => !s)}
              >
                Filters
              </Button>
            </div>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 pt-2">
              <Select
                label="Website"
                placeholder="All websites"
                value={filters.websiteId}
                onChange={(e) => setFilters((f) => ({ ...f, websiteId: e.target.value, page: 1 }))}
                options={websites.map((w) => ({ value: w._id, label: w.name }))}
              />
              {canAssign && (
                <Select
                  label="Owner"
                  placeholder="All owners"
                  value={filters.assignedTo}
                  onChange={(e) => setFilters((f) => ({ ...f, assignedTo: e.target.value, page: 1 }))}
                  options={[
                    { value: 'unassigned', label: 'Unassigned only' },
                    ...assignableUsers.map((u) => ({ value: u._id, label: u.name })),
                  ]}
                />
              )}
              <Select
                label="Stage"
                placeholder="All stages"
                value={filters.stageId}
                onChange={(e) => setFilters((f) => ({ ...f, stageId: e.target.value, page: 1 }))}
                options={stages.map((s) => ({ value: s._id, label: s.name }))}
              />
              <Select
                label="Source"
                placeholder="All sources"
                value={filters.source}
                onChange={(e) => setFilters((f) => ({ ...f, source: e.target.value, page: 1 }))}
                options={sources.map((s) => ({ value: s, label: s }))}
              />
              <Input
                label="From date"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value, page: 1 }))}
              />
              <Input
                label="To date"
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value, page: 1 }))}
              />
            </div>
          )}
        </div>

        <DataTable
          columns={columns}
          rows={items}
          loading={loading}
          emptyTitle="No leads found"
          emptyDescription={
            websites.length === 0
              ? 'Register a website first or adjust your filters.'
              : 'New website submissions and manual leads will appear here.'
          }
          emptyAction={
            <Button size="sm" icon={Plus} onClick={openAddLead}>
              {websites.length === 0 && user?.role === 'ADMIN' ? 'Register Website First' : 'Add manual lead'}
            </Button>
          }
          onRowClick={(row) => navigate(`${basePath}/${row._id}`)}
          selectable={canAssign}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleAll}
        />
        <Pagination
          pagination={pagination}
          onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
        />
      </SectionCard>

      {/* Create Lead Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Manual Lead"
        description={
          user?.role === 'SALESPERSON'
            ? 'This lead will be assigned to you.'
            : 'Leave owner blank to apply the website default salesperson rule.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button loading={isSubmitting} onClick={handleSubmit(onCreate)}>Create Lead</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit(onCreate)} className="space-y-4">
          <Select
            label="Website"
            required
            placeholder="Select website"
            options={websites.map((w) => ({ value: w._id, label: `${w.name} (${w.domain})` }))}
            error={errors.websiteId?.message}
            {...register('websiteId')}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Lead name" required error={errors.name?.message} {...register('name')} />
            <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
            <Input label="Phone" error={errors.phone?.message} {...register('phone')} />
            <Input label="Source" placeholder="manual, referral, phone..." error={errors.source?.message} {...register('source')} />
            <Input label="Deal value" type="number" step="0.01" error={errors.dealValue?.message} {...register('dealValue')} />
            {canAssign && (
              <Select
                label="Assign owner (optional)"
                placeholder="Use website default"
                options={assignableUsers.map((u) => ({ value: u._id, label: u.name }))}
                {...register('assignedTo')}
              />
            )}
          </div>
          <Textarea label="Message / Notes" rows={3} {...register('message')} />
        </form>
      </Modal>

      {/* Bulk Assign Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={`Bulk Assign ${selectedIds.length} Lead(s)`}
        description="Manually override ownership on the selected leads only."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button loading={submitting} onClick={handleBulkAssign}>Apply Assignment</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Assign to"
            placeholder="Mark as Unassigned"
            value={bulkOwner}
            onChange={(e) => setBulkOwner(e.target.value)}
            options={assignableUsers.map((u) => ({ value: u._id, label: `${u.name} (${u.role})` }))}
          />
          <Input
            label="Reason (optional)"
            value={bulkReason}
            onChange={(e) => setBulkReason(e.target.value)}
            placeholder="e.g. Account reassignment"
          />
        </div>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Leads from CSV"
        description="Columns supported: name, email, phone, source, dealValue, message."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button loading={submitting} onClick={handleImport}>Upload & Import</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Target website"
            required
            placeholder="Select website"
            value={importWebsiteId}
            onChange={(e) => setImportWebsiteId(e.target.value)}
            options={websites.map((w) => ({ value: w._id, label: `${w.name} (${w.domain})` }))}
          />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">CSV File</label>
            <input
              type="file"
              accept=".csv"
              onChange={(e) => setImportFile(e.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
