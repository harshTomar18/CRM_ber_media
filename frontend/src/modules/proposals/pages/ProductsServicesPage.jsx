import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Edit2, Archive, Download, Upload, Package } from 'lucide-react';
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
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { SearchBar } from '../../../components/forms/SearchBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { CURRENCY_OPTIONS } from '../../../constants/currencies';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function ProductsServicesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canManage = hasPermission('catalog:manage');

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '', sku: '', type: 'service', category: '', unit: 'unit', defaultPrice: 0, currency: 'USD', taxRate: 0, description: '', discountEligible: true, isActive: true,
  });
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      const { data } = await apiClient.get(`/products-services?${params.toString()}`);
      setItems(data?.data?.items || []);
      setPagination(data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', sku: '', type: 'service', category: '', unit: 'unit', defaultPrice: 0, currency: 'USD', taxRate: 0, description: '', discountEligible: true, isActive: true });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error('Name is required');
    setSaving(true);
    try {
      const payload = { ...form, defaultPrice: Number(form.defaultPrice) || 0, taxRate: Number(form.taxRate) || 0 };
      if (editing) {
        await apiClient.patch(`/products-services/${editing._id}`, payload);
        toast.success('Catalog item updated');
      } else {
        await apiClient.post('/products-services', payload);
        toast.success('Catalog item created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setSaving(true);
    try {
      await apiClient.delete(`/products-services/${archiveTarget._id}`);
      toast.success('Item archived (preserved in historical proposals)');
      setArchiveTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await apiClient.get('/products-services/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'products-services.csv';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await apiClient.post('/products-services/import', fd, { headers: { 'Content-Type': undefined } });
      toast.success(`Imported ${data.data.created} item(s), skipped ${data.data.skipped}`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
    e.target.value = '';
  };

  return (
    <div>
      <PageHeader
        title="Products & Services"
        description="Reusable catalog for proposals and quotations. Archived items stay preserved in past documents."
        actions={
          canManage ? (
            <>
              <Button variant="secondary" icon={Download} onClick={handleExport}>Export CSV</Button>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm">
                <Upload className="w-4 h-4" /> Import CSV
                <input type="file" accept=".csv" className="hidden" onChange={handleImport} />
              </label>
              <Button icon={Plus} onClick={openCreate}>Add Item</Button>
            </>
          ) : null
        }
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <SectionCard bodyClassName="p-0">
        <div className="p-4 border-b border-slate-100">
          <SearchBar value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search by name, SKU, or category..." className="sm:max-w-sm" />
        </div>
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No products or services yet"
          emptyDescription="Add items to reuse pricing across proposals and quotations."
          emptyAction={canManage ? <Button size="sm" icon={Package} onClick={openCreate}>Add Catalog Item</Button> : null}
          columns={[
            { key: 'sku', label: 'SKU', render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
            { key: 'name', label: 'Name', render: (r) => <div><p className="font-semibold text-slate-900">{r.name}</p><p className="text-xs text-slate-500 truncate max-w-xs">{r.description}</p></div> },
            { key: 'type', label: 'Type', render: (r) => <StatusBadge tone="indigo">{r.type}</StatusBadge> },
            { key: 'category', label: 'Category', render: (r) => r.category || '—' },
            { key: 'price', label: 'Default Price', render: (r) => `${formatCurrency(r.defaultPrice, r.currency)} / ${r.unit}` },
            { key: 'tax', label: 'Tax', render: (r) => `${r.taxRate || 0}%` },
            { key: 'usage', label: 'Used', render: (r) => r.usageCount || 0 },
            ...(canManage
              ? [
                  {
                    key: 'actions',
                    label: '',
                    render: (r) => (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" icon={Edit2} onClick={() => openEdit(r)}>Edit</Button>
                        <Button size="sm" variant="ghost" icon={Archive} onClick={() => setArchiveTarget(r)}>Archive</Button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit "${editing.name}"` : 'Add Product / Service'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleSave}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Website Development, SEO Package"
            />
            <Input
              label="SKU / Code (optional)"
              value={form.sku}
              onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
              placeholder="Auto-generated if left blank (e.g. SRV-2026-0001)"
            />
            <Select
              label="Type"
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              options={[{ value: 'service', label: 'Service' }, { value: 'product', label: 'Product' }]}
            />
            <Input
              label="Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              placeholder="e.g. Web Design, Marketing, Hosting"
            />
            <Input
              label="Default Price"
              type="number"
              step="0.01"
              required
              value={form.defaultPrice}
              onChange={(e) => setForm((f) => ({ ...f, defaultPrice: e.target.value }))}
              placeholder="e.g. 35000 (standard base price)"
            />
            <Select
              label="Currency"
              value={form.currency}
              onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
              options={CURRENCY_OPTIONS}
            />
            <Input
              label="Unit"
              value={form.unit}
              onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
              placeholder="e.g. project, hour, month, page"
            />
            <Input
              label="Default Tax Rate (%)"
              type="number"
              step="0.01"
              value={form.taxRate}
              onChange={(e) => setForm((f) => ({ ...f, taxRate: e.target.value }))}
              placeholder="e.g. 18 (enter 0 if no tax)"
            />
          </div>
          <Textarea
            label="Description"
            rows={3}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Describe what is included (each line appears in proposals/quotations)..."
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleArchive}
        title="Archive item?"
        message={`"${archiveTarget?.name}" will be hidden from new selections but preserved inside historical proposals.`}
        confirmLabel="Archive"
        loading={saving}
      />
    </div>
  );
}
