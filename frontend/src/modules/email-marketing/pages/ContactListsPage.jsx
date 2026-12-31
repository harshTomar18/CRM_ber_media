import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Plus, Upload, Trash2, Users, ShieldBan, Download, FolderKanban, Edit2, FileSpreadsheet, FileText, X, CheckCircle2 } from 'lucide-react';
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

const ALLOWED_EXTS = ['.csv', '.txt', '.xlsx', '.xls', '.pdf'];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function getFileMeta(fileName = '') {
  const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
  if (ext === '.xlsx' || ext === '.xls') {
    return {
      label: 'EXCEL',
      badgeClass: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
      iconClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300',
      Icon: FileSpreadsheet,
    };
  }
  if (ext === '.pdf') {
    return {
      label: 'PDF',
      badgeClass: 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300',
      iconClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
      Icon: FileText,
    };
  }
  return {
    label: 'CSV',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-300',
    iconClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300',
    Icon: FileSpreadsheet,
  };
}

function formatFileSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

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

  // Global Import CSV / Excel / PDF modal
  const [importOpen, setImportOpen] = useState(false);
  const [importTargetListId, setImportTargetListId] = useState('');
  const [importNewListName, setImportNewListName] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [markConsented, setMarkConsented] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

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
    setSelectedFile(null);
    setDragActive(false);
    setCsvText('');
    setImportNewListName('');
    setImportTargetListId(preselectedListId || selectedList?._id || lists[0]?._id || '__new__');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setImportOpen(true);
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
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

  const acceptContactFile = (file) => {
    if (!file) return;
    const dotIdx = file.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    if (!ALLOWED_EXTS.includes(ext)) {
      toast.error('Unsupported file. Please upload CSV, Excel (.xlsx, .xls), or PDF.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error('File is too large. Maximum allowed size is 10 MB.');
      return;
    }
    setSelectedFile(file);
    setImportResult(null);
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    acceptContactFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    acceptContactFile(file);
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
    if (!selectedFile && !csvText.trim()) {
      return toast.error('Please upload a CSV / Excel / PDF file or paste rows first');
    }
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

      let response;
      if (selectedFile) {
        const fd = new FormData();
        fd.append('file', selectedFile);
        fd.append('markConsented', String(markConsented));
        response = await apiClient.post(`/v1/email-marketing/lists/${targetListId}/import-file`, fd, {
          headers: { 'Content-Type': undefined },
        });
      } else {
        response = await apiClient.post(`/v1/email-marketing/lists/${targetListId}/import`, {
          csvText,
          markConsented,
        });
      }
      const result = response.data.data;
      setImportResult(result);
      toast.success(`Imported ${result.imported} contacts`);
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
                Import Contacts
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
              emptyDescription="Click New Contact List or Import Contacts above."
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
                  <Button size="sm" variant="secondary" icon={Upload} onClick={() => openImportModal(selectedList._id)}>Import File</Button>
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

      {/* Upgraded Global Import CSV / Excel / PDF / Paste Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Contacts (CSV, Excel, PDF or Paste)"
        description="Upload a CSV, Excel (.xlsx / .xls), or PDF file — or paste rows copied from Sheets. Existing CRM records are never overwritten."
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
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
              Upload Contact File
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xls,.pdf,text/csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileInputChange}
              className="hidden"
            />

            {selectedFile ? (() => {
              const meta = getFileMeta(selectedFile.name);
              const FileIcon = meta.Icon;
              return (
                <div className="flex items-center gap-3 rounded-2xl border border-indigo-400/35 bg-white/60 dark:bg-slate-900/50 p-3.5 shadow-sm backdrop-blur-md">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${meta.iconClass}`}>
                    <FileIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {selectedFile.name}
                      </p>
                      <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatFileSize(selectedFile.size)} · Ready to import
                    </p>
                    {meta.label === 'PDF' && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-300 mt-1">
                        Extracts email addresses (and matching names/phones) from text-based PDFs. Scanned image PDFs aren&apos;t supported.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
                      Change
                    </Button>
                    <button
                      type="button"
                      onClick={clearSelectedFile}
                      title="Remove file"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })() : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragActive(false);
                }}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`group flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border-2 border-dashed px-5 py-5 transition-all duration-200 cursor-pointer backdrop-blur-md ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-500/10 scale-[1.005] shadow-md shadow-indigo-500/15'
                    : 'border-slate-300/80 dark:border-white/20 bg-white/40 dark:bg-slate-900/35 hover:border-indigo-400 hover:bg-white/65 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-3.5 text-center sm:text-left">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                    dragActive
                      ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/30'
                      : 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300'
                  }`}>
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {dragActive ? 'Drop your file here' : 'Drag & drop your file here'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Supports CSV, Excel (.xlsx, .xls) and PDF · Max 10 MB
                    </p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mt-2">
                      <span className="rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-bold">CSV</span>
                      <span className="rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold">XLSX / XLS</span>
                      <span className="rounded-md bg-rose-500/10 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold">PDF</span>
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={Upload}
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                >
                  Choose File
                </Button>
              </div>
            )}
          </div>

          <Textarea
            label={selectedFile ? 'Or Paste CSV Data Instead (ignored while a file is selected)' : 'Or Paste CSV Data Directly'}
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={SAMPLE_CSV}
            disabled={Boolean(selectedFile)}
            className="font-mono text-xs disabled:opacity-60"
          />

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={markConsented} onChange={(e) => setMarkConsented(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
            I confirm these contacts have explicitly consented to receive marketing emails.
          </label>

          {importResult && (
            <div className="rounded-2xl border border-emerald-300/70 bg-emerald-50/90 dark:border-emerald-500/35 dark:bg-emerald-500/10 p-3.5 text-xs text-emerald-950 dark:text-emerald-100 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Import Complete{importResult.fileName ? ` — ${importResult.fileName}` : ''}
                </span>
              </div>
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
