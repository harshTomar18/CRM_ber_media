import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Download, ArrowRightLeft, Send } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { Modal } from '../../../components/modals/Modal';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { ListingFilterBar, useFilterOptions } from '../../../components/tables/ListingFilterBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ProposalStatusBadge } from '../components/ProposalStatusBadge';
import { LineItemsEditor } from '../components/LineItemsEditor';
import { CURRENCY_OPTIONS, CURRENCY_SHORT_OPTIONS } from '../../../constants/currencies';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';
import { htmlToReadableLines, plainLinesToHtml, resolveDocumentVariables } from '../../../utils/resolveTemplate';

export function QuotationsPage({ proposalsBasePath }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { websites, users, canFilterOwner } = useFilterOptions();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [leads, setLeads] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendModal, setSendModal] = useState({ open: false, quotation: null, to: '', emailTemplateId: '', subject: '', bodyText: '' });
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [companyInfo, setCompanyInfo] = useState(null);
  const [sending, setSending] = useState(false);
  const [filters, setFilters] = useState({ search: '', websiteId: '', ownerId: '', status: '', currency: '', dateFrom: '', dateTo: '' });
  const [form, setForm] = useState({ title: '', leadId: '', currency: 'USD', expiryDate: '', taxMode: 'exclusive', lineItems: [], paymentTerms: '', additionalCharges: 0 });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) p.set(k, v);
      });
      const [qRes, lRes, cRes, tplRes, sRes] = await Promise.all([
        apiClient.get(`/quotations?${p.toString()}`),
        apiClient.get('/leads?limit=100'),
        apiClient.get('/products-services?isActive=true&limit=100'),
        apiClient.get('/email-templates?isActive=true&limit=100').catch(() => ({ data: { data: { items: [] } } })),
        apiClient.get('/settings').catch(() => ({ data: { data: { settings: null } } })),
      ]);
      setItems(qRes.data?.data?.items || []);
      setPagination(qRes.data?.data?.pagination || null);
      setLeads(lRes.data?.data?.items || []);
      setCatalog(cRes.data?.data?.items || []);
      setCompanyInfo(sRes.data?.data?.settings || null);
      const tpls = tplRes.data?.data?.items || [];
      tpls.sort((a, b) => {
        const aq = /quot/i.test(a.category || a.name || '') ? 0 : 1;
        const bq = /quot/i.test(b.category || b.name || '') ? 0 : 1;
        return aq - bq;
      });
      setEmailTemplates(tpls);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    if (!form.title.trim() || !form.leadId) return toast.error('Title and lead are required');
    setSaving(true);
    try {
      await apiClient.post('/quotations', {
        ...form,
        expiryDate: form.expiryDate || null,
        additionalCharges: Number(form.additionalCharges) || 0,
      });
      toast.success('Quotation created');
      setOpen(false);
      setForm({ title: '', leadId: '', currency: 'USD', expiryDate: '', taxMode: 'exclusive', lineItems: [], paymentTerms: '', additionalCharges: 0 });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const downloadPdf = async (q) => {
    try {
      const res = await apiClient.get(`/quotations/${q._id}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${q.quotationNumber}-v${q.currentVersion}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const convert = async (q) => {
    try {
      const { data } = await apiClient.post(`/quotations/${q._id}/convert-to-proposal`);
      toast.success(`Converted to proposal ${data.data.proposal.proposalNumber}`);
      navigate(`${proposalsBasePath}/${data.data.proposal._id}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handlePickTemplate = (tplId) => {
    const tpl = emailTemplates.find((t) => t._id === tplId);
    if (!tpl) {
      setSendModal((m) => ({ ...m, emailTemplateId: '' }));
      return;
    }
    const ctx = { doc: sendModal.quotation, company: companyInfo };
    const resolvedSubject = resolveDocumentVariables(tpl.subject || '', ctx);
    const readableBody = htmlToReadableLines(tpl.bodyHtml || tpl.bodyText || '');
    const resolvedBody = resolveDocumentVariables(readableBody, ctx);
    setSendModal((m) => ({
      ...m,
      emailTemplateId: tplId,
      subject: resolvedSubject || m.subject,
      bodyText: resolvedBody,
    }));
  };

  const handleSendQuotation = async () => {
    if (!sendModal.quotation) return;
    if (!sendModal.to.trim()) return toast.error('Recipient email is required');
    setSending(true);
    try {
      const ctx = { doc: sendModal.quotation, company: companyInfo };
      const finalSubject = resolveDocumentVariables(sendModal.subject.trim(), ctx);
      const finalBodyHtml = plainLinesToHtml(resolveDocumentVariables(sendModal.bodyText.trim(), ctx));
      const { data } = await apiClient.post(`/quotations/${sendModal.quotation._id}/send`, {
        to: sendModal.to.trim(),
        emailTemplateId: sendModal.emailTemplateId || null,
        subject: finalSubject || undefined,
        bodyHtml: finalBodyHtml || undefined,
      });
      if (data.data?.emailResult?.status === 'not_sent') {
        toast.info(`Marked sent (email not sent: ${data.data.emailResult.error})`);
      } else {
        toast.success('Quotation email + PDF queued successfully');
      }
      setSendModal({ open: false, quotation: null, to: '', emailTemplateId: '', subject: '', bodyText: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Quotations"
        description="Create, revise, export PDFs, and convert quotations into full proposals."
        actions={<Button icon={Plus} onClick={() => setOpen(true)}>Create Quotation</Button>}
      />
      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      <ListingFilterBar
        className="mb-4"
        values={filters}
        onChange={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); }}
        onClear={() => { setFilters({ search: '', websiteId: '', ownerId: '', status: '', currency: '', dateFrom: '', dateTo: '' }); setPage(1); }}
        searchPlaceholder="Search quotation number or title..."
        websites={websites}
        showOwner={canFilterOwner}
        users={users}
        extraSelects={[
          {
            key: 'status',
            placeholder: 'All Statuses',
            options: ['draft', 'pending_approval', 'approved', 'sent', 'viewed', 'accepted', 'rejected', 'expired'].map((s) => ({
              value: s,
              label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            })),
          },
          {
            key: 'currency',
            placeholder: 'All Currencies',
            options: CURRENCY_SHORT_OPTIONS,
          },
        ]}
      />
      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No quotations yet"
          emptyDescription="Create a quotation with line items, taxes, and discounts."
          columns={[
            { key: 'num', label: 'Number', render: (r) => <span className="font-mono text-xs font-semibold">{r.quotationNumber}</span> },
            { key: 'title', label: 'Title', render: (r) => <div><p className="font-semibold text-slate-900">{r.title}</p><p className="text-xs text-slate-500">v{r.currentVersion}</p></div> },
            { key: 'lead', label: 'Lead', render: (r) => r.leadId?.name || '—' },
            { key: 'status', label: 'Status', render: (r) => <ProposalStatusBadge status={r.status} /> },
            { key: 'total', label: 'Grand Total', render: (r) => formatCurrency(r.grandTotal, r.currency) },
            { key: 'expiry', label: 'Expires', render: (r) => <span className="text-xs text-slate-500">{formatDate(r.expiryDate)}</span> },
            {
              key: 'actions',
              label: '',
              render: (r) => (
                <div className="flex gap-1 whitespace-nowrap">
                  <Button size="sm" variant="ghost" icon={Download} onClick={() => downloadPdf(r)}>PDF</Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Send}
                    onClick={() =>
                      setSendModal({
                        open: true,
                        quotation: r,
                        to: r.leadId?.email || '',
                        emailTemplateId: '',
                        subject: `Quotation ${r.quotationNumber}: ${r.title}`,
                        bodyText: '',
                      })
                    }
                  >
                    Send PDF
                  </Button>
                  <Button size="sm" variant="ghost" icon={ArrowRightLeft} onClick={() => convert(r)}>To Proposal</Button>
                </div>
              ),
            },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create Quotation"
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleCreate}>Create Quotation</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <Input label="Title" required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            </div>
            <Select label="Lead" required placeholder="Select lead" value={form.leadId} onChange={(e) => setForm((f) => ({ ...f, leadId: e.target.value }))} options={leads.map((l) => ({ value: l._id, label: l.name }))} />
            <Select
              label="Currency"
              value={form.currency}
              onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
              options={CURRENCY_OPTIONS}
            />
            <Input label="Expiry Date" type="date" value={form.expiryDate} onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))} />
            <Input label="Delivery / Extra Charges" type="number" step="0.01" value={form.additionalCharges} onChange={(e) => setForm((f) => ({ ...f, additionalCharges: e.target.value }))} />
          </div>
          <LineItemsEditor items={form.lineItems} onChange={(lineItems) => setForm((f) => ({ ...f, lineItems }))} onCurrencyChange={(currency) => setForm((f) => ({ ...f, currency }))} catalog={catalog} currency={form.currency} taxMode={form.taxMode} additionalCharges={form.additionalCharges} />
        </div>
      </Modal>

      <Modal
        open={sendModal.open}
        onClose={() => setSendModal({ open: false, quotation: null, to: '', emailTemplateId: '', subject: '', bodyText: '' })}
        title="Send Quotation with PDF"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSendModal({ open: false, quotation: null, to: '', emailTemplateId: '', subject: '', bodyText: '' })}>Cancel</Button>
            <Button icon={Send} loading={sending} onClick={handleSendQuotation}>Send Email + PDF</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600 rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-2">
            Branded PDF (<strong>{sendModal.quotation?.quotationNumber}-v{sendModal.quotation?.currentVersion}.pdf</strong>) automatically attach hokar jayega.
          </p>
          <Select
            label="Email Template (optional)"
            placeholder="Choose saved email template..."
            value={sendModal.emailTemplateId}
            onChange={(e) => handlePickTemplate(e.target.value)}
            options={emailTemplates.map((t) => ({
              value: t._id,
              label: `${t.name}${t.category ? ` (${t.category})` : ''}`,
            }))}
          />
          <Input label="Recipient Email" type="email" required value={sendModal.to} onChange={(e) => setSendModal((m) => ({ ...m, to: e.target.value }))} />
          <Input label="Subject" value={sendModal.subject} onChange={(e) => setSendModal((m) => ({ ...m, subject: e.target.value }))} />
          <Textarea
            label="Message Body (auto-filled with real lead & quotation details)"
            rows={8}
            value={sendModal.bodyText}
            onChange={(e) => setSendModal((m) => ({ ...m, bodyText: e.target.value }))}
            placeholder="Select a template above or write a message..."
          />
        </div>
      </Modal>
    </div>
  );
}
