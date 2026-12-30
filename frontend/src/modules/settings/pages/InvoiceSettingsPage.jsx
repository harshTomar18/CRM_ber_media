import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

export function InvoiceSettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    numberPrefix: 'INV',
    requireApprovalBeforeIssue: false,
    defaultDueDays: 15,
    defaultTaxMode: 'exclusive',
    defaultPaymentInstructions: '',
    defaultTermsAndConditions: '',
  });

  useEffect(() => {
    apiClient.get('/invoices/settings')
      .then(({ data }) => {
        const s = data.data.settings;
        setForm({
          numberPrefix: s.numberPrefix || 'INV',
          requireApprovalBeforeIssue: Boolean(s.requireApprovalBeforeIssue),
          defaultDueDays: s.defaultDueDays ?? 15,
          defaultTaxMode: s.defaultTaxMode || 'exclusive',
          defaultPaymentInstructions: s.defaultPaymentInstructions || '',
          defaultTermsAndConditions: s.defaultTermsAndConditions || '',
        });
      })
      .catch((err) => toast.error(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.patch('/invoices/settings', {
        ...form,
        defaultDueDays: Number(form.defaultDueDays),
      });
      toast.success('Invoice settings saved');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
      <PageHeader
        title="Invoice Settings"
        description="Configure invoice numbering prefix, due terms, tax defaults, and payment instructions."
        actions={<Button type="submit" icon={Save} loading={saving}>Save Settings</Button>}
      />
      <SectionCard title="Numbering & Defaults">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Number Prefix" value={form.numberPrefix} onChange={(e) => setForm((f) => ({ ...f, numberPrefix: e.target.value.toUpperCase() }))} />
          <Input label="Default Due Days" type="number" min={0} max={365} value={form.defaultDueDays} onChange={(e) => setForm((f) => ({ ...f, defaultDueDays: e.target.value }))} />
          <Select
            label="Default Tax Mode"
            value={form.defaultTaxMode}
            onChange={(e) => setForm((f) => ({ ...f, defaultTaxMode: e.target.value }))}
            options={[
              { value: 'exclusive', label: 'Tax Exclusive' },
              { value: 'inclusive', label: 'Tax Inclusive' },
            ]}
          />
        </div>
        <label className="mt-4 inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.requireApprovalBeforeIssue}
            onChange={(e) => setForm((f) => ({ ...f, requireApprovalBeforeIssue: e.target.checked }))}
            className="rounded border-slate-300 text-indigo-600"
          />
          Require approval before issuing draft invoices
        </label>
        <div className="mt-4 space-y-3">
          <Textarea label="Default Payment Instructions" rows={3} value={form.defaultPaymentInstructions} onChange={(e) => setForm((f) => ({ ...f, defaultPaymentInstructions: e.target.value }))} />
          <Textarea label="Default Terms & Conditions" rows={3} value={form.defaultTermsAndConditions} onChange={(e) => setForm((f) => ({ ...f, defaultTermsAndConditions: e.target.value }))} />
        </div>
      </SectionCard>
    </form>
  );
}
