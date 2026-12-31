import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Globe, Plus } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Modal } from '../../../components/modals/Modal';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { Pagination } from '../../../components/tables/Pagination';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDate, extractErrorMessage } from '../../../utils/format';

const EMPTY_FILTERS = { search: '', websiteId: '', ownerId: '', dateFrom: '', dateTo: '' };
const EMPTY_FORM = {
  name: '',
  companyName: '',
  email: '',
  phone: '',
  websiteId: '',
  ownerId: '',
  leadId: '',
  status: 'active',
};

export function CustomersListPage({
  basePath,
  title = 'Customers',
  description = 'Converted and manually added customers linked to leads, proposals, sales, invoices, and payments.',
}) {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canCreate = hasPermission('leads:create');
  const { websites, users, canFilterOwner } = useFilterOptions();

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [leads, setLeads] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) p.set(k, v);
      });
      const { data } = await apiClient.get(`/clients?${p.toString()}`);
      setItems(data.data?.items || []);
      setPagination(data.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [load]);

  const openCreateModal = async () => {
    setForm({
      ...EMPTY_FORM,
      websiteId: websites[0]?._id || '',
    });
    setCreateOpen(true);
    try {
      const { data } = await apiClient.get('/leads?limit=100');
      setLeads(data.data?.items || []);
    } catch {
      setLeads([]);
    }
  };

  const handleLeadPick = (leadId) => {
    const lead = leads.find((l) => l._id === leadId);
    if (!lead) {
      setForm((f) => ({ ...f, leadId: '' }));
      return;
    }
    setForm((f) => ({
      ...f,
      leadId: lead._id,
      name: f.name || lead.name || '',
      email: f.email || lead.email || '',
      phone: f.phone || lead.phone || '',
      websiteId: lead.websiteId?._id || lead.websiteId || f.websiteId,
      ownerId: lead.assignedTo?._id || lead.assignedTo || f.ownerId,
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Customer name is required');
    if (!form.websiteId) return toast.error('Please select a website');
    setSaving(true);
    try {
      await apiClient.post('/clients', {
        name: form.name.trim(),
        companyName: form.companyName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        websiteId: form.websiteId,
        ownerId: form.ownerId || null,
        leadId: form.leadId || null,
        status: form.status || 'active',
      });
      toast.success('Customer added successfully');
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading && items.length === 0) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={description}
        actions={
          canCreate && (
            <Button icon={Plus} onClick={openCreateModal}>
              Add Customer
            </Button>
          )
        }
      />

      <ListingFilterBar
        values={filters}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters(EMPTY_FILTERS); setPage(1); }}
        searchPlaceholder="Search customer name, company, email, or phone..."
        websites={websites}
        showOwner={canFilterOwner}
        users={users}
        dateFromLabel="Converted From"
        dateToLabel="Converted To"
      />

      {items.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No customers found"
          description="Add a customer manually, adjust your filters, or accept a proposal."
          action={canCreate ? <Button size="sm" icon={Plus} onClick={openCreateModal}>Add Customer</Button> : null}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="min-w-full text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Customer</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Contact</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Website</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Sales Representative</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Source</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-600">Added / Converted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((c) => (
                <tr key={c._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link to={`${basePath}/${c._id}`} className="font-bold text-indigo-600 hover:underline">
                      {c.name}
                    </Link>
                    {c.companyName && <p className="text-[11px] text-slate-500">{c.companyName}</p>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <p className="text-slate-700">{c.email || '—'}</p>
                    <p className="text-[10px] text-slate-400">{c.phone || ''}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <Globe className="w-3 h-3 text-slate-400" />
                      {c.websiteId?.name || '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-700">{c.ownerId?.name || '—'}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${c.conversionSource === 'manual' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>
                      {c.conversionSource === 'manual' ? 'Manual' : 'Proposal'}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">{formatDate(c.convertedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pagination={pagination} onPageChange={setPage} />
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Customer"
        description="Create a customer manually or link an existing lead."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button loading={saving} icon={Plus} onClick={handleCreate}>Save Customer</Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Customer Name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Rohan Sharma"
            />
            <Input
              label="Company / Business"
              value={form.companyName}
              onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
              placeholder="e.g. Sharma Interiors Pvt Ltd"
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="customer@company.com"
            />
            <Input
              label="Phone"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+91 98765 43210"
            />
            <Select
              label="Website"
              required
              placeholder="Select website"
              value={form.websiteId}
              onChange={(e) => setForm((f) => ({ ...f, websiteId: e.target.value }))}
              options={websites.map((w) => ({ value: w._id, label: w.name }))}
            />
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'converted', label: 'Converted' },
                { value: 'inactive', label: 'Inactive' },
              ]}
            />
            {canFilterOwner && (
              <Select
                label="Sales Representative"
                placeholder="Auto-assign default"
                value={form.ownerId}
                onChange={(e) => setForm((f) => ({ ...f, ownerId: e.target.value }))}
                options={users.map((u) => ({ value: u._id, label: u.name }))}
              />
            )}
            <Select
              label="Link Existing Lead (optional)"
              placeholder="Standalone customer"
              value={form.leadId}
              onChange={(e) => handleLeadPick(e.target.value)}
              options={leads.map((l) => ({ value: l._id, label: `${l.name}${l.email ? ` (${l.email})` : ''}` }))}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
