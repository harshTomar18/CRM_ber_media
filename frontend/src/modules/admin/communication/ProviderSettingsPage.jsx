import React, { useEffect, useState, useCallback } from 'react';
import { Save, PlugZap } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { StatusBadge } from '../../../components/ui/Badge';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

export function ProviderSettingsPage() {
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [smtpPass, setSmtpPass] = useState('');
  const [testTo, setTestTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/communication-providers/settings');
      setSettings(data.data.settings);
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
        email: {
          enabled: settings.email.enabled,
          smtpHost: settings.email.smtpHost,
          smtpPort: Number(settings.email.smtpPort) || 587,
          smtpSecure: settings.email.smtpSecure,
          smtpUser: settings.email.smtpUser,
          senderEmail: settings.email.senderEmail,
          senderName: settings.email.senderName,
          replyToEmail: settings.email.replyToEmail,
          ...(smtpPass ? { smtpPass } : {}),
        },
        permissions: settings.permissions,
        retry: {
          maxAttempts: Number(settings.retry.maxAttempts) || 3,
          baseDelaySeconds: Number(settings.retry.baseDelaySeconds) || 30,
        },
      };
      const { data } = await apiClient.patch('/communication-providers/settings', payload);
      setSettings(data.data.settings);
      setSmtpPass('');
      toast.success('Email settings saved securely (password encrypted at rest)');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const { data } = await apiClient.post('/communication-providers/test-email', { testTo });
      toast.success(data.message || 'SMTP verified');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
      load();
    } finally {
      setTestingEmail(false);
    }
  };

  if (loading || !settings) return <PageLoader />;

  const togglePerm = (key) => {
    setSettings((s) => ({ ...s, permissions: { ...s.permissions, [key]: !s.permissions[key] } }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Settings"
        description="SMTP credentials are encrypted with AES-256-GCM at rest and never returned to the frontend."
        actions={<Button icon={Save} loading={saving} onClick={handleSave}>Save Settings</Button>}
      />

      <SectionCard
        title="Email Provider (SMTP)"
        action={
          <StatusBadge tone={settings.email.lastTestStatus === 'ok' ? 'green' : settings.email.lastTestStatus === 'error' ? 'red' : 'amber'}>
            {settings.email.enabled && settings.email.isConfigured ? 'Enabled' : 'Not Connected'}
          </StatusBadge>
        }
      >
        <div className="space-y-4">
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.email.enabled}
              onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, enabled: e.target.checked } }))}
              className="rounded border-slate-300 text-indigo-600"
            />
            Enable Email Channel
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input label="SMTP Host" value={settings.email.smtpHost} onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, smtpHost: e.target.value } }))} placeholder="smtp.example.com" />
            </div>
            <Input label="Port" type="number" value={settings.email.smtpPort} onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, smtpPort: e.target.value } }))} />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.email.smtpSecure}
              onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, smtpSecure: e.target.checked } }))}
              className="rounded border-slate-300 text-indigo-600"
            />
            Use SSL/TLS (port 465)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="SMTP Username" value={settings.email.smtpUser} onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, smtpUser: e.target.value } }))} />
            <Input
              label={`SMTP Password ${settings.email.hasSmtpPass ? '(Saved)' : ''}`}
              type="password"
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder={settings.email.hasSmtpPass ? 'Leave blank to keep current' : 'Enter password'}
            />
            <Input label="Sender Email" type="email" value={settings.email.senderEmail} onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, senderEmail: e.target.value } }))} />
            <Input label="Sender Display Name" value={settings.email.senderName} onChange={(e) => setSettings((s) => ({ ...s, email: { ...s.email, senderName: e.target.value } }))} />
          </div>

          {settings.email.lastTestMessage && (
            <p className={`text-xs rounded-lg px-3 py-2 ${settings.email.lastTestStatus === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
              Last test: {settings.email.lastTestMessage}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
            <Input placeholder="Optional test email recipient" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <Button variant="secondary" icon={PlugZap} loading={testingEmail} onClick={handleTestEmail}>Test SMTP</Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Role Email Permissions">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
          {[
            ['allowManagerTeamTemplates', 'Allow Sales Managers to create & edit team email templates'],
            ['allowManagerTestEmail', 'Allow Sales Managers to send test emails'],
            ['allowManagerCustomMessage', 'Allow Sales Managers to send custom (non-template) emails'],
            ['allowSalespersonPersonalTemplates', 'Allow Salespeople to create personal email templates'],
            ['allowSalespersonCustomEmail', 'Allow Salespeople to send custom emails'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.permissions[key])}
                onChange={() => togglePerm(key)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span className="text-xs">{label}</span>
            </label>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
