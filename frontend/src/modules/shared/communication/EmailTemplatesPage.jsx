import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Eye, Mail, Sparkles } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Modal } from '../../../components/modals/Modal';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { SearchBar } from '../../../components/forms/SearchBar';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { TemplateCard } from './TemplateCard';
import { SimpleEmailEditor } from './SimpleEmailEditor';
import { VariableSelector } from './VariableSelector';
import { EmailPreview } from './MessagePreview';
import { extractErrorMessage } from '../../../utils/format';

export function EmailTemplatesPage({ title = 'Email Templates', description = 'Create reusable email templates with a simple visual editor — no HTML required.' }) {
  const { user } = useAuth();
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [variables, setVariables] = useState([]);
  const [categories, setCategories] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [permissions, setPermissions] = useState({});
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    category: 'Custom',
    scope: 'global',
    websiteIds: [],
    availableRoles: ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'],
    subject: '',
    bodyHtml: '',
    isActive: true,
  });
  const [previewData, setPreviewData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadingDefaults, setLoadingDefaults] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [testModal, setTestModal] = useState({ open: false, templateId: '', to: '' });

  const canCreate =
    user?.role === 'ADMIN' ||
    (user?.role === 'SALES_MANAGER' && permissions.allowManagerTeamTemplates !== false) ||
    (user?.role === 'SALESPERSON' && permissions.allowSalespersonPersonalTemplates !== false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (search) params.set('search', search);
      if (categoryFilter) params.set('category', categoryFilter);
      const [tplRes, stRes, wRes] = await Promise.all([
        apiClient.get(`/email-templates?${params.toString()}`),
        apiClient.get('/communication-providers/status'),
        apiClient.get('/websites/options'),
      ]);
      setItems(tplRes.data?.data?.items || []);
      setVariables(stRes.data?.data?.variables || []);
      setCategories(stRes.data?.data?.emailCategories || []);
      setPermissions(stRes.data?.data?.status?.permissions || {});
      setWebsites(wRes.data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setPreviewData(null);
    setForm({
      name: '',
      category: 'Initial Response',
      scope: user?.role === 'ADMIN' ? 'global' : user?.role === 'SALES_MANAGER' ? 'team' : 'personal',
      websiteIds: [],
      availableRoles: ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'],
      subject: '',
      bodyHtml: '',
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (tpl) => {
    setEditing(tpl);
    setPreviewData(null);
    setForm({
      name: tpl.name,
      category: tpl.category,
      scope: tpl.scope,
      websiteIds: (tpl.websiteIds || []).map((w) => w._id || w),
      availableRoles: tpl.availableRoles || ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'],
      subject: tpl.subject,
      bodyHtml: tpl.bodyHtml || tpl.bodyText || '',
      isActive: Boolean(tpl.isActive),
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.subject.trim()) {
      return toast.error('Template name and subject are required');
    }
    setSaving(true);
    try {
      if (editing) {
        await apiClient.patch(`/email-templates/${editing._id}`, form);
        toast.success('Template updated');
      } else {
        await apiClient.post('/email-templates', form);
        toast.success('Template created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl) => {
    try {
      await apiClient.post(`/email-templates/${tpl._id}/duplicate`);
      toast.success('Template duplicated');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiClient.delete(`/email-templates/${deleteTarget._id}`);
      toast.success('Template deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    try {
      const { data } = await apiClient.post('/email-templates/preview', {
        subject: form.subject,
        bodyHtml: form.bodyHtml,
      });
      setPreviewData(data.data);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleLoadDefaults = async () => {
    setLoadingDefaults(true);
    try {
      const { data } = await apiClient.post('/email-templates/load-defaults');
      const { created = 0, skipped = 0 } = data?.data || {};
      if (created > 0) {
        toast.success(`Added ${created} starter templates${skipped ? ` (${skipped} already existed)` : ''}`);
      } else {
        toast.info('All starter email templates are already loaded');
      }
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoadingDefaults(false);
    }
  };

  const handleTestSend = async () => {
    if (!testModal.to.trim()) return;
    setSaving(true);
    try {
      await apiClient.post(`/email-templates/${testModal.templateId}/test-send`, { to: testModal.to.trim() });
      toast.success('Test email accepted by SMTP server');
      setTestModal({ open: false, templateId: '', to: '' });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleWebsite = (id) => {
    setForm((f) => ({
      ...f,
      websiteIds: f.websiteIds.includes(id) ? f.websiteIds.filter((x) => x !== id) : [...f.websiteIds, id],
    }));
  };

  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={
          canCreate ? (
            <div className="flex flex-wrap gap-2">
              {user?.role === 'ADMIN' && (
                <Button variant="secondary" icon={Sparkles} loading={loadingDefaults} onClick={handleLoadDefaults}>
                  Load Starter Templates
                </Button>
              )}
              <Button icon={Plus} onClick={openCreate}>New Email Template</Button>
            </div>
          ) : null
        }
      />

      <SectionCard className="mb-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <SearchBar value={search} onChange={setSearch} placeholder="Search templates..." className="sm:max-w-sm" />
          <div className="w-full sm:w-52">
            <Select
              placeholder="All categories"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={categories.map((c) => ({ value: c, label: c }))}
            />
          </div>
        </div>
      </SectionCard>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <LoadingSkeleton key={i} className="h-40 rounded-xl" />)}
        </div>
      ) : items.length === 0 ? (
        <SectionCard>
          <EmptyState
            icon={Mail}
            title="No email templates yet"
            description="Create your first visual email template with automatic lead variables."
            action={canCreate ? <Button size="sm" icon={Plus} onClick={openCreate}>New Email Template</Button> : null}
          />
        </SectionCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((tpl) => (
            <TemplateCard
              key={tpl._id}
              channel="email"
              template={tpl}
              onEdit={openEdit}
              onDuplicate={canCreate ? handleDuplicate : null}
              onDelete={(t) => setDeleteTarget(t)}
              extraBadge={
                user?.role !== 'SALESPERSON' ? (
                  <button
                    type="button"
                    onClick={() => setTestModal({ open: true, templateId: tpl._id, to: user?.email || '' })}
                    className="text-[11px] font-medium text-indigo-600 hover:underline cursor-pointer"
                  >
                    Test
                  </button>
                ) : null
              }
            />
          ))}
        </div>
      )}

      {/* Visual Template Builder Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit "${editing.name}"` : 'Create Email Template'}
        description="Compose your message like a normal email. Insert dynamic variables from the dropdown — no HTML needed."
        size="xl"
        footer={
          <>
            <Button variant="secondary" icon={Eye} onClick={handlePreview}>Preview</Button>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleSave}>{editing ? 'Save Changes' : 'Create Template'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Template Name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Initial Inquiry Reply"
            />
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={categories.map((c) => ({ value: c, label: c }))}
            />
            {user?.role === 'ADMIN' ? (
              <Select
                label="Scope"
                value={form.scope}
                onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value }))}
                options={[
                  { value: 'global', label: 'Global (all websites)' },
                  { value: 'website', label: 'Specific Website(s)' },
                  { value: 'team', label: 'Team Specific' },
                  { value: 'personal', label: 'Personal' },
                ]}
              />
            ) : (
              <Input label="Scope" value={form.scope} disabled />
            )}
          </div>

          {user?.role === 'ADMIN' && form.scope === 'website' && websites.length > 0 && (
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs font-medium text-slate-700 mb-2">Websites</p>
              <div className="flex flex-wrap gap-3">
                {websites.map((w) => (
                  <label key={w._id} className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.websiteIds.includes(w._id)}
                      onChange={() => toggleWebsite(w._id)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    {w.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Subject Line"
                required
                value={form.subject}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                placeholder="e.g. Thanks for contacting us"
              />
            </div>
            <div className="pb-0.5">
              <VariableSelector
                variables={variables}
                label="Variable"
                onInsert={(token) => setForm((f) => ({ ...f, subject: `${f.subject}${f.subject ? ' ' : ''}${token}` }))}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Message Body</label>
            <SimpleEmailEditor
              value={form.bodyHtml}
              onChange={(html) => setForm((f) => ({ ...f, bodyHtml: html }))}
              variables={variables}
            />
          </div>

          {previewData && (
            <EmailPreview subject={previewData.subject} bodyHtml={previewData.html} bodyText={previewData.text} />
          )}

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="rounded border-slate-300 text-indigo-600"
            />
            Active (available for sending)
          </label>
        </div>
      </Modal>

      <Modal
        open={testModal.open}
        onClose={() => setTestModal({ open: false, templateId: '', to: '' })}
        title="Send Test Email"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTestModal({ open: false, templateId: '', to: '' })}>Cancel</Button>
            <Button loading={saving} onClick={handleTestSend}>Send Test</Button>
          </>
        }
      >
        <Input
          label="Recipient email"
          type="email"
          value={testModal.to}
          onChange={(e) => setTestModal((m) => ({ ...m, to: e.target.value }))}
        />
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete template?"
        message={`"${deleteTarget?.name}" will be archived and no longer available for new emails.`}
        confirmLabel="Delete"
        loading={saving}
      />
    </div>
  );
}
