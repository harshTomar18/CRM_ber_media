import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { LineItemsEditor } from '../../proposals/components/LineItemsEditor';
import { CURRENCY_OPTIONS } from '../../../constants/currencies';
import { extractErrorMessage } from '../../../utils/format';

export function InvoiceEditorPage({ basePath }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitKeyRef = useRef(crypto.randomUUID());
  const [websites, setWebsites] = useState([]);
  const [clients, setClients] = useState([]);
  const [catalog, setCatalog] = useState([]);

  const [form, setForm] = useState({
    websiteId: '',
    clientId: searchParams.get('clientId') || '',
    dealId: searchParams.get('dealId') || '',
    proposalId: searchParams.get('proposalId') || '',
    leadId: '',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    currency: 'USD',
    taxMode: 'exclusive',
    documentDiscountType: 'none',
    documentDiscountValue: 0,
    additionalCharges: 0,
    billingAddress: '',
    clientContact: { name: '', companyName: '', email: '', phone: '' },
    lineItems: [],
    paymentInstructions: '',
    notes: '',
    termsAndConditions: '',
    internalNotes: '',
  });

  useEffect(() => {
    let active = true;
    async function loadInit() {
      try {
        const [siteRes, clientRes, catRes] = await Promise.all([
          apiClient.get('/websites'),
          apiClient.get('/clients').catch(() => ({ data: { data: { items: [] } } })),
          apiClient.get('/products-services?limit=100').catch(() => ({ data: { data: { items: [] } } })),
        ]);
        if (!active) return;
        setWebsites(siteRes.data.data?.items || siteRes.data.data?.websites || []);
        setClients(clientRes.data.data?.items || []);
        setCatalog(catRes.data.data?.items || []);

        if (isEdit) {
          const { data } = await apiClient.get(`/invoices/${id}`);
          const inv = data.data.invoice;
          setForm({
            websiteId: inv.websiteId?._id || inv.websiteId || '',
            clientId: inv.clientId?._id || inv.clientId || '',
            dealId: inv.dealId?._id || inv.dealId || '',
            proposalId: inv.proposalId?._id || inv.proposalId || '',
            leadId: inv.leadId?._id || inv.leadId || '',
            issueDate: inv.issueDate ? new Date(inv.issueDate).toISOString().slice(0, 10) : '',
            dueDate: inv.dueDate ? new Date(inv.dueDate).toISOString().slice(0, 10) : '',
            currency: inv.currency || 'USD',
            taxMode: inv.taxMode || 'exclusive',
            documentDiscountType: inv.documentDiscountType || 'none',
            documentDiscountValue: inv.documentDiscountValue || 0,
            additionalCharges: inv.additionalCharges || 0,
            billingAddress: inv.billingAddress || '',
            clientContact: inv.clientContact || { name: '', companyName: '', email: '', phone: '' },
            lineItems: inv.lineItems || [],
            paymentInstructions: inv.paymentInstructions || '',
            notes: inv.notes || '',
            termsAndConditions: inv.termsAndConditions || '',
            internalNotes: inv.internalNotes || '',
          });
        } else if (searchParams.get('dealId')) {
          const { data } = await apiClient.get(`/deals/${searchParams.get('dealId')}`);
          const d = data.data.deal;
          setForm((f) => ({
            ...f,
            websiteId: d.websiteId?._id || '',
            clientId: d.clientId?._id || '',
            leadId: d.leadId?._id || '',
            proposalId: d.proposalId?._id || '',
            currency: d.currency || 'USD',
            clientContact: {
              name: d.clientId?.name || d.leadId?.name || '',
              companyName: d.clientId?.companyName || '',
              email: d.clientId?.email || d.leadId?.email || '',
              phone: d.clientId?.phone || d.leadId?.phone || '',
            },
            lineItems: [{
              productServiceId: null,
              name: d.title,
              description: `Deal ${d.dealNumber}`,
              quantity: 1,
              unit: 'project',
              unitPrice: d.value,
              discountType: 'none',
              discountValue: 0,
              taxRate: 0,
            }],
          }));
        } else if (searchParams.get('proposalId')) {
          const { data } = await apiClient.get(`/proposals/${searchParams.get('proposalId')}`);
          const p = data.data.proposal;
          setForm((f) => ({
            ...f,
            websiteId: p.websiteId?._id || '',
            clientId: p.clientId?._id || '',
            leadId: p.leadId?._id || '',
            currency: p.currency || 'USD',
            taxMode: p.taxMode || 'exclusive',
            documentDiscountType: p.documentDiscountType || 'none',
            documentDiscountValue: p.documentDiscountValue || 0,
            additionalCharges: p.additionalCharges || 0,
            clientContact: {
              name: p.clientId?.name || p.leadId?.name || '',
              companyName: '',
              email: p.clientId?.email || p.leadId?.email || '',
              phone: p.leadId?.phone || '',
            },
            lineItems: p.lineItems || [],
            termsAndConditions: p.termsAndConditions || '',
          }));
        }
      } catch (err) {
        toast.error(extractErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    loadInit();
    return () => { active = false; };
  }, [id, isEdit, searchParams, toast]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (form.lineItems.length === 0) return toast.error('Add at least one line item');
    if (!form.websiteId && !form.clientId && !form.dealId && !form.proposalId) {
      return toast.error('Select a website or client');
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        websiteId: form.websiteId || null,
        clientId: form.clientId || null,
        dealId: form.dealId || null,
        proposalId: form.proposalId || null,
        leadId: form.leadId || null,
        idempotencyKey: isEdit ? undefined : submitKeyRef.current,
      };
      if (isEdit) {
        await apiClient.patch(`/invoices/${id}`, payload);
        toast.success('Draft invoice updated');
        navigate(`${basePath}/${id}`);
      } else {
        const { data } = await apiClient.post('/invoices', payload);
        toast.success(`Invoice ${data.data.invoice.invoiceNumber} created`);
        navigate(`${basePath}/${data.data.invoice._id}`);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        breadcrumb={
          <Link to={basePath} className="inline-flex items-center gap-1 text-indigo-600 font-medium">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Invoices
          </Link>
        }
        title={isEdit ? 'Edit Draft Invoice' : 'Create Invoice'}
        description="Totals are calculated authoritatively on the server."
        actions={
          <Button type="submit" icon={Save} loading={saving}>
            {isEdit ? 'Save Changes' : 'Save Draft Invoice'}
          </Button>
        }
      />

      <SectionCard title="Billing & Client Details">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select
            label="Website *"
            placeholder="Select website..."
            value={form.websiteId}
            onChange={(e) => setForm((f) => ({ ...f, websiteId: e.target.value }))}
            options={websites.map((w) => ({ value: w._id, label: w.name }))}
          />
          <Select
            label="Existing Client (optional)"
            placeholder="Select client..."
            value={form.clientId}
            onChange={(e) => {
              const c = clients.find((item) => item._id === e.target.value);
              setForm((f) => ({
                ...f,
                clientId: e.target.value,
                websiteId: c?.websiteId?._id || c?.websiteId || f.websiteId,
                leadId: c?.leadId || f.leadId,
                clientContact: c
                  ? { name: c.name, companyName: c.companyName || '', email: c.email || '', phone: c.phone || '' }
                  : f.clientContact,
              }));
            }}
            options={clients.map((c) => ({ value: c._id, label: c.name }))}
          />
          <Select
            label="Currency"
            value={form.currency}
            onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
            options={CURRENCY_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-3">
          <Input label="Issue Date" type="date" value={form.issueDate} onChange={(e) => setForm((f) => ({ ...f, issueDate: e.target.value }))} />
          <Input label="Due Date" type="date" required value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
          <Select
            label="Tax Mode"
            value={form.taxMode}
            onChange={(e) => setForm((f) => ({ ...f, taxMode: e.target.value }))}
            options={[
              { value: 'exclusive', label: 'Tax Exclusive' },
              { value: 'inclusive', label: 'Tax Inclusive' },
            ]}
          />
          <Input label="Additional Charges" type="number" step="0.01" value={form.additionalCharges} onChange={(e) => setForm((f) => ({ ...f, additionalCharges: e.target.value }))} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-3">
          <Input label="Client Contact Name" value={form.clientContact.name} onChange={(e) => setForm((f) => ({ ...f, clientContact: { ...f.clientContact, name: e.target.value } }))} />
          <Input label="Company Name" value={form.clientContact.companyName} onChange={(e) => setForm((f) => ({ ...f, clientContact: { ...f.clientContact, companyName: e.target.value } }))} />
          <Input label="Client Email" type="email" value={form.clientContact.email} onChange={(e) => setForm((f) => ({ ...f, clientContact: { ...f.clientContact, email: e.target.value } }))} />
          <Input label="Client Phone" value={form.clientContact.phone} onChange={(e) => setForm((f) => ({ ...f, clientContact: { ...f.clientContact, phone: e.target.value } }))} />
        </div>

        <div className="mt-3">
          <Textarea label="Billing Address" rows={2} value={form.billingAddress} onChange={(e) => setForm((f) => ({ ...f, billingAddress: e.target.value }))} />
        </div>
      </SectionCard>

      <SectionCard title="Line Items">
        <LineItemsEditor
          items={form.lineItems}
          onChange={(lineItems) => setForm((f) => ({ ...f, lineItems }))}
          onCurrencyChange={(currency) => setForm((f) => ({ ...f, currency }))}
          catalog={catalog}
          currency={form.currency}
          taxMode={form.taxMode}
          documentDiscountType={form.documentDiscountType}
          documentDiscountValue={form.documentDiscountValue}
          additionalCharges={form.additionalCharges}
        />
      </SectionCard>

      <SectionCard title="Terms, Payment Instructions & Notes">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Textarea label="Payment Instructions (shown on PDF)" rows={3} value={form.paymentInstructions} onChange={(e) => setForm((f) => ({ ...f, paymentInstructions: e.target.value }))} />
          <Textarea label="Terms & Conditions (shown on PDF)" rows={3} value={form.termsAndConditions} onChange={(e) => setForm((f) => ({ ...f, termsAndConditions: e.target.value }))} />
          <Textarea label="Client Notes (shown on PDF)" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          <Textarea label="Internal Notes (private — NEVER shown on PDF)" rows={2} value={form.internalNotes} onChange={(e) => setForm((f) => ({ ...f, internalNotes: e.target.value }))} />
        </div>
      </SectionCard>
    </form>
  );
}
