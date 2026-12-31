import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Copy, Check, Trash2, Edit2, Power, Radio, RefreshCw, Eye, EyeOff, KeyRound } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Modal } from '../../../components/modals/Modal';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { formatDateTime, extractErrorMessage } from '../../../utils/format';

const EMPTY_FORM = {
  name: '',
  platform: 'meta',
  websiteId: '',
  isActive: true,
  metaPageId: '',
  metaVerifyToken: '',
  metaAppSecret: '',
  metaPageAccessToken: '',
  metaGraphVersion: 'v21.0',
  googleKey: '',
  googleCampaignId: '',
};

function generateSecretKey(platform = 'meta') {
  const bytes = new Uint8Array(18);
  window.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${platform === 'meta' ? 'meta_vfy_' : 'gads_key_'}${hex}`;
}

export function IntegrationsPage() {
  const toast = useToast();
  const { websites } = useFilterOptions({ websites: true, users: false });
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const [tab, setTab] = useState('ads'); // 'ads' | 'api'
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({ search: '', websiteId: '', status: '', dateFrom: '', dateTo: '' });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [webhooks, setWebhooks] = useState([]);
  const [whLoading, setWhLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [showSecret, setShowSecret] = useState(true);
  const [rotateTarget, setRotateTarget] = useState(null);
  const [rotating, setRotating] = useState(false);
  const [rotatedReveal, setRotatedReveal] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });
      const lRes = await apiClient.get(`/integrations/logs?${params.toString()}`);
      setLogs(lRes.data?.data?.items || []);
      setPagination(lRes.data?.data?.pagination || null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load integration logs'));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  const loadWebhooks = useCallback(async () => {
    setWhLoading(true);
    try {
      const res = await apiClient.get('/integrations/ad-webhooks');
      setWebhooks(res.data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load ad webhooks'));
    } finally {
      setWhLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    loadWebhooks();
  }, [loadWebhooks]);

  const copyText = (text, key) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const openCreate = (platform = 'meta') => {
    setEditing(null);
    setShowSecret(true);
    setForm({
      ...EMPTY_FORM,
      platform,
      websiteId: websites[0]?._id || '',
      metaVerifyToken: platform === 'meta' ? generateSecretKey('meta') : '',
      googleKey: platform === 'google' ? generateSecretKey('google') : '',
    });
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setShowSecret(false);
    setForm({
      name: item.name || '',
      platform: item.platform,
      websiteId: item.websiteId?._id || item.websiteId || '',
      isActive: item.isActive !== false,
      metaPageId: item.metaPageId || '',
      metaVerifyToken: '',
      metaAppSecret: '',
      metaPageAccessToken: '',
      metaGraphVersion: item.metaGraphVersion || 'v21.0',
      googleKey: '',
      googleCampaignId: item.googleCampaignId || '',
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error('Connection name is required');
    if (!form.websiteId) return toast.error('Please select a target website');
    setSaving(true);
    try {
      if (editing) {
        const patch = {
          name: form.name.trim(),
          websiteId: form.websiteId,
          isActive: form.isActive,
        };
        if (editing.platform === 'meta') {
          patch.metaPageId = form.metaPageId.trim();
          patch.metaGraphVersion = form.metaGraphVersion.trim() || 'v21.0';
          if (form.metaVerifyToken.trim()) patch.metaVerifyToken = form.metaVerifyToken.trim();
          if (form.metaAppSecret.trim()) patch.metaAppSecret = form.metaAppSecret.trim();
          if (form.metaPageAccessToken.trim()) patch.metaPageAccessToken = form.metaPageAccessToken.trim();
        } else {
          patch.googleCampaignId = form.googleCampaignId.trim();
          if (form.googleKey.trim()) patch.googleKey = form.googleKey.trim();
        }
        await apiClient.patch(`/integrations/ad-webhooks/${editing._id}`, patch);
        toast.success('Ad webhook updated');
      } else {
        const payload = {
          name: form.name.trim(),
          platform: form.platform,
          websiteId: form.websiteId,
          isActive: form.isActive,
          metaPageId: form.metaPageId.trim(),
          metaVerifyToken: form.metaVerifyToken.trim(),
          metaAppSecret: form.metaAppSecret.trim(),
          metaPageAccessToken: form.metaPageAccessToken.trim(),
          metaGraphVersion: form.metaGraphVersion.trim() || 'v21.0',
          googleKey: form.googleKey.trim(),
          googleCampaignId: form.googleCampaignId.trim(),
        };
        await apiClient.post('/integrations/ad-webhooks', payload);
        toast.success(`${form.platform === 'meta' ? 'Meta Lead Ads' : 'Google Ads'} webhook connected`);
      }
      setModalOpen(false);
      loadWebhooks();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item) => {
    try {
      await apiClient.patch(`/integrations/ad-webhooks/${item._id}`, { isActive: !item.isActive });
      toast.success(item.isActive ? 'Webhook paused' : 'Webhook activated');
      loadWebhooks();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleRotateKey = async () => {
    if (!rotateTarget) return;
    setRotating(true);
    try {
      const res = await apiClient.post(`/integrations/ad-webhooks/${rotateTarget._id}/rotate-key`);
      const data = res.data?.data;
      setRotateTarget(null);
      setRotatedReveal({
        name: data.item?.name || rotateTarget.name,
        platform: data.item?.platform || rotateTarget.platform,
        keyLabel: data.keyLabel,
        newKey: data.newKey,
      });
      toast.success('New secret key generated');
      loadWebhooks();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setRotating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/integrations/ad-webhooks/${deleteTarget._id}`);
      toast.success('Ad webhook removed');
      setDeleteTarget(null);
      loadWebhooks();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const toneFor = (st) => {
    if (st === 'success') return 'green';
    if (st === 'duplicate' || st === 'idempotent') return 'amber';
    return 'red';
  };

  const metaCallbackUrl = `${origin}/api/integrations/meta/webhook`;
  const googleGlobalUrl = `${origin}/api/integrations/google/webhook`;

  return (
    <div>
      <PageHeader
        title="Integrations & Logs"
        description="Connect Meta Lead Ads, Google Ads Lead Forms, and website APIs — all leads auto-assign to your team."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Plus} onClick={() => openCreate('google')}>
              Connect Google Ads
            </Button>
            <Button icon={Plus} onClick={() => openCreate('meta')}>
              Connect Meta Ads
            </Button>
          </div>
        }
      />

      {/* Mode Switcher */}
      <div className="inline-flex rounded-xl p-1 liquid-glass-subtle mb-6 gap-1">
        <button
          type="button"
          onClick={() => setTab('ads')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            tab === 'ads'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Meta & Google Ads Webhooks
        </button>
        <button
          type="button"
          onClick={() => setTab('api')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            tab === 'api'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Website API Guide
        </button>
      </div>

      {tab === 'ads' ? (
        <div className="space-y-6 mb-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard title="Meta Lead Ads (Facebook / Instagram)" subtitle="Paste this Callback URL into Meta App → Webhooks → Page → leadgen">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="text-xs text-slate-800 truncate flex-1">{metaCallbackUrl}</code>
                <Button size="sm" variant="ghost" icon={copiedKey === 'meta' ? Check : Copy} onClick={() => copyText(metaCallbackUrl, 'meta')}>
                  Copy
                </Button>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500 leading-relaxed">
                Supports signature verification (<code>X-Hub-Signature-256</code>), automatic Graph API lead fetch, campaign/ad-set tracking, and custom form questions.
              </p>
            </SectionCard>

            <SectionCard title="Google Ads Lead Form Assets" subtitle="Paste this URL (or each connection's unique URL below) into Google Ads → Webhook">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="text-xs text-slate-800 truncate flex-1">{googleGlobalUrl}</code>
                <Button size="sm" variant="ghost" icon={copiedKey === 'google' ? Check : Copy} onClick={() => copyText(googleGlobalUrl, 'google')}>
                  Copy
                </Button>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500 leading-relaxed">
                Supports <code>google_key</code> verification, Google&apos;s <strong>Send test data</strong> ping, custom questions, campaign/adgroup/creative IDs, and <code>gcl_id</code>.
              </p>
            </SectionCard>
          </div>

          <SectionCard title="Connected Ad Lead Sources" subtitle="Credentials are encrypted with AES-256-GCM and never exposed back to the browser." bodyClassName="p-0">
            <DataTable
              rows={webhooks}
              loading={whLoading}
              emptyTitle="No Meta or Google Ads webhooks connected yet"
              emptyDescription="Click Connect Meta Ads or Connect Google Ads above to receive ad form leads directly in real time."
              columns={[
                {
                  key: 'name',
                  label: 'Connection',
                  render: (r) => (
                    <div>
                      <div className="flex items-center gap-2">
                        <Radio className={`w-3.5 h-3.5 ${r.isActive ? 'text-emerald-500' : 'text-slate-400'}`} />
                        <span className="font-semibold text-slate-900">{r.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {r.platform === 'meta'
                          ? `Page ID: ${r.metaPageId || 'Any signed page'} · ${r.metaGraphVersion}`
                          : `Campaign filter: ${r.googleCampaignId || 'All campaigns'}`}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'platform',
                  label: 'Platform',
                  render: (r) => (
                    <StatusBadge tone={r.platform === 'meta' ? 'indigo' : 'blue'}>
                      {r.platform === 'meta' ? 'Meta Ads' : 'Google Ads'}
                    </StatusBadge>
                  ),
                },
                {
                  key: 'website',
                  label: 'Target Website',
                  render: (r) => <span className="text-sm text-slate-700">{r.websiteId?.name || '—'}</span>,
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (r) => (
                    <div>
                      <StatusBadge tone={r.isActive ? 'green' : 'slate'}>
                        {r.isActive ? 'Active' : 'Paused'}
                      </StatusBadge>
                      {r.lastError && (
                        <p className="text-[11px] text-red-600 mt-1 max-w-[200px] truncate" title={r.lastError}>
                          {r.lastError}
                        </p>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'leads',
                  label: 'Leads',
                  render: (r) => (
                    <div className="text-xs">
                      <p className="font-semibold text-slate-900">{r.leadsReceivedCount || 0}</p>
                      <p className="text-slate-400">{r.lastLeadAt ? formatDateTime(r.lastLeadAt) : 'No leads yet'}</p>
                    </div>
                  ),
                },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => {
                    const url =
                      r.platform === 'meta'
                        ? metaCallbackUrl
                        : `${origin}/api/integrations/google/webhook/${r._id}`;
                    return (
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Copy Webhook URL"
                          icon={copiedKey === r._id ? Check : Copy}
                          onClick={() => copyText(url, r._id)}
                        >
                          URL
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Rotate / Generate New Secret Key"
                          icon={KeyRound}
                          onClick={() => setRotateTarget(r)}
                        />
                        <Button size="sm" variant="ghost" title="Edit" icon={Edit2} onClick={() => openEdit(r)} />
                        <Button size="sm" variant="ghost" title={r.isActive ? 'Pause' : 'Activate'} icon={Power} onClick={() => toggleActive(r)} />
                        <Button size="sm" variant="ghost" title="Delete" icon={Trash2} onClick={() => setDeleteTarget(r)} />
                      </div>
                    );
                  },
                },
              ]}
            />
          </SectionCard>
        </div>
      ) : (
        <SectionCard
          title="Server-to-Server Lead Endpoint"
          subtitle="Use each website's unique API key stored only inside its backend environment."
          className="mb-6"
        >
          <div className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto">
            <pre>{`POST /api/integrations/leads
X-API-Key: <WEBSITE_SECRET_KEY>
Idempotency-Key: <UNIQUE_SUBMISSION_ID>

Recommended outbox pattern for connected websites:
1. Save the inquiry in the website's own MongoDB first.
2. Enqueue a sync record (status: pending, retries: 0).
3. POST to /api/integrations/leads with the same Idempotency-Key.
4. Retry with exponential backoff on network/5xx errors.`}</pre>
          </div>
        </SectionCard>
      )}

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={loadLogs} /></div>}

      <ListingFilterBar
        className="mb-4"
        values={filters}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters({ search: '', websiteId: '', status: '', dateFrom: '', dateTo: '' }); setPage(1); }}
        searchPlaceholder="Search details, external ID, or IP..."
        websites={websites}
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: [
              { value: 'success', label: 'Success' },
              { value: 'duplicate', label: 'Duplicate' },
              { value: 'idempotent', label: 'Idempotent' },
              { value: 'auth_error', label: 'Auth Error' },
              { value: 'validation_error', label: 'Validation Error' },
              { value: 'error', label: 'Error' },
            ],
          },
        ]}
      />

      <SectionCard title="Ingestion Activity Logs" bodyClassName="p-0">
        <DataTable
          rows={logs}
          loading={loading}
          emptyTitle="No integration events yet"
          emptyDescription="Website API, Meta Lead Ads, and Google Ads submissions will be logged here."
          columns={[
            { key: 'time', label: 'Time', render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime(r.createdAt)}</span> },
            { key: 'website', label: 'Website', render: (r) => r.websiteId?.name || '—' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge tone={toneFor(r.status)}>{r.status}</StatusBadge> },
            { key: 'code', label: 'HTTP', render: (r) => <span className="font-mono text-xs">{r.statusCode}</span> },
            { key: 'message', label: 'Details', render: (r) => <span className="text-xs text-slate-600">{r.message}</span> },
            { key: 'ms', label: 'Latency', render: (r) => <span className="text-xs text-slate-400">{r.durationMs}ms</span> },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      {/* Create / Edit Ad Webhook Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit ${editing.platform === 'meta' ? 'Meta Lead Ads' : 'Google Ads'} Connection`
            : `Connect ${form.platform === 'meta' ? 'Meta Lead Ads' : 'Google Ads Lead Form'}`
        }
        description="Leads from this ad form will automatically land under the selected website and its default salesperson."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleSave}>
              {editing ? 'Save Changes' : 'Connect Webhook'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {!editing && (
            <Select
              label="Ad Platform"
              value={form.platform}
              onChange={(e) => {
                const next = e.target.value;
                setForm((f) => ({
                  ...f,
                  platform: next,
                  metaVerifyToken: next === 'meta' ? f.metaVerifyToken || generateSecretKey('meta') : f.metaVerifyToken,
                  googleKey: next === 'google' ? f.googleKey || generateSecretKey('google') : f.googleKey,
                }));
              }}
              options={[
                { value: 'meta', label: 'Meta Lead Ads (Facebook / Instagram)' },
                { value: 'google', label: 'Google Ads Lead Form Asset' },
              ]}
            />
          )}

          <Input
            label="Connection Name"
            required
            placeholder={form.platform === 'meta' ? 'e.g. BER Media — Facebook Lead Ads' : 'e.g. BER Media — Google Search Leads'}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />

          <Select
            label="Target CRM Website"
            required
            placeholder="Select website..."
            value={form.websiteId}
            onChange={(e) => setForm((f) => ({ ...f, websiteId: e.target.value }))}
            options={websites.map((w) => ({ value: w._id, label: `${w.name} (${w.domain})` }))}
          />

          {form.platform === 'meta' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Facebook Page ID"
                  placeholder="e.g. 123456789012345 (optional)"
                  hint="Routes leads to this website when multiple pages share one Meta App."
                  value={form.metaPageId}
                  onChange={(e) => setForm((f) => ({ ...f, metaPageId: e.target.value }))}
                />
                <Input
                  label="Graph API Version"
                  placeholder="v21.0"
                  value={form.metaGraphVersion}
                  onChange={(e) => setForm((f) => ({ ...f, metaGraphVersion: e.target.value }))}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Verify Token {editing?.hasVerifyToken ? '(saved — generate or type to change)' : <span className="text-red-500">*</span>}
                  </label>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={RefreshCw}
                      onClick={() => {
                        setShowSecret(true);
                        setForm((f) => ({ ...f, metaVerifyToken: generateSecretKey('meta') }));
                      }}
                    >
                      Generate
                    </Button>
                    {form.metaVerifyToken && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={copiedKey === 'form_meta' ? Check : Copy}
                        onClick={() => copyText(form.metaVerifyToken, 'form_meta')}
                      >
                        Copy
                      </Button>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <Input
                    type={showSecret ? 'text' : 'password'}
                    placeholder="Auto-generated secret token"
                    className="font-mono text-xs pr-10"
                    value={form.metaVerifyToken}
                    onChange={(e) => setForm((f) => ({ ...f, metaVerifyToken: e.target.value }))}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showSecret ? 'Hide token' : 'Show token'}
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Copy this exact token and paste it into Meta App → Webhooks → Verify Token.</p>
              </div>
              <Input
                label={`Meta App Secret ${editing?.hasAppSecret ? '(saved — leave blank to keep)' : '*'}`}
                type="password"
                placeholder="From Meta App → Settings → Basic → App Secret"
                value={form.metaAppSecret}
                onChange={(e) => setForm((f) => ({ ...f, metaAppSecret: e.target.value }))}
              />
              <Input
                label={`Page Access Token ${editing?.hasPageAccessToken ? '(saved — leave blank to keep)' : '*'}`}
                type="password"
                placeholder="Long-lived Page Token with leads_retrieval permission"
                value={form.metaPageAccessToken}
                onChange={(e) => setForm((f) => ({ ...f, metaPageAccessToken: e.target.value }))}
              />
            </>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Google Webhook Key {editing?.hasGoogleKey ? '(saved — generate or type to change)' : <span className="text-red-500">*</span>}
                  </label>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={RefreshCw}
                      onClick={() => {
                        setShowSecret(true);
                        setForm((f) => ({ ...f, googleKey: generateSecretKey('google') }));
                      }}
                    >
                      Generate
                    </Button>
                    {form.googleKey && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={copiedKey === 'form_google' ? Check : Copy}
                        onClick={() => copyText(form.googleKey, 'form_google')}
                      >
                        Copy
                      </Button>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <Input
                    type={showSecret ? 'text' : 'password'}
                    placeholder="Auto-generated secret key"
                    className="font-mono text-xs pr-10"
                    value={form.googleKey}
                    onChange={(e) => setForm((f) => ({ ...f, googleKey: e.target.value }))}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showSecret ? 'Hide key' : 'Show key'}
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Copy this exact key and paste it into Google Ads → Lead Form → Webhook Key.</p>
              </div>
              <Input
                label="Campaign ID Filter (optional)"
                placeholder="Leave blank to accept all campaigns with this key"
                value={form.googleCampaignId}
                onChange={(e) => setForm((f) => ({ ...f, googleCampaignId: e.target.value }))}
              />
            </>
          )}

          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Active (accept live ad leads immediately)
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(rotateTarget)}
        onClose={() => setRotateTarget(null)}
        onConfirm={handleRotateKey}
        loading={rotating}
        title="Generate New Secret Key?"
        message={`This will replace the current ${rotateTarget?.platform === 'meta' ? 'Meta Verify Token' : 'Google Webhook Key'} for "${rotateTarget?.name || ''}". Update the new key inside ${rotateTarget?.platform === 'meta' ? 'Meta App Webhooks' : 'Google Ads Webhook'} right after rotating.`}
        confirmLabel="Generate New Key"
      />

      <Modal
        open={Boolean(rotatedReveal)}
        onClose={() => setRotatedReveal(null)}
        title={`New ${rotatedReveal?.keyLabel || 'Secret Key'}`}
        description="Copy this key now — it is encrypted in the database and will not be shown again."
        size="sm"
        footer={<Button onClick={() => setRotatedReveal(null)}>Done</Button>}
      >
        {rotatedReveal && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Connection: <strong>{rotatedReveal.name}</strong>
            </p>
            <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5">
              <code className="text-xs font-mono text-indigo-900 break-all flex-1">{rotatedReveal.newKey}</code>
              <Button
                size="sm"
                icon={copiedKey === 'rotated' ? Check : Copy}
                onClick={() => copyText(rotatedReveal.newKey, 'rotated')}
              >
                Copy
              </Button>
            </div>
            <p className="text-[11px] text-amber-700 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2">
              Paste this new key into {rotatedReveal.platform === 'meta' ? 'Meta App → Webhooks' : 'Google Ads → Lead Form → Webhook'} so incoming leads continue without interruption.
            </p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Ad Webhook Connection?"
        message={`Remove "${deleteTarget?.name || ''}"? Existing leads already saved in the CRM will remain safe.`}
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
