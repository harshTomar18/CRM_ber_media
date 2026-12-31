import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Upload, Trash2, Users, ShieldBan, Download, FolderKanban, Edit2, FileSpreadsheet } from 'lucide-react';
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
import { EmptyState } from '../../../components/feedback/EmptyState';
import { formatDate, extractErrorMessage } from '../../../utils/format';

const SAMPLE_CSV = `email,first_name,last_name,company,city,phone
rahul@example.com,Rahul,Sharma,Apex Digital,Delhi,+91 9876543210
priya@example.com,Priya,Verma,Bright Media,Mumbai,+91 9811122233`;

export function ContactListsPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const canManage = user?.role === 'ADMIN' || hasPermission('email_marketing.manage_lists');

  const [tab, setTab] = useState('lists'); // 'lists' | 'groups' | 'suppressions'
  const [lists, setLists] = useState([]);
  const [groups, setGroups] = useState([]);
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

  // Group modal state
  const [groupOpen, setGroupOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [groupForm, setGroupForm] = useState({ name: '', description: '', color: '#4f46e5', listIds: [], websiteId: '' });

  const [addContactOpen, setAddContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ email: '', firstName: '', lastName: '', company: '', city: '', consentStatus: 'opted_in' });

  // Global Import CSV modal
  const [importOpen, setImportOpen] = useState(false);
  const [importTargetListId, setImportTargetListId] = useState('');
  const [importNewListName, setImportNewListName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [markConsented, setMarkConsented] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null); // { type: 'list' | 'group', item }

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, gRes, wRes] = await Promise.all([
        apiClient.get('/v1/email-marketing/lists?limit=100'),
        apiClient.get('/v1/email-marketing/groups?limit=100'),
        apiClient.get('/websites/options'),
      ]);
      setLists(lRes.data?.data?.items || []);
      setGroups(gRes.data?.data?.items || []);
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
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === 'suppressions' && canManage) loadSuppressions();
  }, [tab, canManage, loadSuppressions]);

  const openImportModal = (preselectedListId = '') => {
    setImportResult(null);
    setCsvText('');
    setImportNewListName('');
    setImportTargetListId(preselectedListId || selectedList?._id || lists[0]?._id || '__new__');
    setImportOpen(true);
  };

  const openCreateGroup = () => {
    setEditingGroup(null);
    setGroupForm({ name: '', description: '', color: '#4f46e5', listIds: [], websiteId: '' });
    setGroupOpen(true);
  };

  const openEditGroup = (g) => {
    setEditingGroup(g);
    setGroupForm({
      name: g.name || '',
      description: g.description || '',
      color: g.color || '#4f46e5',
      listIds: (g.listIds || []).map((l) => l._id || l),
      websiteId: g.websiteId?._id || g.websiteId || '',
    });
    setGroupOpen(true);
  };

  const handleSaveGroup = async () => {
    if (!groupForm.name.trim()) return toast.error('Group name is required');
    try {
      const payload = { ...groupForm, name: groupForm.name.trim(), websiteId: groupForm.websiteId || null };
      if (editingGroup) {
        await apiClient.patch(`/v1/email-marketing/groups/${editingGroup._id}`, payload);
        toast.success('Group updated');
      } else {
        await apiClient.post('/v1/email-marketing/groups', payload);
        toast.success('Group created');
      }
      setGroupOpen(false);
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const toggleGroupList = (lid) => {
    setGroupForm((f) => ({
      ...f,
      listIds: f.listIds.includes(lid) ? f.listIds.filter((x) => x !== lid) : [...f.listIds, lid],
    }));
  };

  const handleCreateList = async () => {
    if (!listForm.name.trim()) return toast.error('List name is required');
    try {
      await apiClient.post('/v1/email-marketing/lists', { ...listForm, websiteId: listForm.websiteId || null });
      toast.success('Contact list created');
      setCreateOpen(false);
      setListForm({ name: '', description: '', websiteId: '' });
      loadAll();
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
      loadAll();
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

  const downloadSampleCsv = () => {
    const url = window.URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-contacts.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (!csvText.trim()) return toast.error('Please upload a CSV file or paste rows first');
    setImporting(true);
    try {
      let targetListId = importTargetListId;
      if (targetListId === '__new__' || !targetListId) {
        if (!importNewListName.trim()) {
          setImporting(false);
          return toast.error('Enter a new list name or pick an existing list');
        }
        const created = await apiClient.post('/v1/email-marketing/lists', {
          name: importNewListName.trim(),
          sourceType: 'csv_import',
        });
        targetListId = created.data.data.list._id;
      }

      const { data } = await apiClient.post(`/v1/email-marketing/lists/${targetListId}/import`, {
        csvText,
        markConsented,
      });
      setImportResult(data.data);
      toast.success(`Imported ${data.data.imported} contacts`);
      await loadAll();
      await loadContacts(targetListId, 1);
      setImportTargetListId(targetListId);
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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === 'group') {
        await apiClient.delete(`/v1/email-marketing/groups/${deleteTarget.item._id}`);
        toast.success('Group deleted');
      } else {
        await apiClient.delete(`/v1/email-marketing/lists/${deleteTarget.item._id}`);
        if (selectedList?._id === deleteTarget.item._id) setSelectedList(null);
        toast.success('List deleted');
      }
      setDeleteTarget(null);
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contact Lists, Groups & Imports"
        description="Organize contacts into Lists & reusable Groups so selecting an audience and launching emails takes 1 click."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Upload} onClick={() => openImportModal()}>
                Import Contacts (CSV)
              </Button>
              <Button variant="secondary" icon={FolderKanban} onClick={openCreateGroup}>
                New Group
              </Button>
              <Button icon={Plus} onClick={() => setCreateOpen(true)}>
                New Contact List
              </Button>
            </div>
          ) : null
        }
      />

      <div className="inline-flex flex-wrap rounded-xl p-1 liquid-glass-subtle gap-1">
        <button type="button" onClick={() => setTab('lists')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${tab === 'lists' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <Users className="w-3.5 h-3.5 inline mr-1" /> Contact Lists ({lists.length})
        </button>
        <button type="button" onClick={() => setTab('groups')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${tab === 'groups' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <FolderKanban className="w-3.5 h-3.5 inline mr-1" /> Groups ({groups.length})
        </button>
        {canManage && (
          <button type="button" onClick={() => setTab('suppressions')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${tab === 'suppressions' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <ShieldBan className="w-3.5 h-3.5 inline mr-1" /> Suppressions
          </button>
        )}
      </div>

      {tab === 'lists' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SectionCard title="Lists" bodyClassName="p-0" className="lg:col-span-1">
            <DataTable
              rows={lists}
              loading={loading}
              onRowClick={(l) => { setCPage(1); loadContacts(l._id, 1); }}
              emptyTitle="No lists yet"
              emptyDescription="Click New Contact List or Import Contacts (CSV) above."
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
                  render: (l) => canManage ? <Button size="sm" variant="ghost" icon={Trash2} onClick={(e) => { e.stopPropagation(); setDeleteTarget({ type: 'list', item: l }); }} /> : null,
                },
              ]}
            />
          </SectionCard>

          <SectionCard
            title={selectedList ? selectedList.name : 'Select a contact list'}
            subtitle={selectedList ? `Created ${formatDate(selectedList.createdAt)}` : 'Click any list on the left to inspect or add contacts'}
            className="lg:col-span-2"
            action={
              selectedList && canManage ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" icon={Upload} onClick={() => openImportModal(selectedList._id)}>Import CSV</Button>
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
      )}

      {tab === 'groups' && (
        groups.length === 0 ? (
          <SectionCard>
            <EmptyState
              title="No contact groups yet"
              description="Group multiple contact lists together (e.g. VIP Clients, Delhi Prospects) to select an entire audience in 1 click when launching campaigns."
              action={canManage ? <Button icon={Plus} onClick={openCreateGroup}>Create First Group</Button> : null}
            />
          </SectionCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {groups.map((g) => (
              <SectionCard key={g._id} className="flex flex-col">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: g.color || '#4f46e5' }} />
                    <h3 className="text-sm font-semibold text-slate-900 truncate">{g.name}</h3>
                  </div>
                  <StatusBadge tone="indigo">{(g.listIds || []).length} lists</StatusBadge>
                </div>
                {g.description && <p className="text-xs text-slate-500 mb-2">{g.description}</p>}
                <p className="text-xs text-slate-600 mb-2">
                  <strong>{g.subscribedContacts || 0}</strong> opted-in · {g.totalContacts || 0} total contacts
                </p>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {(g.listIds || []).map((l) => (
                    <span key={l._id || l} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                      {l.name || 'List'}
                    </span>
                  ))}
                </div>
                {canManage && (
                  <div className="flex items-center gap-1.5 pt-3 border-t border-slate-100 mt-auto">
                    <Button size="sm" variant="secondary" icon={Edit2} onClick={() => openEditGroup(g)}>Edit</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDeleteTarget({ type: 'group', item: g })} />
                  </div>
                )}
              </SectionCard>
            ))}
          </div>
        )
      )}

      {tab === 'suppressions' && (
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

      {/* Create List Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Contact List" size="sm" footer={<><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button><Button onClick={handleCreateList}>Create</Button></>}>
        <div className="space-y-3">
          <Input label="List Name" required value={listForm.name} onChange={(e) => setListForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. December Newsletter Subscribers" />
          <Input label="Description" value={listForm.description} onChange={(e) => setListForm((f) => ({ ...f, description: e.target.value }))} />
          <Select label="Website (optional)" placeholder="General" value={listForm.websiteId} onChange={(e) => setListForm((f) => ({ ...f, websiteId: e.target.value }))} options={websites.map((w) => ({ value: w._id, label: w.name }))} />
        </div>
      </Modal>

      {/* Create / Edit Group Modal */}
      <Modal
        open={groupOpen}
        onClose={() => setGroupOpen(false)}
        title={editingGroup ? `Edit Group: ${editingGroup.name}` : 'Create Contact Group'}
        description="Bundle multiple contact lists into one reusable group for 1-click campaign sending."
        size="md"
        footer={<><Button variant="secondary" onClick={() => setGroupOpen(false)}>Cancel</Button><Button onClick={handleSaveGroup}>{editingGroup ? 'Save Changes' : 'Create Group'}</Button></>}
      >
        <div className="space-y-3">
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Input label="Group Name" required value={groupForm.name} onChange={(e) => setGroupForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. VIP Clients / Delhi Leads" />
            </div>
            <label className="space-y-1.5 text-xs shrink-0">
              <span className="block font-medium text-slate-700">Color</span>
              <input type="color" className="w-11 h-9 rounded-lg cursor-pointer" value={groupForm.color} onChange={(e) => setGroupForm((f) => ({ ...f, color: e.target.value }))} />
            </label>
          </div>
          <Input label="Description (optional)" value={groupForm.description} onChange={(e) => setGroupForm((f) => ({ ...f, description: e.target.value }))} />
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-semibold text-slate-700 mb-2">Include Contact Lists</p>
            {lists.length === 0 ? (
              <p className="text-xs text-slate-500">Create or import a contact list first.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {lists.map((l) => (
                  <label key={l._id} className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-50 rounded-lg px-2 py-1.5">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={groupForm.listIds.includes(l._id)} onChange={() => toggleGroupList(l._id)} className="rounded border-slate-300 text-indigo-600" />
                      <span className="font-medium text-slate-900">{l.name}</span>
                    </span>
                    <span className="text-slate-500">{l.totalContacts || 0} contacts</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Add Manual Contact */}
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

      {/* Upgraded Global Import CSV / Paste Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Contacts (CSV or Paste)"
        description="Upload a CSV file or paste rows copied from Excel / Google Sheets. Existing CRM records are never overwritten."
        size="lg"
        footer={<><Button variant="secondary" icon={FileSpreadsheet} onClick={downloadSampleCsv}>Sample CSV</Button><Button variant="secondary" onClick={() => setImportOpen(false)}>Close</Button><Button loading={importing} icon={Upload} onClick={handleImport}>Import Contacts</Button></>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Target Contact List"
              value={importTargetListId}
              onChange={(e) => setImportTargetListId(e.target.value)}
              options={[
                { value: '__new__', label: '+ Create New Contact List...' },
                ...lists.map((l) => ({ value: l._id, label: `${l.name} (${l.totalContacts || 0})` })),
              ]}
            />
            {importTargetListId === '__new__' && (
              <Input
                label="New List Name"
                required
                placeholder="e.g. Imported Clients Jan 2027"
                value={importNewListName}
                onChange={(e) => setImportNewListName(e.target.value)}
              />
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Upload .CSV File</label>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="block w-full text-xs text-slate-600" />
          </div>

          <Textarea
            label="Or Paste CSV Data Directly"
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={SAMPLE_CSV}
            className="font-mono text-xs"
          />

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={markConsented} onChange={(e) => setMarkConsented(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
            I confirm these contacts have explicitly consented to receive marketing emails.
          </label>

          {importResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs space-y-1.5">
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete ${deleteTarget?.type === 'group' ? 'Contact Group' : 'Contact List'}?`}
        message={`Delete "${deleteTarget?.item?.name || ''}"?`}
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
