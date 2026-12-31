import React, { useEffect, useState, useCallback } from 'react';
import { Save, Send, Copy, Check } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { StatusBadge } from '../../../components/ui/Badge';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

export function MarketingSettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [copied, setCopied] = useState('');
  const [settings, setSettings] = useState(null);
  const [secrets, setSecrets] = useState({
    sendgridApiKey: '',
    sendgridWebhookSecret: '',
    sesAccessKeyId: '',
    sesSecretAccessKey: '',
    sesWebhookSecret: '',
    smtpPass: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/v1/email-marketing/settings');
      setSettings(data?.data?.settings);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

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
        requireExplicitConsent: Boolean(settings.requireExplicitConsent),
        sesRegion: settings.sesRegion,
        sesConfigurationSet: settings.sesConfigurationSet,
        smtpHost: settings.smtpHost,
        smtpPort: Number(settings.smtpPort) || 587,
        smtpSecure: Boolean(settings.smtpSecure),
        smtpUser: settings.smtpUser,
        ...Object.fromEntries(Object.entries(secrets).filter(([, v]) => v.trim())),
      };
      const { data } = await apiClient.patch('/v1/email-marketing/settings', payload);
      setSettings(data.data.settings);
      setSecrets({ sendgridApiKey: '', sendgridWebhookSecret: '', sesAccessKeyId: '', sesSecretAccessKey: '', sesWebhookSecret: '', smtpPass: '' });
      toast.success('Email Marketing settings saved');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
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
    </div>
  );
}
