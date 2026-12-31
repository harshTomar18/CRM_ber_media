import React, { useEffect, useState, useCallback } from 'react';
import { Save, Send, Copy, Check, Plus, Trash2, Edit2, RefreshCw, Inbox } from 'lucide-react';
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
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

const EMPTY_PROFILE = {
  label: '',
  senderName: '',
  senderEmail: '',
  replyToEmail: '',
  smtpHost: 'smtp.gmail.com',
  smtpPort: 465,
  smtpSecure: true,
  smtpUser: '',
  smtpPass: '',
  isDefault: false,
  isActive: true,
};

export function MarketingSettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testingImap, setTestingImap] = useState(false);
  const [syncingImap, setSyncingImap] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [copied, setCopied] = useState('');
  const [settings, setSettings] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [profileModal, setProfileModal] = useState({ open: false, editing: null });
  const [profileForm, setProfileForm] = useState(EMPTY_PROFILE);
  const [savingProfile, setSavingProfile] = useState(false);
  const [testingProfileId, setTestingProfileId] = useState('');
  const [deleteProfile, setDeleteProfile] = useState(null);
  const [secrets, setSecrets] = useState({
    sendgridApiKey: '',
    sendgridWebhookSecret: '',
    sesAccessKeyId: '',
    sesSecretAccessKey: '',
    sesWebhookSecret: '',
    smtpPass: '',
    imapPass: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, pRes] = await Promise.all([
        apiClient.get('/v1/email-marketing/settings'),
        apiClient.get('/v1/email-marketing/sender-profiles'),
      ]);
      setSettings(sRes.data?.data?.settings);
      setProfiles(pRes.data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const openNewProfile = () => {
    setProfileForm(EMPTY_PROFILE);
    setProfileModal({ open: true, editing: null });
  };

  const openEditProfile = (p) => {
    setProfileForm({
      label: p.label || '',
      senderName: p.senderName || '',
      senderEmail: p.senderEmail || '',
      replyToEmail: p.replyToEmail || '',
      smtpHost: p.smtpHost || '',
      smtpPort: p.smtpPort || 465,
      smtpSecure: Boolean(p.smtpSecure),
      smtpUser: p.smtpUser || '',
      smtpPass: '',
      isDefault: Boolean(p.isDefault),
      isActive: p.isActive !== false,
    });
    setProfileModal({ open: true, editing: p });
  };

  const handleSaveProfile = async () => {
    if (!profileForm.label.trim() || !profileForm.senderEmail.trim() || !profileForm.smtpHost.trim()) {
      return toast.error('Label, sender email, and SMTP host are required');
    }
    setSavingProfile(true);
    try {
      const payload = { ...profileForm, smtpPort: Number(profileForm.smtpPort) || 465 };
      if (!payload.smtpPass) delete payload.smtpPass;
      if (profileModal.editing) {
        await apiClient.patch(`/v1/email-marketing/sender-profiles/${profileModal.editing._id}`, payload);
        toast.success('SMTP sender account updated');
      } else {
        await apiClient.post('/v1/email-marketing/sender-profiles', payload);
        toast.success('SMTP sender account added');
      }
      setProfileModal({ open: false, editing: null });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTestProfile = async (p) => {
    setTestingProfileId(p._id);
    try {
      const { data } = await apiClient.post(`/v1/email-marketing/sender-profiles/${p._id}/test`, { testTo: testTo.trim() });
      if (data.data?.ok) toast.success(data.data.message);
      else toast.error(data.data?.message || 'SMTP test failed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setTestingProfileId('');
    }
  };

  const handleDeleteProfile = async () => {
    if (!deleteProfile) return;
    try {
      await apiClient.delete(`/v1/email-marketing/sender-profiles/${deleteProfile._id}`);
      toast.success('SMTP sender account deleted');
      setDeleteProfile(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        activeProvider: settings.activeProvider,
        senderName: settings.senderName,
        senderEmail: settings.senderEmail,
        replyToEmail: settings.replyToEmail,
        sendingDomain: settings.sendingDomain,
        publicBaseUrl: settings.publicBaseUrl,
        companyFooterAddress: settings.companyFooterAddress,
        batchSize: Number(settings.batchSize) || 25,
        ratePerMinute: Number(settings.ratePerMinute) || 60,
        dailyQuota: Number(settings.dailyQuota) || 10000,
        maxRetries: Number(settings.maxRetries) || 3,
        baseRetryDelaySeconds: Number(settings.baseRetryDelaySeconds) || 60,
        trackOpens: Boolean(settings.trackOpens),
        trackClicks: Boolean(settings.trackClicks),
        autoAppendUtm: Boolean(settings.autoAppendUtm),
        requireExplicitConsent: Boolean(settings.requireExplicitConsent),
        sesRegion: settings.sesRegion,
        sesConfigurationSet: settings.sesConfigurationSet,
        smtpHost: settings.smtpHost,
        smtpPort: Number(settings.smtpPort) || 587,
        smtpSecure: Boolean(settings.smtpSecure),
        smtpUser: settings.smtpUser,
        imapEnabled: Boolean(settings.imapEnabled),
        imapHost: settings.imapHost || '',
        imapPort: Number(settings.imapPort) || 993,
        imapSecure: Boolean(settings.imapSecure),
        imapUser: settings.imapUser || '',
        ...Object.fromEntries(Object.entries(secrets).filter(([, v]) => v.trim())),
      };
      const { data } = await apiClient.patch('/v1/email-marketing/settings', payload);
      setSettings(data.data.settings);
      setSecrets({ sendgridApiKey: '', sendgridWebhookSecret: '', sesAccessKeyId: '', sesSecretAccessKey: '', sesWebhookSecret: '', smtpPass: '', imapPass: '' });
      toast.success('Email Marketing settings saved');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTestImap = async () => {
    setTestingImap(true);
    try {
      const { data } = await apiClient.post('/v1/email-marketing/settings/imap/test');
      if (data.data?.ok) toast.success(data.data.message);
      else toast.error(data.data?.message || 'IMAP test failed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setTestingImap(false);
    }
  };

  const handleSyncReplies = async () => {
    setSyncingImap(true);
    try {
      const { data } = await apiClient.post('/v1/email-marketing/settings/imap/sync');
      if (data.data?.ok) toast.success(data.data.message);
      else toast.error(data.data?.message || 'Reply sync failed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSyncingImap(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const { data } = await apiClient.post('/v1/email-marketing/settings/test', { testTo: testTo.trim() });
      if (data.data?.ok) toast.success(data.data.message);
      else toast.error(data.data?.message || 'Test failed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  const copy = (text, key) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    toast.success('Copied');
    setTimeout(() => setCopied(''), 1500);
  };

  if (loading || !settings) return <PageLoader />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Marketing Sending Settings"
        description="Configure bulk providers (Amazon SES, SendGrid, or SMTP), sending quotas, tracking, webhooks, and DNS records."
        actions={<Button icon={Save} loading={saving} onClick={handleSave}>Save Settings</Button>}
      />

      <SectionCard
        title="Active Bulk Sending Provider"
        action={
          <StatusBadge tone={settings.lastTestStatus === 'ok' ? 'green' : settings.lastTestStatus === 'error' ? 'red' : 'slate'}>
            {settings.lastTestStatus === 'ok' ? 'Connected' : settings.lastTestStatus === 'error' ? 'Error' : 'Untested'}
          </StatusBadge>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Select
              label="Active Provider"
              value={settings.activeProvider}
              onChange={(e) => setSettings((s) => ({ ...s, activeProvider: e.target.value }))}
              options={[
                { value: 'ses', label: 'Amazon SES (Recommended for bulk)' },
                { value: 'sendgrid', label: 'SendGrid (Recommended for bulk)' },
                { value: 'smtp', label: 'SMTP (Low-volume / Fallback)' },
              ]}
            />
            <Input label="Verified Sender Name" value={settings.senderName} onChange={(e) => setSettings((s) => ({ ...s, senderName: e.target.value }))} placeholder="Your Brand Name" />
            <Input label="Verified Sender Email" type="email" value={settings.senderEmail} onChange={(e) => setSettings((s) => ({ ...s, senderEmail: e.target.value }))} placeholder="news@yourdomain.com" />
            <Input label="Reply-To Email" type="email" value={settings.replyToEmail} onChange={(e) => setSettings((s) => ({ ...s, replyToEmail: e.target.value }))} placeholder="support@yourdomain.com" />
            <Input label="Sending Domain" value={settings.sendingDomain} onChange={(e) => setSettings((s) => ({ ...s, sendingDomain: e.target.value }))} placeholder="yourdomain.com" />
            <Input label="Public CRM URL (for unsubscribe & tracking links)" value={settings.publicBaseUrl} onChange={(e) => setSettings((s) => ({ ...s, publicBaseUrl: e.target.value }))} placeholder="https://crm.yourdomain.com" />
          </div>

          <Textarea label="Footer Mailing Address (compliance)" rows={2} value={settings.companyFooterAddress} onChange={(e) => setSettings((s) => ({ ...s, companyFooterAddress: e.target.value }))} placeholder="Company name & physical address shown in campaign footers" />

          {settings.activeProvider === 'sendgrid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <Input label={`SendGrid API Key ${settings.hasSendgridApiKey ? '(saved — leave blank to keep)' : ''}`} type="password" value={secrets.sendgridApiKey} onChange={(e) => setSecrets((x) => ({ ...x, sendgridApiKey: e.target.value }))} placeholder="SG.xxxx" />
              <Input label={`SendGrid Webhook Secret ${settings.hasSendgridWebhookSecret ? '(saved)' : ''}`} type="password" value={secrets.sendgridWebhookSecret} onChange={(e) => setSecrets((x) => ({ ...x, sendgridWebhookSecret: e.target.value }))} />
            </div>
          )}

          {settings.activeProvider === 'ses' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <Input label="AWS Region" value={settings.sesRegion} onChange={(e) => setSettings((s) => ({ ...s, sesRegion: e.target.value }))} placeholder="us-east-1 / ap-south-1" />
              <Input label="Configuration Set (optional)" value={settings.sesConfigurationSet} onChange={(e) => setSettings((s) => ({ ...s, sesConfigurationSet: e.target.value }))} />
              <Input label={`SES Access Key ID ${settings.hasSesAccessKeyId ? '(saved — leave blank to keep)' : ''}`} type="password" value={secrets.sesAccessKeyId} onChange={(e) => setSecrets((x) => ({ ...x, sesAccessKeyId: e.target.value }))} />
              <Input label={`SES Secret Access Key ${settings.hasSesSecretAccessKey ? '(saved — leave blank to keep)' : ''}`} type="password" value={secrets.sesSecretAccessKey} onChange={(e) => setSecrets((x) => ({ ...x, sesSecretAccessKey: e.target.value }))} />
              <Input label={`SES Webhook Secret Header ${settings.hasSesWebhookSecret ? '(saved)' : ''}`} type="password" value={secrets.sesWebhookSecret} onChange={(e) => setSecrets((x) => ({ ...x, sesWebhookSecret: e.target.value }))} />
            </div>
          )}

          {settings.activeProvider === 'smtp' && (
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Note: Leave SMTP Host blank to reuse your existing CRM Email Center SMTP. Google Workspace is NOT designed for 10,000+ marketing emails/day — switch to Amazon SES or SendGrid for large campaigns.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <Input label="SMTP Host (optional override)" value={settings.smtpHost} onChange={(e) => setSettings((s) => ({ ...s, smtpHost: e.target.value }))} />
                <Input label="Port" type="number" value={settings.smtpPort} onChange={(e) => setSettings((s) => ({ ...s, smtpPort: e.target.value }))} />
                <Input label="Username" value={settings.smtpUser} onChange={(e) => setSettings((s) => ({ ...s, smtpUser: e.target.value }))} />
                <Input label={`Password ${settings.hasSmtpPass ? '(saved)' : ''}`} type="password" value={secrets.smtpPass} onChange={(e) => setSecrets((x) => ({ ...x, smtpPass: e.target.value }))} />
              </div>
            </div>
          )}

          {settings.lastTestMessage && (
            <p className={`text-xs rounded-lg px-3 py-2 border ${settings.lastTestStatus === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
              Last test: {settings.lastTestMessage}
            </p>
          )}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Queue Limits & Tracking" subtitle={`Sent today: ${settings.sentTodayCount || 0} / ${settings.dailyQuota || 10000}`}>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <Input label="Batch Size" type="number" value={settings.batchSize} onChange={(e) => setSettings((s) => ({ ...s, batchSize: e.target.value }))} />
            <Input label="Rate / Minute" type="number" value={settings.ratePerMinute} onChange={(e) => setSettings((s) => ({ ...s, ratePerMinute: e.target.value }))} />
            <Input label="Daily Quota" type="number" value={settings.dailyQuota} onChange={(e) => setSettings((s) => ({ ...s, dailyQuota: e.target.value }))} />
            <Input label="Max Retries" type="number" value={settings.maxRetries} onChange={(e) => setSettings((s) => ({ ...s, maxRetries: e.target.value }))} />
          </div>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.trackOpens} onChange={(e) => setSettings((s) => ({ ...s, trackOpens: e.target.checked }))} /> Track email opens (1×1 pixel)</label>
            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.trackClicks} onChange={(e) => setSettings((s) => ({ ...s, trackClicks: e.target.checked }))} /> Track link clicks</label>
            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.autoAppendUtm !== false} onChange={(e) => setSettings((s) => ({ ...s, autoAppendUtm: e.target.checked }))} /> Auto-append UTM tags (for Lead conversion tracking)</label>
            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.requireExplicitConsent} onChange={(e) => setSettings((s) => ({ ...s, requireExplicitConsent: e.target.checked }))} /> Require explicit marketing consent</label>
          </div>
        </SectionCard>

        <SectionCard title="Test Connection & Webhooks">
          <div className="flex gap-2 mb-4">
            <Input type="email" placeholder="Optional test recipient email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <Button icon={Send} loading={testing} onClick={handleTest}>Test</Button>
          </div>
          <div className="space-y-2.5 text-xs">
            {Object.entries(settings.webhookUrls || {}).map(([key, url]) => (
              <div key={key} className="rounded-lg border border-slate-200 p-2.5 flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold uppercase text-slate-600">{key} Event Webhook</p>
                  <code className="text-[11px] text-slate-800 break-all">{url}</code>
                </div>
                <Button size="sm" variant="ghost" icon={copied === key ? Check : Copy} onClick={() => copy(url, key)} />
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Reply Tracking (IMAP Inbox Sync)"
        subtitle="Automatically detects which campaign recipients replied (read-only — never deletes or marks emails read). Checks inbox every 3 minutes."
        action={
          <StatusBadge tone={settings.imapLastStatus === 'ok' ? 'green' : settings.imapLastStatus === 'error' ? 'red' : 'slate'}>
            {settings.imapLastStatus === 'ok' ? 'Connected' : settings.imapLastStatus === 'error' ? 'Error' : 'Untested'}
          </StatusBadge>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.imapEnabled)}
                onChange={(e) => setSettings((s) => ({ ...s, imapEnabled: e.target.checked }))}
                className="rounded border-slate-300 text-indigo-600"
              />
              Enable Automatic Reply Tracking (IMAP)
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={Inbox} loading={testingImap} onClick={handleTestImap}>
                Test IMAP
              </Button>
              <Button size="sm" variant="soft" icon={RefreshCw} loading={syncingImap} onClick={handleSyncReplies}>
                Sync Replies Now
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Input
              label="IMAP Host"
              value={settings.imapHost}
              onChange={(e) => setSettings((s) => ({ ...s, imapHost: e.target.value }))}
              placeholder="imap.gmail.com"
            />
            <Input
              label="IMAP Port"
              type="number"
              value={settings.imapPort}
              onChange={(e) => setSettings((s) => ({ ...s, imapPort: e.target.value, imapSecure: Number(e.target.value) === 993 }))}
              placeholder="993"
            />
            <Input
              label="IMAP Username (optional)"
              value={settings.imapUser}
              onChange={(e) => setSettings((s) => ({ ...s, imapUser: e.target.value }))}
              placeholder="Reuses SMTP login if blank"
            />
            <Input
              label={`IMAP Password ${settings.hasImapPass ? '(saved)' : '(optional)'}`}
              type="password"
              value={secrets.imapPass}
              onChange={(e) => setSecrets((x) => ({ ...x, imapPass: e.target.value }))}
              placeholder="Reuses SMTP App Password if blank"
            />
          </div>

          <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/60 dark:border-indigo-500/30 dark:bg-indigo-500/10 p-3 text-xs text-slate-700 dark:text-slate-200 space-y-1">
            <p className="font-semibold text-indigo-800 dark:text-indigo-200">Quick Setup (Gmail / Google Workspace):</p>
            <p>1. Gmail Settings → <strong>Forwarding and POP/IMAP</strong> → Enable IMAP.</p>
            <p>2. Use <strong>IMAP Host:</strong> <code>imap.gmail.com</code>, <strong>Port:</strong> <code>993</code> (SSL ON).</p>
            <p>3. Leave Username/Password blank if using the same SMTP Gmail App Password, then click <strong>Save Settings</strong> → <strong>Test IMAP</strong>.</p>
          </div>

          {settings.imapLastMessage && (
            <p className={`text-xs rounded-lg px-3 py-2 border ${settings.imapLastStatus === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30' : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'}`}>
              Last IMAP check: {settings.imapLastMessage}
            </p>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="Multiple SMTP Sender Accounts"
        subtitle="Add as many SMTP/email accounts as you want — pick which SMTP account to shoot from when creating any campaign."
        action={<Button size="sm" icon={Plus} onClick={openNewProfile}>Add SMTP Account</Button>}
      >
        {profiles.length === 0 ? (
          <p className="text-xs text-slate-500">No extra SMTP accounts added yet. Campaigns will use the default provider above until you add one.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {profiles.map((p) => (
              <div key={p._id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{p.label}</p>
                      {p.isDefault && <StatusBadge tone="indigo">Default</StatusBadge>}
                      {!p.isActive && <StatusBadge tone="slate">Inactive</StatusBadge>}
                    </div>
                    <p className="text-xs text-slate-600 truncate">{p.senderName ? `${p.senderName} <${p.senderEmail}>` : p.senderEmail}</p>
                    <p className="text-[11px] text-slate-400 font-mono">{p.smtpHost}:{p.smtpPort} {p.smtpSecure ? '(SSL)' : '(TLS)'}</p>
                  </div>
                  <StatusBadge tone={p.lastTestStatus === 'ok' ? 'green' : p.lastTestStatus === 'error' ? 'red' : 'slate'}>
                    {p.lastTestStatus === 'ok' ? 'OK' : p.lastTestStatus === 'error' ? 'Error' : 'Untested'}
                  </StatusBadge>
                </div>
                {p.lastTestMessage && (
                  <p className={`text-[11px] truncate ${p.lastTestStatus === 'error' ? 'text-red-600' : 'text-emerald-700'}`} title={p.lastTestMessage}>
                    {p.lastTestMessage}
                  </p>
                )}
                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                  <Button size="sm" variant="secondary" icon={Send} loading={testingProfileId === p._id} onClick={() => handleTestProfile(p)}>Test</Button>
                  <Button size="sm" variant="ghost" icon={Edit2} onClick={() => openEditProfile(p)}>Edit</Button>
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDeleteProfile(p)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="SPF, DKIM & DMARC Setup Guide" subtitle="Add these DNS records at your domain registrar / Cloudflare for maximum inbox deliverability.">
        <div className="space-y-3">
          {(settings.dnsRecords || []).map((rec) => (
            <div key={rec.type} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{rec.type}</span>
                <span className="font-mono text-slate-500">Host: {rec.host}</span>
              </div>
              <code className="block bg-slate-50 rounded-lg px-2.5 py-2 text-slate-800 break-all">{rec.value}</code>
              <p className="text-slate-500">{rec.note}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <Modal
        open={profileModal.open}
        onClose={() => setProfileModal({ open: false, editing: null })}
        title={profileModal.editing ? `Edit SMTP: ${profileModal.editing.label}` : 'Add SMTP Sender Account'}
        description="Credentials are encrypted with AES-256-GCM at rest and never exposed back to the browser."
        size="md"
        footer={<><Button variant="secondary" onClick={() => setProfileModal({ open: false, editing: null })}>Cancel</Button><Button loading={savingProfile} onClick={handleSaveProfile}>{profileModal.editing ? 'Save Changes' : 'Add Account'}</Button></>}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Account Label" required placeholder="e.g. Sales Gmail / Marketing SMTP" value={profileForm.label} onChange={(e) => setProfileForm((f) => ({ ...f, label: e.target.value }))} />
          <Input label="Sender Display Name" placeholder="e.g. The BER Media" value={profileForm.senderName} onChange={(e) => setProfileForm((f) => ({ ...f, senderName: e.target.value }))} />
          <Input label="Sender Email" type="email" required placeholder="sales@yourdomain.com" value={profileForm.senderEmail} onChange={(e) => setProfileForm((f) => ({ ...f, senderEmail: e.target.value }))} />
          <Input label="Reply-To Email (optional)" type="email" placeholder="support@yourdomain.com" value={profileForm.replyToEmail} onChange={(e) => setProfileForm((f) => ({ ...f, replyToEmail: e.target.value }))} />
          <Input label="SMTP Host" required placeholder="smtp.gmail.com" value={profileForm.smtpHost} onChange={(e) => setProfileForm((f) => ({ ...f, smtpHost: e.target.value }))} />
          <Input label="SMTP Port" type="number" value={profileForm.smtpPort} onChange={(e) => setProfileForm((f) => ({ ...f, smtpPort: Number(e.target.value), smtpSecure: Number(e.target.value) === 465 }))} />
          <Input label="SMTP Username" placeholder="Usually same as sender email" value={profileForm.smtpUser} onChange={(e) => setProfileForm((f) => ({ ...f, smtpUser: e.target.value }))} />
          <Input label={`SMTP Password ${profileModal.editing?.hasSmtpPass ? '(saved — leave blank to keep)' : '*'}`} type="password" placeholder="App password / SMTP password" value={profileForm.smtpPass} onChange={(e) => setProfileForm((f) => ({ ...f, smtpPass: e.target.value }))} />
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={profileForm.smtpSecure} onChange={(e) => setProfileForm((f) => ({ ...f, smtpSecure: e.target.checked }))} />
            Use SSL/TLS (port 465)
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={profileForm.isDefault} onChange={(e) => setProfileForm((f) => ({ ...f, isDefault: e.target.checked }))} />
            Set as Default SMTP
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteProfile)}
        onClose={() => setDeleteProfile(null)}
        onConfirm={handleDeleteProfile}
        title="Delete SMTP Account?"
        message={`Remove "${deleteProfile?.label || ''}"? Campaigns using it will fall back to the default provider.`}
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
