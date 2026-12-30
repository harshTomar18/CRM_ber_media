import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { CURRENCY_OPTIONS } from '../../../constants/currencies';
import { StatusBadge } from '../../../components/ui/Badge';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

export function SettingsPage() {
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [stages, setStages] = useState([]);
  const [newStage, setNewStage] = useState({ name: '', color: '#4F46E5' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, stRes] = await Promise.all([
        apiClient.get('/settings'),
        apiClient.get('/stages?includeInactive=true'),
      ]);
      setSettings(sRes.data?.data?.settings || {});
      setStages(stRes.data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      await apiClient.patch('/settings', {
        duplicateWindowHours: Number(settings.duplicateWindowHours) || 0,
        leadNotAnsweredHours: Number(settings.leadNotAnsweredHours) || 24,
        currencyCode: settings.currencyCode || 'USD',
        timezone: settings.timezone || 'UTC',
        companyName: settings.companyName || '',
        companyEmail: settings.companyEmail || '',
        companyPhone: settings.companyPhone || '',
        companyAddress: settings.companyAddress || '',
        companyWebsite: settings.companyWebsite || '',
        bankBeneficiaryName: settings.bankBeneficiaryName || '',
        bankName: settings.bankName || '',
        bankAccountNumber: settings.bankAccountNumber || '',
        bankAccountType: settings.bankAccountType || '',
        bankIfscCode: settings.bankIfscCode || '',
        bankSwiftCode: settings.bankSwiftCode || '',
        billingEmail: settings.billingEmail || '',
        gstin: settings.gstin || '',
        signatoryName: settings.signatoryName || '',
        signatoryDesignation: settings.signatoryDesignation || '',
      });
      toast.success('Settings saved');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addStage = async () => {
    if (!newStage.name.trim()) return;
    try {
      await apiClient.post('/stages', newStage);
      setNewStage({ name: '', color: '#4F46E5' });
      toast.success('Stage added');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const deleteStage = async (id) => {
    try {
      await apiClient.delete(`/stages/${id}`);
      toast.success('Stage deleted');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading || !settings) return <PageLoader />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Configure global CRM behavior, company details, and dynamic pipeline stages."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title="General & Integration Rules"
          action={<Button size="sm" icon={Save} loading={saving} onClick={saveSettings}>Save Settings</Button>}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Duplicate check window (hours)"
                type="number"
                value={settings.duplicateWindowHours ?? 24}
                onChange={(e) => setSettings((s) => ({ ...s, duplicateWindowHours: e.target.value }))}
              />
              <Input
                label="No-response alert threshold (hours)"
                type="number"
                value={settings.leadNotAnsweredHours ?? 24}
                onChange={(e) => setSettings((s) => ({ ...s, leadNotAnsweredHours: e.target.value }))}
              />
              <Select
                label="Currency"
                value={settings.currencyCode || 'INR'}
                onChange={(e) => setSettings((s) => ({ ...s, currencyCode: e.target.value }))}
                options={CURRENCY_OPTIONS}
              />
              <Input
                label="Timezone"
                value={settings.timezone || 'UTC'}
                onChange={(e) => setSettings((s) => ({ ...s, timezone: e.target.value }))}
              />
            </div>
            <div className="border-t border-slate-100 pt-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Company Profile</p>
              <Input
                label="Company name"
                value={settings.companyName || ''}
                onChange={(e) => setSettings((s) => ({ ...s, companyName: e.target.value }))}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Company email"
                  type="email"
                  value={settings.companyEmail || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, companyEmail: e.target.value }))}
                />
                <Input
                  label="Company phone"
                  value={settings.companyPhone || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, companyPhone: e.target.value }))}
                />
              </div>
              <Textarea
                label="Company address"
                rows={2}
                value={settings.companyAddress || ''}
                onChange={(e) => setSettings((s) => ({ ...s, companyAddress: e.target.value }))}
              />
              <Input
                label="Company website (shown on proposal letterhead)"
                value={settings.companyWebsite || ''}
                onChange={(e) => setSettings((s) => ({ ...s, companyWebsite: e.target.value }))}
                placeholder="www.yourcompany.com"
              />
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Proposal Letterhead — Bank &amp; Signatory Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Beneficiary name"
                  value={settings.bankBeneficiaryName || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, bankBeneficiaryName: e.target.value }))}
                />
                <Input
                  label="Bank name"
                  value={settings.bankName || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, bankName: e.target.value }))}
                />
                <Input
                  label="Account number"
                  value={settings.bankAccountNumber || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, bankAccountNumber: e.target.value }))}
                />
                <Input
                  label="Account type"
                  value={settings.bankAccountType || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, bankAccountType: e.target.value }))}
                />
                <Input
                  label="IFSC code"
                  value={settings.bankIfscCode || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, bankIfscCode: e.target.value }))}
                />
                <Input
                  label="SWIFT code"
                  value={settings.bankSwiftCode || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, bankSwiftCode: e.target.value }))}
                />
                <Input
                  label="Billing email"
                  type="email"
                  value={settings.billingEmail || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, billingEmail: e.target.value }))}
                />
                <Input
                  label="GSTIN / Tax ID"
                  value={settings.gstin || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, gstin: e.target.value }))}
                />
                <Input
                  label="Authorized signatory name"
                  value={settings.signatoryName || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, signatoryName: e.target.value }))}
                />
                <Input
                  label="Signatory designation"
                  value={settings.signatoryDesignation || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, signatoryDesignation: e.target.value }))}
                />
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Configurable Pipeline Stages" subtitle="Stages appear across lead details and the Kanban board.">
          <div className="flex items-end gap-2 mb-4">
            <Input
              label="New stage name"
              value={newStage.name}
              onChange={(e) => setNewStage((s) => ({ ...s, name: e.target.value }))}
              placeholder="e.g. Demo Scheduled"
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Color</label>
              <input
                type="color"
                value={newStage.color}
                onChange={(e) => setNewStage((s) => ({ ...s, color: e.target.value }))}
                className="h-9.5 w-12 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white"
              />
            </div>
            <Button icon={Plus} onClick={addStage}>Add</Button>
          </div>

          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {stages.map((st) => (
              <li key={st._id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                  <span className="font-medium text-slate-900 truncate">{st.name}</span>
                  {st.isDefault && <StatusBadge tone="blue">Default</StatusBadge>}
                  {st.isWon && <StatusBadge tone="green">Won</StatusBadge>}
                  {st.isLost && <StatusBadge tone="red">Lost</StatusBadge>}
                </div>
                {!st.isSystem && (
                  <button
                    type="button"
                    onClick={() => deleteStage(st._id)}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label={`Delete ${st.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
