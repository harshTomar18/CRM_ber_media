import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Copy, Archive, FileText } from 'lucide-react';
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
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

export function ProposalTemplatesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', category: 'General', scope: user?.role === 'ADMIN' ? 'global' : user?.role === 'SALES_MANAGER' ? 'team' : 'personal', paymentTerms: '', termsAndConditions: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/proposal-templates');
      setItems(data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    if (!form.name.trim()) return toast.error('Template name is required');
    setSaving(true);
    try {
      await apiClient.post('/proposal-templates', form);
      toast.success('Proposal template created');
      setOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Proposal Templates"
        description="Reusable structures, payment terms, and terms & conditions scoped by role."
        actions={<Button icon={Plus} onClick={() => setOpen(true)}>New Template</Button>}
      />
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">{[1, 2, 3].map((i) => <LoadingSkeleton key={i} className="h-36 rounded-xl" />)}</div>
      ) : items.length === 0 ? (
        <SectionCard><EmptyState icon={FileText} title="No proposal templates yet" description="Save reusable proposal structures to speed up your sales team." /></SectionCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((t) => (
            <div key={t._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{t.name}</h3>
                  <p className="text-xs text-slate-500">{t.category} · v{t.version}</p>
                </div>
                <StatusBadge tone="indigo">{t.scope}</StatusBadge>
              </div>
              <div className="flex gap-1.5 pt-2 border-t border-slate-100">
                <Button size="sm" variant="ghost" icon={Copy} onClick={async () => { await apiClient.post(`/proposal-templates/${t._id}/duplicate`); toast.success('Duplicated'); load(); }}>Copy</Button>
                {t.canEdit && <Button size="sm" variant="ghost" icon={Archive} onClick={async () => { await apiClient.delete(`/proposal-templates/${t._id}`); toast.success('Archived'); load(); }}>Archive</Button>}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create Proposal Template" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={saving} onClick={handleCreate}>Save Template</Button></>}>
        <div className="space-y-3">
          <Input label="Template Name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Category" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} />
            {user?.role === 'ADMIN' && (
              <Select label="Scope" value={form.scope} onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value }))} options={[{ value: 'global', label: 'Global' }, { value: 'website', label: 'Website' }, { value: 'team', label: 'Team' }, { value: 'personal', label: 'Personal' }]} />
            )}
          </div>
          <Textarea label="Default Payment Terms" rows={3} value={form.paymentTerms} onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))} />
          <Textarea label="Default Terms & Conditions" rows={3} value={form.termsAndConditions} onChange={(e) => setForm((f) => ({ ...f, termsAndConditions: e.target.value }))} />
        </div>
      </Modal>
    </div>
  );
}
