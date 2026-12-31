import React, { useEffect, useState, useCallback } from 'react';
import {
  Sparkles,
  Search,
  Globe,
  KeyRound,
  Users,
  UserPlus,
  Download,
  ExternalLink,
  Star,
  CheckCircle2,
  AlertCircle,
  Save,
} from 'lucide-react';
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
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { extractErrorMessage } from '../../../utils/format';

const COUNTRY_OPTIONS = [
  { value: 'in', label: 'India (IN)' },
  { value: 'us', label: 'United States (US)' },
  { value: 'gb', label: 'United Kingdom (UK)' },
  { value: 'ae', label: 'UAE (AE)' },
  { value: 'ca', label: 'Canada (CA)' },
  { value: 'au', label: 'Australia (AU)' },
];

export function LeadFinderPage() {
  const toast = useToast();
  const [tab, setTab] = useState('search'); // 'search' | 'urls' | 'settings'

  // Search tab state
  const [keyword, setKeyword] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('in');
  const [pageNum, setPageNum] = useState(1);
  const [enrichEmails, setEnrichEmails] = useState(true);
  const [searching, setSearching] = useState(false);

  // URL tab state
  const [urlsText, setUrlsText] = useState('');
  const [extracting, setExtracting] = useState(false);

  // Results state
  const [results, setResults] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [resultsSource, setResultsSource] = useState('search'); // 'search' | 'urls'
  const [urlPage, setUrlPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [lastQueryLabel, setLastQueryLabel] = useState('');

  // Metadata
  const [lists, setLists] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [settings, setSettings] = useState(null);
  const [keyForm, setKeyForm] = useState({ geminiApiKey: '', geminiModel: 'gemini-2.5-flash', serperApiKey: '' });
  const [savingKeys, setSavingKeys] = useState(false);
  const [testingKeys, setTestingKeys] = useState(false);

  // Save to Contact List modal
  const [listModalOpen, setListModalOpen] = useState(false);
  const [targetListId, setTargetListId] = useState('__new__');
  const [newListName, setNewListName] = useState('');
  const [markConsented, setMarkConsented] = useState(false);
  const [savingToList, setSavingToList] = useState(false);

  // Save to CRM Leads modal
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [targetWebsiteId, setTargetWebsiteId] = useState('');
  const [savingToLeads, setSavingToLeads] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [sRes, lRes, wRes] = await Promise.all([
        apiClient.get('/lead-finder/settings'),
        apiClient.get('/v1/email-marketing/lists?limit=100').catch(() => ({ data: { data: { items: [] } } })),
        apiClient.get('/websites/options').catch(() => ({ data: { data: { items: [] } } })),
      ]);
      const st = sRes.data?.data?.settings || null;
      setSettings(st);
      if (st?.geminiModel) setKeyForm((f) => ({ ...f, geminiModel: st.geminiModel }));
      const loadedLists = lRes.data?.data?.items || [];
      const loadedSites = wRes.data?.data?.items || [];
      setLists(loadedLists);
      setWebsites(loadedSites);
      if (loadedSites[0]?._id) setTargetWebsiteId((cur) => cur || loadedSites[0]._id);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }, [toast]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const runSearch = async (targetPage = 1) => {
    if (!keyword.trim()) return toast.error('Enter a business keyword (e.g. Digital Marketing Agency)');
    setSearching(true);
    try {
      const { data } = await apiClient.post('/lead-finder/search', {
        keyword: keyword.trim(),
        city: city.trim(),
        country,
        page: Number(targetPage) || 1,
        enrichEmails,
      });
      const items = data?.data?.items || [];
      setPageNum(Number(targetPage) || 1);
      setResultsSource('search');
      setResults(items);
      setPagination(data?.data?.pagination || null);
      setSelectedIds(items.filter((r) => r.email).map((r) => r.id));
      setLastQueryLabel(`${data?.data?.query || keyword} · Page ${targetPage}`);
      toast.success(`Page ${targetPage}: found ${items.length} businesses (${data?.data?.withEmail || 0} with emails)`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = (e) => {
    e?.preventDefault();
    runSearch(pageNum);
  };

  const handleExtractUrls = async () => {
    const urls = urlsText.split(/\r?\n/).map((u) => u.trim()).filter(Boolean);
    if (!urls.length) return toast.error('Paste at least one website URL');
    setExtracting(true);
    try {
      const { data } = await apiClient.post('/lead-finder/extract-urls', { urls });
      const items = data?.data?.items || [];
      setResultsSource('urls');
      setUrlPage(1);
      setResults(items);
      setPagination({ page: 1, limit: 10, total: items.length, totalPages: Math.max(1, Math.ceil(items.length / 10)) });
      setSelectedIds(items.filter((r) => r.email).map((r) => r.id));
      setLastQueryLabel(`${urls.length} URL(s)`);
      toast.success(`Extracted ${items.length} site(s) (${data?.data?.withEmail || 0} with emails)`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveKeys = async () => {
    setSavingKeys(true);
    try {
      const payload = { geminiModel: keyForm.geminiModel.trim() || 'gemini-2.5-flash' };
      if (keyForm.geminiApiKey.trim()) payload.geminiApiKey = keyForm.geminiApiKey.trim();
      if (keyForm.serperApiKey.trim()) payload.serperApiKey = keyForm.serperApiKey.trim();
      const { data } = await apiClient.patch('/lead-finder/settings', payload);
      setSettings(data?.data?.settings || null);
      setKeyForm((f) => ({ ...f, geminiApiKey: '', serperApiKey: '' }));
      toast.success('API keys saved securely (AES-256-GCM encrypted)');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingKeys(false);
    }
  };

  const handleTestKeys = async () => {
    setTestingKeys(true);
    try {
      const { data } = await apiClient.post('/lead-finder/settings/test');
      if (data?.data?.ok) toast.success(data.data.message);
      else toast.error(data?.data?.message || 'One or both keys failed');
      loadMeta();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setTestingKeys(false);
    }
  };

  const selectedRows = results.filter((r) => selectedIds.includes(r.id));

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === results.length) setSelectedIds([]);
    else setSelectedIds(results.map((r) => r.id));
  };

  const handleSaveToList = async () => {
    if (!selectedRows.length) return toast.error('Select at least one row');
    if (targetListId === '__new__' && !newListName.trim()) return toast.error('Enter a new list name');
    setSavingToList(true);
    try {
      const { data } = await apiClient.post('/lead-finder/save-to-list', {
        items: selectedRows,
        listId: targetListId,
        newListName: newListName.trim(),
        markConsented,
      });
      const res = data?.data || {};
      toast.success(`Saved ${res.saved || 0} contact(s) to "${res.listName}"${res.skippedNoEmail ? ` (${res.skippedNoEmail} had no email)` : ''}`);
      setListModalOpen(false);
      setNewListName('');
      loadMeta();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingToList(false);
    }
  };

  const handleSaveToLeads = async () => {
    if (!selectedRows.length) return toast.error('Select at least one row');
    setSavingToLeads(true);
    try {
      const { data } = await apiClient.post('/lead-finder/save-to-leads', {
        items: selectedRows,
        websiteId: targetWebsiteId || null,
      });
      const res = data?.data || {};
      toast.success(`Created ${res.created || 0} CRM Lead(s) under "${res.websiteName}"${res.skippedDuplicate ? ` (${res.skippedDuplicate} duplicates skipped)` : ''}`);
      setLeadModalOpen(false);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingToLeads(false);
    }
  };

  const exportCsv = () => {
    const rows = selectedRows.length ? selectedRows : results;
    if (!rows.length) return;
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Business Name', 'Email', 'Phone', 'Website', 'Category', 'City', 'Address', 'Rating'].map(esc).join(','),
      ...rows.map((r) => [r.businessName, r.email, r.phone, r.website, r.category, r.city, r.address, r.rating ?? ''].map(esc).join(',')),
    ];
    const url = window.URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `lead-finder-export.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Lead Finder (Serper + Gemini)"
        description="Search public Google business listings or extract contacts from public websites with Gemini AI — save straight to Contact Lists or CRM Leads."
        actions={
          <div className="flex flex-wrap gap-2">
            <StatusBadge tone={settings?.hasSerperKey ? 'green' : 'amber'}>
              Serper: {settings?.hasSerperKey ? `Ready (${settings.serperSource})` : 'Missing'}
            </StatusBadge>
            <StatusBadge tone={settings?.hasGeminiKey ? 'green' : 'amber'}>
              Gemini: {settings?.hasGeminiKey ? `Ready (${settings.geminiSource})` : 'Missing'}
            </StatusBadge>
          </div>
        }
      />

      <div className="inline-flex flex-wrap rounded-xl p-1 liquid-glass-subtle gap-1">
        <button type="button" onClick={() => setTab('search')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${tab === 'search' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          <Search className="w-3.5 h-3.5" /> Business Search
        </button>
        <button type="button" onClick={() => setTab('urls')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${tab === 'urls' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          <Globe className="w-3.5 h-3.5" /> Extract from URLs
        </button>
        <button type="button" onClick={() => setTab('settings')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${tab === 'settings' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          <KeyRound className="w-3.5 h-3.5" /> API Keys &amp; Settings
        </button>
      </div>

      {tab === 'search' && (
        <SectionCard title="Search Public Business Listings" subtitle="Powered by Serper Google Places + public website email extraction.">
          <form onSubmit={handleSearch} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <Input label="Business Keyword" required value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="e.g. Digital Marketing Agency" />
              <Input label="City / Location" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Delhi, Mumbai, Noida" />
              <Select label="Country" value={country} onChange={(e) => setCountry(e.target.value)} options={COUNTRY_OPTIONS} />
              <Select
                label="Result Page"
                value={String(pageNum)}
                onChange={(e) => setPageNum(Number(e.target.value))}
                options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: String(n), label: `Page ${n}` }))}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={enrichEmails} onChange={(e) => setEnrichEmails(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
                Also visit public business websites to find emails (recommended)
              </label>
              <Button type="submit" icon={Sparkles} loading={searching}>
                Find Businesses
              </Button>
            </div>
          </form>
        </SectionCard>
      )}

      {tab === 'urls' && (
        <SectionCard title="Extract Contacts from Public Website URLs" subtitle="Paste up to 10 public website URLs (one per line). Gemini AI cleans business name, email, phone, city & category.">
          <div className="space-y-3">
            <Textarea
              rows={5}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              placeholder={'https://exampleagency.com\nhttps://anotherbusiness.in'}
              className="font-mono text-xs"
            />
            <div className="flex justify-end">
              <Button icon={Sparkles} loading={extracting} onClick={handleExtractUrls}>
                Extract with Gemini AI
              </Button>
            </div>
          </div>
        </SectionCard>
      )}

      {tab === 'settings' && (
        <SectionCard
          title="API Keys & Settings"
          subtitle="Keys are encrypted with AES-256-GCM at rest and never exposed back to the browser. Blank fields keep existing DB or .env keys."
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" loading={testingKeys} onClick={handleTestKeys}>Test Both Keys</Button>
              <Button size="sm" icon={Save} loading={savingKeys} onClick={handleSaveKeys}>Save Keys</Button>
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label={`Serper API Key ${settings?.hasSerperKey ? `(configured via ${settings.serperSource})` : ''}`}
              type="password"
              value={keyForm.serperApiKey}
              onChange={(e) => setKeyForm((f) => ({ ...f, serperApiKey: e.target.value }))}
              placeholder="Leave blank to keep existing key"
            />
            <Input
              label={`Gemini API Key ${settings?.hasGeminiKey ? `(configured via ${settings.geminiSource})` : ''}`}
              type="password"
              value={keyForm.geminiApiKey}
              onChange={(e) => setKeyForm((f) => ({ ...f, geminiApiKey: e.target.value }))}
              placeholder="Leave blank to keep existing key"
            />
            <Input
              label="Gemini Model"
              value={keyForm.geminiModel}
              onChange={(e) => setKeyForm((f) => ({ ...f, geminiModel: e.target.value }))}
              placeholder="gemini-2.5-flash"
            />
          </div>
          {settings?.lastTestMessage && (
            <div className={`mt-4 rounded-xl border p-3 text-xs flex items-center gap-2 ${settings.lastTestStatus === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30' : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'}`}>
              {settings.lastTestStatus === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{settings.lastTestMessage}</span>
            </div>
          )}
        </SectionCard>
      )}

      {tab !== 'settings' && results.length > 0 && (
        <SectionCard
          title={`Results (${results.length})${lastQueryLabel ? ` — ${lastQueryLabel}` : ''}`}
          subtitle={`${selectedIds.length} selected · ${results.filter((r) => r.email).length} with public email`}
          action={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds(results.filter((r) => r.email).map((r) => r.id))}>
                Only With Email
              </Button>
              <Button size="sm" variant="secondary" icon={Download} onClick={exportCsv}>
                CSV
              </Button>
              <Button size="sm" variant="soft" icon={Users} disabled={!selectedIds.length} onClick={() => { setTargetListId(lists[0]?._id || '__new__'); setListModalOpen(true); }}>
                Save to Contact List ({selectedIds.length})
              </Button>
              <Button size="sm" icon={UserPlus} disabled={!selectedIds.length} onClick={() => setLeadModalOpen(true)}>
                Save to CRM Leads ({selectedIds.length})
              </Button>
            </div>
          }
          bodyClassName="p-0"
        >
          <DataTable
            rows={resultsSource === 'urls' ? results.slice((urlPage - 1) * 10, urlPage * 10) : results}
            loading={searching || extracting}
            rowKey="id"
            selectable
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            columns={[
              {
                key: 'biz',
                label: 'Business',
                className: 'min-w-[200px]',
                render: (r) => (
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{r.businessName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.category || r.source}</p>
                    {r.error && <p className="text-[11px] text-rose-500 mt-0.5">{r.error}</p>}
                  </div>
                ),
              },
              {
                key: 'email',
                label: 'Email',
                render: (r) =>
                  r.email ? (
                    <span className="font-medium text-emerald-700 dark:text-emerald-300 text-xs">{r.email}</span>
                  ) : (
                    <span className="text-xs text-slate-400">Not found</span>
                  ),
              },
              { key: 'phone', label: 'Phone', cellClassName: 'whitespace-nowrap text-xs', render: (r) => r.phone || '—' },
              {
                key: 'web',
                label: 'Website',
                render: (r) =>
                  r.website ? (
                    <a href={r.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-300 hover:underline max-w-[180px] truncate">
                      <span className="truncate">{r.website.replace(/^https?:\/\/(www\.)?/i, '')}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : '—',
              },
              {
                key: 'rating',
                label: 'Rating',
                align: 'center',
                cellClassName: 'whitespace-nowrap text-xs',
                render: (r) =>
                  r.rating ? (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-300">
                      <Star className="w-3.5 h-3.5 fill-current" /> {r.rating}
                    </span>
                  ) : '—',
              },
              { key: 'addr', label: 'Address', render: (r) => <span className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 max-w-[220px]">{r.address || r.city || '—'}</span> },
            ]}
          />
          <Pagination
            pagination={
              resultsSource === 'urls'
                ? { page: urlPage, limit: 10, total: results.length, totalPages: Math.max(1, Math.ceil(results.length / 10)) }
                : pagination
            }
            onPageChange={(nextPage) => {
              if (resultsSource === 'urls') setUrlPage(nextPage);
              else runSearch(nextPage);
            }}
          />
        </SectionCard>
      )}

      {/* Save to Contact List Modal */}
      <Modal
        open={listModalOpen}
        onClose={() => setListModalOpen(false)}
        title={`Save ${selectedIds.length} Business(es) to Contact List`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setListModalOpen(false)}>Cancel</Button>
            <Button loading={savingToList} onClick={handleSaveToList}>Save Contacts</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Target Contact List"
            value={targetListId}
            onChange={(e) => setTargetListId(e.target.value)}
            options={[
              { value: '__new__', label: '+ Create New Contact List...' },
              ...lists.map((l) => ({ value: l._id, label: `${l.name} (${l.totalContacts || 0})` })),
            ]}
          />
          {targetListId === '__new__' && (
            <Input
              label="New List Name"
              required
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder={`e.g. ${keyword || 'Scraped Leads'} ${city || ''}`.trim()}
            />
          )}
          <label className="inline-flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={markConsented} onChange={(e) => setMarkConsented(e.target.checked)} className="rounded border-slate-300 text-indigo-600 mt-0.5" />
            <span>I confirm I have permission to email these contacts (leave unchecked to keep as <strong>pending</strong> until verified).</span>
          </label>
        </div>
      </Modal>

      {/* Save to CRM Leads Modal */}
      <Modal
        open={leadModalOpen}
        onClose={() => setLeadModalOpen(false)}
        title={`Import ${selectedIds.length} Business(es) as CRM Leads`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeadModalOpen(false)}>Cancel</Button>
            <Button loading={savingToLeads} onClick={handleSaveToLeads}>Create Leads</Button>
          </>
        }
      >
        <Select
          label="Assign Under Website"
          value={targetWebsiteId}
          onChange={(e) => setTargetWebsiteId(e.target.value)}
          options={websites.map((w) => ({ value: w._id, label: w.name }))}
        />
      </Modal>
    </div>
  );
}
