import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Upload, Trash2, Users, ShieldBan, Download } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { StatusBadge } from '../../../components/ui/Badge';
import { Modal } from '../../../components/modals/Modal';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { formatDate, extractErrorMessage } from '../../../utils/format';

export function ContactListsPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const canManage = user?.role === 'ADMIN' || hasPermission('email_marketing.manage_lists');

  const [tab, setTab] = useState('lists'); // 'lists' | 'suppressions'
  const [lists, setLists] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedList, setSelectedList] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [cPagination, setCPagination] = useState(null);
  const [cPage, setCPage] = useState(1);

  const [suppressions, setSuppressions] = useState([]);
  const [supEmail, setSupEmail] = useState('');
  const [supReason, setSupReason] = useState('manual');

  const [createOpen, setCreateOpen] = useState(false);
  const [listForm, setListForm] = useState({ name: '', description: '', websiteId: '' });
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ email: '', firstName: '', lastName: '', company: '', city: '', consentStatus: 'opted_in' });
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [markConsented, setMarkConsented] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadLists = useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, wRes] = await Promise.all([
        apiClient.get('/v1/email-marketing/lists?limit=100'),
        apiClient.get('/websites/options'),
      ]);
      setLists(lRes.data?.data?.items || []);
      setWebsites(wRes.data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadContacts = useCallback(async (listId, pageNum = 1) => {
    try {
      const res = await apiClient.get(`/v1/email-marketing/lists/${listId}?page=${pageNum}&limit=25`);
      setSelectedList(res.data?.data?.list);
      setContacts(res.data?.data?.contacts || []);
      setCPagination(res.data?.data?.pagination || null);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }, [toast]);

  const loadSuppressions = useCallback(async () => {
    try {
      const res = await apiClient.get('/v1/email-marketing/suppressions?limit=100');
      setSuppressions(res.data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }, [toast]);

  useEffect(() => {
    loadLists();
  }, [loadLists]);

  useEffect(() => {
    if (tab === 'suppressions' && canManage) loadSuppressions();
  }, [tab, canManage, loadSuppressions]);

  const handleCreateList = async () => {
    if (!listForm.name.trim()) return toast.error('List name is required');
    try {
      await apiClient.post('/v1/email-marketing/lists', { ...listForm, websiteId: listForm.websiteId || null });
      toast.success('Contact list created');
      setCreateOpen(false);
      setListForm({ name: '', description: '', websiteId: '' });
      loadLists();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleAddContact = async () => {
    if (!selectedList || !contactForm.email.trim()) return toast.error('Email is required');
    try {
      await apiClient.post(`/v1/email-marketing/lists/${selectedList._id}/contacts`, contactForm);
      toast.success('Contact saved');
      setAddContactOpen(false);
      setContactForm({ email: '', firstName: '', lastName: '', company: '', city: '', consentStatus: 'opted_in' });
      loadContacts(selectedList._id, cPage);
      loadLists();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCsvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!selectedList || !csvText.trim()) return toast.error('Please upload a CSV file first');
    setImporting(true);
    try {
      const { data } = await apiClient.post(`/v1/email-marketing/lists/${selectedList._id}/import`, {
        csvText,
        markConsented,
      });
      setImportResult(data.data);
      toast.success(`Imported ${data.data.imported} contacts`);
      loadContacts(selectedList._id, 1);
      loadLists();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const downloadImportErrors = () => {
    const errs = importResult?.errors || [];
    if (!errs.length) return;
    const lines = ['Row,Email,Reason', ...errs.map((e) => `"${e.row}","${e.email}","${String(e.reason).replace(/"/g, '""')}"`)];
    const url = window.URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import-errors.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleAddSuppression = async () => {
    if (!supEmail.trim()) return;
    try {
      await apiClient.post('/v1/email-marketing/suppressions', { email: supEmail.trim(), reason: supReason });
      toast.success('Email added to suppression list');
      setSupEmail('');
      loadSuppressions();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDeleteList = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.delete(`/v1/email-marketing/lists/${deleteTarget._id}`);
      toast.success('List deleted');
      if (selectedList?._id === deleteTarget._id) setSelectedList(null);
      setDeleteTarget(null);
      loadLists();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contact Lists & Consent"
        description="Manage marketing audiences, CSV imports, duplicate detection, unsubscribes, and bounce suppressions."
        actions={canManage ? <Button icon={Plus} onClick={() => setCreateOpen(true)}>New Contact List</Button> : null}
      />

      <div className="inline-flex rounded-xl p-1 liquid-glass-subtle gap-1">
        <button type="button" onClick={() => setTab('lists')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${tab === 'lists' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <Users className="w-3.5 h-3.5 inline mr-1" /> Contact Lists
        </button>
        {canManage && (
          <button type="button" onClick={() => setTab('suppressions')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${tab === 'suppressions' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <ShieldBan className="w-3.5 h-3.5 inline mr-1" /> Suppressions & Unsubscribes
          </button>
        )}
      </div>

      {tab === 'lists' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SectionCard title="Lists" bodyClassName="p-0" className="lg:col-span-1">
            <DataTable
              rows={lists}
              loading={loading}
              onRowClick={(l) => { setCPage(1); loadContacts(l._id, 1); }}
              emptyTitle="No lists yet"
              columns={[
                {
                  key: 'name',
                  label: 'List',
                  render: (l) => (
                    <div>
                      <p className="font-semibold text-slate-900">{l.name}</p>
                      <p className="text-[11px] text-slate-500">{l.subscribedContacts || 0} opted-in / {l.totalContacts || 0} total</p>
                    </div>
                  ),
                },
                {
                  key: 'del',
                  label: '',
                  render: (l) => canManage ? <Button size="sm" variant="ghost" icon={Trash2} onClick={(e) => { e.stopPropagation(); setDeleteTarget(l); }} /> : null,
                },
              ]}
            />
          </SectionCard>

          <SectionCard
            title={selectedList ? selectedList.name : 'Select a contact list'}
            subtitle={selectedList ? `Created ${formatDate(selectedList.createdAt)}` : 'Click any list on the left to inspect or import contacts'}
            className="lg:col-span-2"
            action={
              selectedList && canManage ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" icon={Upload} onClick={() => { setImportResult(null); setCsvText(''); setImportOpen(true); }}>Import CSV</Button>
                  <Button size="sm" icon={Plus} onClick={() => setAddContactOpen(true)}>Add Contact</Button>
                </div>
              ) : null
            }
            bodyClassName="p-0"
          >
            {selectedList ? (
              <>
                <DataTable
                  rows={contacts}
                  emptyTitle="No contacts in this list yet"
                  columns={[
                    { key: 'name', label: 'Name', render: (c) => c.fullName || '—' },
                    { key: 'email', label: 'Email' },
                    { key: 'company', label: 'Company', render: (c) => c.company || '—' },
                    { key: 'city', label: 'City', render: (c) => c.city || '—' },
                    { key: 'consent', label: 'Consent', render: (c) => <StatusBadge tone={c.consentStatus === 'opted_in' ? 'green' : c.consentStatus === 'opted_out' ? 'red' : 'amber'}>{c.consentStatus}</StatusBadge> },
                  ]}
                />
                <Pagination pagination={cPagination} onPageChange={(p) => { setCPage(p); loadContacts(selectedList._id, p); }} />
              </>
            ) : (
              <div className="p-8 text-center text-sm text-slate-400">Select a contact list to manage subscribers.</div>
            )}
          </SectionCard>
        </div>
      ) : (
        <div className="space-y-4">
          <SectionCard title="Add to Suppression List" subtitle="Suppressed emails will never receive marketing campaigns.">
            <div className="flex flex-col sm:flex-row gap-3">
              <Input type="email" placeholder="email@example.com" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} />
              <Select
                value={supReason}
                onChange={(e) => setSupReason(e.target.value)}
                className="sm:w-48"
                options={[
                  { value: 'manual', label: 'Manual Block' },
                  { value: 'unsubscribe', label: 'Unsubscribe' },
                  { value: 'hard_bounce', label: 'Hard Bounce' },
                  { value: 'complaint', label: 'Complaint' },
                ]}
              />
              <Button onClick={handleAddSuppression}>Suppress</Button>
            </div>
          </SectionCard>

          <SectionCard title="Suppressed & Unsubscribed Emails" bodyClassName="p-0">
            <DataTable
              rows={suppressions}
              emptyTitle="No suppressed emails yet"
              columns={[
                { key: 'email', label: 'Email' },
                { key: 'reason', label: 'Reason', render: (r) => <StatusBadge tone="red">{r.reason}</StatusBadge> },
                { key: 'detail', label: 'Detail', render: (r) => r.detail || '—' },
                { key: 'date', label: 'Date', render: (r) => formatDate(r.suppressedAt) },
                {
                  key: 'rm',
                  label: '',
                  render: (r) => (
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={async () => { await apiClient.delete(`/v1/email-marketing/suppressions/${r._id}`); loadSuppressions(); }} />
                  ),
                },
              ]}
            />
          </SectionCard>
        </div>
      )}

      {/* Modals */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Contact List" size="sm" footer={<><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button><Button onClick={handleCreateList}>Create</Button></>}>
        <div className="space-y-3">
          <Input label="List Name" required value={listForm.name} onChange={(e) => setListForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. December Newsletter Subscribers" />
          <Input label="Description" value={listForm.description} onChange={(e) => setListForm((f) => ({ ...f, description: e.target.value }))} />
          <Select label="Website (optional)" placeholder="General" value={listForm.websiteId} onChange={(e) => setListForm((f) => ({ ...f, websiteId: e.target.value }))} options={websites.map((w) => ({ value: w._id, label: w.name }))} />
        </div>
      </Modal>

      <Modal open={addContactOpen} onClose={() => setAddContactOpen(false)} title="Add Contact" size="md" footer={<><Button variant="secondary" onClick={() => setAddContactOpen(false)}>Cancel</Button><Button onClick={handleAddContact}>Save Contact</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Email" type="email" required value={contactForm.email} onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))} />
          <Input label="First Name" value={contactForm.firstName} onChange={(e) => setContactForm((f) => ({ ...f, firstName: e.target.value }))} />
          <Input label="Last Name" value={contactForm.lastName} onChange={(e) => setContactForm((f) => ({ ...f, lastName: e.target.value }))} />
          <Input label="Company" value={contactForm.company} onChange={(e) => setContactForm((f) => ({ ...f, company: e.target.value }))} />
          <Input label="City" value={contactForm.city} onChange={(e) => setContactForm((f) => ({ ...f, city: e.target.value }))} />
          <Select label="Marketing Consent" value={contactForm.consentStatus} onChange={(e) => setContactForm((f) => ({ ...f, consentStatus: e.target.value }))} options={[{ value: 'opted_in', label: 'Opted In (Consented)' }, { value: 'pending', label: 'Pending Consent' }, { value: 'opted_out', label: 'Opted Out' }]} />
        </div>
      </Modal>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import CSV Contacts" description="Upload a CSV with columns like email, first_name, last_name, company, city. Existing CRM records are never overwritten." size="md" footer={<><Button variant="secondary" onClick={() => setImportOpen(false)}>Close</Button><Button loading={importing} onClick={handleImport}>Import Now</Button></>}>
        <div className="space-y-4">
          <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="block w-full text-xs text-slate-600" />
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={markConsented} onChange={(e) => setMarkConsented(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
            I confirm these contacts have explicitly consented to receive marketing emails.
          </label>
          {importResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <p><strong>Imported:</strong> {importResult.imported} / {importResult.totalRows}</p>
              <p><strong>Duplicates skipped:</strong> {importResult.duplicates} · <strong>Invalid:</strong> {importResult.invalid} · <strong>Suppressed:</strong> {importResult.suppressed}</p>
              <p><strong>Matched existing CRM records (read-only):</strong> {importResult.matchedCrm}</p>
              {importResult.errors?.length > 0 && (
                <Button size="sm" variant="secondary" icon={Download} onClick={downloadImportErrors}>
                  Download Error Report ({importResult.errors.length})
                </Button>
              )}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={handleDeleteList} title="Delete Contact List?" message={`Delete "${deleteTarget?.name || ''}"?`} confirmLabel="Delete" variant="danger" />
    </div>
  );
}
