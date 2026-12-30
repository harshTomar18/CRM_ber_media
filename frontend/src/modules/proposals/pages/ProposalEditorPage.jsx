import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save, Plus, ArrowUp, ArrowDown, Trash2 } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { SimpleEmailEditor } from '../../shared/communication/SimpleEmailEditor';
import { LineItemsEditor } from '../components/LineItemsEditor';
import { CURRENCY_OPTIONS } from '../../../constants/currencies';
import { extractErrorMessage } from '../../../utils/format';

const PREBUILT_SECTIONS = [
  'Introduction',
  'About Company',
  'Client Requirements',
  'Proposed Solution',
  'Scope of Work',
  'Deliverables',
  'Timeline',
  'Contact Information',
];

export function ProposalEditorPage({ basePath }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isEdit = Boolean(id);

  const [leads, setLeads] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'General',
    leadId: searchParams.get('leadId') || '',
    templateId: '',
    expiryDate: '',
    currency: 'USD',
    taxMode: 'exclusive',
    documentDiscountType: 'none',
    documentDiscountValue: 0,
    additionalCharges: 0,
    lineItems: [],
    sections: [],
    paymentTerms: '',
    termsAndConditions: '',
    additionalNotes: '',
    internalNotes: '',
    branding: { brandColor: '#4F46E5', headerText: '', footerText: '' },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const reqs = [
        apiClient.get('/leads?limit=100'),
        apiClient.get('/products-services?isActive=true&limit=100'),
        apiClient.get('/proposal-templates'),
      ];
      if (isEdit) reqs.push(apiClient.get(`/proposals/${id}`));
      const [lRes, cRes, tRes, pRes] = await Promise.all(reqs);
      setLeads(lRes.data?.data?.items || []);
      setCatalog(cRes.data?.data?.items || []);
      setTemplates(tRes.data?.data?.items || []);
      if (pRes) {
        const p = pRes.data.data.proposal;
        setForm({
          title: p.title || '',
          category: p.category || 'General',
          leadId: p.leadId?._id || p.leadId || '',
          templateId: p.templateId || '',
          expiryDate: p.expiryDate ? String(p.expiryDate).slice(0, 10) : '',
          currency: p.currency || 'USD',
          taxMode: p.taxMode || 'exclusive',
          documentDiscountType: p.documentDiscountType || 'none',
          documentDiscountValue: p.documentDiscountValue || 0,
          additionalCharges: p.additionalCharges || 0,
          lineItems: p.lineItems || [],
          sections: p.sections || [],
          paymentTerms: p.paymentTerms || '',
          termsAndConditions: p.termsAndConditions || '',
          additionalNotes: p.additionalNotes || '',
          internalNotes: p.internalNotes || '',
          branding: p.branding || { brandColor: '#4F46E5', headerText: '', footerText: '' },
        });
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, isEdit, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const applyTemplate = (templateId) => {
    const tpl = templates.find((t) => t._id === templateId);
    if (!tpl) return;
    setForm((f) => ({
      ...f,
      templateId,
      category: tpl.category || f.category,
      sections: tpl.sections?.length ? tpl.sections : f.sections,
      paymentTerms: tpl.paymentTerms || f.paymentTerms,
      termsAndConditions: tpl.termsAndConditions || f.termsAndConditions,
      branding: tpl.branding || f.branding,
    }));
    toast.info(`Applied template "${tpl.name}"`);
  };

  const addSection = (title) => {
    setForm((f) => ({
      ...f,
      sections: [
        ...f.sections,
        { key: `sec_${Date.now()}`, type: 'custom', title, content: '', order: f.sections.length },
      ],
    }));
  };

  const moveSection = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= form.sections.length) return;
    const copy = [...form.sections];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setForm((f) => ({ ...f, sections: copy.map((s, i) => ({ ...s, order: i })) }));
  };

  const updateSection = (idx, patch) => {
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const removeSection = (idx) => {
    setForm((f) => ({ ...f, sections: f.sections.filter((_, i) => i !== idx) }));
  };

  const handleSave = async () => {
    if (!form.title.trim()) return toast.error('Proposal title is required');
    if (!isEdit && !form.leadId) return toast.error('Please select a related lead');
    setSaving(true);
    try {
      const payload = {
        ...form,
        expiryDate: form.expiryDate || null,
        templateId: form.templateId || null,
        documentDiscountValue: Number(form.documentDiscountValue) || 0,
        additionalCharges: Number(form.additionalCharges) || 0,
        lineItems: form.lineItems.map((i) => ({
          productServiceId: i.productServiceId || null,
          sku: i.sku || '',
          name: i.name,
          description: i.description || '',
          quantity: Number(i.quantity) || 1,
          unit: i.unit || 'unit',
          unitPrice: Number(i.unitPrice) || 0,
          discountType: i.discountType || 'none',
          discountValue: Number(i.discountValue) || 0,
          taxRate: Number(i.taxRate) || 0,
        })),
      };
      if (isEdit) {
        await apiClient.patch(`/proposals/${id}`, payload);
        toast.success('Proposal saved');
        navigate(`${basePath}/${id}`);
      } else {
        const { data } = await apiClient.post('/proposals', payload);
        toast.success(`Proposal ${data.data.proposal.proposalNumber} created`);
        navigate(`${basePath}/${data.data.proposal._id}`);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={
          <button type="button" onClick={() => navigate(basePath)} className="inline-flex items-center gap-1 text-indigo-600 font-medium cursor-pointer">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to proposals
          </button>
        }
        title={isEdit ? 'Edit Proposal' : 'Create Proposal'}
        description="Build your proposal visually without HTML. Totals are recalculated securely on the server."
        actions={<Button icon={Save} loading={saving} onClick={handleSave}>{isEdit ? 'Save Changes' : 'Save Draft'}</Button>}
      />

      <SectionCard title="Basic Information">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <Input label="Proposal Title" required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Website Redesign & Growth Proposal" />
          </div>
          {!isEdit && (
            <Select
              label="Related Lead"
              required
              placeholder="Select lead"
              value={form.leadId}
              onChange={(e) => setForm((f) => ({ ...f, leadId: e.target.value }))}
              options={leads.map((l) => ({ value: l._id, label: `${l.name} (${l.websiteId?.name || 'Lead'})` }))}
            />
          )}
          <Select
            label="Load Template (optional)"
            placeholder="Blank proposal"
            value={form.templateId}
            onChange={(e) => applyTemplate(e.target.value)}
            options={templates.map((t) => ({ value: t._id, label: t.name }))}
          />
          <Input label="Category" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} />
          <Input label="Expiry Date" type="date" value={form.expiryDate} onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))} />
          <Select
            label="Currency"
            value={form.currency}
            onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
            options={CURRENCY_OPTIONS}
          />
          <Select
            label="Tax Mode"
            value={form.taxMode}
            onChange={(e) => setForm((f) => ({ ...f, taxMode: e.target.value }))}
            options={[{ value: 'exclusive', label: 'Tax Exclusive' }, { value: 'inclusive', label: 'Tax Inclusive' }]}
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Proposal Sections"
        subtitle="Add, reorder, and compose client-facing sections with the visual editor."
        action={
          <Select
            placeholder="+ Add Section"
            value=""
            onChange={(e) => { if (e.target.value) addSection(e.target.value); }}
            options={PREBUILT_SECTIONS.map((s) => ({ value: s, label: s }))}
          />
        }
      >
        {form.sections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
            No sections added yet. Use "+ Add Section" above to build your document.
          </div>
        ) : (
          <div className="space-y-4">
            {form.sections.map((sec, idx) => (
              <div key={sec.key} className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <Input value={sec.title} onChange={(e) => updateSection(idx, { title: e.target.value })} />
                  </div>
                  <Button size="sm" variant="ghost" icon={ArrowUp} disabled={idx === 0} onClick={() => moveSection(idx, -1)} />
                  <Button size="sm" variant="ghost" icon={ArrowDown} disabled={idx === form.sections.length - 1} onClick={() => moveSection(idx, 1)} />
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => removeSection(idx)} />
                </div>
                <SimpleEmailEditor value={sec.content} onChange={(html) => updateSection(idx, { content: html })} variables={[]} placeholder={`Write ${sec.title} content...`} />
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Pricing & Line Items">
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 pt-4 border-t border-slate-100">
          <Select
            label="Document Discount Type"
            value={form.documentDiscountType}
            onChange={(e) => setForm((f) => ({ ...f, documentDiscountType: e.target.value }))}
            options={[{ value: 'none', label: 'None' }, { value: 'percentage', label: 'Percentage (%)' }, { value: 'fixed', label: 'Fixed Amount' }]}
          />
          <Input
            label="Document Discount Value"
            type="number"
            step="0.01"
            disabled={form.documentDiscountType === 'none'}
            value={form.documentDiscountValue}
            onChange={(e) => setForm((f) => ({ ...f, documentDiscountValue: e.target.value }))}
          />
          <Input
            label="Additional Charges"
            type="number"
            step="0.01"
            value={form.additionalCharges}
            onChange={(e) => setForm((f) => ({ ...f, additionalCharges: e.target.value }))}
          />
        </div>
      </SectionCard>

      <SectionCard title="Terms, Branding & Internal Notes">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Textarea label="Payment Terms" rows={3} value={form.paymentTerms} onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))} />
          <Textarea label="Terms & Conditions" rows={3} value={form.termsAndConditions} onChange={(e) => setForm((f) => ({ ...f, termsAndConditions: e.target.value }))} />
          <Textarea label="Additional Client Notes" rows={2} value={form.additionalNotes} onChange={(e) => setForm((f) => ({ ...f, additionalNotes: e.target.value }))} />
          <Textarea
            label="Internal Notes (NEVER visible to clients or in PDF)"
            rows={2}
            value={form.internalNotes}
            onChange={(e) => setForm((f) => ({ ...f, internalNotes: e.target.value }))}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 pt-4 border-t border-slate-100">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Brand Color</label>
            <input
              type="color"
              value={form.branding?.brandColor || '#4F46E5'}
              onChange={(e) => setForm((f) => ({ ...f, branding: { ...f.branding, brandColor: e.target.value } }))}
              className="h-9.5 w-16 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white"
            />
          </div>
          <Input label="PDF Footer Text" value={form.branding?.footerText || ''} onChange={(e) => setForm((f) => ({ ...f, branding: { ...f.branding, footerText: e.target.value } }))} />
        </div>
      </SectionCard>
    </div>
  );
}
