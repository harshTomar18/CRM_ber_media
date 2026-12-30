import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { extractErrorMessage } from '../../../utils/format';

const ALL_METHODS = [
  { key: 'bank_transfer', label: 'Bank Transfer' },
  { key: 'upi', label: 'UPI' },
  { key: 'cash', label: 'Cash' },
  { key: 'card', label: 'Card' },
  { key: 'cheque', label: 'Cheque' },
  { key: 'other', label: 'Other' },
];

export function PaymentSettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    requireVerification: true,
    enabledMethods: ALL_METHODS.map((m) => m.key),
    defaultReceiptNotes: '',
  });

  useEffect(() => {
    apiClient.get('/payments/settings')
      .then(({ data }) => {
        const s = data.data.settings;
        setForm({
          requireVerification: s.requireVerification ?? true,
          enabledMethods: s.enabledMethods || ALL_METHODS.map((m) => m.key),
          defaultReceiptNotes: s.defaultReceiptNotes || '',
        });
      })
      .catch((err) => toast.error(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  const toggleMethod = (key) => {
    setForm((f) => {
      const has = f.enabledMethods.includes(key);
      const next = has ? f.enabledMethods.filter((m) => m !== key) : [...f.enabledMethods, key];
      return { ...f, enabledMethods: next.length > 0 ? next : f.enabledMethods };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.patch('/payments/settings', form);
      toast.success('Payment settings saved');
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
        title="Payment Settings"
        description="Configure payment confirmation rules and enabled payment methods."
        actions={<Button type="submit" icon={Save} loading={saving}>Save Settings</Button>}
      />
      <SectionCard title="Verification & Methods">
        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.requireVerification}
            onChange={(e) => setForm((f) => ({ ...f, requireVerification: e.target.checked }))}
            className="rounded border-slate-300 text-indigo-600"
          />
          Require manual verification before recorded payments reduce invoice balances
        </label>

        <div className="mt-5">
          <p className="text-xs font-semibold text-slate-700 mb-2">Enabled Payment Methods</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {ALL_METHODS.map((m) => (
              <label key={m.key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={form.enabledMethods.includes(m.key)}
                  onChange={() => toggleMethod(m.key)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <Textarea
            label="Default Receipt Footer Notes"
            rows={3}
            value={form.defaultReceiptNotes}
            onChange={(e) => setForm((f) => ({ ...f, defaultReceiptNotes: e.target.value }))}
          />
        </div>
      </SectionCard>
    </form>
  );
}
