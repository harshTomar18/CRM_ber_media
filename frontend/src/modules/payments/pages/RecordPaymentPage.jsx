import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { formatCurrency, extractErrorMessage } from '../../../utils/format';

export function RecordPaymentPage({ basePath }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canVerify = hasPermission('payments.verify');

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitKeyRef = useRef(crypto.randomUUID());

  const [form, setForm] = useState({
    invoiceId: searchParams.get('invoiceId') || '',
    amount: '',
    currency: 'USD',
    method: 'bank_transfer',
    referenceNumber: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
    markCompleted: false,
  });

  useEffect(() => {
    let active = true;
    apiClient.get('/invoices?limit=100')
      .then(({ data }) => {
        if (!active) return;
        const openInvoices = (data.data?.items || []).filter(
          (i) => !['draft', 'cancelled', 'paid'].includes(i.status) && i.balanceDue > 0
        );
        setInvoices(openInvoices);
        const pre = openInvoices.find((i) => i._id === searchParams.get('invoiceId'));
        if (pre) {
          setForm((f) => ({ ...f, invoiceId: pre._id, amount: String(pre.balanceDue), currency: pre.currency }));
        }
      })
      .catch((err) => toast.error(extractErrorMessage(err)))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [searchParams, toast]);

  const selectedInv = invoices.find((i) => i._id === form.invoiceId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.invoiceId) return toast.error('Select an invoice');
    if (Number(form.amount) <= 0) return toast.error('Enter a valid amount');
    setSaving(true);
    try {
      const { data } = await apiClient.post('/payments', {
        invoiceId: form.invoiceId,
        amount: Number(form.amount),
        currency: form.currency,
        method: form.method,
        referenceNumber: form.referenceNumber,
        paymentDate: form.paymentDate,
        notes: form.notes,
        markCompleted: Boolean(form.markCompleted && canVerify),
        idempotencyKey: form.referenceNumber.trim()
          ? `pay:${form.invoiceId}:${form.amount}:${form.referenceNumber.trim()}`
          : `pay:${submitKeyRef.current}`,
      });
      toast.success(`Payment ${data.data.payment.paymentNumber} recorded`);
      navigate(`${basePath}/${data.data.payment._id}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
      <PageHeader
        breadcrumb={
          <Link to={basePath} className="inline-flex items-center gap-1 text-indigo-600 font-medium">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Payments
          </Link>
        }
        title="Add Payment"
        description="Unconfirmed payments do not reduce invoice balances until confirmed as Completed."
        actions={<Button type="submit" icon={Save} loading={saving}>Add Payment</Button>}
      />

      <SectionCard title="Payment Details">
        <div className="space-y-4">
          <Select
            label="Invoice *"
            placeholder="Select unpaid / partially paid invoice..."
            value={form.invoiceId}
            onChange={(e) => {
              const inv = invoices.find((i) => i._id === e.target.value);
              setForm((f) => ({
                ...f,
                invoiceId: e.target.value,
                amount: inv ? String(inv.balanceDue) : f.amount,
                currency: inv ? inv.currency : f.currency,
              }));
            }}
            options={invoices.map((i) => ({
              value: i._id,
              label: `${i.invoiceNumber} — ${i.clientContact?.name || i.clientId?.name || 'Client'} (Balance: ${formatCurrency(i.balanceDue, i.currency)})`,
            }))}
          />

          {selectedInv && (
            <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs text-indigo-900">
              Total: <strong>{formatCurrency(selectedInv.grandTotal, selectedInv.currency)}</strong> ·
              Paid: <strong>{formatCurrency(selectedInv.amountPaid, selectedInv.currency)}</strong> ·
              Remaining Balance: <strong>{formatCurrency(selectedInv.balanceDue, selectedInv.currency)}</strong>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label="Amount *" type="number" step="0.01" required value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
            <Input label="Currency" value={form.currency} disabled />
            <Input label="Payment Date" type="date" value={form.paymentDate} onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Payment Method *"
              value={form.method}
              onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
              options={[
                { value: 'bank_transfer', label: 'Bank Transfer' },
                { value: 'upi', label: 'UPI' },
                { value: 'cash', label: 'Cash' },
                { value: 'card', label: 'Card' },
                { value: 'cheque', label: 'Cheque' },
                { value: 'other', label: 'Other' },
              ]}
            />
            <Input label="Transaction / Reference #" value={form.referenceNumber} onChange={(e) => setForm((f) => ({ ...f, referenceNumber: e.target.value }))} />
          </div>

          <Textarea label="Notes" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />

          {canVerify && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.markCompleted}
                onChange={(e) => setForm((f) => ({ ...f, markCompleted: e.target.checked }))}
                className="rounded border-slate-300 text-indigo-600"
              />
              Confirm payment as Completed immediately (updates invoice balance right away)
            </label>
          )}
        </div>
      </SectionCard>
    </form>
  );
}
